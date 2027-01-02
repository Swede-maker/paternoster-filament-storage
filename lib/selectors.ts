import type {
  AppState,
  HardwarePart,
  NodeType,
  Printer,
  Spool,
  StorageLocation,
  StorageNode,
  SystemKind,
} from "./types"
import { printerAmsUnits } from "./filament"
import { oneWayStep } from "./balance"

/** The area currently shown; defaults to filament for older saves. */
export function activeArea(state: AppState): SystemKind {
  return state.settings.activeArea === "hardware" ? "hardware" : "filament"
}

/** A node's tracking area, defaulting to filament for legacy nodes. */
export function nodeSystem(node: StorageNode): SystemKind {
  return node.system === "hardware" ? "hardware" : "filament"
}

/** All storage units belonging to one area. */
export function nodesForSystem(state: AppState, system: SystemKind): StorageNode[] {
  return state.nodes.filter((n) => nodeSystem(n) === system)
}

/** Storage units in a given area (defaults to the currently-shown area). */
export function areaNodes(state: AppState, system: SystemKind = activeArea(state)): StorageNode[] {
  return nodesForSystem(state, system)
}

export interface Stats {
  totalSlots: number
  usedSlots: number
  emptySlots: number
  /** Filament only: empty spools take a slot but add nothing here. */
  totalGrams: number
}

/** Filament on a spool; an empty spool's `grams` is the spool itself. */
function filamentGrams(spool: Spool | undefined): number {
  return spool && !spool.empty ? spool.grams : 0
}

/** Total physical slots in a node (sums the actual per-shelf row lengths, so
 *  jagged shelf layouts are counted correctly). */
export function nodeSlotCount(node: StorageNode): number {
  return node.slots.reduce((sum, row) => sum + row.length, 0)
}

/** Display label for a shelf: its custom name, or "Shelf N" when unnamed. */
export function shelfLabel(node: StorageNode, shelf: number): string {
  return node.shelfMeta?.[shelf]?.name?.trim() || `Shelf ${shelf + 1}`
}

/** The physical area for a shelf: its own area, falling back to the node area. */
export function shelfArea(node: StorageNode, shelf: number): string | undefined {
  return node.shelfMeta?.[shelf]?.area?.trim() || node.area?.trim() || undefined
}

/** A stored spool together with the node + location it sits in. */
export interface StoredEntry {
  spool: Spool
  nodeId: string
  nodeName: string
  nodeType: NodeType
  /** Physical area of the shelf it's on (falls back to the node area). */
  area?: string
  /** Display name of the shelf (custom name or "Shelf N"). */
  shelfName: string
  loc: StorageLocation
}

/** Current carousel position + shelf count for a node, to route by proximity. */
export interface NodePosition {
  currentShelf: number
  shelves: number
  /**
   * Fixed index step when the carousel may only turn one way (see
   * Settings.oneWayRotation); null/absent = shortest way round.
   */
  step?: 1 | -1 | null
}

/**
 * Steps between two shelves on the loop: the shorter direction, or — when the
 * carousel may only turn one way — the distance travelling in `step`.
 */
export function loopSteps(from: number, to: number, shelves: number, step?: 1 | -1 | null): number {
  if (shelves <= 0) return 0
  const up = (((to - from) % shelves) + shelves) % shelves
  if (step === 1) return up
  if (step === -1) return (shelves - up) % shelves
  return Math.min(up, shelves - up)
}

/**
 * Build the per-node positions the queue planner routes from: every motorized
 * carousel, with its one-way step when that setting is on.
 */
export function queueNodePositions(state: AppState, nodes: StorageNode[] = state.nodes): Record<string, NodePosition> {
  const out: Record<string, NodePosition> = {}
  for (const n of nodes) {
    if ((n.type ?? "paternoster") !== "paternoster") continue
    out[n.id] = {
      currentShelf: n.machine.currentShelf,
      shelves: n.storage.shelves,
      step: oneWayStep(n, state.settings),
    }
  }
  return out
}

/**
 * Where each node's carousel will be parked after serving `items` in order, so
 * a following job (store after pick) is routed from there, not from the start.
 */
export function advanceNodePositions<T extends { nodeId: string; shelf: number }>(
  pos: Record<string, NodePosition>,
  items: T[],
): Record<string, NodePosition> {
  const next = { ...pos }
  for (const it of items) {
    if (next[it.nodeId]) next[it.nodeId] = { ...next[it.nodeId], currentShelf: it.shelf }
  }
  return next
}

/**
 * Order one node's items as a nearest-first route from `start`: repeatedly go to
 * whichever remaining item is closest to the current position (fewest shelves of
 * travel), so the carousel never rotates past a queued shelf only to come back
 * for it. Ties break toward the lower slot, then original insertion order.
 */
