import type { AppState, FilamentJob, FilamentJobItem, Spool } from "./types"
import { locateSpool } from "./tags"
import { pickFilamentDestination, type SlotRef } from "./filament-flow"
import { chamberRoom, getDryers } from "./dryers"

/**
 * A saved job can wait for hours, and storage and printers change meanwhile. So
 * nothing in it is trusted when it is shown or started: every line is checked
 * against where the spool is now.
 *
 * - `ready`   → can run, as `item` (locations brought up to date)
 * - `done`    → nothing left to do for this spool
 * - `blocked` → the user has to choose something first
 */
export interface JobLine {
  side: "out" | "in"
  /** Undefined when the spool has been deleted. */
  spool?: Spool
  item: FilamentJobItem
  status: "ready" | "done" | "blocked"
  /** Why it is done or blocked, or what was changed. */
  note?: string
  /** Blocked because the printer slot can't be used: another one can be chosen. */
  needsPrinterSlot?: boolean
}

/** Saved jobs, oldest first. */
export function savedJobs(state: AppState): FilamentJob[] {
  return Object.values(state.filamentJobs ?? {}).sort((a, b) => a.createdAt - b.createdAt)
}

/** Storage slots that saved jobs will fill, so new placements don't pick them too. */
export function jobReservedSlots(state: AppState, exceptId?: string): SlotRef[] {
  return savedJobs(state)
    .filter((j) => j.id !== exceptId)
    .flatMap((j) => j.inItems.map((i) => ({ nodeId: i.nodeId, shelf: i.shelf, slot: i.slot })))
}

export function resolveJob(state: AppState, job: FilamentJob): JobLine[] {
  const out = job.outItems.map((item) => resolveOut(state, job, item))
  const lines = [...out]
  const taken = jobReservedSlots(state, job.id)
  for (const item of job.inItems) {
    // Slots the rest of this job is going to use can't be handed out again.
    const others = job.inItems.filter((i) => i !== item).map((i) => ({ nodeId: i.nodeId, shelf: i.shelf, slot: i.slot }))
    const line = resolveIn(state, item, [...taken, ...others])
    if (line.status === "ready") taken.push({ nodeId: line.item.nodeId, shelf: line.item.shelf, slot: line.item.slot })
    lines.push(line)
  }
  return lines
}

function resolveOut(state: AppState, job: FilamentJob, saved: FilamentJobItem): JobLine {
  const spool = state.spools[saved.spoolId]
  const base = { side: "out" as const, spool, item: saved }
  if (!spool) return { ...base, status: "done", note: "The spool was deleted" }
  const place = locateSpool(state, spool.id)
  if (place.kind !== "storage") return { ...base, status: "done", note: "Already taken out of storage" }

  const item: FilamentJobItem = { ...saved, nodeId: place.nodeId, shelf: place.shelf, slot: place.slot }
  // A library has no fixed slots: its spools shift whenever one leaves.
  const inLibrary = state.nodes.find((n) => n.id === place.nodeId)?.type === "library"
  const moved = place.nodeId !== saved.nodeId || place.shelf !== saved.shelf || place.slot !== saved.slot
  const note = moved && !(inLibrary && place.nodeId === saved.nodeId) ? "It was moved, so it is picked from its new place" : undefined

  if (item.printerId != null && item.printerSlot != null) {
    const printer = state.printers.find((p) => p.id === item.printerId)
    const blocked = (why: string): JobLine => ({ ...base, item, status: "blocked", note: why, needsPrinterSlot: true })
    if (!printer || item.printerSlot >= printer.loaded.length) return blocked("The printer slot no longer exists")
    if (printer.loaded[item.printerSlot] != null) return blocked("The printer slot has another spool now")
  }
  if (item.dryerId) {
    const chamber = getDryers(state)
      .find((d) => d.id === item.dryerId)
      ?.chambers.find((c) => c.id === item.dryerChamberId)
    const before = job.outItems.slice(0, job.outItems.indexOf(saved)).filter((i) => i.dryerChamberId === item.dryerChamberId)
    if (!chamber || chamberRoom(chamber, before.length) === 0) {
      const { dryerId: _d, dryerChamberId: _c, ...toHand } = item
      return { ...base, item: toHand, status: "ready", note: "The dryer has no room now, so it comes out to your hand" }
    }
  }
  return { ...base, item, status: "ready", note }
}

function resolveIn(state: AppState, saved: FilamentJobItem, taken: SlotRef[]): JobLine {
  const spool = state.spools[saved.spoolId]
  const base = { side: "in" as const, spool, item: saved }
  if (!spool) return { ...base, status: "done", note: "The spool was deleted" }
  const place = locateSpool(state, spool.id)

  // Whatever it was picked up from when the job was made, clear the place it is in now.
  const { from: _from, printerId: _printerId, printerSlot: _printerSlot, ...item } = saved
  const next: FilamentJobItem = item
  if (place.kind === "storage") {
    const there = place.nodeId === saved.nodeId
    // Only a move starts from storage, and it is done once the spool is in the new unit.
    if (!saved.from || there) return { ...base, status: "done", note: "Already in storage" }
    next.from = { nodeId: place.nodeId, shelf: place.shelf, slot: place.slot }
  } else if (place.kind === "printer") {
    next.printerId = place.printerId
    next.printerSlot = place.slot
  }

  const node = state.nodes.find((n) => n.id === saved.nodeId)
  if (node?.type === "library") return { ...base, item: next, status: "ready" }
  const free = node && node.slots[saved.shelf]?.[saved.slot] === null
  const clash = taken.some((t) => t.nodeId === saved.nodeId && t.shelf === saved.shelf && t.slot === saved.slot)
  if (free && !clash) return { ...base, item: next, status: "ready" }

  const dest = pickFilamentDestination(state, saved.grams ?? spool.grams, taken, node?.id, spool.containerId)
  if (!dest) return { ...base, item: next, status: "blocked", note: "No free slot in storage" }
  return {
    ...base,
    item: { ...next, ...dest },
    status: "ready",
    note: "Its slot was taken, so it goes to another one",
  }
}

/** What is still to do in a job that ran or was stopped; null when nothing is. */
export function remainingJob(state: AppState, job: FilamentJob): FilamentJob | null {
  const left = resolveJob(state, job).filter((l) => l.status !== "done")
  if (left.length === 0) return null
  const { startedAt: _at, startedBy: _by, ...rest } = job
  const ids = (side: JobLine["side"]) => new Set(left.filter((l) => l.side === side).map((l) => l.item.spoolId))
  const out = ids("out")
  const inn = ids("in")
  return {
    ...rest,
    outItems: job.outItems.filter((i) => out.has(i.spoolId)),
    inItems: job.inItems.filter((i) => inn.has(i.spoolId)),
  }
}

let fallbackId: string | null = null

/** This browser tab, across reloads: tells whether a running job was started here. */
export function thisTabId(): string {
  fallbackId ??= Math.random().toString(36).slice(2)
  try {
    const saved = sessionStorage.getItem("pax:tab-id")
    if (saved) return saved
    sessionStorage.setItem("pax:tab-id", fallbackId)
  } catch {
    // Storage disabled: the id lasts until the page reloads.
  }
  return fallbackId
}
