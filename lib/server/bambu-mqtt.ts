import "server-only"
import type { MqttClient } from "mqtt"

/**
 * One long-lived MQTT session per Bambu printer.
 *
 * Bambu printers push a full report once (on `pushall`) and afterwards only
 * small delta reports with whatever changed. Opening a fresh connection and
 * requesting `pushall` on every poll — as we used to, several times every few
 * seconds across the poller and every open browser — overloads the printer
 * (P1/A1 especially): reads time out, the caller falls back to simulated data,
 * and live filament weights never move until a manual Sync happens to succeed.
 *
 * Here we stay connected, merge every delta into a running copy of the
 * printer's `print` object, and answer reads instantly from that copy.
 */

export type MqttTarget =
  | { transport: "lan"; ip: string; accessCode: string }
  | { transport: "cloud"; region: "global" | "china"; uid: string; token: string }

interface Session {
  key: string
  serial: string
  client: MqttClient
  print: Record<string, any> | null
  lastMessageAt: number
  lastPushallAt: number
  /** A pushall was sent and its full report has not come yet. */
  awaitingFull: boolean
  /** Full AMS reports received so far, so a Sync can tell a new one from what was there. */
  fullReports: number
  lastUsedAt: number
  error: Error | null
  listeners: Set<() => void>
  timer: NodeJS.Timeout
}

/** Readings older than this are treated as stale and re-requested. */
const STALE_MS = 90_000
/** Refresh the full report periodically in case a delta was missed. */
const PUSHALL_EVERY_MS = 5 * 60_000
/** Never ask for a full report more often than this. */
const PUSHALL_MIN_GAP_MS = 15_000
/** Close sessions nobody has read for this long. */
const IDLE_CLOSE_MS = 3 * 60_000

const g = globalThis as unknown as { __paxBambuSessions?: Map<string, Session> }
const sessions = (g.__paxBambuSessions ??= new Map<string, Session>())

function cloudBroker(region: "global" | "china"): string {
  return region === "china" ? "cn.mqtt.bambulab.com" : "us.mqtt.bambulab.com"
}

function sessionKey(target: MqttTarget, serial: string): string {
  return target.transport === "lan"
    ? `lan|${target.ip}|${serial}|${target.accessCode}`
    : `cloud|${target.region}|${serial}|${target.uid}|${target.token}`
}

const isObject = (v: unknown): v is Record<string, any> => !!v && typeof v === "object" && !Array.isArray(v)

const FILAMENT_KEYS = ["tray_type", "tray_color", "tray_uuid", "tray_info_idx", "tray_weight", "remain"]

/**
 * A tray whose spool was removed is reported without its filament fields
 * (`{ id }`, or `{ id, state, ... }` on newer firmware), or with an empty
 * `tray_type`. Merging that would keep the old spool's type and the tray would
 * still read as loaded, so it replaces the tray instead.
 */
function isEmptiedTray(base: any, item: any) {
  if (!isObject(base) || !("tray_type" in base)) return false
  if (item.tray_type === "") return true
  // No type, and the filament id was cleared: emptied, whatever else is still sent.
  if (!("tray_type" in item) && item.tray_info_idx === "") return true
  return !FILAMENT_KEYS.some((k) => k in item)
}

/** Arrays of `{ id }` objects (AMS units, trays) merge by id; others replace. */
function mergeById(base: any[], patch: any[]): any[] {
  const out = [...base]
  for (const item of patch) {
    const i = out.findIndex((o) => isObject(o) && String(o.id) === String(item.id))
    if (i < 0) out.push(item)
    else out[i] = isEmptiedTray(out[i], item) ? item : deepMerge(out[i], item)
  }
  return out
}

function deepMerge(base: any, patch: any): any {
  if (Array.isArray(patch)) {
    const byId = patch.length > 0 && patch.every((p) => isObject(p) && "id" in p)
    return byId && Array.isArray(base) ? mergeById(base, patch) : patch
  }
  if (isObject(patch)) {
    const out: Record<string, any> = isObject(base) ? { ...base } : {}
    for (const [k, v] of Object.entries(patch)) out[k] = deepMerge(out[k], v)
    return out
  }
  return patch
}

/**
 * Whether a report has the whole AMS, not just what changed. A delta can come in
 * between our `pushall` and its answer; taken for the full report it would drop
 * every tray it doesn't mention. The printer marks full reports with `msg: 0` and
 * deltas with `msg: 1`. For firmware that doesn't, a report counts as full when it
 * has the print state too, or has every tray we know of with its filament.
 */
function isFullAmsReport(known: any, print: any): boolean {
  if (print?.command !== "push_status" || !Array.isArray(print.ams?.ams)) return false
  if (print.msg === 0) return true
  if (print.msg !== 1 && "gcode_state" in print) return true
  const units: any[] = Array.isArray(known?.ams?.ams) ? known.ams.ams : []
  if (units.length === 0) return false
  return units.every((unit) => {
    const same = print.ams.ams.find((u: any) => String(u?.id) === String(unit?.id))
    return (Array.isArray(unit?.tray) ? unit.tray : []).every((tray: any) => {
      const now = Array.isArray(same?.tray) ? same.tray.find((t: any) => String(t?.id) === String(tray?.id)) : undefined
      return isObject(now) && ("tray_type" in now || !FILAMENT_KEYS.some((k) => k in now))
    })
  })
}