function nearestRoute<T extends { shelf: number; slot: number }>(
  group: { item: T; index: number }[],
  start: number,
  shelves: number,
  step?: 1 | -1 | null,
): T[] {
  // With a fixed direction, "nearest ahead" each time is exactly one sweep: every
  // queued shelf is served the first time it comes round, so the carousel never
  // passes one and has to go all the way round again for it.
  const remaining = [...group]
  const route: T[] = []
  let cur = start
  while (remaining.length > 0) {
    let bestI = 0
    let best = remaining[0]
    let bestDist = loopSteps(cur, best.item.shelf, shelves, step)
    for (let i = 1; i < remaining.length; i++) {
      const cand = remaining[i]
      const dist = loopSteps(cur, cand.item.shelf, shelves, step)
      const better =
        dist < bestDist ||
        (dist === bestDist &&
          (cand.item.slot < best.item.slot ||
            (cand.item.slot === best.item.slot && cand.index < best.index)))
      if (better) {
        best = cand
        bestDist = dist
        bestI = i
      }
    }
    remaining.splice(bestI, 1)
    route.push(best.item)
    cur = best.item.shelf
  }
  return route
}

/**
 * Order a queue of pick/store/place items so the user finishes one storage unit
 * before moving to the next — never hopping back and forth between locations.
 *
 * Nodes keep the order they first appear in the queue (so the unit you started
 * with stays first). Within each node, when the carousel's current position is
 * known (`nodePos`), items are ordered as a nearest-first route from where the
 * carousel already is, minimizing rotation. Without a position we fall back to a
 * stable shelf-then-slot order.
 */
export function orderQueueItems<T extends { nodeId: string; shelf: number; slot: number }>(
  items: T[],
  nodePos?: Record<string, NodePosition>,
): T[] {
  const nodeOrder: string[] = []
  const byNode = new Map<string, { item: T; index: number }[]>()
  items.forEach((item, index) => {
    if (!nodeOrder.includes(item.nodeId)) nodeOrder.push(item.nodeId)
    const group = byNode.get(item.nodeId) ?? []
    group.push({ item, index })
    byNode.set(item.nodeId, group)
  })

  const out: T[] = []
  for (const nodeId of nodeOrder) {
    const group = byNode.get(nodeId)!
    const pos = nodePos?.[nodeId]
    if (pos) {
      out.push(...nearestRoute(group, pos.currentShelf, pos.shelves, pos.step))
    } else {
      const sorted = [...group].sort((a, b) => {
        if (a.item.shelf !== b.item.shelf) return a.item.shelf - b.item.shelf
        if (a.item.slot !== b.item.slot) return a.item.slot - b.item.slot
        return a.index - b.index
      })
      out.push(...sorted.map((e) => e.item))
    }
  }
  return out
}

/** The node the storage UI is currently focused on (falls back to the first). */
export function activeNode(state: AppState): StorageNode {
  return state.nodes.find((n) => n.id === state.activeNodeId) ?? state.nodes[0]
}

export function getNode(state: AppState, nodeId: string): StorageNode | undefined {
  return state.nodes.find((n) => n.id === nodeId)
}

export function masterNode(state: AppState): StorageNode {
  return state.nodes.find((n) => n.role === "master") ?? state.nodes[0]
}

/** Aggregate stats across every FILAMENT node (the filament storage pool). Hardware
 *  units are excluded here — they have their own {@link getHardwareStats}. */
export function getStats(state: AppState): Stats {
  let totalSlots = 0
  let usedSlots = 0
  let totalGrams = 0
  for (const node of state.nodes) {
    if (nodeSystem(node) !== "filament") continue
    totalSlots += nodeSlotCount(node)
    for (const row of node.slots) {
      for (const spoolId of row) {
        if (spoolId) {
          usedSlots++
          totalGrams += filamentGrams(state.spools[spoolId])
        }
      }
    }
  }
  return { totalSlots, usedSlots, emptySlots: totalSlots - usedSlots, totalGrams }
}

/** Stats for a single node. */
export function getNodeStats(state: AppState, node: StorageNode): Stats {
  const totalSlots = nodeSlotCount(node)
  let usedSlots = 0
  let totalGrams = 0
  for (const row of node.slots) {
    for (const spoolId of row) {
      if (spoolId) {
        usedSlots++
        totalGrams += filamentGrams(state.spools[spoolId])
      }
    }
  }
  return { totalSlots, usedSlots, emptySlots: totalSlots - usedSlots, totalGrams }
}

/**
 * Weight (g) the carousel is carrying right now: the grams of every spool in
 * its slots, empty spools included. This is the live load the motor-speed weight compensation follows,
 * so it goes up when spools are stored and down when they are taken out.
 */
export function nodeLoadGrams(state: AppState, node: StorageNode): number {
  return node.slots.flat().reduce((sum, id) => sum + ((id && state.spools[id]?.grams) || 0), 0)
}

