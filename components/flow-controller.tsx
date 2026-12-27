"use client"

import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react"
import { useStore } from "@/lib/store"
import { advanceNodePositions, nodesForSystem, orderQueueItems, queueNodePositions } from "@/lib/selectors"
import { pickFilamentDestination, type SlotRef } from "@/lib/filament-flow"
import { PlaceOverflowDialog } from "./place-overflow-dialog"
import { newId } from "@/lib/filament"
import { jobReservedSlots, remainingJob, resolveJob, savedJobs, thisTabId } from "@/lib/filament-jobs"
import type { AppState } from "@/lib/types"
import type { ActiveJob, FilamentJob, FilamentJobItem, Printer, QueueItem, Spool } from "@/lib/types"
import type { SpoolDraft } from "./spool-form"
import { draftToSpoolFields } from "./spool-form"

/** A storage location qualified by which node (paternoster unit) it lives in. */
export interface NodeLocation {
  nodeId: string
  shelf: number
  slot: number
}

/**
 * A pending queue entry the user is assembling before the machine starts moving.
 * `spool` is the actual spool object (already created for "place").
 */
export interface PendingItem {
  spool: Spool
  /** storage location (source for pick, destination for store/place) */
  nodeId: string
  shelf: number
  slot: number
  /** printer target (pick) or source (store) */
  printerId?: string
  printerSlot?: number
  /** dryer target (pick headed for a filament dryer) */
  dryerId?: string
  dryerChamberId?: string
  /** take-out only: delete the spool record once it has been taken out */
  deleteAfter?: boolean
  /** source storage slot to clear on confirm (set only for a move) */
  from?: NodeLocation
  /** grams override supplied while storing */
  grams?: number
  /** true when this spool was freshly created by `startPlace` (for cancel rollback) */
  isNew?: boolean
  /** came from a received order: on cancel it goes to "In my hand" instead of being deleted */
  fromOrder?: boolean
}

/**
 * Spools from a "place" batch that did not fit in the chosen unit. They have no
 * spool record yet; the overflow prompt asks the operator where they should go.
 */
export interface PlaceOverflow {
  draft: SpoolDraft
  /** index of the first unplaced spool within the batch (keeps tag ids aligned) */
  startIndex: number
  remaining: number
  total: number
  /** the unit that ran out of room (undefined = auto-placement, i.e. everything) */
  fromNodeId?: string
}

/** Which queue the tray is currently showing. */
export type QueueView = "in" | "out"

/**
 * Two coexisting draft queues the user assembles at once:
 * - `inItems`  — things going INTO storage: place (new), store (from printer),
 *   move (from another unit). All execute as one job with store semantics.
 * - `outItems` — things coming OUT of storage: pick (onto a printer) and
 *   retrieve (into the hand). All execute as one job with pick semantics.
 * On run they execute one WHOLE job at a time (take-out first, then place-in).
 */
interface FlowState {
  inItems: PendingItem[]
  outItems: PendingItem[]
  view: QueueView
}

