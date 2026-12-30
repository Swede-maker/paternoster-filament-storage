import type { BambuAmsTray } from "./bambu"
import type { AmsUnit, Printer, Spool } from "./types"
import {
  amsRemainGrams,
  densityFor,
  newId,
  printerAmsUnits,
  type MaterialDefaults,
} from "./filament"

/**
 * Reconcile what the app thinks is loaded in a Bambu AMS with what the printer
 * actually reports. Pure: returns ordered operations + a human-readable report,
 * the caller dispatches them.
 *
 * Rules:
 * - RFID (Bambu) spools are tracked by tag uid: a known tag is re-seated (even if
 *   it moved slot/AMS or was in storage); an unknown tag creates a new spool.
 * - An untagged spool is NEVER created and NEVER taken off a shelf or out of
 *   the carousel. The spool the app has in the slot is checked against the
 *   tray: same material/color = fine, different = a question for the user,
 *   gone from the AMS = sent to "In my hand". An empty app slot only takes an
 *   untagged spool from "In my hand"; otherwise it stays empty and the report
 *   says so.
 * - An external spool (H3C / P3C) is ignored unless the app has a spool of the
 *   same material in that slot. When the AMS tray itself is empty, an app spool
 *   of another material was taken out: the printer remembers the filament of an
 *   external holder that has no spool on it. The external holders of a dual-nozzle printer
 *   (H2D / H2C / X2D) are slots of their own and sync like an AMS tray; a
 *   hidden holder is never synced.
 *   A slot whose app spool carries a *different* tag is a certain swap.
 * - When the app's spool has no tag and doesn't match what the printer reports
 *   (material or color differs), it may be the same spool set up differently in
 *   Bambu. Those slots are returned as `conflicts` for the user to decide.
 * - Untagged spools swapped between slots of this AMS are re-seated, not duplicated.
 * - Weights mirror the AMS: remaining % of the tray's own full weight (what
 *   Bambu shows as e.g. 385 / 500 g). An unknown reading (`remain: -1`) keeps
 *   the app's weight.
 */

export type AmsSyncOp =
  | { kind: "clear"; slot: number }
  | { kind: "seat"; slot: number; spoolId: string }
  | { kind: "ingest"; slot: number; spool: Spool }
  | { kind: "update"; id: string; changes: Partial<Spool> }
  | { kind: "toHand"; id: string }

export type AmsSyncEntry = {
  kind: "created" | "relinked" | "moved" | "updated" | "toHand" | "kept" | "notCreated" | "unread"
  slotLabel: string
  label: string
  color: string
  detail?: string
}

/** A slot where the app and the printer disagree and the user must decide. */
export type AmsSyncConflict = {
  slot: number
  slotLabel: string
  tray: BambuAmsTray
  current: Spool
  /** What the printer reports, as it would be created. */
  reported: {
    material: string
    color: string
    colorName: string
    grams: number
    capacity: number
    weightKnown: boolean
    /** Bambu RFID spool: only these may be created by Sync. */
    tagged: boolean
  }
}

export type AmsConflictChoice = "keep" | "update" | "replace"

export type AmsSyncPlan = { ops: AmsSyncOp[]; entries: AmsSyncEntry[]; conflicts: AmsSyncConflict[] }

type Options = {
  /** Background mode: only act on RFID-tagged trays and never guess or ask. */
  rfidOnly?: boolean
  materialDefaults?: MaterialDefaults
  /**
   * Untagged spools in "In my hand" (never storage). A tray that matches one
   * adopts it, so the user's weight and details are kept.
   */
  adoptable?: Spool[]
  /**
   * H3C / P3C: loaded external spools whose tool the printer didn't identify.
   * A slot the AMS reports empty keeps its spool when it matches one of these,
   * because that tool is fed from the external spool, not the AMS.
   */
  externals?: BambuAmsTray[]
}