/** Every spool currently sitting in storage across ALL nodes. */
export function storedSpools(state: AppState): StoredEntry[] {
  const out: StoredEntry[] = []
  for (const node of state.nodes) {
    // Hardware units hold parts, not spools — keep them out of spool search.
    if (nodeSystem(node) !== "filament") continue
    for (let shelf = 0; shelf < node.slots.length; shelf++) {
      const row = node.slots[shelf]
      for (let slot = 0; slot < row.length; slot++) {
        const id = row[slot]
        if (id && state.spools[id]) {
          out.push({
            spool: state.spools[id],
            nodeId: node.id,
            nodeName: node.name,
            nodeType: node.type ?? "paternoster",
            area: shelfArea(node, shelf),
            shelfName: shelfLabel(node, shelf),
            loc: { shelf, slot },
          })
        }
      }
    }
  }
  return out
}

export function searchSpools(entries: StoredEntry[], query: string): StoredEntry[] {
  const q = query.trim().toLowerCase()
  if (!q) return entries
  return entries.filter(({ spool, nodeName, shelfName, loc }) => {
    // Only match on fields that are actually shown on the result card, so every
    // hit visibly relates to the query. Notably we do NOT search the shelf/node
    // `area` here: it isn't displayed in the picker, and users often name an
    // area after the materials they keep there (e.g. a "PLA/ABS" zone), which
    // made a material search surface unrelated spools stored in that area.
    const haystack = [
      spool.material,
      spool.brand,
      spool.colorName,
      spool.color,
      nodeName,
      shelfName,
      `shelf ${loc.shelf + 1}`,
      `slot ${loc.slot + 1}`,
    ]
      .join(" ")
      .toLowerCase()
    return haystack.includes(q)
  })
}

/** A spool that is currently loaded on a printer rather than sitting in storage. */
export interface LoadedEntry {
  spool: Spool
  printerId: string
  printerName: string
  printerKind: Printer["kind"]
  /** Flat slot index into `printer.loaded`. */
  index: number
  /** Human-readable slot, e.g. "1-1", "AMS Lite · 2", "T3", "Spool". */
  slotLabel: string
  /** Name of the AMS unit holding the spool; undefined for single/toolchanger. */
  unitName?: string
  /** 1-based slot within that AMS unit; undefined for single/toolchanger. */
  unitSlot?: number
}

/** Every spool currently loaded on ANY printer (AMS slot, toolhead, or single spool). */
export function loadedSpools(state: AppState): LoadedEntry[] {
  const out: LoadedEntry[] = []
  for (const printer of state.printers) {
    const units = printer.kind === "ams" ? printerAmsUnits(printer) : []
    for (let index = 0; index < printer.loaded.length; index++) {
      const id = printer.loaded[index]
      if (!id || !state.spools[id]) continue
      let unitName: string | undefined
      let unitSlot: number | undefined
      if (units.length) {
        let remaining = index
        for (const unit of units) {
          if (remaining < unit.slots) {
            unitName = unit.name
            unitSlot = remaining + 1
            break
          }
          remaining -= unit.slots
        }
      }
      out.push({
        spool: state.spools[id],
        printerId: printer.id,
        printerName: printer.name,
        printerKind: printer.kind,
        index,
        slotLabel: printerSlotLabel(printer, index),
        unitName,
        unitSlot,
      })
    }
  }
  return out
}

export function searchLoadedSpools(entries: LoadedEntry[], query: string): LoadedEntry[] {
  const q = query.trim().toLowerCase()
  if (!q) return entries
  return entries.filter(({ spool, printerName, slotLabel, unitName, printerKind }) => {
    const haystack = [
      spool.material,
      spool.brand,
      spool.colorName,
      spool.color,
      printerName,
      slotLabel,
      unitName ?? "",
      printerKind === "ams" ? "ams" : printerKind === "toolchanger" ? "tool" : "",
      "printer",
    ]
      .join(" ")
      .toLowerCase()
    return haystack.includes(q)
  })
}

export function activePrinter(state: AppState) {
  return state.printers.find((p) => p.id === state.activePrinterId) ?? null
}

