/**
 * Pure helpers for the Orca Slicer link addon: resolving which PAX printer an
 * Orca printer preset belongs to, describing what is loaded, and ranking
 * inventory spools against the material + color set per slot in Orca.
 */

import type { OrcaAddon, PersistedState, Printer, Spool } from "./types"
import { apiSpoolList } from "./printer-api"
import { printerSlotLabel } from "./selectors"

export interface OrcaSpool {
  spoolId: string
  material: string
  brand: string
  color: string
  colorName: string
  gramsRemaining: number
  capacity: number | null
}

export interface OrcaPrinterSummary {
  id: string
  name: string
  orcaName: string
  slots: number
}

function toOrcaSpool(spool: Spool): OrcaSpool {
  return {
    spoolId: spool.id,
    material: String(spool.material),
    brand: spool.brand,
    color: spool.color,
    colorName: spool.colorName,
    gramsRemaining: Math.max(0, Math.round(spool.grams)),
    capacity: typeof spool.capacity === "number" ? spool.capacity : null,
  }
}

export function printerSummaries(data: PersistedState, addon: OrcaAddon): OrcaPrinterSummary[] {
  return (data.printers ?? []).map((p) => ({
    id: p.id,
    name: p.name,
    orcaName: addon.printerNames?.[p.id]?.trim() || p.name,
    slots: Math.max(p.loaded.length, 1),
  }))
}

const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, " ")

/**
 * Find the PAX printer for an Orca printer preset name. An explicit mapping
 * wins, then an exact name, then a name contained in the other. With a single
 * printer there is nothing to choose, so it is always that one.
 */
export function resolvePrinter(data: PersistedState, addon: OrcaAddon, orcaName: string | null): Printer | null {
  const printers = data.printers ?? []
  if (printers.length === 0) return null
  const wanted = norm(orcaName ?? "")
  if (wanted) {
    const byId = printers.find((p) => p.id === orcaName)
    if (byId) return byId
    const mapped = printers.find((p) => norm(addon.printerNames?.[p.id] ?? "") === wanted)
    if (mapped) return mapped
    const exact = printers.find((p) => norm(p.name) === wanted)
    if (exact) return exact
    const partial = printers.find((p) => {
      const n = norm(p.name)
      return n.length > 2 && (wanted.includes(n) || n.includes(wanted))
    })
    if (partial) return partial
  }
  return printers.length === 1 ? printers[0] : null
}

export interface LoadedSlot {
  index: number
  label: string
  spool: OrcaSpool | null
}

export function loadedSlots(data: PersistedState, printer: Printer): LoadedSlot[] {
  const count = Math.max(printer.loaded.length, 1)
  return Array.from({ length: count }, (_, i) => {
    const id = printer.loaded[i]
    const spool = id ? data.spools?.[id] : undefined
    return { index: i, label: printerSlotLabel(printer, i), spool: spool ? toOrcaSpool(spool) : null }
  })
}

export interface InventorySpool extends OrcaSpool {
  /** storage: on a shelf (can be picked) · loaded: on a printer · dryer · hand */
  where: "storage" | "loaded" | "dryer" | "hand"
  location: string
}

/**
 * Every filament spool the user has, for the plugin's "All filament" list: in
 * storage, loaded on a printer, in a dryer, or in hand. Leftover records with
 * no place at all are skipped, by the same rule as the app's in-hand list
 * (getSpoolsInHand), since PAX doesn't show those anywhere either.
 */
export function inventoryList(data: PersistedState): InventorySpool[] {
  const spools = data.spools ?? {}
  const out: InventorySpool[] = []
  const seen = new Set<string>()
  for (const s of apiSpoolList({ nodes: data.nodes ?? [], spools })) {
    if (seen.has(s.spoolId)) continue
    seen.add(s.spoolId)
    out.push({
      spoolId: s.spoolId,
      material: String(s.material),
      brand: s.brand,
      color: s.color,
      colorName: s.colorName,
      gramsRemaining: s.gramsRemaining,
      capacity: s.capacity,
      where: "storage",
      location: s.location,
    })
  }
  for (const printer of data.printers ?? []) {
    for (const slot of loadedSlots(data, printer)) {
      if (!slot.spool || seen.has(slot.spool.spoolId)) continue
      seen.add(slot.spool.spoolId)
      out.push({ ...slot.spool, where: "loaded", location: `Loaded · ${printer.name} ${slot.label}` })
    }
  }
  const dryers = data.settings?.dryers ?? []
  for (const dryer of dryers) {
    for (const id of dryer.chambers.flatMap((c) => c.spoolIds)) {
      const spool = spools[id]
      if (!spool || seen.has(id)) continue
      seen.add(id)
      out.push({ ...toOrcaSpool(spool), where: "dryer", location: `In dryer · ${dryer.name}` })
    }
  }
  const awaitingDryer = new Set(dryers.flatMap((d) => d.awaitingLoad ?? []))
  for (const spool of Object.values(spools)) {
    if (!spool || spool.empty || seen.has(spool.id)) continue
    if (!spool.inHandSince && !awaitingDryer.has(spool.id)) continue
    seen.add(spool.id)
    out.push({ ...toOrcaSpool(spool), where: "hand", location: "In your hand" })
  }
  return out
}