function hexToRgb(hex: string): [number, number, number] | null {
  const m = /^#?([0-9a-f]{6})/i.exec(hex.trim())
  if (!m) return null
  const n = Number.parseInt(m[1], 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}

function colorDistance(a: string, b: string): number {
  const ra = hexToRgb(a)
  const rb = hexToRgb(b)
  if (!ra || !rb) return Number.POSITIVE_INFINITY
  return Math.hypot(ra[0] - rb[0], ra[1] - rb[1], ra[2] - rb[2])
}

/** Nearest common color name for a hex, e.g. "#FFE133" → "Yellow". */
export function nearestColorName(hex: string | undefined): string {
  const rgb = hex ? hexToRgb(hex) : null
  if (!rgb) return "Unknown"
  const [r, g, b] = rgb.map((v) => v / 255)
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  const l = (max + min) / 2
  const d = max - min
  const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1))
  // Hue-based naming reads pastels correctly (pink isn't "silver"), which a
  // plain nearest-RGB match against the presets gets wrong.
  if (s < 0.15 || d < 0.08) {
    if (l < 0.18) return "Black"
    if (l > 0.88) return "White"
    return l > 0.6 ? "Silver" : "Gray"
  }
  let h = 0
  if (max === r) h = ((g - b) / d) % 6
  else if (max === g) h = (b - r) / d + 2
  else h = (r - g) / d + 4
  h = (h * 60 + 360) % 360
  if (h < 15 || h >= 345) return l > 0.7 ? "Pink" : "Red"
  if (h < 40) return l < 0.35 ? "Brown" : "Orange"
  if (h < 50) return l < 0.45 ? "Gold" : "Orange"
  if (h < 70) return l < 0.4 ? "Olive" : "Yellow"
  if (h < 160) return "Green"
  if (h < 185) return "Teal"
  if (h < 205) return "Sky"
  if (h < 250) return "Blue"
  if (h < 285) return "Purple"
  if (h < 320) return "Magenta"
  return "Pink"
}

// Close shades (e.g. Peach vs Apricot) count as the same spool. A different
// material, or a clearly different color, becomes a question for the user.
const SAME_SLOT_COLOR_DISTANCE = 70
const SWAP_COLOR_DISTANCE = 70

function sameMaterial(a: string | undefined, b: string | undefined) {
  if (!a || !b) return false
  const norm = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]/g, "")
  return norm(a) === norm(b)
}

/** Fingerprint of a tray's setup, remembered when the user confirms "same spool". */
export function trayKey(tray: BambuAmsTray) {
  return `${(tray.material ?? "").toUpperCase()}|${(tray.color ?? "").toUpperCase()}`
}

function matchesTray(spool: Spool, tray: BambuAmsTray, maxDistance = SAME_SLOT_COLOR_DISTANCE) {
  if (spool.amsAck && spool.amsAck === trayKey(tray)) return true
  if (!sameMaterial(spool.material, tray.material)) return false
  if (!tray.color) return true
  return colorDistance(spool.color, tray.color) <= maxDistance
}

/** Bambu reports `remain: -1` for spools it can't measure. */
function knownRemain(tray: BambuAmsTray): number | null {
  return typeof tray.remainPct === "number" && tray.remainPct >= 0 ? tray.remainPct : null
}

/** The weight the AMS shows for a tray, or null when it can't measure it. */
export function amsWeight(tray: BambuAmsTray, spool?: Spool | null): { grams: number; capacity: number } | null {
  const remain = knownRemain(tray)
  if (remain === null || remain > 100) return null
  const capacity =
    tray.capacityG && tray.capacityG > 0 ? tray.capacityG : spool?.capacity && spool.capacity > 0 ? spool.capacity : 1000
  return { grams: amsRemainGrams(remain, capacity), capacity }
}

/** Spool with the AMS weight applied (unchanged when the AMS can't measure). */
function withAmsWeight<T extends Spool>(spool: T, tray: BambuAmsTray): T {
  const w = amsWeight(tray, spool)
  return w ? { ...spool, ...w } : spool
}

/** Changes needed to bring a spool's weight in line with the AMS. */
function weightChanges(spool: Spool, tray: BambuAmsTray): Partial<Spool> {
  const w = amsWeight(tray, spool)
  if (!w || (w.grams === spool.grams && w.capacity === spool.capacity)) return {}
  return w
}

export function spoolLabel(s: Pick<Spool, "colorName" | "material">) {
  return `${s.colorName} ${s.material}`.trim()
}

/** Slot index → unit, for the external holder units of a dual-nozzle printer. */
function externalHolderSlots(printer: Printer): Map<number, AmsUnit> {
  const out = new Map<number, AmsUnit>()
  if (printer.kind !== "ams") return out
  let offset = 0
  for (const u of printerAmsUnits(printer)) {
    if (u.external) out.set(offset, u)
    offset += u.slots
  }
  return out
}