interface FlowContextValue {
  /** null when nothing is queued at all. */
  flow: FlowState | null
  inItems: PendingItem[]
  outItems: PendingItem[]
  view: QueueView
  setView: (v: QueueView) => void
  /** queued printer slots for a given printer id (for highlighting) */
  queuedPrinterSlots: (printerId: string) => number[]
  /** queued storage locations for a given node (for highlighting) */
  queuedStorage: (nodeId: string) => { shelf: number; slot: number }[]
  startPick: (spool: Spool, from: NodeLocation, printer: Printer, printerSlot: number) => void
  /** Retrieve a spool out of storage into the user's hand (no printer target). */
  startRetrieve: (spool: Spool, from: NodeLocation, opts?: { deleteAfter?: boolean }) => void
  startStore: (spool: Spool, printer: Printer, printerSlot: number, grams?: number, nodeId?: string) => void
  /** Relocate a stored spool from its slot into another storage unit. */
  startMove: (spool: Spool, from: NodeLocation, destNodeId: string) => void
  /** `fromOrder`: spools that don't fit (or get cancelled) go to "In my hand" instead of being dropped. */
  startPlace: (draft: SpoolDraft, preferredNodeId?: string, opts?: { fromOrder?: boolean }) => void
  /** Spools of the last place batch that are still waiting for a destination. */
  overflow: PlaceOverflow | null
  /** Send the waiting spools to an existing unit, or into a brand-new library. */
  placeOverflow: (target: { nodeId: string } | { newLibraryName: string }) => void
  /** Drop the waiting spools — they were never created, so nothing is left behind. */
  dismissOverflow: () => void
  /** Queue stored spools to be picked out and sent to a dryer chamber. */
  startDryerPick: (entries: { spool: Spool; from: NodeLocation; dryerId: string; chamberId: string }[]) => void
  /** Queue spools sitting in a dryer to be put back into storage. */
  startStoreFromDryer: (spools: Spool[], nodeId?: string) => void
  /** Spools already queued for each dryer chamber (keyed by chamber id). */
  queuedForChamber: (chamberId: string) => number
  /**
   * Drop one spool from a queue without deleting it. Removing a dryer-bound
   * pick frees its reserved dryer slot (dryer counts derive from the queue). */
  removeItem: (spoolId: string, view: QueueView) => void
  /**
   * Redirect a queued store/place item into a different storage unit. Recomputes
   * a slot in the chosen unit (balanced for a paternoster, linear for a shelf,
   * appended for a library) while reserving the other queued placements so they
   * don't collide. Only affects in-items (out-items have no storage destination). */
  reassignItemNode: (spoolId: string, nodeId: string) => void
  /** Edit a queued spool's details (color, material, weight…) without leaving the queue. */
  updateItemSpool: (spoolId: string, changes: Partial<Spool>) => void
  /**
   * Manual shelf placement: immediately commit ONE queued in-item into an
   * explicit slot the user tapped — no motion, no "Start" press — and drop it
   * from the queue. Leaves the remaining queued spools waiting. */
  assignItemToSlot: (spoolId: string, nodeId: string, shelf: number, slot: number) => void
  cancel: () => void
  /**
   * Start a guided pick for a confirmed order right away, routed like a normal
   * queue run. Returns false (and does nothing) while another operation runs.
   */
  runPickOrder: (items: PendingItem[]) => boolean
  /** Save the queue under Jobs, to be started later from any device. */
  sendToJobs: () => void
  /** Start a saved job. Returns false (and does nothing) while something runs or it needs attention. */
  startJob: (id: string) => boolean
  /** Take a saved job back into the queue on this device, to change it. */
  editJob: (id: string) => void
  /** Spools waiting in a saved job. */
  inJobs: Set<string>
  /** commit both assembled queues to the machine (take-out first, then place-in) */
  run: () => void
  /**
   * Cross-tab bridge for "act on this spool" from the All Filament In Storage
   * tab: the inventory view records a spool+location here and switches to Home,
   * where HomeView consumes it to open the action hub (load / take out).
   */
  inspectRequest: { spool: Spool; loc: NodeLocation } | null
  requestInspect: (spool: Spool, loc: NodeLocation) => void
  consumeInspect: () => void
  /**
   * Cross-area bridge for "act on this PRINTER slot" from the Printers area,
   * which shows the loaded-spool grid but not the pick/take-off dialogs. HomeView
   * consumes it exactly as a direct slot tap: empty slot → spool browser to pick
   * into it, loaded slot → take-off dialog.
   */
  slotRequest: { printerId: string; slot: number } | null
  requestSlot: (printerId: string, slot: number) => void
  consumeSlot: () => void
}

const FlowContext = createContext<FlowContextValue | null>(null)

// Filament-only slot chooser, shared with the store's "different slot" re-pick.
const pickDestination = pickFilamentDestination

/** A queue entry as it is saved in a job: the spool by id, since it can change while the job waits. */
function toJobItem({ spool, ...item }: PendingItem): FilamentJobItem {
  // A new spool's weight is on its record; the copy would undo a later change to it.
  return { ...item, spoolId: spool.id, ...(item.isNew ? { grams: undefined } : {}) }
}

function fromJobItems(items: FilamentJobItem[], state: AppState): PendingItem[] {
  return items.flatMap(({ spoolId, ...item }) => {
    const spool = state.spools[spoolId]
    return spool ? [{ ...item, spool }] : []
  })
}

/** Empty draft state: both queues empty, showing the place-in tab. */
const EMPTY: FlowState = { inItems: [], outItems: [], view: "in" }