// ---------- Color science ----------

function hexToRgb(hex: string): [number, number, number] | null {
  let h = hex.trim().replace(/^#/, "")
  if (h.length === 8) h = h.slice(0, 6) // Orca can store #RRGGBBAA
  if (h.length === 3) h = h.split("").map((c) => c + c).join("")
  if (!/^[0-9a-f]{6}$/i.test(h)) return null
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)]
}

function rgbToLab([r, g, b]: [number, number, number]): [number, number, number] {
  const lin = (c: number) => {
    const v = c / 255
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
  }
  const R = lin(r)
  const G = lin(g)
  const B = lin(b)
  const x = (R * 0.4124 + G * 0.3576 + B * 0.1805) / 0.95047
  const y = R * 0.2126 + G * 0.7152 + B * 0.0722
  const z = (R * 0.0193 + G * 0.1192 + B * 0.9505) / 1.08883
  const f = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116)
  const fx = f(x)
  const fy = f(y)
  const fz = f(z)
  return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)]
}

/** CIEDE2000 color difference: how different two colors look to the eye. */
function deltaE2000(a: [number, number, number], b: [number, number, number]): number {
  const [L1, a1, b1] = a
  const [L2, a2, b2] = b
  const rad = Math.PI / 180
  const C1 = Math.hypot(a1, b1)
  const C2 = Math.hypot(a2, b2)
  const Cbar = (C1 + C2) / 2
  const G = 0.5 * (1 - Math.sqrt(Cbar ** 7 / (Cbar ** 7 + 25 ** 7)))
  const a1p = (1 + G) * a1
  const a2p = (1 + G) * a2
  const C1p = Math.hypot(a1p, b1)
  const C2p = Math.hypot(a2p, b2)
  const hue = (bb: number, ap: number) => {
    if (bb === 0 && ap === 0) return 0
    const h = Math.atan2(bb, ap) / rad
    return h >= 0 ? h : h + 360
  }
  const h1p = hue(b1, a1p)
  const h2p = hue(b2, a2p)
  const dLp = L2 - L1
  const dCp = C2p - C1p
  let dhp = 0
  if (C1p * C2p !== 0) {
    dhp = h2p - h1p
    if (dhp > 180) dhp -= 360
    else if (dhp < -180) dhp += 360
  }
  const dHp = 2 * Math.sqrt(C1p * C2p) * Math.sin((dhp * rad) / 2)
  const Lbp = (L1 + L2) / 2
  const Cbp = (C1p + C2p) / 2
  let hbp = h1p + h2p
  if (C1p * C2p !== 0) {
    if (Math.abs(h1p - h2p) > 180) hbp += h1p + h2p < 360 ? 360 : -360
    hbp /= 2
  }
  const T =
    1 -
    0.17 * Math.cos((hbp - 30) * rad) +
    0.24 * Math.cos(2 * hbp * rad) +
    0.32 * Math.cos((3 * hbp + 6) * rad) -
    0.2 * Math.cos((4 * hbp - 63) * rad)
  const dTheta = 30 * Math.exp(-(((hbp - 275) / 25) ** 2))
  const Rc = 2 * Math.sqrt(Cbp ** 7 / (Cbp ** 7 + 25 ** 7))
  const Sl = 1 + (0.015 * (Lbp - 50) ** 2) / Math.sqrt(20 + (Lbp - 50) ** 2)
  const Sc = 1 + 0.045 * Cbp
  const Sh = 1 + 0.015 * Cbp * T
  const Rt = -Math.sin(2 * dTheta * rad) * Rc
  return Math.sqrt(
    (dLp / Sl) ** 2 + (dCp / Sc) ** 2 + (dHp / Sh) ** 2 + Rt * (dCp / Sc) * (dHp / Sh),
  )
}

/** 0–100, where 100 is identical. A ΔE of ~2 is barely visible, 40 is unrelated. */
function matchPercent(dE: number): number {
  return Math.max(0, Math.min(100, Math.round(100 - dE * 2.5)))
}