/** Slots of units the user has hidden. */
function hiddenSlots(printer: Printer): Set<number> {
  const out = new Set<number>()
  if (printer.kind !== "ams") return out
  let offset = 0
  for (const u of printerAmsUnits(printer)) {
    if (u.hidden) for (let s = 0; s < u.slots; s++) out.add(offset + s)
    offset += u.slots
  }
  return out
}

function slotLabelFor(trays: BambuAmsTray[]) {
  // Printers report their own unit ids (the H3C's AMS is 32), so number units
  // by position instead of showing "AMS 33".
  const ids = [...new Set(trays.map((t) => t.amsIndex))].sort((a, b) => a - b)
  const multiUnit = ids.length > 1
  return (t: BambuAmsTray) =>
    multiUnit ? `AMS ${ids.indexOf(t.amsIndex) + 1} · slot ${t.trayIndex + 1}` : `Slot ${t.trayIndex + 1}`
}

function newSpoolFromTray(tray: BambuAmsTray, opts: Options): Spool {
  const remain = knownRemain(tray)
  const material = tray.material || "PLA"
  const capacity = tray.capacityG && tray.capacityG > 0 ? tray.capacityG : 1000
  return {
    id: newId("spool"),
    material,
    brand: tray.rfid ? "Bambu Lab" : "Generic",
    color: tray.color || "#8b5cf6",
    colorName: nearestColorName(tray.color),
    grams: remain === null ? capacity : amsRemainGrams(remain, capacity),
    capacity,
    density: densityFor(material, opts.materialDefaults),
    createdAt: Date.now(),
    ...(tray.rfid ? { rfidUid: tray.rfid } : {}),
  }
}

/** Untagged tray with no spool in the app to match: left empty, never invented. */
function notCreatedEntry(tray: BambuAmsTray, slotLabel: string): AmsSyncEntry {
  return {
    kind: "notCreated",
    slotLabel,
    label: `${nearestColorName(tray.color)} ${tray.material || "filament"}`.trim(),
    color: tray.color || "#8b5cf6",
    detail: "No RFID tag, so nothing was created. Load the spool into this slot in the app (or put it in your hand) and Sync again.",
  }
}

function createdEntry(spool: Spool, tray: BambuAmsTray, slotLabel: string): AmsSyncEntry {
  return {
    kind: "created",
    slotLabel,
    label: spoolLabel(spool),
    color: spool.color,
    detail: `${spool.grams} / ${spool.capacity} g${knownRemain(tray) === null ? " (weight unknown, assumed full)" : ""}`,
  }
}

/** Loaded slots of a synced unit that the printer said nothing about: left as they are, but never silently. */
export function unreadSlots(printer: Printer, trays: BambuAmsTray[], slots: number[], spools: Record<string, Spool>): AmsSyncEntry[] {
  const read = new Set(trays.map((t) => t.globalIndex))
  return slots.flatMap((slot, i) => {
    const spool = spools[printer.loaded[slot] ?? ""]
    if (read.has(slot) || !spool) return []
    return [
      {
        kind: "unread" as const,
        slotLabel: `Slot ${i + 1}`,
        label: spoolLabel(spool),
        color: spool.color,
        detail: "The printer didn't report this slot, so it was left as it is",
      },
    ]
  })
}

const OP_RANK: Record<AmsSyncOp["kind"], number> = { clear: 0, update: 1, seat: 2, ingest: 3, toHand: 4 }

/** Clears first so seats/ingests land on vacated slots; hand moves last. */
export function sortOps(ops: AmsSyncOp[]) {
  return [...ops].sort((a, b) => OP_RANK[a.kind] - OP_RANK[b.kind])
}

