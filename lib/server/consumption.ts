import "server-only"
import type { Printer, Spool } from "@/lib/types"
import { amsRemainGrams, lengthToGrams, spoolDiameter, spoolDensity } from "@/lib/filament"
import type { MoonrakerBody, BambuBody } from "./printer-status"

/**
 * Pure filament-consumption math, ported verbatim from the browser's
 * `useLiveConsumption` so the Pi computes exactly the same grams — the only
 * difference is where the running "previous reading" is held (a per-printer
 * tracker object here instead of a React ref).
 *
 * Consumption always targets ONLY the spool actively printing; idle loaded
 * spools are never touched.
 */

/** Per-printer running state the poller carries between polls. */
export interface ConsumptionTracker {
  /** Last cumulative filament_used (mm) seen for Klipper/Prusa. */
  prevMm: number | null
  /** Last remaining-% seen per Bambu tray, keyed by global slot index. */
  prevRemain: Record<number, number>
}

/** A fresh tracker for a newly-seen printer. */
export function newTracker(): ConsumptionTracker {
  return { prevMm: null, prevRemain: {} }
}

/** One spool decrement to apply. */
export interface Decrement {
  spoolId: string
  /** Grams that came off the spool. */
  grams: number
  /** Bambu: the absolute weight the AMS reports; overrides the subtraction. */
  setGrams?: number
  /** Bambu: the tray's full-spool weight (500 / 1000 g). */
  capacity?: number
  /** False when the weight moved without printing (an AMS re-measure): no statistics. */
  countUsage?: boolean
  /** Which printer extruded this filament, for per-printer statistics. */
  printerId: string
  printerName: string
}

/**
 * Klipper (Moonraker) and Prusa (PrusaLink) both report cumulative mm of
 * filament used. Each increase becomes grams off the active tool's spool. A
 * counter reset (new print, or server restart) just re-baselines — never
 * consumes. Mutates `tracker.prevMm`.
 */
export function consumeFromMm(
  reading: Pick<MoonrakerBody, "connected" | "filamentUsedMm" | "activeTool">,
  printer: Printer,
  spools: Record<string, Spool>,
  defaultDiameter: number,
  tracker: ConsumptionTracker,
): Decrement | null {
  if (!reading.connected || typeof reading.filamentUsedMm !== "number") return null
  const mm = reading.filamentUsedMm
  if (tracker.prevMm === null || mm < tracker.prevMm) {
    tracker.prevMm = mm // first read, or a new print reset the counter
    return null
  }
  const delta = mm - tracker.prevMm
  tracker.prevMm = mm
  if (delta <= 0) return null
  const slot = printer.kind === "toolchanger" ? reading.activeTool ?? 0 : 0
  const id = printer.loaded[slot]
  const spool = id ? spools[id] : null
  if (!spool) return null
  const grams = lengthToGrams(delta, spoolDiameter(spool, defaultDiameter), spoolDensity(spool))
  return grams > 0 ? { spoolId: spool.id, grams, printerId: printer.id, printerName: printer.name } : null
}

/**
 * Bambu: each downward step in a tray's remaining-% becomes grams against that
 * spool's full-spool capacity. Mutates `tracker.prevRemain`. Returns every
 * decrement to apply this poll (usually zero or one).
 */
export function consumeFromBambu(
  status: Pick<BambuBody, "connected" | "trays" | "printState">,
  printer: Printer,
  spools: Record<string, Spool>,
  tracker: ConsumptionTracker,
): Decrement[] {
  const out: Decrement[] = []
  if (!status.connected || !Array.isArray(status.trays)) return out
  const printing = status.printState === "RUNNING" || status.printState === "PREPARE"
  for (const tray of status.trays) {
    // Bambu reports `remain: -1` while it can't measure a tray (after a reload,
    // a re-read, an RFID scan). That is "unknown", never "empty".
    if (!tray.present || typeof tray.remainPct !== "number" || tray.remainPct < 0 || tray.remainPct > 100) {
      delete tracker.prevRemain[tray.globalIndex]
      continue
    }
    const prev = tracker.prevRemain[tray.globalIndex]
    tracker.prevRemain[tray.globalIndex] = tray.remainPct
    // Only a reading the printer has reported twice in a row is applied, so a
    // one-off glitch can't swing the weight.
    if (prev !== tray.remainPct) continue
    const id = printer.loaded[tray.globalIndex]
    const spool = id ? spools[id] : null
    if (!spool || !sameSpool(spool, tray)) continue
    // Mirror what the AMS shows: remaining % of the tray's own full weight.
    const capacity =
      tray.capacityG && tray.capacityG > 0 ? tray.capacityG : spool.capacity && spool.capacity > 0 ? spool.capacity : 1000
    const setGrams = amsRemainGrams(tray.remainPct, capacity)
    if (setGrams === Math.round(spool.grams) && capacity === spool.capacity) continue
    // Filament doesn't disappear while the printer is idle. After a print the
    // AMS can report 0% or a bogus low value while it re-reads the tray; the
    // background never trusts a big idle drop. A manual Sync still applies it.
    if (!printing && setGrams < spool.grams) {
      const drop = spool.grams - setGrams
      if (tray.remainPct === 0 || drop > Math.max(25, capacity * 0.1)) continue
    }
    out.push({
      spoolId: spool.id,
      grams: Math.max(0, spool.grams - setGrams),
      setGrams,
      capacity,
      countUsage: printing,
      printerId: printer.id,
      printerName: printer.name,
    })
  }
  return out
}

const normMaterial = (s: string | undefined) => (s ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "")

/** The tray really holds this app spool (same tag, or same material when untagged). */
function sameSpool(spool: Spool, tray: { rfid?: string; material?: string }) {
  if (spool.rfidUid && tray.rfid) return spool.rfidUid === tray.rfid
  return !!tray.material && normMaterial(spool.material) === normMaterial(tray.material)
}