function closeness(dE: number): "very close" | "close" | "similar" | "different" {
  if (dE < 5) return "very close"
  if (dE < 12) return "close"
  if (dE < 25) return "similar"
  return "different"
}

// ---------- Material ----------

const materialKey = (m: string) => m.toUpperCase().replace(/[\s_-]+/g, "")
/** Leading letters only, so "PLA+", "PLA Silk" and "PLA-CF" share the PLA family. */
const materialFamily = (m: string) => (m.toUpperCase().match(/[A-Z]+/)?.[0] ?? "")

function materialFit(wanted: string, have: string): "exact" | "family" | "other" {
  if (!wanted.trim()) return "exact"
  if (materialKey(wanted) === materialKey(have)) return "exact"
  const fam = materialFamily(wanted)
  return fam && fam === materialFamily(have) ? "family" : "other"
}

// ---------- Matching ----------

export interface MatchRequestSlot {
  index: number
  material?: string
  color?: string
  /** Grams this slot needs for the print, when Orca has sliced it. */
  grams?: number
}

export interface MatchCandidate extends OrcaSpool {
  matchPct: number
  closeness: ReturnType<typeof closeness>
  materialMatch: "exact" | "family"
  /** "storage" = can be picked by the carousel; "loaded" = already on this printer. */
  where: "storage" | "loaded"
  location: string
  enough: boolean | null
}

export interface MatchResultSlot {
  index: number
  label: string
  wanted: { material: string; color: string; grams: number | null }
  candidates: MatchCandidate[]
  warning?: string
}

const MAX_CANDIDATES = 3

export function matchSlots(
  data: PersistedState,
  printer: Printer | null,
  slots: MatchRequestSlot[],
): MatchResultSlot[] {
  const pool: Omit<MatchCandidate, "matchPct" | "closeness" | "materialMatch" | "enough">[] = []
  for (const s of apiSpoolList({ nodes: data.nodes ?? [], spools: data.spools ?? {} })) {
    pool.push({
      spoolId: s.spoolId,
      material: s.material,
      brand: s.brand,
      color: s.color,
      colorName: s.colorName,
      gramsRemaining: s.gramsRemaining,
      capacity: s.capacity,
      where: "storage",
      location: s.location,
    })
  }
  if (printer) {
    for (const slot of loadedSlots(data, printer)) {
      if (slot.spool) pool.push({ ...slot.spool, where: "loaded", location: `Loaded · ${slot.label}` })
    }
  }

  return slots.map((req) => {
    const material = (req.material ?? "").trim()
    const color = (req.color ?? "").trim()
    const grams = typeof req.grams === "number" && req.grams > 0 ? Math.round(req.grams) : null
    const label = printer ? printerSlotLabel(printer, req.index) : `Slot ${req.index + 1}`
    const wantedRgb = hexToRgb(color)
    const wantedLab = wantedRgb ? rgbToLab(wantedRgb) : null

    const ranked = pool
      .map((c) => {
        const fit = materialFit(material, c.material)
        if (fit === "other") return null
        const rgb = hexToRgb(c.color)
        const dE = wantedLab && rgb ? deltaE2000(wantedLab, rgbToLab(rgb)) : 50
        return {
          ...c,
          dE,
          matchPct: matchPercent(dE),
          closeness: closeness(dE),
          materialMatch: fit,
          enough: grams === null ? null : c.gramsRemaining >= grams,
        }
      })
      .filter((c): c is NonNullable<typeof c> => c !== null)
      .sort((a, b) => {
        if (a.materialMatch !== b.materialMatch) return a.materialMatch === "exact" ? -1 : 1
        if (a.enough !== b.enough && a.enough !== null && b.enough !== null) return a.enough ? -1 : 1
        return a.dE - b.dE
      })

    // Two slots wanting near-identical colors would otherwise both get the same
    // spool as first choice; that is fine to show, the user decides.
    const candidates: MatchCandidate[] = ranked.slice(0, MAX_CANDIDATES).map(({ dE: _dE, ...c }) => c)

    let warning: string | undefined
    if (candidates.length === 0) {
      warning = material ? `No ${material} spools in your inventory.` : "No spools in your inventory."
    } else if (!wantedLab) {
      warning = "Orca didn't report a color for this slot, so spools are not ranked by color."
    } else if (candidates[0].closeness === "different") {
      warning = "Nothing close to this color. These are the nearest you have."
    } else if (grams !== null && candidates.every((c) => c.enough === false)) {
      warning = `None of these has the ${grams} g this print needs.`
    }

    return { index: req.index, label, wanted: { material, color, grams }, candidates, warning }
  })
}