export function planAmsSync(
  printer: Printer,
  trays: BambuAmsTray[],
  spools: Record<string, Spool>,
  opts: Options = {},
): AmsSyncPlan {
  const ops: AmsSyncOp[] = []
  const entries: AmsSyncEntry[] = []
  const conflicts: AmsSyncConflict[] = []
  const holders = externalHolderSlots(printer)
  const auto = slotLabelFor(trays.filter((t) => !holders.has(t.globalIndex)))
  // A dual-nozzle external holder is named by its own unit ("External (Left)").
  const slotLabel = (t: BambuAmsTray) => holders.get(t.globalIndex)?.name ?? auto(t)

  // Slots of hidden units (an external holder the user doesn't use) are never synced.
  const hidden = hiddenSlots(printer)
  const reported = trays.filter(
    (t) => t.globalIndex >= 0 && t.globalIndex < printer.loaded.length && !hidden.has(t.globalIndex),
  )
  const trayTags = new Set(reported.filter((t) => t.present && t.rfid).map((t) => t.rfid!))
  const byTag = new Map<string, Spool>()
  for (const s of Object.values(spools)) if (s.rfidUid) byTag.set(s.rfidUid, s)

  // Spools leaving their slot; re-seated elsewhere in pass 2 or sent to the hand.
  const pool = new Map<string, { spool: Spool; tray: BambuAmsTray; reason: string }>()
  const needs: BambuAmsTray[] = []

  const free = (spool: Spool, tray: BambuAmsTray, reason: string) => {
    ops.push({ kind: "clear", slot: tray.globalIndex })
    // A tag still seen in another tray is re-seated by its own ingest.
    if (spool.rfidUid && trayTags.has(spool.rfidUid)) return
    pool.set(spool.id, { spool, tray, reason })
  }

  const conflict = (tray: BambuAmsTray, current: Spool) => {
    const remain = knownRemain(tray)
    const capacity = tray.capacityG && tray.capacityG > 0 ? tray.capacityG : 1000
    conflicts.push({
      slot: tray.globalIndex,
      slotLabel: slotLabel(tray),
      tray,
      current,
      reported: {
        material: tray.material || "PLA",
        color: tray.color || "#8b5cf6",
        colorName: nearestColorName(tray.color),
        grams: remain === null ? capacity : amsRemainGrams(remain, capacity),
        capacity,
        weightKnown: remain !== null,
        tagged: !!tray.rfid,
      },
    })
  }

  // The background pass leaves weights to the server poller, which only trusts
  // stable readings; a manual Sync takes the AMS weight as-is.
  const weigh = <T extends Spool>(spool: T, tray: BambuAmsTray): T => (opts.rfidOnly ? spool : withAmsWeight(spool, tray))
  const weighChanges = (spool: Spool, tray: BambuAmsTray) => (opts.rfidOnly ? {} : weightChanges(spool, tray))
  const refreshWeight = (spool: Spool, tray: BambuAmsTray) => {
    const changes = weighChanges(spool, tray)
    if (Object.keys(changes).length > 0) ops.push({ kind: "update", id: spool.id, changes })
  }

  const externals = [...(opts.externals ?? [])].filter((e) => e.present && e.material)
  /** A slot whose AMS tray is empty but keeps its spool: never silently. */
  const keptAsExternal = (spool: Spool, tray: BambuAmsTray) => {
    if (opts.rfidOnly) return
    entries.push({
      kind: "kept",
      slotLabel: slotLabel(tray),
      label: spoolLabel(spool),
      color: spool.color,
      detail: "The AMS slot is empty, but the printer has the same filament as an external spool",
    })
  }
  /** Claim the unmapped external spool feeding this slot's spool, if any. */
  const takeExternal = (spool: Spool): boolean => {
    const byColor = externals.findIndex((e) => matchesTray(spool, e, SWAP_COLOR_DISTANCE))
    const i = byColor >= 0 ? byColor : externals.findIndex((e) => sameMaterial(spool.material, e.material))
    if (i < 0) return false
    externals.splice(i, 1)
    return true
  }

  // Pass 1: decide per slot whether the current spool stays.
  for (const tray of reported) {
    const currentId = printer.loaded[tray.globalIndex]
    const current = currentId ? spools[currentId] ?? null : null

    if (!tray.present && current && takeExternal(current)) {
      keptAsExternal(current, tray)
      continue
    }
    if (!tray.present) {
      if (current && !opts.rfidOnly) free(current, tray, `${slotLabel(tray)} is empty in the AMS`)
      continue
    }
    // The AMS tray is empty and the tool's external spool is another material:
    // the app's spool was taken out of the AMS.
    if (tray.external && tray.amsEmpty && current && !sameMaterial(current.material, tray.material)) {
      if (!opts.rfidOnly) free(current, tray, `${slotLabel(tray)} is empty in the AMS`)
      continue
    }
    // H3C / P3C external spool on this slot's tool: only relevant when the app
    // has a spool of that material here. With an empty slot or another
    // material in the app it is ignored: no report line, no question, and the
    // app's spool is left as it is.
    if (tray.external && !(current && sameMaterial(current.material, tray.material))) continue

    if (opts.rfidOnly && !tray.rfid) continue

    if (tray.rfid) {
      if (current?.rfidUid === tray.rfid) {
        refreshWeight(current, tray)
        continue
      }
      const knownElsewhere = byTag.has(tray.rfid)
      if (current && !current.rfidUid && !knownElsewhere) {
        if (matchesTray(current, tray)) {
          const changes: Partial<Spool> = { rfidUid: tray.rfid, ...weighChanges(current, tray) }
          ops.push({ kind: "update", id: current.id, changes })
          entries.push({
            kind: "updated",
            slotLabel: slotLabel(tray),
            label: spoolLabel(current),
            color: current.color,
            detail: "Linked to its RFID tag",
          })
        } else if (!opts.rfidOnly) {
          conflict(tray, current)
        }
        // Background mode leaves the mismatch for a manual Sync to ask about.
        continue
      }
      if (current) free(current, tray, `Replaced in ${slotLabel(tray)}`)
      needs.push(tray)
      continue
    }

    if (!tray.material) continue
    if (current && matchesTray(current, tray)) {
      refreshWeight(current, tray)
      if (tray.external && tray.amsEmpty) keptAsExternal(current, tray)
      continue
    }
    if (current && !current.rfidUid) {
      conflict(tray, current)
      continue
    }
    if (current) free(current, tray, `Replaced in ${slotLabel(tray)}`)
    needs.push(tray)
  }

  const loadedHere = new Set(printer.loaded.filter(Boolean) as string[])
  const adoptPool = (opts.adoptable ?? []).filter((s) => !s.rfidUid && !loadedHere.has(s.id))
  /** Best untagged match for a tray: same full-spool size first, then list order. */
  const takeAdoptable = (tray: BambuAmsTray): Spool | null => {
    const matches = adoptPool.filter((s) => matchesTray(s, tray))
    if (matches.length === 0) return null
    const pick =
      matches.find((s) => tray.capacityG && s.capacity === tray.capacityG) ?? matches[0]
    adoptPool.splice(adoptPool.indexOf(pick), 1)
    return pick
  }

  // Pass 2: fill slots that need a spool.
  for (const tray of needs) {
    const known = tray.rfid ? byTag.get(tray.rfid) : undefined
    if (known) {
      ops.push({ kind: "ingest", slot: tray.globalIndex, spool: weigh(known, tray) })
      const wasHere = printer.loaded.includes(known.id)
      entries.push({
        kind: "relinked",
        slotLabel: slotLabel(tray),
        label: spoolLabel(known),
        color: known.color,
        detail: wasHere ? "Moved to this slot (RFID)" : "Recognised by RFID and placed here",
      })
      continue
    }

    if (!tray.rfid) {
      const swapped = [...pool.values()].find(
        (p) => !p.spool.rfidUid && matchesTray(p.spool, tray, SWAP_COLOR_DISTANCE),
      )
      if (swapped) {
        pool.delete(swapped.spool.id)
        ops.push({ kind: "seat", slot: tray.globalIndex, spoolId: swapped.spool.id })
        refreshWeight(swapped.spool, tray)
        entries.push({
          kind: "moved",
          slotLabel: slotLabel(tray),
          label: spoolLabel(swapped.spool),
          color: swapped.spool.color,
          detail: `Moved from ${slotLabel(swapped.tray)}`,
        })
        continue
      }
    }

    const adopted = takeAdoptable(tray)
    if (adopted) {
      ops.push({
        kind: "ingest",
        slot: tray.globalIndex,
        spool: weigh({ ...adopted, inHandSince: undefined, ...(tray.rfid ? { rfidUid: tray.rfid } : {}) }, tray),
      })
      entries.push({
        kind: "relinked",
        slotLabel: slotLabel(tray),
        label: spoolLabel(adopted),
        color: adopted.color,
        detail: "Matched your existing spool",
      })
      continue
    }

    // Only Bambu spools (RFID) may be created: they carry their own id.
    if (!tray.rfid) {
      entries.push(notCreatedEntry(tray, slotLabel(tray)))
      continue
    }
    const spool = newSpoolFromTray(tray, opts)
    ops.push({ kind: "ingest", slot: tray.globalIndex, spool })
    entries.push(createdEntry(spool, tray, slotLabel(tray)))
  }

  for (const { spool, reason } of pool.values()) {
    ops.push({ kind: "toHand", id: spool.id })
    entries.push({ kind: "toHand", slotLabel: "", label: spoolLabel(spool), color: spool.color, detail: reason })
  }

  return { ops: sortOps(ops), entries, conflicts }
}