export function FlowProvider({ children }: { children: ReactNode }) {
  const { state, dispatch } = useStore()
  const [draft, setDraft] = useState<FlowState>(EMPTY)
  const [overflow, setOverflow] = useState<PlaceOverflow | null>(null)
  // Pending "act on this spool" request handed off from the inventory tab.
  const [inspectRequest, setInspectRequest] = useState<{ spool: Spool; loc: NodeLocation } | null>(null)
  // Pending "act on this printer slot" request handed off from the Printers area.
  const [slotRequest, setSlotRequest] = useState<{ printerId: string; slot: number } | null>(null)
  // Queued in-items including placements made earlier in the same event (e.g.
  // receiving a whole order calls startPlace once per item before React
  // re-renders), so each spool reserves its slot and none can share one.
  const pendingInRef = useRef<PendingItem[]>(draft.inItems)
  pendingInRef.current = draft.inItems

  // ----- external dispense queue runner -----
  // Requests arrive from the printer API (written into the shared doc). Any open
  // PAX screen runs them, and the whole lifecycle is derived from SHARED STATE
  // only — no refs — so it survives reloads and works across devices:
  //
  //   pending  -> START_DISPENSE (atomic: running + job)  -> running
  //   running  + target slot now empty                    -> done
  //   running  + no job + slot still full                 -> error (interrupted)
  //
  // Marking a request "running" persists, so it doubles as a cross-device mutex:
  // a second screen sees one already running and won't start another.

  // Start the oldest pending request when the machine is free and nothing else
  // is mid-dispense.
  useEffect(() => {
    if (state.job) return
    if (state.dispenseRequests.some((r) => r.status === "running")) return
    const pending = state.dispenseRequests.find((r) => r.status === "pending")
    if (!pending) return

    const node = state.nodes.find((n) => n.id === pending.nodeId)
    const spoolId = node?.slots[pending.shelf]?.[pending.slot] ?? null
    const spool = spoolId ? state.spools[spoolId] : null
    if (!node || !spoolId || !spool) {
      dispatch({
        type: "UPDATE_DISPENSE",
        id: pending.id,
        changes: { status: "error", error: "That slot is now empty — nothing to dispense." },
      })
      return
    }

    // SAFETY: never start motion on a carousel that has lost its position. An
    // external request must not be the thing that makes a stopped machine move
    // again; the operator has to home it (via the position-lost dialog) first.
    // Fail the request so the printer can resubmit afterwards.
    if (node.machine.fault || !node.machine.homed) {
      dispatch({
        type: "UPDATE_DISPENSE",
        id: pending.id,
        changes: { status: "error", error: "Carousel position is unknown — home it in PAX, then resubmit." },
      })
      return
    }

    // A dispense is a retrieve-to-hand: rotate to the slot and take the spool
    // out. The printer's own load sequence pulls it in from there. Atomic start
    // guarantees there's never a "running" render without a live job.
    const item: QueueItem = { spoolId, nodeId: pending.nodeId, shelf: pending.shelf, slot: pending.slot, done: false }
    dispatch({ type: "START_DISPENSE", id: pending.id, item })
  }, [state.job, state.dispenseRequests, state.nodes, state.spools, dispatch])

  // Resolve the running request from shared state. Because the start is atomic,
  // any "running" request seen WITHOUT a live job has lost its operation (the
  // running screen reloaded, or the operator cancelled) — recover by erroring so
  // the printer can resubmit rather than hanging forever.
  useEffect(() => {
    if (state.job) return // an operation is live; wait for it to finish
    const running = state.dispenseRequests.find((r) => r.status === "running")
    if (!running) return

    const node = state.nodes.find((n) => n.id === running.nodeId)
    const slotSpool = node?.slots[running.shelf]?.[running.slot] ?? null
    const emptied = running.spoolId ? slotSpool !== running.spoolId : slotSpool == null
    dispatch({
      type: "UPDATE_DISPENSE",
      id: running.id,
      changes: emptied
        ? { status: "done" }
        : { status: "error", error: "Operation ended before the spool was taken out — resubmit to retry." },
    })
  }, [state.job, state.dispenseRequests, state.nodes, dispatch])

  // A saved job is marked as started while it runs. Once this tab has no operation
  // left (finished, cancelled, or the page was reloaded) what remains of the job
  // is ready to start again, and a finished one goes away.
  useEffect(() => {
    if (state.job || state.pendingJobs.length > 0) return
    for (const job of savedJobs(state)) {
      if (!job.startedAt || job.startedBy !== thisTabId()) continue
      const rest = remainingJob(state, job)
      dispatch(rest ? { type: "FILAMENT_JOB_SAVE", job: rest } : { type: "FILAMENT_JOB_REMOVE", id: job.id })
    }
  }, [state, dispatch])

  const value = useMemo<FlowContextValue>(() => {
    const { inItems, outItems, view } = draft
    const hasAny = inItems.length > 0 || outItems.length > 0
    const allItems = [...inItems, ...outItems]
    const jobs = savedJobs(state)
    const jobItems = jobs.flatMap((j) => [...j.inItems, ...j.outItems])
    const jobSlots = jobReservedSlots(state)
    const filamentNodes = nodesForSystem(state, "filament")
    const isLibraryNode = (id: string) => (filamentNodes.find((n) => n.id === id)?.type ?? "paternoster") === "library"

    // Only a real filament unit can pin placement to itself; anything else
    // (no id, a hardware rack) falls back to balanced auto-placement.
    const strictTarget = (nodeId?: string) => (nodeId && filamentNodes.some((n) => n.id === nodeId) ? nodeId : undefined)

    /**
     * Find slots for spools `startIndex .. startIndex+count-1` of a draft. With a
     * target unit, every slot must be IN that unit — the loop stops at the first
     * spool that doesn't fit, and the caller turns the rest into `overflow`.
     * Spool records are only minted for spools that actually got a slot, so a
     * full carousel never leaves slot-less ghost spools in the inventory.
     */
    const buildPlacements = (
      draftSpool: SpoolDraft,
      startIndex: number,
      count: number,
      targetNodeId: string | undefined,
      existing: PendingItem[],
      libraryRowLen?: number,
    ): PendingItem[] => {
      const created: PendingItem[] = []
      const toLibrary = !!targetNodeId && (libraryRowLen != null || isLibraryNode(targetNodeId))
      for (let k = 0; k < count; k++) {
        // Each physical spool in a batch keeps its OWN minted QR/tag id (the Nth
        // of draft.tagIds), so every spool stays individually scannable.
        const fields = draftToSpoolFields(draftSpool, startIndex + k)
        const reserved = [
          ...jobSlots,
          ...[...existing, ...created].map((i) => ({ nodeId: i.nodeId, shelf: i.shelf, slot: i.slot })),
        ]
        let dest: SlotRef | null
        if (toLibrary && targetNodeId) {
          // A library is one unbounded row: append after its spools and after any
          // queued placements, so two queued spools never share an index.
          const rowLen = libraryRowLen ?? state.nodes.find((n) => n.id === targetNodeId)?.slots[0]?.length ?? 0
          const after = reserved.filter((r) => r.nodeId === targetNodeId).map((r) => r.slot + 1)
          dest = { nodeId: targetNodeId, shelf: 0, slot: Math.max(rowLen, ...after) }
        } else {
          dest = pickDestination(state, fields.grams, reserved, targetNodeId, fields.containerId)
          if (dest && targetNodeId && dest.nodeId !== targetNodeId) dest = null
        }
        if (!dest) break
        const spool: Spool = { id: newId("spool"), createdAt: Date.now(), ...fields }
        created.push({ spool, nodeId: dest.nodeId, shelf: dest.shelf, slot: dest.slot, grams: spool.grams, isNew: true })
      }
      return created
    }

    const commitPlacements = (created: PendingItem[]) => {
      if (created.length === 0) return
      pendingInRef.current = [...pendingInRef.current, ...created]
      // The queue lives in this page only. Until a spool is confirmed in its slot
      // it counts as in the hand, so a reload can't leave it without a place.
      const inHandSince = Date.now()
      for (const it of created) dispatch({ type: "UPSERT_SPOOL", spool: { ...it.spool, inHandSince } })
      setDraft((prev) => ({ ...prev, view: "in", inItems: [...prev.inItems, ...created] }))
    }

    /** Rollback for a never-stored new spool: order spools go to the hand, others are deleted. */
    const releaseNew = (it: PendingItem) => {
      if (!it.isNew) return
      const placed = state.nodes.some((n) => n.slots.some((row) => row.includes(it.spool.id)))
      if (placed) return
      if (it.fromOrder) dispatch({ type: "UPDATE_SPOOL", id: it.spool.id, changes: { inHandSince: Date.now() } })
      else dispatch({ type: "DELETE_SPOOL", id: it.spool.id })
    }

    /** Hand both queues to the machine: take-out first, then place-in. */
    const runItems = (taking: PendingItem[], placing: PendingItem[]) => {
      // Route a set of pending items by proximity within each motorized
      // carousel so the job grabs the nearest queued shelf first; manual
      // shelves/libraries keep a stable order.
      // With one-way rotation on, each node's route is a single sweep in the fixed
      // direction. The store run is routed from where the pick run leaves the
      // carousel, so it keeps sweeping forward instead of starting over.
      let nodePos = queueNodePositions(state)
      const toQueueItems = (items: PendingItem[]): QueueItem[] => {
        const ordered = orderQueueItems(items, nodePos)
        nodePos = advanceNodePositions(nodePos, ordered)
        return ordered.map((i) => ({
          spoolId: i.spool.id,
          nodeId: i.nodeId,
          shelf: i.shelf,
          slot: i.slot,
          printerId: i.printerId,
          printerSlot: i.printerSlot,
          dryerId: i.dryerId,
          dryerChamberId: i.dryerChamberId,
          deleteAfter: i.deleteAfter,
          from: i.from,
          grams: i.grams,
          done: false,
        }))
      }

      // In-items into a library have no physical location to travel to, so they
      // commit INSTANTLY here (no motion overlay, no confirm) — mirroring the
      // Add-to-library flow. Everything else becomes a moving job item.
      const inJobItems = placing.filter((it) => {
        const node = state.nodes.find((n) => n.id === it.nodeId)
        if (!node || (node.type ?? "paternoster") !== "library") return true
        if (it.printerId != null && it.printerSlot != null) {
          dispatch({ type: "SET_PRINTER_SLOT", printerId: it.printerId, slot: it.printerSlot, spoolId: null })
        }
        if (it.from) {
          dispatch({
            type: "SET_STORAGE_SLOT",
            nodeId: it.from.nodeId,
            shelf: it.from.shelf,
            slot: it.from.slot,
            spoolId: null,
          })
        }
        if (typeof it.grams === "number") {
          dispatch({ type: "UPDATE_SPOOL", id: it.spool.id, changes: { grams: it.grams } })
        }
        // Always append: the queued index can be stale once earlier items in
        // this batch have grown the row (see SET_STORAGE_SLOT library branch).
        dispatch({
          type: "SET_STORAGE_SLOT",
          nodeId: it.nodeId,
          shelf: 0,
          slot: Number.MAX_SAFE_INTEGER,
          spoolId: it.spool.id,
        })
        return false
      })

      const jobs: ActiveJob[] = []
      // Take-out first, then place-in — one whole job at a time, no interleaving.
      if (taking.length > 0) jobs.push({ mode: "pick", items: toQueueItems(taking), currentIndex: 0 })
      if (inJobItems.length > 0) jobs.push({ mode: "store", items: toQueueItems(inJobItems), currentIndex: 0 })

      if (jobs.length > 0) dispatch({ type: "START_JOBS", jobs })
    }

    return {
      flow: hasAny ? draft : null,
      inItems,
      outItems,
      view,
      setView: (v) => setDraft((prev) => ({ ...prev, view: v })),

      queuedStorage: (nodeId: string) =>
        allItems.filter((i) => i.nodeId === nodeId).map((i) => ({ shelf: i.shelf, slot: i.slot })),
      queuedPrinterSlots: (printerId: string) =>
        [...allItems, ...jobItems]
          .filter((i) => i.printerId === printerId && i.printerSlot != null)
          .map((i) => i.printerSlot!),

      startPick(spool, from, printer, printerSlot) {
        setDraft((prev) => {
          if (prev.outItems.some((i) => i.spool.id === spool.id)) return prev
          return {
            ...prev,
            view: "out",
            outItems: [
              ...prev.outItems,
              { spool, nodeId: from.nodeId, shelf: from.shelf, slot: from.slot, printerId: printer.id, printerSlot },
            ],
          }
        })
      },

      startRetrieve(spool, from, opts) {
        setDraft((prev) => {
          if (prev.outItems.some((i) => i.spool.id === spool.id)) return prev
          // No printerId/printerSlot → the spool comes out to the user's hand.
          return {
            ...prev,
            view: "out",
            outItems: [
              ...prev.outItems,
              {
                spool,
                nodeId: from.nodeId,
                shelf: from.shelf,
                slot: from.slot,
                ...(opts?.deleteAfter ? { deleteAfter: true } : {}),
              },
            ],
          }
        })
      },

      startStore(spool, printer, printerSlot, grams, nodeId) {
        setDraft((prev) => {
          if (prev.inItems.some((i) => i.spool.id === spool.id)) return prev
          const reserved = [
            ...jobSlots,
            ...prev.inItems.map((i) => ({ nodeId: i.nodeId, shelf: i.shelf, slot: i.slot })),
          ]
          // Size the destination search by the override the user just entered so a
          // paternoster balances around the real stored weight, not the old one.
          const dest = pickDestination(state, grams ?? spool.grams, reserved, nodeId, spool.containerId)
          if (!dest) return prev
          return {
            ...prev,
            view: "in",
            inItems: [
              ...prev.inItems,
              { spool, nodeId: dest.nodeId, shelf: dest.shelf, slot: dest.slot, printerId: printer.id, printerSlot, grams },
            ],
          }
        })
      },

      startMove(spool, from, destNodeId) {
        setDraft((prev) => {
          if (prev.inItems.some((i) => i.spool.id === spool.id)) return prev
          const reserved = [
            ...jobSlots,
            ...prev.inItems.map((i) => ({ nodeId: i.nodeId, shelf: i.shelf, slot: i.slot })),
          ]
          // Find a slot in the chosen destination unit; the source slot is still
          // occupied so it can never be picked as the destination.
          const dest = pickDestination(state, spool.grams, reserved, destNodeId, spool.containerId)
          if (!dest) return prev
          // A move is a store from the hand (no printer) that also clears `from`.
          return {
            ...prev,
            view: "in",
            inItems: [...prev.inItems, { spool, nodeId: dest.nodeId, shelf: dest.shelf, slot: dest.slot, from }],
          }
        })
      },

      startPlace(draftSpool, preferredNodeId, opts) {
        // A draft may request several identical spools; each gets its own slot in
        // the chosen unit (the one the user is on). Spools that don't fit are NOT
        // silently dropped or spilled elsewhere — they become `overflow` and the
        // operator is asked where they should go.
        // `quantity` is a form-only field and never stored on a spool.
        const count = Math.max(1, Math.round(draftSpool.quantity ?? 1))
        const target = strictTarget(preferredNodeId)
        const fromOrder = !!opts?.fromOrder
        const created = buildPlacements(draftSpool, 0, count, target, pendingInRef.current).map((it) =>
          fromOrder ? { ...it, fromOrder: true } : it,
        )
        commitPlacements(created)
        if (created.length < count && fromOrder) {
          // An order is received item by item, so one overflow prompt would be
          // overwritten by the next. Put what doesn't fit in the hand instead.
          for (let k = created.length; k < count; k++) {
            const fields = draftToSpoolFields(draftSpool, k)
            dispatch({
              type: "UPSERT_SPOOL",
              spool: { id: newId("spool"), createdAt: Date.now(), ...fields, inHandSince: Date.now() },
            })
          }
        } else if (created.length < count) {
          setOverflow({
            draft: draftSpool,
            startIndex: created.length,
            remaining: count - created.length,
            total: count,
            fromNodeId: target,
          })
        }
      },

      overflow,
      placeOverflow(target) {
        if (!overflow) return
        let nodeId: string
        let libraryRowLen: number | undefined
        if ("newLibraryName" in target) {
          // Create the library with a known id so this batch can target it now,
          // before the store re-renders with the new unit.
          nodeId = newId("node")
          dispatch({
            type: "ADD_NODE",
            id: nodeId,
            name: target.newLibraryName.trim() || "Library",
            nodeType: "library",
            system: "filament",
            storage: { shelves: 1, slotsPerShelf: 1 },
          })
          libraryRowLen = 0
        } else {
          nodeId = target.nodeId
        }
        const created = buildPlacements(overflow.draft, overflow.startIndex, overflow.remaining, nodeId, pendingInRef.current, libraryRowLen)
        commitPlacements(created)
        const left = overflow.remaining - created.length
        setOverflow(
          left > 0
            ? { ...overflow, startIndex: overflow.startIndex + created.length, remaining: left, fromNodeId: nodeId }
            : null,
        )
      },
      dismissOverflow: () => setOverflow(null),

      startDryerPick(entries) {
        setDraft((prev) => {
          const queued = new Set(prev.outItems.map((i) => i.spool.id))
          const added: PendingItem[] = entries
            .filter((e) => !queued.has(e.spool.id))
            .map((e) => ({
              spool: e.spool,
              nodeId: e.from.nodeId,
              shelf: e.from.shelf,
              slot: e.from.slot,
              dryerId: e.dryerId,
              dryerChamberId: e.chamberId,
            }))
          if (added.length === 0) return prev
          return { ...prev, view: "out", outItems: [...prev.outItems, ...added] }
        })
      },

      startStoreFromDryer(spools, nodeId) {
        setDraft((prev) => {
          const created: PendingItem[] = []
          for (const spool of spools) {
            if (prev.inItems.some((i) => i.spool.id === spool.id)) continue
            const reserved = [
              ...jobSlots,
              ...[...prev.inItems, ...created].map((i) => ({ nodeId: i.nodeId, shelf: i.shelf, slot: i.slot })),
            ]
            const dest = pickDestination(state, spool.grams, reserved, nodeId, spool.containerId)
            if (!dest) break
            // Stored from the hand; the store commit removes it from its dryer.
            created.push({ spool, nodeId: dest.nodeId, shelf: dest.shelf, slot: dest.slot })
          }
          if (created.length === 0) return prev
          return { ...prev, view: "in", inItems: [...prev.inItems, ...created] }
        })
      },

      queuedForChamber: (chamberId: string) =>
        [...outItems, ...jobs.flatMap((j) => j.outItems)].filter((i) => i.dryerChamberId === chamberId).length,

      removeItem(spoolId, from) {
        const item = (from === "in" ? inItems : outItems).find((i) => i.spool.id === spoolId)
        if (!item) return
        // A brand-new spool that was only drafted here was never stored anywhere,
        // so roll it back like Cancel does. Every existing spool stays untouched.
        releaseNew(item)
        setDraft((prev) => {
          const next =
            from === "in"
              ? { ...prev, inItems: prev.inItems.filter((i) => i.spool.id !== spoolId) }
              : { ...prev, outItems: prev.outItems.filter((i) => i.spool.id !== spoolId) }
          if (next.inItems.length === 0 && next.outItems.length === 0) return EMPTY
          // Jump to the other queue if this one just became empty.
          if (from === "in" && next.inItems.length === 0) next.view = "out"
          if (from === "out" && next.outItems.length === 0) next.view = "in"
          return next
        })
      },

      reassignItemNode(spoolId, nodeId) {
        setDraft((prev) => {
          const item = prev.inItems.find((i) => i.spool.id === spoolId)
          if (!item || item.nodeId === nodeId) return prev
          // Reserve every OTHER queued placement so the new slot doesn't collide.
          const reserved = [
            ...jobSlots,
            ...prev.inItems
              .filter((i) => i.spool.id !== spoolId)
              .map((i) => ({ nodeId: i.nodeId, shelf: i.shelf, slot: i.slot })),
          ]
          const dest = pickDestination(state, item.grams ?? item.spool.grams, reserved, nodeId, item.spool.containerId)
          // If the chosen unit is full there's nowhere to go — keep the old slot.
          if (!dest || dest.nodeId !== nodeId) return prev
          return {
            ...prev,
            inItems: prev.inItems.map((i) =>
              i.spool.id === spoolId ? { ...i, nodeId: dest.nodeId, shelf: dest.shelf, slot: dest.slot } : i,
            ),
          }
        })
      },

      updateItemSpool(spoolId, changes) {
        dispatch({ type: "UPDATE_SPOOL", id: spoolId, changes })
        // Queued items carry their own spool snapshot (and a weight override for
        // place/store), so patch those too or the tray and Start keep stale data.
        const patch = (list: PendingItem[]) =>
          list.map((i) =>
            i.spool.id === spoolId
              ? {
                  ...i,
                  spool: { ...i.spool, ...changes },
                  grams: typeof i.grams === "number" && typeof changes.grams === "number" ? changes.grams : i.grams,
                }
              : i,
          )
        setDraft((prev) => ({ ...prev, inItems: patch(prev.inItems), outItems: patch(prev.outItems) }))
      },

      assignItemToSlot(spoolId, nodeId, shelf, slot) {
        const item = draft.inItems.find((i) => i.spool.id === spoolId)
        if (!item) return
        // Replicate the single-item store/place commit (see CONFIRM_STOP): clear
        // the printer slot it was loaded on, empty the source slot if it's a move,
        // apply any weight override, then drop it into the tapped storage slot.
        if (item.printerId != null && item.printerSlot != null) {
          dispatch({ type: "SET_PRINTER_SLOT", printerId: item.printerId, slot: item.printerSlot, spoolId: null })
        }
        if (item.from) {
          dispatch({
            type: "SET_STORAGE_SLOT",
            nodeId: item.from.nodeId,
            shelf: item.from.shelf,
            slot: item.from.slot,
            spoolId: null,
          })
        }
        if (typeof item.grams === "number") {
          dispatch({ type: "UPDATE_SPOOL", id: item.spool.id, changes: { grams: item.grams } })
        }
        dispatch({ type: "SET_STORAGE_SLOT", nodeId, shelf, slot, spoolId: item.spool.id })
        setDraft((prev) => ({ ...prev, inItems: prev.inItems.filter((i) => i.spool.id !== spoolId) }))
      },

      runPickOrder(items) {
        if (state.job || items.length === 0) return false
        const ordered = orderQueueItems(items, queueNodePositions(state))
        const job: ActiveJob = {
          mode: "pick",
          currentIndex: 0,
          items: ordered.map((i) => ({
            spoolId: i.spool.id,
            nodeId: i.nodeId,
            shelf: i.shelf,
            slot: i.slot,
            printerId: i.printerId,
            printerSlot: i.printerSlot,
            done: false,
          })),
        }
        dispatch({ type: "START_JOBS", jobs: [job] })
        return true
      },

      cancel() {
        // Roll back any brand-new spools created for an un-run "place" that never
        // made it into a slot, so cancelling leaves no orphans in the registry.
        for (const it of inItems) releaseNew(it)
        pendingInRef.current = []
        setOverflow(null)
        setDraft(EMPTY)
      },

      run() {
        if (!hasAny) return
        runItems(outItems, inItems)
        setDraft(EMPTY)
      },

      sendToJobs() {
        if (!hasAny) return
        dispatch({
          type: "FILAMENT_JOB_SAVE",
          job: {
            id: newId("job"),
            createdAt: Date.now(),
            outItems: outItems.map(toJobItem),
            inItems: inItems.map(toJobItem),
          },
        })
        pendingInRef.current = []
        setDraft(EMPTY)
      },

      startJob(id) {
        const job = state.filamentJobs[id]
        if (!job || state.job || state.pendingJobs.length > 0 || jobs.some((j) => j.startedAt)) return false
        const lines = resolveJob(state, job)
        const ready = lines.filter((l) => l.status === "ready")
        if (ready.length === 0 || lines.some((l) => l.status === "blocked")) return false
        // Save it with the places it will use, so what remains can be told afterwards.
        const started: FilamentJob = {
          ...job,
          outItems: ready.filter((l) => l.side === "out").map((l) => l.item),
          inItems: ready.filter((l) => l.side === "in").map((l) => l.item),
          startedAt: Date.now(),
          startedBy: thisTabId(),
        }
        dispatch({ type: "FILAMENT_JOB_SAVE", job: started })
        runItems(fromJobItems(started.outItems, state), fromJobItems(started.inItems, state))
        return true
      },

      editJob(id) {
        const job = state.filamentJobs[id]
        if (!job || job.startedAt) return
        const lines = resolveJob(state, job).filter((l) => l.status !== "done")
        const queued = new Set(allItems.map((i) => i.spool.id))
        const back = (side: "in" | "out") =>
          fromJobItems(lines.filter((l) => l.side === side).map((l) => l.item), state).filter((i) => !queued.has(i.spool.id))
        const inBack = back("in")
        const outBack = back("out")
        pendingInRef.current = [...pendingInRef.current, ...inBack]
        setDraft((prev) => ({
          view: outBack.length > 0 ? "out" : inBack.length > 0 ? "in" : prev.view,
          inItems: [...prev.inItems, ...inBack],
          outItems: [...prev.outItems, ...outBack],
        }))
        dispatch({ type: "FILAMENT_JOB_REMOVE", id })
      },

      inJobs: new Set(jobItems.map((i) => i.spoolId)),

      inspectRequest,
      requestInspect: (spool, loc) => setInspectRequest({ spool, loc }),
      consumeInspect: () => setInspectRequest(null),

      slotRequest,
      requestSlot: (printerId, slot) => setSlotRequest({ printerId, slot }),
      consumeSlot: () => setSlotRequest(null),
    }
  }, [draft, overflow, state, dispatch, inspectRequest, slotRequest])

  return (
    <FlowContext.Provider value={value}>
      {children}
      <PlaceOverflowDialog />
    </FlowContext.Provider>
  )
}

export function useFlow() {
  const ctx = useContext(FlowContext)
  if (!ctx) throw new Error("useFlow must be used within FlowProvider")
  return ctx
}