/** Add one report to what we know. `full` says whether it had the whole AMS. */
export function applyBambuReport(known: Record<string, any> | null, print: Record<string, any>) {
  const full = isFullAmsReport(known, print)
  const merged: Record<string, any> = deepMerge(known ?? {}, print)
  // A full report is the whole truth for the AMS: take it as-is, so nothing
  // stale from earlier deltas survives a refresh.
  if (full) merged.ams = print.ams
  return { print: merged, full }
}

function notify(s: Session) {
  for (const fn of [...s.listeners]) fn()
}

function requestPushall(s: Session) {
  if (!s.client.connected) return
  s.lastPushallAt = Date.now()
  s.awaitingFull = true
  s.client.publish(
    `device/${s.serial}/request`,
    JSON.stringify({ pushing: { sequence_id: "0", command: "pushall" } }),
  )
}

function closeSession(s: Session) {
  clearInterval(s.timer)
  sessions.delete(s.key)
  try {
    s.client.end(true)
  } catch {}
  s.error = new Error("closed")
  notify(s)
}

async function openSession(target: MqttTarget, serial: string, key: string): Promise<Session> {
  // Credentials changed (new access code, refreshed cloud token): drop the old
  // session for this printer so we never hold two connections to it.
  for (const other of [...sessions.values()]) if (other.serial === serial) closeSession(other)

  const mqtt = (await import("mqtt")).default
  const url =
    target.transport === "lan"
      ? `mqtts://${target.ip.replace(/^mqtts?:\/\//, "").replace(/\/+$/, "")}:8883`
      : `mqtts://${cloudBroker(target.region)}:8883`
  const client = mqtt.connect(url, {
    username: target.transport === "lan" ? "bblp" : `u_${target.uid}`,
    password: target.transport === "lan" ? target.accessCode : target.token,
    rejectUnauthorized: false,
    reconnectPeriod: 5000,
    connectTimeout: 10_000,
    keepalive: 30,
    protocolVersion: 4,
  })

  const s: Session = {
    key,
    serial,
    client,
    print: null,
    lastMessageAt: 0,
    lastPushallAt: 0,
    awaitingFull: false,
    fullReports: 0,
    lastUsedAt: Date.now(),
    error: null,
    listeners: new Set(),
    timer: setInterval(() => {
      if (Date.now() - s.lastUsedAt > IDLE_CLOSE_MS) return closeSession(s)
      if (Date.now() - s.lastPushallAt > PUSHALL_EVERY_MS) requestPushall(s)
    }, 30_000),
  }
  if (typeof s.timer.unref === "function") s.timer.unref()

  client.on("connect", () => {
    s.error = null
    client.subscribe(`device/${serial}/report`, () => requestPushall(s))
  })
  client.on("message", (_topic, payload) => {
    try {
      const report = JSON.parse(payload.toString())
      if (!isObject(report?.print)) return
      const next = applyBambuReport(s.print, report.print)
      s.print = next.print
      s.lastMessageAt = Date.now()
      if (next.full) {
        s.awaitingFull = false
        s.fullReports++
      }
      s.error = null
      notify(s)
    } catch {
      // Ignore non-JSON frames.
    }
  })
  client.on("error", (err) => {
    s.error = err
    notify(s)
  })

  sessions.set(key, s)
  return s
}

function hasFreshAms(s: Session): boolean {
  return !!s.client.connected && isObject(s.print?.ams) && Date.now() - s.lastMessageAt < STALE_MS
}

/**
 * The printer's latest merged `print` object (with AMS data). Answers instantly
 * from the live session; only the first read, or one after a long silence,
 * waits up to `ms` for the printer to report.
 *
 * With `fresh` (the user's Sync) the running copy is not good enough: a delta may
 * be late or lost, and a removed spool would still read as loaded. Then the
 * printer is asked for everything, and only its answer counts.
 */
export async function readBambuPrint(
  target: MqttTarget,
  serial: string,
  ms: number,
  fresh = false,
): Promise<Record<string, any>> {
  const key = sessionKey(target, serial)
  const s = sessions.get(key) ?? (await openSession(target, serial, key))
  s.lastUsedAt = Date.now()
  const before = s.fullReports
  const ready = () => hasFreshAms(s) && (!fresh || s.fullReports > before)
  if (ready()) return s.print!

  // A session still connecting asks for the full report itself once it is up.
  if (fresh || Date.now() - s.lastPushallAt > PUSHALL_MIN_GAP_MS) requestPushall(s)
  // Ask once more if the answer to a Sync got lost.
  const again = fresh ? setTimeout(() => requestPushall(s), ms / 2) : undefined

  return new Promise((resolve, reject) => {
    const finish = () => {
      clearTimeout(timer)
      clearTimeout(again)
      s.listeners.delete(check)
    }
    const check = () => {
      if (ready()) {
        finish()
        resolve(s.print!)
      } else if (s.error && !s.client.connected && s.error.message === "closed") {
        finish()
        reject(s.error)
      }
    }
    const timer = setTimeout(() => {
      finish()
      reject(s.error ?? new Error("timeout"))
    }, ms)
    s.listeners.add(check)
  })
}
