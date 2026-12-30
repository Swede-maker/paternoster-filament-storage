import "server-only"
import { createHash, randomBytes } from "node:crypto"
import { readBambuPrint, type MqttTarget } from "./bambu-mqtt"

/**
 * Server-side printer status readers.
 *
 * This is the single source of truth for *reading* live state from a printer.
 * Both the API routes (browser-driven polling for display) and the server-side
 * consumption poller (the Pi tracking filament even with no browser open) call
 * these functions, so behavior can never drift between the two paths.
 *
 * Everything here must be able to reach the printer's LAN IP, so it only does
 * real work when the app is self-hosted on the printer's network (e.g. the Pi).
 */

// ---------------------------------------------------------------------------
// Shared helpers
// ---------------------------------------------------------------------------

/** A probe returns the JSON body the client expects plus the HTTP status the
 *  route should send. The poller ignores `status` and reads `body` directly. */
export interface Probe<T> {
  status: number
  body: T
}

/** fetch() with a hard timeout so an unreachable printer fails fast. */
async function fetchWithTimeout(url: string, init: RequestInit, ms: number): Promise<Response> {
  const controller = new AbortController()
  const t = setTimeout(() => controller.abort(), ms)
  try {
    return await fetch(url, { ...init, signal: controller.signal, cache: "no-store" })
  } finally {
    clearTimeout(t)
  }
}

// ---------------------------------------------------------------------------
// Moonraker (Klipper / Mainsail)
// ---------------------------------------------------------------------------

export interface MoonrakerProbeInput {
  ip?: string
  port?: number
  apiKey?: string
  heaters?: string[]
}

export interface MoonrakerBody {
  ok: boolean
  connected?: boolean
  temps?: Record<string, { actual: number; target: number }>
  printState?: string
  filamentUsedMm?: number
  activeTool?: number
  error?: string
}