/** Human-readable label for a printer slot index (AMS unit/slot or tool number). */
export function printerSlotLabel(
  printer: Pick<Printer, "kind" | "ams" | "slotsPerAms" | "amsUnits" | "toolheads">,
  index: number,
): string {
  if (printer.kind === "single") return "Spool"
  if (printer.kind === "toolchanger") return `T${index + 1}`
  // Walk the (possibly mixed-size, named) AMS units to find which unit this flat
  // slot index falls in, and its position within that unit.
  const units = printerAmsUnits(printer)
  let remaining = index
  // AMS units are numbered without the external holders of dual-nozzle printers.
  let amsNumber = 0
  for (let u = 0; u < units.length; u++) {
    const unit = units[u]
    if (!unit.external) amsNumber++
    if (remaining < unit.slots) {
      const slot = remaining + 1
      // An external holder is a single slot: its name says it all.
      if (unit.external) return unit.name
      // A unit with a custom name (anything other than the default "AMS N")
      // reads better as "Name · N"; otherwise keep the compact "unit-slot".
      const isDefaultName = unit.name === `AMS ${amsNumber}`
      return isDefaultName ? `${amsNumber}-${slot}` : `${unit.name} · ${slot}`
    }
    remaining -= unit.slots
  }
  // Index past the configured units (shouldn't happen) — fall back gracefully.
  return `${index + 1}`
}

// ---------------------------------------------------------------------------
// Dry reminders
// ---------------------------------------------------------------------------

const DAY_MS = 86_400_000

/** When a spool's dry reminder becomes due (ms epoch), or null if none set. */
export function reminderDueAt(spool: Spool): number | null {
  if (!spool.dryReminder) return null
  return spool.dryReminder.setAt + spool.dryReminder.days * DAY_MS
}

/** Whether a spool's dry reminder is currently due (overdue to dry). */
export function isReminderDue(spool: Spool, now: number = Date.now()): boolean {
  const due = reminderDueAt(spool)
  return due !== null && now >= due
}

/** Every spool whose dry reminder is due right now, most overdue first. */
export function dueReminders(state: AppState, now: number = Date.now()): Spool[] {
  return Object.values(state.spools)
    .filter((s) => isReminderDue(s, now))
    .sort((a, b) => (reminderDueAt(a) ?? 0) - (reminderDueAt(b) ?? 0))
}

// ---------------------------------------------------------------------------
// Hardware area
// ---------------------------------------------------------------------------

/** Total balance weight of a part box: pieces × per-piece grams. */
export function partWeightGrams(part: HardwarePart): number {
  return Math.max(0, part.count) * Math.max(0, part.perPieceWeightGrams)
}

/** Whether a part is at/below its configured low-stock threshold. */
export function isPartLow(part: HardwarePart): boolean {
  return typeof part.lowStockThreshold === "number" && part.count <= part.lowStockThreshold
}

/** Parts at/below their low-stock threshold (drives the nav badge + flags). */
export function lowStockParts(state: AppState): HardwarePart[] {
  return Object.values(state.parts ?? {}).filter(isPartLow)
}

/** A stored hardware part together with the node + location it sits in. */
export interface StoredPart {
  part: HardwarePart
  nodeId: string
  nodeName: string
  nodeType: NodeType
  area?: string
  shelfName: string
  loc: StorageLocation
}

/** Every hardware part currently sitting in a hardware-area node. */
export function storedParts(state: AppState): StoredPart[] {
  const out: StoredPart[] = []
  for (const node of state.nodes) {
    if (nodeSystem(node) !== "hardware") continue
    for (let shelf = 0; shelf < node.slots.length; shelf++) {
      const row = node.slots[shelf]
      for (let slot = 0; slot < row.length; slot++) {
        const id = row[slot]
        if (id && state.parts?.[id]) {
          out.push({
            part: state.parts[id],
            nodeId: node.id,
            nodeName: node.name,
            nodeType: node.type ?? "paternoster",
            area: shelfArea(node, shelf),
            shelfName: shelfLabel(node, shelf),
            loc: { shelf, slot },
          })
        }
      }
    }
  }
  return out
}

/** Free-text search over stored parts (name, category, tags, location). */
export function searchParts(entries: StoredPart[], query: string): StoredPart[] {
  const q = query.trim().toLowerCase()
  if (!q) return entries
  return entries.filter(({ part, nodeName, shelfName, loc }) => {
    const haystack = [
      part.name,
      part.category,
      part.colorName,
      ...part.tags,
      nodeName,
      shelfName,
      `shelf ${loc.shelf + 1}`,
      `slot ${loc.slot + 1}`,
    ]
      .join(" ")
      .toLowerCase()
    return haystack.includes(q)
  })
}

/** Aggregate slot stats for one area's nodes (used by hardware storage cards). */
export function getHardwareStats(state: AppState): Stats {
  let totalSlots = 0
  let usedSlots = 0
  let totalGrams = 0
  for (const node of state.nodes) {
    if (nodeSystem(node) !== "hardware") continue
    totalSlots += nodeSlotCount(node)
    for (const row of node.slots) {
      for (const id of row) {
        if (id && state.parts?.[id]) {
          usedSlots++
          totalGrams += partWeightGrams(state.parts[id])
        }
      }
    }
  }
  return { totalSlots, usedSlots, emptySlots: totalSlots - usedSlots, totalGrams }
}