/**
 * Turn the user's answer to a conflict into operations:
 * - keep:    it's the same spool, the app is right — remember this tray setup so
 *            the next Sync doesn't ask again.
 * - update:  it's the same spool, but take the printer's material/color.
 * - replace: it's a different spool — create it and send the app's spool to
 *            "In my hand".
 */
export function resolveAmsConflict(
  c: AmsSyncConflict,
  choice: AmsConflictChoice,
  spools: Record<string, Spool>,
  opts: Options = {},
): { ops: AmsSyncOp[]; entries: AmsSyncEntry[] } {
  const { tray, current } = c

  if (choice === "keep") {
    const changes: Partial<Spool> = { amsAck: trayKey(tray), ...weightChanges(current, tray) }
    if (tray.rfid) changes.rfidUid = tray.rfid
    return {
      ops: [{ kind: "update", id: current.id, changes }],
      entries: [{ kind: "kept", slotLabel: c.slotLabel, label: spoolLabel(current), color: current.color, detail: "Confirmed as the same spool" }],
    }
  }

  if (choice === "update") {
    const changes: Partial<Spool> = {
      material: c.reported.material,
      color: c.reported.color,
      colorName: c.reported.colorName,
      density: densityFor(c.reported.material, opts.materialDefaults),
      amsAck: undefined,
      ...weightChanges(current, tray),
    }
    if (tray.rfid) changes.rfidUid = tray.rfid
    return {
      ops: [{ kind: "update", id: current.id, changes }],
      entries: [
        {
          kind: "updated",
          slotLabel: c.slotLabel,
          label: `${c.reported.colorName} ${c.reported.material}`,
          color: c.reported.color,
          detail: `Updated from ${spoolLabel(current)} to match the printer`,
        },
      ],
    }
  }

  const known = tray.rfid ? Object.values(spools).find((s) => s.rfidUid === tray.rfid) : undefined
  const adopted = known
    ? undefined
    : (opts.adoptable ?? []).find((s) => !s.rfidUid && s.id !== current.id && matchesTray(s, tray))
  if (!known && !adopted && !tray.rfid) {
    // Different, untagged spool that isn't in the app: empty the slot, never invent one.
    return {
      ops: sortOps([
        { kind: "clear", slot: c.slot },
        { kind: "toHand", id: current.id },
      ]),
      entries: [
        notCreatedEntry(tray, c.slotLabel),
        { kind: "toHand", slotLabel: "", label: spoolLabel(current), color: current.color, detail: `Replaced in ${c.slotLabel}` },
      ],
    }
  }
  const spool = known
    ? withAmsWeight(known, tray)
    : adopted
      ? withAmsWeight({ ...adopted, inHandSince: undefined, ...(tray.rfid ? { rfidUid: tray.rfid } : {}) }, tray)
      : newSpoolFromTray(tray, opts)
  return {
    ops: sortOps([
      { kind: "clear", slot: c.slot },
      { kind: "ingest", slot: c.slot, spool },
      { kind: "toHand", id: current.id },
    ]),
    entries: [
      known
        ? { kind: "relinked", slotLabel: c.slotLabel, label: spoolLabel(known), color: known.color, detail: "Recognised by RFID and placed here" }
        : adopted
          ? { kind: "relinked", slotLabel: c.slotLabel, label: spoolLabel(adopted), color: adopted.color, detail: "Matched your existing spool" }
          : createdEntry(spool, tray, c.slotLabel),
      { kind: "toHand", slotLabel: "", label: spoolLabel(current), color: current.color, detail: `Replaced in ${c.slotLabel}` },
    ],
  }
}