/** Build the Moonraker base URL from an IP/host and optional port. */
function moonrakerBase(ip: string, port?: number): string {
  const host = ip.trim().replace(/^https?:\/\//, "").replace(/\/+$/, "")
  if (/:\d+$/.test(host)) return `http://${host}`
  return `http://${host}:${port && port > 0 ? port : 7125}`
}

export async function probeMoonraker(input: MoonrakerProbeInput): Promise<Probe<MoonrakerBody>> {
  const { ip, port, apiKey } = input
  if (!ip || !ip.trim()) {
    return { status: 400, body: { ok: false, error: "Missing printer IP" } }
  }

  const base = moonrakerBase(ip, port)
  const headers: Record<string, string> = {}
  if (apiKey && apiKey.trim()) headers["X-Api-Key"] = apiKey.trim()

  try {
    const heaters = Array.isArray(input.heaters) && input.heaters.length ? input.heaters : ["extruder"]
    const heaterQuery = heaters.map((h) => `${encodeURIComponent(h)}=temperature,target`).join("&")
    const query = `${heaterQuery}&print_stats&gcode_move&toolhead`
    const url = `${base}/printer/objects/query?${query}`
    // 8s: a busy Klipper host (mid-print, homing, mesh) can be briefly slow.
    const res = await fetchWithTimeout(url, { method: "GET", headers }, 8000)
    if (!res.ok) {
      return { status: 502, body: { ok: false, error: `Moonraker responded ${res.status}` } }
    }
    const json = (await res.json()) as { result?: { status?: Record<string, any> } }
    const status = json.result?.status ?? {}
    const temps: Record<string, { actual: number; target: number }> = {}
    for (const h of heaters) {
      const s = status[h]
      if (s) temps[h] = { actual: s.temperature ?? 0, target: s.target ?? 0 }
    }

    const printStats = status["print_stats"] ?? {}
    const printState: string = typeof printStats.state === "string" ? printStats.state : "unknown"
    const filamentUsedMm: number = typeof printStats.filament_used === "number" ? printStats.filament_used : 0

    const toolhead = status["toolhead"] ?? {}
    const activeName: string = typeof toolhead.extruder === "string" ? toolhead.extruder : "extruder"
    const activeTool = activeName === "extruder" ? 0 : Number.parseInt(activeName.replace("extruder", ""), 10) || 0

    return { status: 200, body: { ok: true, connected: true, temps, printState, filamentUsedMm, activeTool } }
  } catch (err) {
    const message =
      err instanceof Error && err.name === "AbortError" ? "Printer did not respond (timeout)" : "Could not reach printer"
    return { status: 504, body: { ok: false, error: message } }
  }
}

// ---------------------------------------------------------------------------
// PrusaLink (Prusa MINI / MK3.9 / MK4 / XL)
// ---------------------------------------------------------------------------

const DIGEST_USER = "maker"

export interface PrusaLinkProbeInput {
  ip?: string
  port?: number
  apiKey?: string
  tools?: number
}

function prusaBase(ip: string, port?: number): string {
  const host = ip.trim().replace(/^https?:\/\//, "").replace(/\/+$/, "")
  if (/:\d+$/.test(host)) return `http://${host}`
  return `http://${host}${port && port > 0 && port !== 80 ? `:${port}` : ""}`
}

function md5(s: string): string {
  return createHash("md5").update(s).digest("hex")
}

function parseDigestChallenge(header: string): Record<string, string> {
  const out: Record<string, string> = {}
  const re = /(\w+)=(?:"([^"]*)"|([^,]*))/g
  let m: RegExpExecArray | null
  while ((m = re.exec(header)) !== null) {
    out[m[1].toLowerCase()] = (m[2] ?? m[3] ?? "").trim()
  }
  return out
}

function buildDigestAuth(
  method: string,
  uri: string,
  challenge: Record<string, string>,
  user: string,
  pass: string,
): string {
  const realm = challenge.realm ?? "Printer API"
  const nonce = challenge.nonce ?? ""
  const opaque = challenge.opaque
  const qop = (challenge.qop ?? "").split(",").map((s) => s.trim()).includes("auth") ? "auth" : ""
  const ha1 = md5(`${user}:${realm}:${pass}`)
  const ha2 = md5(`${method}:${uri}`)
  const nc = "00000001"
  const cnonce = randomBytes(8).toString("hex")
  const response = qop ? md5(`${ha1}:${nonce}:${nc}:${cnonce}:${qop}:${ha2}`) : md5(`${ha1}:${nonce}:${ha2}`)

  const parts = [
    `username="${user}"`,
    `realm="${realm}"`,
    `nonce="${nonce}"`,
    `uri="${uri}"`,
    `response="${response}"`,
  ]
  if (qop) parts.push(`qop=${qop}`, `nc=${nc}`, `cnonce="${cnonce}"`)
  if (opaque) parts.push(`opaque="${opaque}"`)
  if (challenge.algorithm) parts.push(`algorithm=${challenge.algorithm}`)
  return `Digest ${parts.join(", ")}`
}

async function prusaApiGet(base: string, path: string, secret: string, ms: number): Promise<any | null> {
  const url = `${base}${path}`
  const headers: Record<string, string> = { Accept: "application/json" }
  if (secret) headers["X-Api-Key"] = secret

  let res: Response
  try {
    res = await fetchWithTimeout(url, { method: "GET", headers }, ms)
  } catch {
    return null
  }

  if (res.status === 401 && secret) {
    const www = res.headers.get("www-authenticate") ?? ""
    if (/digest/i.test(www)) {
      const challenge = parseDigestChallenge(www)
      const auth = buildDigestAuth("GET", path, challenge, DIGEST_USER, secret)
      try {
        res = await fetchWithTimeout(
          url,
          { method: "GET", headers: { Accept: "application/json", Authorization: auth } },
          ms,
        )
      } catch {
        return null
      }
    }
  }

  if (!res.ok) return null
  try {
    return await res.json()
  } catch {
    return null
  }
}

function prusaHeaterName(i: number): string {
  return i === 0 ? "extruder" : `extruder${i}`
}

function normalizePrusaState(raw: string | undefined): string {
  const s = (raw ?? "").toLowerCase()
  if (!s) return "unknown"
  if (s.includes("print")) return "printing"
  if (s.includes("pause")) return "paused"
  if (s.includes("finish") || s.includes("complete")) return "complete"
  if (s.includes("cancel") || s.includes("abort")) return "cancelled"
  if (s.includes("error") || s.includes("attention")) return "error"
  if (s.includes("operational") || s.includes("idle") || s.includes("ready") || s.includes("stopped")) return "standby"
  return s
}

export async function probePrusaLink(input: PrusaLinkProbeInput): Promise<Probe<MoonrakerBody>> {
  const { ip, port } = input
  if (!ip || !ip.trim()) {
    return { status: 400, body: { ok: false, error: "Missing printer IP" } }
  }
  const secret = (input.apiKey ?? "").trim()
  const tools = Math.max(1, input.tools ?? 1)
  const base = prusaBase(ip, port)
  const TIMEOUT = 8000

  const temps: Record<string, { actual: number; target: number }> = {}
  let printState = "unknown"
  let gotTemps = false

  const printer = await prusaApiGet(base, "/api/printer", secret, TIMEOUT)
  if (printer && typeof printer === "object") {
    const t = printer.temperature ?? {}
    for (let i = 0; i < tools; i++) {
      const tool = t[`tool${i}`]
      if (tool) temps[prusaHeaterName(i)] = { actual: Number(tool.actual) || 0, target: Number(tool.target) || 0 }
    }
    if (Object.keys(temps).length > 0) gotTemps = true
    printState = normalizePrusaState(printer.state?.text)
  }

  if (!gotTemps) {
    const status = await prusaApiGet(base, "/api/v1/status", secret, TIMEOUT)
    const p = status?.printer
    if (p && typeof p === "object") {
      temps[prusaHeaterName(0)] = { actual: Number(p.temp_nozzle) || 0, target: Number(p.target_nozzle) || 0 }
      gotTemps = true
      if (printState === "unknown") printState = normalizePrusaState(p.state)
    }
  }

  if (!gotTemps) {
    return {
      status: 502,
      body: {
        ok: false,
        error: "Could not reach PrusaLink (check the IP, password, and that PrusaLink is enabled)",
      },
    }
  }

  let filamentUsedMm: number | undefined
  const job = await prusaApiGet(base, "/api/job", secret, TIMEOUT)
  if (job && typeof job === "object") {
    const completionRaw = Number(job.progress?.completion)
    if (Number.isFinite(completionRaw)) {
      const frac = completionRaw > 1 ? completionRaw / 100 : completionRaw
      const filament = job.job?.filament
      let totalLen = 0
      if (filament && typeof filament === "object") {
        if (typeof filament.length === "number") {
          totalLen = filament.length
        } else {
          for (const v of Object.values<any>(filament)) {
            if (v && typeof v.length === "number") totalLen += v.length
          }
        }
      }
      if (totalLen > 0) filamentUsedMm = totalLen * Math.min(1, Math.max(0, frac))
    }
    if (printState === "unknown") printState = normalizePrusaState(typeof job.state === "string" ? job.state : undefined)
  }

  return { status: 200, body: { ok: true, connected: true, temps, printState, filamentUsedMm, activeTool: 0 } }
}

export interface PrusaLoadedTool {
  index: number
  material?: string
  color?: string
}

export interface PrusaLoadedBody {
  ok: boolean
  error?: string
  tools?: PrusaLoadedTool[]
}

/**
 * Best-effort read of the filament each tool reports as loaded. PrusaLink has
 * no documented per-tool filament endpoint and the shape varies by firmware
 * (MK4, XL, INDX), so we walk the status/info/printer responses and pick up
 * any object carrying a `material`/`filament` string, keyed by the nearest
 * `toolN` / `extruderN` / numeric slot key.
 */
export async function readPrusaLoaded(input: PrusaLinkProbeInput): Promise<Probe<PrusaLoadedBody>> {
  const { ip, port } = input
  if (!ip || !ip.trim()) return { status: 400, body: { ok: false, error: "Missing printer IP" } }
  const secret = (input.apiKey ?? "").trim()
  const base = prusaBase(ip, port)
  const TIMEOUT = 8000

  const responses = await Promise.all(
    ["/api/v1/status", "/api/v1/info", "/api/printer"].map((p) => prusaApiGet(base, p, secret, TIMEOUT)),
  )
  if (responses.every((r) => r == null)) {
    return {
      status: 502,
      body: { ok: false, error: "Could not reach PrusaLink (check the IP, password, and that PrusaLink is enabled)" },
    }
  }

  type Hit = { raw: number; zeroBased: boolean; material?: string; color?: string }
  const hits: Hit[] = []
  const pickStr = (o: any, keys: string[]) => {
    for (const k of keys) if (typeof o?.[k] === "string" && o[k].trim() && o[k] !== "---") return o[k].trim()
    return undefined
  }
  const walk = (node: any, idx: { raw: number; zeroBased: boolean } | null, depth: number) => {
    if (!node || typeof node !== "object" || depth > 6) return
    const material = pickStr(node, ["material", "filament", "filament_type"])
    if (material) {
      const color = pickStr(node, ["color", "colour", "filament_color"])
      hits.push({ raw: idx?.raw ?? 0, zeroBased: idx?.zeroBased ?? true, material, color })
    }
    for (const [k, v] of Object.entries<any>(node)) {
      if (!v || typeof v !== "object") continue
      const tool = /^(?:tool|extruder|t)(\d+)$/i.exec(k)
      if (tool) walk(v, { raw: Number(tool[1]), zeroBased: true }, depth + 1)
      else if (/^\d+$/.test(k)) walk(v, { raw: Number(k), zeroBased: !Array.isArray(node) ? false : true }, depth + 1)
      else walk(v, idx, depth + 1)
    }
  }
  for (const r of responses) walk(r, null, 0)

  // Numeric object keys ("1", "2", …) are treated as 1-based slot numbers
  // unless one of them is 0.
  const anyZero = hits.some((h) => !h.zeroBased && h.raw === 0)
  const byIndex = new Map<number, PrusaLoadedTool>()
  for (const h of hits) {
    const index = h.zeroBased || anyZero ? h.raw : h.raw - 1
    if (index < 0 || byIndex.has(index)) continue
    byIndex.set(index, { index, material: h.material, color: h.color })
  }
  const tools = [...byIndex.values()].sort((a, b) => a.index - b.index)
  return { status: 200, body: { ok: true, tools } }
}

// ---------------------------------------------------------------------------
// Bambu Lab (MQTT: LAN or cloud)
// ---------------------------------------------------------------------------

export interface BambuTray {
  amsIndex: number
  trayIndex: number
  globalIndex: number
  present: boolean
  material?: string
  color?: string
  colorName?: string
  brand?: string
  remainPct?: number
  capacityG?: number
  rfid?: string
  /** fed from an external spool (H3C / P3C) rather than the AMS tray */
  external?: boolean
  /** with `external`: the AMS tray of this tool has no spool in it */
  amsEmpty?: boolean
  /** H3C / P3C: 0-based tool this tray feeds (an AMS HT bound to T1 = 0) */
  tool?: number
}

export interface BambuBody {
  ok: boolean
  connected?: boolean
  simulated?: boolean
  trays?: BambuTray[]
  activeTray?: number | null
  printState?: string
  /** H3C / P3C: loaded external spools whose tool couldn't be determined */
  externals?: BambuTray[]
  /** H3C / P3C: raw external-spool data, shown in the Sync report for support */
  extDiag?: string
  /** AMS units the printer reports that aren't configured in the app yet */
  newUnits?: DetectedAmsUnit[]
  error?: string
}

export interface BambuProbeInput {
  ip?: string
  serial?: string
  accessCode?: string
  mode?: "lan" | "cloud"
  amsUnits?: number
  slotsPerAms?: number
  /** Slot count of each configured AMS unit, in order (mixed 4 / 9 trays). */
  unitSlots?: number[]
  /** Per configured unit: the external holder side it is (dual-nozzle printers), or null for an AMS. */
  unitExternal?: (ExternalSide | null)[]
  /** H3C / P3C: each AMS slot is a tool, so read external spools into their tool's slot. */
  toolFed?: boolean
  /** Ask the printer for a full report now, and fail rather than answer with anything older or simulated. */
  fresh?: boolean
  region?: "global" | "china"
  token?: string
  uid?: string
}

function rgbaToHex(s: unknown): string | undefined {
  if (typeof s !== "string" || s.length < 6) return undefined
  return `#${s.slice(0, 6).toUpperCase()}`
}

/** Slot count for each configured unit, falling back to the uniform value. */
function unitSizes(unitSlots: number[] | undefined, slotsPerAms: number, count: number): number[] {
  return Array.from({ length: count }, (_, i) => Math.max(1, Math.floor(unitSlots?.[i] ?? slotsPerAms) || 1))
}

/** The printer numbers AMS HT units from this id up (128, 129, …). */
const AMS_HT_FIRST_ID = 128

type ReportedUnit = { unit: any; amsIndex: number }

/** An AMS unit the printer reports that no configured unit matched. */
export interface DetectedAmsUnit {
  /** The printer's own id for the unit (0–3 AMS, 32 H3C AMS 3, 128+ AMS HT). */
  amsId: number
  /** Trays the unit reports, i.e. its slot count (4 AMS 2 Pro, 1 AMS HT, …). */
  slots: number
}

function trayCount(r: ReportedUnit): number {
  return Array.isArray(r.unit?.tray) ? r.unit.tray.length : 0
}

/**
 * Pair the configured units with the reported ones. A configured unit takes a
 * reported unit with the same tray count first (in id order), so a 9-tray AMS 3
 * (id 32) is never mixed up with a 4-tray AMS on T1 (id 0) or an AMS HT (id
 * 128). Configured units still without a partner then take what is left in id
 * order, as before. Reported units nobody took are returned as `extra`.
 */
function matchUnits(reported: ReportedUnit[], sizes: number[]) {
  const free = [...reported]
  const units: (ReportedUnit | undefined)[] = sizes.map(() => undefined)
  sizes.forEach((size, i) => {
    const at = free.findIndex((r) => trayCount(r) === size)
    if (at >= 0) units[i] = free.splice(at, 1)[0]
  })
  for (let i = 0; i < units.length; i++) if (!units[i] && free.length > 0) units[i] = free.shift()
  return { units, extra: free }
}

type ExternalSide = "left" | "right"

/**
 * External spool holder ids on dual-nozzle printers, following Bambu Studio's
 * convention: 255 = the main (right) nozzle's holder, 254 = the deputy (left)
 * nozzle's holder.
 */
const EXTERNAL_HOLDER_ID: Record<ExternalSide, number> = { right: 255, left: 254 }

/** All external spool entries the printer sends (`vir_slot` list and/or `vt_tray`), by id. */
function externalEntries(print: any): Map<number, any> {
  const raw: any[] = [
    ...(Array.isArray(print?.vir_slot) ? print.vir_slot : []),
    ...(print?.vt_tray && typeof print.vt_tray === "object" ? [print.vt_tray] : []),
  ]
  const byId = new Map<number, any>()
  for (const e of raw) {
    const id = Number.parseInt(String(e?.id), 10)
    if (Number.isFinite(id) && !byId.has(id)) byId.set(id, e)
  }
  return byId
}

function parseReport(report: any, slotsPerAms: number, unitSlots?: number[], unitExternal?: (ExternalSide | null)[]) {
  const print = report?.print ?? {}
  const amsRoot = print.ams ?? {}
  // Units can differ in size (4-tray AMS vs 9-tray AMS 3), so each unit's first
  // slot is the running sum of the configured sizes before it.
  const reported: ReportedUnit[] = (Array.isArray(amsRoot.ams) ? amsRoot.ams : [])
    .map((unit: any, u: number) => {
      const id = Number.parseInt(String(unit?.id), 10)
      return { unit, amsIndex: Number.isFinite(id) ? id : u }
    })
    .sort((a: ReportedUnit, b: ReportedUnit) => a.amsIndex - b.amsIndex)
  // Without a configured layout (older callers) keep the plain id order.
  const configured = Array.isArray(unitSlots) && unitSlots.length > 0
  const configuredSizes = configured ? unitSizes(unitSlots, slotsPerAms, unitSlots.length) : []
  const externalOf = (i: number): ExternalSide | null => unitExternal?.[i] ?? null
  // External holders aren't AMS units: only the AMS entries take part in matching.
  const amsIdx = configuredSizes.map((_, i) => i).filter((i) => !externalOf(i))
  const matched = configured
    ? matchUnits(reported, amsIdx.map((i) => configuredSizes[i]))
    : { units: reported as (ReportedUnit | undefined)[], extra: [] as ReportedUnit[] }
  const units: (ReportedUnit | undefined)[] = configured ? configuredSizes.map(() => undefined) : matched.units
  if (configured) amsIdx.forEach((i, k) => (units[i] = matched.units[k]))
  const externals = externalEntries(print)
  const newUnits: DetectedAmsUnit[] = matched.extra
    .filter((r) => trayCount(r) > 0)
    .map((r) => ({ amsId: r.amsIndex, slots: trayCount(r) }))
  const sizes = unitSizes(unitSlots, slotsPerAms, units.length)
  const trays: BambuTray[] = []
  // Bambu reports the active tray as amsId * 4 + trayId; translate it to our
  // flattened index while walking the units.
  const trayNow = Number.parseInt(String(amsRoot.tray_now ?? "255"), 10)
  let activeTray: number | null = null
  let offset = 0
  for (let u = 0; u < units.length; u++) {
    const size = sizes[u]
    const entry = units[u]
    const side = externalOf(u)
    if (side) {
      // Dual-nozzle external holder: one slot, read from the printer's external spool list.
      const id = EXTERNAL_HOLDER_ID[side]
      const e = externals.get(id)
      if (e) {
        const tray = externalTray(e, offset, id, 0)
        // A configured holder is a slot of its own, synced like an AMS tray
        // (not an H3C-style external that only stands in for an AMS slot).
        tray.external = false
        tray.present = !!e.tray_type
        if (!tray.present) tray.material = undefined
        // No active-tray marking here: tray_now 255 also means "nothing loaded".
        trays.push(tray)
      }
      offset += size
      continue
    }
    // A configured unit the printer did not report still owns its slots.
    if (!entry) {
      offset += size
      continue
    }
    const { unit, amsIndex } = entry
    const trayList: any[] = Array.isArray(unit?.tray) ? unit.tray : []
    for (const t of trayList) {
      const trayIndex = Number.parseInt(String(t?.id ?? "0"), 10) || 0
      // A tray beyond the configured size would overlap the next unit's slots.
      if (trayIndex >= size) continue
      const present = !!t?.tray_type
      const globalIndex = offset + trayIndex
      // An AMS HT's single tray is reported by the unit's own id (e.g. 128).
      const trayNowId = amsIndex >= AMS_HT_FIRST_ID ? amsIndex : amsIndex * 4 + trayIndex
      if (Number.isFinite(trayNow) && trayNow < 250 && trayNowId === trayNow) activeTray = globalIndex
      trays.push({
        amsIndex,
        trayIndex,
        globalIndex,
        present,
        material: typeof t?.tray_type === "string" && t.tray_type ? t.tray_type : undefined,
        color: rgbaToHex(t?.tray_color),
        brand: typeof t?.tray_sub_brands === "string" && t.tray_sub_brands ? t.tray_sub_brands : "Bambu",
        remainPct: typeof t?.remain === "number" ? t.remain : undefined,
        capacityG: t?.tray_weight ? Number.parseInt(String(t.tray_weight), 10) || undefined : undefined,
        rfid: typeof t?.tray_uuid === "string" && /[1-9a-f]/i.test(t.tray_uuid) ? t.tray_uuid : undefined,
      })
    }
    offset += size
  }
  const printState = typeof print.gcode_state === "string" ? print.gcode_state : undefined
  return { trays, activeTray, printState, ...(newUnits.length > 0 ? { newUnits } : {}) }
}

const SIM_COLORS = [
  { hex: "#1C1C1E", name: "Black", material: "PLA" },
  { hex: "#E02424", name: "Red", material: "PLA" },
  { hex: "#2563EB", name: "Blue", material: "PETG" },
  { hex: "#22C55E", name: "Green", material: "PLA" },
]

function simulate(serial: string, amsUnits: number, slotsPerAms: number, unitSlots?: number[]) {
  const trays: BambuTray[] = []
  const sizes = unitSizes(unitSlots, slotsPerAms, Math.max(1, unitSlots?.length || amsUnits))
  const minutes = Date.now() / 60000
  let offset = 0
  for (let u = 0; u < sizes.length; u++) {
    const per = sizes[u]
    for (let s = 0; s < per; s++) {
      const globalIndex = offset + s
      const preset = SIM_COLORS[globalIndex % SIM_COLORS.length]
      const isActive = globalIndex === 0
      const base = 100 - ((globalIndex * 17) % 40)
      const remainPct = isActive ? Math.max(2, Math.round(base - (minutes % 90))) : base
      trays.push({
        amsIndex: u,
        trayIndex: s,
        globalIndex,
        present: true,
        material: preset.material,
        color: preset.hex,
        colorName: preset.name,
        brand: "Bambu",
        remainPct,
        capacityG: 1000,
        rfid: `SIM-${serial || "BBL"}-${globalIndex}`,
      })
    }
  }
  return { trays, activeTray: 0, printState: "RUNNING" }
}

async function readOverMqtt(
  target: MqttTarget,
  serial: string,
  slotsPerAms: number,
  unitSlots: number[] | undefined,
  unitExternal: (ExternalSide | null)[] | undefined,
  ms: number,
  toolFed: boolean,
  fresh: boolean,
) {
  const print = await readBambuPrint(target, serial, ms, fresh)
  return interpretBambuPrint(print, serial, slotsPerAms, unitSlots, toolFed, unitExternal)
}

/** Turn one Bambu `print` report into trays, active tray and external spools. */
export function interpretBambuPrint(
  print: any,
  serial: string,
  slotsPerAms: number,
  unitSlots: number[] | undefined,
  toolFed: boolean,
  unitExternal?: (ExternalSide | null)[],
) {
  const parsed = parseReport({ print }, slotsPerAms, unitSlots, unitExternal)
  if (!toolFed) return parsed
  const tools = readTools(print)
  const layout = builtInLayout(unitSlots, slotsPerAms)
  const ext = applyExternalSpools(print, parsed.trays, tools, layout, serial)
  applyToolBindings(parsed.trays, tools, layout)
  // On the H3C / P3C `tray_now` is ambiguous (the built-in AMS has id 32, so its
  // first tray reads as 128, the same as an AMS HT). The extruder's own `snow`
  // says exactly which tray is feeding the print right now.
  const activeTray = activeTrayFromExtruder(print, parsed.trays, tools)
  return { ...parsed, activeTray, externals: ext.unmapped, extDiag: ext.diag }
}

/** One tool (hotend) of a multi-tool Bambu printer, as the printer reports it. */
interface BambuTool {
  /** 0-based tool number (T1 = 0). */
  index: number
  /** What is loaded into this tool: high byte = AMS id (or external slot id), low byte = tray. */
  snow: number
  /** AMS units bound to this tool (e.g. an AMS HT feeding T1). */
  bindAms: number[]
}

/** 0xFFFF / 0xFF.. in `snow` means "nothing loaded". */
const SNOW_EMPTY = 0xffff

/**
 * The tool list of an H3C / P3C. The per-tool data lives in
 * `device.nozzle.info` (one entry per tool, numbered by `addr_id`);
 * `device.extruder.info` only describes the print head itself. Older
 * multi-extruder printers have no nozzle list, so fall back to the extruders.
 */
function readTools(print: any): BambuTool[] {
  const nozzles: any[] = Array.isArray(print?.device?.nozzle?.info) ? print.device.nozzle.info : []
  const source: any[] = nozzles.length > 0 ? nozzles : Array.isArray(print?.device?.extruder?.info) ? print.device.extruder.info : []
  const tools: BambuTool[] = []
  source.forEach((t, i) => {
    const index = Number.parseInt(String(nozzles.length > 0 ? (t?.addr_id ?? i) : (t?.id ?? i)), 10)
    const snow = Number.parseInt(String(t?.snow ?? SNOW_EMPTY), 10)
    if (!Number.isFinite(index) || index < 0) return
    const bindAms = (Array.isArray(t?.bind_ams) ? t.bind_ams : [])
      .map((id: unknown) => Number.parseInt(String(id), 10))
      .filter((id: number) => Number.isFinite(id))
    tools.push({ index, snow: Number.isFinite(snow) ? snow : SNOW_EMPTY, bindAms })
  })
  return tools.sort((a, b) => a.index - b.index)
}

/** Where the built-in AMS (one tray per tool) sits among the configured slots. */
interface BuiltInLayout {
  /** Global slot index of the built-in AMS's first tray (= T1). */
  offset: number
  /** Its tray count, which is also the number of tools (9 on the H3C, 7 on the P3C). */
  size: number
}

/** The built-in AMS is the configured unit with 9 (H3C) or 7 (P3C) trays. */
function builtInLayout(unitSlots: number[] | undefined, slotsPerAms: number): BuiltInLayout | null {
  const sizes = unitSizes(unitSlots, slotsPerAms, Math.max(1, unitSlots?.length ?? 1))
  let offset = 0
  for (const size of sizes) {
    if (size === 9 || size === 7) return { offset, size }
    offset += size
  }
  return null
}

/**
 * Tag every tray with the tool it feeds. A tray of the built-in AMS feeds the
 * tool with its own number; an extra unit (AMS HT, or an AMS on T1) feeds the
 * tool the printer binds it to in `bind_ams`.
 */
function applyToolBindings(trays: BambuTray[], tools: BambuTool[], layout: BuiltInLayout | null) {
  const boundTool = new Map<number, number>()
  for (const t of tools) for (const id of t.bindAms) if (!boundTool.has(id)) boundTool.set(id, t.index)
  for (const tray of trays) {
    if (tray.external) continue
    const bound = boundTool.get(tray.amsIndex)
    if (bound !== undefined) tray.tool = bound
    else if (layout && tray.globalIndex >= layout.offset && tray.globalIndex < layout.offset + layout.size) {
      tray.tool = tray.globalIndex - layout.offset
    }
  }
}

/** The tray feeding the print right now, from the print head's `snow`. */
function activeTrayFromExtruder(print: any, trays: BambuTray[], tools: BambuTool[]): number | null {
  const head: any[] = Array.isArray(print?.device?.extruder?.info) ? print.device.extruder.info : []
  const snow = Number.parseInt(String(head[0]?.snow ?? SNOW_EMPTY), 10)
  if (!Number.isFinite(snow) || snow === SNOW_EMPTY) return null
  const amsId = snow >> 8
  const trayId = snow & 0xff
  const fromAms = trays.find((t) => !t.external && t.amsIndex === amsId && t.trayIndex === trayId)
  if (fromAms) return fromAms.globalIndex
  // An external spool: find the tool loaded with it; its slot shows that spool.
  const tool = tools.find((t) => t.snow === snow)
  const slot = tool ? trays.find((t) => t.external && t.tool === tool.index) : undefined
  return slot ? slot.globalIndex : null
}

function externalTray(e: any, globalIndex: number, amsIndex: number, trayIndex: number): BambuTray {
  const rfid = typeof e.tray_uuid === "string" && /[1-9a-f]/i.test(e.tray_uuid) ? e.tray_uuid : undefined
  return {
    amsIndex,
    trayIndex,
    globalIndex,
    present: true,
    material: String(e.tray_type),
    color: rgbaToHex(e.tray_color),
    brand: typeof e.tray_sub_brands === "string" && e.tray_sub_brands ? e.tray_sub_brands : undefined,
    // Without a Bambu tag the remain value is meaningless (often 0) — never
    // let it zero out a spool's weight.
    remainPct: rfid && typeof e.remain === "number" && e.remain >= 0 ? e.remain : undefined,
    capacityG: rfid && e.tray_weight ? Number.parseInt(String(e.tray_weight), 10) || undefined : undefined,
    rfid,
    external: true,
  }
}

/**
 * External spools are not part of the AMS report: older printers send one
 * `vt_tray`, multi-tool printers a `vir_slot` list. Which tool each one feeds is
 * read from each tool's `snow` (high byte = AMS id, low byte = tray), where an
 * AMS id of 254/255 or the external's own id means "external". Tool N on the
 * H3C / P3C is tray N of the built-in AMS, so the external spool replaces that
 * slot's tray.
 */
function applyExternalSpools(
  print: any,
  trays: BambuTray[],
  toolList: BambuTool[],
  layout: BuiltInLayout | null,
  serial: string,
): { unmapped: BambuTray[]; diag: string } {
  const raw: any[] = [
    ...(Array.isArray(print?.vir_slot) ? print.vir_slot : []),
    ...(print?.vt_tray && typeof print.vt_tray === "object" ? [print.vt_tray] : []),
  ]
  const externals = new Map<number, any>()
  for (const e of raw) {
    const id = Number.parseInt(String(e?.id), 10)
    if (Number.isFinite(id) && !externals.has(id)) externals.set(id, e)
  }
  if (externals.size === 0) {
    // Nothing where external spools usually are: list what the printer does send.
    const extruder = print?.device?.extruder?.info
    return {
      unmapped: [],
      diag: JSON.stringify({ externals: "none found", keys: Object.keys(print ?? {}), extruder: extruder ?? null }),
    }
  }

  const toolOf = new Map<number, any>()
  // Only trust the tool list when it has one entry per tool of the built-in
  // AMS. A shorter list (the print head alone in `extruder.info`) once put the
  // external spool on tool 1 — then leave it unmapped so the slot keeps its spool.
  const perTool = !!layout && toolList.length >= layout.size
  if (perTool) for (const t of toolList) {
    if (t.snow === SNOW_EMPTY) continue
    const amsId = t.snow >> 8
    const trayId = t.snow & 0xff
    const ext =
      externals.get(amsId) ?? (amsId >= 254 ? (externals.get(trayId) ?? (externals.size === 1 ? [...externals.values()][0] : undefined)) : undefined)
    if (ext && (amsId >= 254 || externals.has(amsId))) toolOf.set(t.index, ext)
  }
  const diag = logExternalsOnce(serial, raw, toolList, toolOf)

  const used = new Set<any>()
  for (const [tool, e] of toolOf) {
    if (!layout || tool < 0 || tool >= layout.size || !e?.tray_type) continue
    const globalIndex = layout.offset + tool
    const at = trays.findIndex((t) => t.globalIndex === globalIndex)
    // Keep the AMS's own unit id (the H3C reports 32) so labels stay consistent.
    const amsIndex = at >= 0 ? trays[at].amsIndex : (trays.find((t) => t.globalIndex >= layout.offset)?.amsIndex ?? 0)
    const tray = externalTray(e, globalIndex, amsIndex, tool)
    tray.tool = tool
    // The printer keeps an external holder's filament setting when nothing hangs
    // there, and points the tool at it once the AMS tray is emptied. Say that the
    // tray is empty, so Sync doesn't take that setting for the spool.
    if (at >= 0 && !trays[at].present) tray.amsEmpty = true
    used.add(e)
    if (at >= 0) trays[at] = tray
    else trays.push(tray)
  }
  trays.sort((a, b) => a.globalIndex - b.globalIndex)
  // Loaded externals whose tool couldn't be worked out: the client keeps a
  // matching spool on an "empty" slot instead of sending it to the hand.
  const unmapped = [...externals.values()]
    .filter((e) => e?.tray_type && !used.has(e))
    .map((e) => externalTray(e, -1, -1, -1))
  return { unmapped, diag }
}

const lastExternalLog = new Map<string, string>()
function logExternalsOnce(serial: string, raw: any[], tools: any[], toolOf: Map<number, any>): string {
  // Every field except bulky/irrelevant ones, so the real H3C/P3C layout can be read.
  const slim = (o: any) =>
    o && typeof o === "object"
      ? Object.fromEntries(Object.entries(o).filter(([k]) => !["cols", "xcam_info", "tray_id_name", "k", "n"].includes(k)))
      : o
  const summary = JSON.stringify({
    externals: raw.map(slim),
    tools: tools.map(slim),
    mapped: [...toolOf.entries()].map(([tool, e]) => ({ slot: tool + 1, external: e?.id })),
  })
  if (lastExternalLog.get(serial) !== summary) {
    lastExternalLog.set(serial, summary)
    console.log(`[bambu] ${serial} external spools: ${summary}`)
  }
  return summary
}

export async function probeBambu(input: BambuProbeInput): Promise<Probe<BambuBody>> {
  const serial = input.serial?.trim() ?? ""
  const amsUnits = Math.max(1, input.amsUnits ?? 1)
  const slotsPerAms = Math.max(1, input.slotsPerAms ?? 4)
  const unitSlots = Array.isArray(input.unitSlots)
    ? input.unitSlots.slice(0, 16).map((n) => Math.max(1, Math.min(9, Math.floor(Number(n)) || 1)))
    : undefined
  const unitExternal = Array.isArray(input.unitExternal)
    ? input.unitExternal.slice(0, 16).map((s) => (s === "left" || s === "right" ? s : null))
    : undefined
  const mode = input.mode === "cloud" ? "cloud" : "lan"

  let target: MqttTarget | null = null
  if (mode === "cloud") {
    const token = input.token?.trim() ?? ""
    const uid = input.uid?.trim() ?? ""
    const region = input.region === "china" ? "china" : "global"
    if (!serial) return { status: 400, body: { ok: false, error: "Missing serial" } }
    if (token && uid) target = { transport: "cloud", region, uid, token }
  } else {
    const accessCode = input.accessCode?.trim() ?? ""
    const ip = input.ip?.trim() ?? ""
    if (!serial || !accessCode) {
      return { status: 400, body: { ok: false, error: "Missing serial or access code" } }
    }
    if (ip) target = { transport: "lan", ip, accessCode }
  }

  if (target) {
    try {
      const timeout = input.fresh ? 15000 : target.transport === "cloud" ? 9000 : 5000
      const parsed = await readOverMqtt(target, serial, slotsPerAms, unitSlots, unitExternal, timeout, input.toolFed === true, input.fresh === true)
      return { status: 200, body: { ok: true, connected: true, simulated: false, ...parsed } }
    } catch {
      if (input.fresh) {
        return {
          status: 504,
          body: { ok: false, error: "The printer didn't send its AMS status, so nothing was changed. Try Sync again." },
        }
      }
      // Fall through to the simulation so the UI still has data in preview.
    }
  }

  const sim = simulate(serial, amsUnits, slotsPerAms, unitSlots)
  return { status: 200, body: { ok: true, connected: true, simulated: true, ...sim } }
}
