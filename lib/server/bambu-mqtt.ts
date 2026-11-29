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
  /** A pushall was sent; the next report carrying the AMS list is a full one. */
  awaitingFull: boolean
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
      const merged = deepMerge(s.print ?? {}, report.print)
      // The full report (answer to pushall) is the whole truth for the AMS:
      // take it as-is so nothing stale from earlier deltas survives a refresh.
      if (report.print.command === "push_status" && isObject(report.print.ams) && Array.isArray(report.print.ams.ams)) {
        if (s.awaitingFull) merged.ams = report.print.ams
        s.awaitingFull = false
      }
      s.print = merged
      s.lastMessageAt = Date.now()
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
 */
export async function readBambuPrint(target: MqttTarget, serial: string, ms: number): Promise<Record<string, any>> {
  const key = sessionKey(target, serial)
  const s = sessions.get(key) ?? (await openSession(target, serial, key))
  s.lastUsedAt = Date.now()
  if (hasFreshAms(s)) return s.print!

  if (Date.now() - s.lastPushallAt > PUSHALL_MIN_GAP_MS) requestPushall(s)

  return new Promise((resolve, reject) => {
    const finish = () => {
      clearTimeout(timer)
      s.listeners.delete(check)
    }
    const check = () => {
      if (hasFreshAms(s)) {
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
