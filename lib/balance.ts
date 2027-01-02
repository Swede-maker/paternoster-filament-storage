import type { Container, Settings, StorageLocation, StorageNode } from "./types"

/**
 * The minimal shape the balance engine needs from whatever lives in a slot. Both
 * a filament {@link Spool} and a hardware part-box (its total weight =
 * count × per-piece grams) satisfy this, so the exact same placement math serves
 * both areas — a "20 bolts × 3g = 60g" box is balanced like a 60g spool.
 */
export interface BalanceOccupant {
  grams: number
  containerId?: string
}

/**
 * The carousel is a vertical loop (paternoster). Each shelf sits at an angle
 * around the drive axis. Keeping the center of mass close to the axis keeps the
 * motor load balanced, so we model every shelf's angle and pick placements that
 * minimize the magnitude of the summed weight vector.
 *
 * All balance math is per-node: each paternoster unit balances itself.
 */

type Spools = Record<string, BalanceOccupant>

/** Empty weight (g) of the container a spool sits in, or 0 for a bare spool. */
export function containerWeight(containerId: string | undefined, containers: Container[] = []): number {
  if (!containerId) return 0
  const c = containers.find((x) => x.id === containerId)
  return c && c.weightGrams > 0 ? c.weightGrams : 0
}

/**
 * The mass the carousel actually has to balance for a spool: its remaining
 * filament PLUS the empty weight of any storage container / dry box it sits in.
 * All balance math uses this instead of the bare `grams` so a heavy dry box is
 * accounted for when choosing the best-balanced slot.
 */
export function effectiveWeight(spool: BalanceOccupant, containers: Container[] = []): number {
  return spool.grams + containerWeight(spool.containerId, containers)
}

function shelfAngle(shelf: number, shelves: number): number {
  return (shelf / shelves) * Math.PI * 2
}

/** Total grams stored on each shelf of a node (filament + container weight). */
export function shelfWeights(node: StorageNode, spools: Spools, containers: Container[] = []): number[] {
  const { shelves } = node.storage
  const weights = new Array(shelves).fill(0)
  for (let s = 0; s < shelves; s++) {
    const row = node.slots[s] ?? []
    for (const spoolId of row) {
      if (spoolId && spools[spoolId]) weights[s] += effectiveWeight(spools[spoolId], containers)
    }
  }
  return weights
}

/** Magnitude of the center-of-mass vector for a given per-shelf weight array. */
export function imbalance(weights: number[]): number {
  const shelves = weights.length
  let x = 0
  let y = 0
  for (let s = 0; s < shelves; s++) {
    const a = shelfAngle(s, shelves)
    x += weights[s] * Math.cos(a)
    y += weights[s] * Math.sin(a)
  }
  return Math.hypot(x, y)
}

/**
 * Root-mean-square distance of every shelf from the average shelf weight
 * (grams). This is the same quantity the per-shelf balance warning and the
 * Rebalance planner judge, so placement minimizes it too — otherwise a queue of
 * new spools could land in a layout the Rebalance button immediately wants to
 * change.
 */
export function shelfSpread(weights: number[]): number {
  if (weights.length === 0) return 0
  const mean = weights.reduce((a, b) => a + b, 0) / weights.length
  const sumSq = weights.reduce((sum, w) => sum + (w - mean) * (w - mean), 0)
  return Math.sqrt(sumSq / weights.length)
}

/**
 * Weight given to the per-shelf spread in placement scores. It must dominate
 * the rotational term so spools fill the lightest shelves first (one per shelf
 * before doubling up), matching what the Rebalance planner aims for.
 */
const SPREAD_WEIGHT = 3

/**
 * Normalized horizontal position of a slot within a shelf, from -1 (far left)
 * through 0 (center) to +1 (far right). Used to keep the machine balanced
 * left-to-right and to prefer center slots first.
 */
export function slotOffset(slot: number, slotsPerShelf: number): number {
  const half = (slotsPerShelf - 1) / 2
  if (half <= 0) return 0
  return (slot - half) / half
}

/** Summed left/right moment across every filled slot in the node (grams). */
export function lateralMoment(node: StorageNode, spools: Spools, containers: Container[] = []): number {
  let moment = 0
  for (let s = 0; s < node.slots.length; s++) {
    const row = node.slots[s] ?? []
    for (let slot = 0; slot < row.length; slot++) {
      const id = row[slot]
      if (id && spools[id]) moment += effectiveWeight(spools[id], containers) * slotOffset(slot, row.length)
    }
  }
  return moment
}

/** All empty storage locations in a node. */
export function emptyLocations(node: StorageNode): StorageLocation[] {
  const out: StorageLocation[] = []
  for (let s = 0; s < node.slots.length; s++) {
    const row = node.slots[s] ?? []
    for (let slot = 0; slot < row.length; slot++) {
      if (!row[slot]) out.push({ shelf: s, slot })
    }
  }
  return out
}

/** Total free slots across a node. */
export function nodeFreeSlots(node: StorageNode): number {
  return emptyLocations(node).length
}

/**
 * Choose the empty slot in a node that keeps it most balanced when adding a
 * spool of `grams`. Balance has two axes:
 *   - rotational: the summed weight vector around the drive axis (per shelf),
 *   - lateral: the summed left/right moment across the shelf width (per slot).
 * Among equally balanced options we prefer center slots first, then shelves
 * with fewer spools, so the machine fills center-out and stays even side-to-side.
 */
export function bestBalancedSlot(
  node: StorageNode,
  spools: Spools,
  grams: number,
  exclude: StorageLocation[] = [],
  containers: Container[] = [],
): StorageLocation | null {
  const rowLen = (shelf: number) => (node.slots[shelf] ?? []).length
  const candidates = emptyLocations(node).filter(
    (loc) => !exclude.some((e) => e.shelf === loc.shelf && e.slot === loc.slot),
  )
  if (candidates.length === 0) return null

  const baseWeights = shelfWeights(node, spools, containers)
  let baseLateral = lateralMoment(node, spools, containers)
  // Account for reserved (queued) placements so multiple picks spread out.
  for (const e of exclude) {
    baseWeights[e.shelf] += grams
    baseLateral += grams * slotOffset(e.slot, rowLen(e.shelf))
  }

  const shelfFill = baseWeights.map((_, s) => (node.slots[s] ?? []).filter(Boolean).length)

  let best: StorageLocation | null = null
  let bestScore = Number.POSITIVE_INFINITY

  for (const loc of candidates) {
    const trial = [...baseWeights]
    trial[loc.shelf] += grams
    const off = slotOffset(loc.slot, rowLen(loc.shelf))
    const trialLateral = baseLateral + grams * off
    const score =
      shelfSpread(trial) * SPREAD_WEIGHT +
      imbalance(trial) +
      Math.abs(trialLateral) +
      Math.abs(off) * grams * 0.01 +
      shelfFill[loc.shelf] * 0.001
    if (score < bestScore - 1e-9) {
      bestScore = score
      best = loc
    }
  }
  return best
}

/**
 * First empty slot in a node scanning shelf-by-shelf, slot-by-slot (top-left to
 * bottom-right). Used for manual "dumb" shelf storage, which fills in order from
 * slot 1 upward rather than by any balance heuristic.
 */
export function firstEmptySlot(node: StorageNode, exclude: StorageLocation[] = []): StorageLocation | null {
  for (let s = 0; s < node.slots.length; s++) {
    const row = node.slots[s] ?? []
    for (let slot = 0; slot < row.length; slot++) {
      if (!row[slot] && !exclude.some((e) => e.shelf === s && e.slot === slot)) return { shelf: s, slot }
    }
  }
  return null
}

/**
 * Choose a slot for a node using the strategy that fits its type: paternosters
 * balance their load; manual shelf storage fills linearly from the first slot.
 */
export function bestSlotForNode(
  node: StorageNode,
  spools: Spools,
  grams: number,
  exclude: StorageLocation[] = [],
  containers: Container[] = [],
): StorageLocation | null {
  const type = node.type ?? "paternoster"
  // A library is an unbounded single row, so a placement always appends to the
  // end. Each already-queued placement (`exclude`) also appends, so offset past
  // them to keep queued slot indices distinct.
  if (type === "library") {
    const base = node.slots[0]?.length ?? 0
    return { shelf: 0, slot: base + exclude.length }
  }
  if (type === "shelf") return firstEmptySlot(node, exclude)
  return bestBalancedSlot(node, spools, grams, exclude, containers)
}

/**
 * Pick the best (node, slot) across a set of nodes for a new spool. Prefers the
 * node that ends up most balanced; ties break toward the emptier node so the
 * whole system fills evenly.
 */
export function bestNodeSlot(
  nodes: StorageNode[],
  spools: Spools,
  grams: number,
  reserved: { nodeId: string; shelf: number; slot: number }[] = [],
  containers: Container[] = [],
): { nodeId: string; shelf: number; slot: number } | null {
  let best: { nodeId: string; shelf: number; slot: number } | null = null
  let bestScore = Number.POSITIVE_INFINITY
  for (const node of nodes) {
    // A library is a manual catalog with no balancing role, so auto-placement
    // (find-best-slot across the pool) never spills into it — spools only enter
    // a library when the user explicitly targets it.
    if ((node.type ?? "paternoster") === "library") continue
    const exclude = reserved.filter((r) => r.nodeId === node.id).map((r) => ({ shelf: r.shelf, slot: r.slot }))
    const slot = bestSlotForNode(node, spools, grams, exclude, containers)
    if (!slot) continue
    // Score: resulting imbalance for the node, minus a small bonus for emptier
    // nodes so weight spreads across units.
    const weights = shelfWeights(node, spools, containers)
    for (const r of exclude) weights[r.shelf] += grams
    weights[slot.shelf] += grams
    const totalSlots = node.slots.reduce((sum, row) => sum + row.length, 0)
    const fillPenalty = (totalSlots - nodeFreeSlots(node)) * 0.5
    const score = shelfSpread(weights) * SPREAD_WEIGHT + imbalance(weights) + fillPenalty
    if (score < bestScore - 1e-9) {
      bestScore = score
      best = { nodeId: node.id, shelf: slot.shelf, slot: slot.slot }
    }
  }
  return best
}

/**
 * How far each shelf sits from the unit's average shelf weight (grams). Positive
 * = heavier than average, negative = lighter. A perfectly even carousel is all
 * zeros, which is also the zero-torque condition for a paternoster loop.
 */
export function shelfDeviations(weights: number[]): number[] {
  if (weights.length === 0) return []
  const mean = weights.reduce((a, b) => a + b, 0) / weights.length
  return weights.map((w) => w - mean)
}

/** One planned relocation inside a node. */
export interface RebalanceMove {
  spoolId: string
  from: StorageLocation
  to: StorageLocation
  /** First half of an exchange: this spool leaves so a heavier one can take its slot. */
  makesRoom?: boolean
}

function loopDistance(from: number, to: number, shelves: number): number {
  if (shelves <= 0) return 0
  const d = (((to - from) % shelves) + shelves) % shelves
  return Math.min(d, shelves - d)
}

/**
 * Smallest drop (grams, summed over the shelves outside the limit) that counts
 * as progress. Keeps the plan from moving spools for a few grams.
 */
const MIN_REBALANCE_GAIN = 20

const sameSlot = (a: StorageLocation, b: StorageLocation) => a.shelf === b.shelf && a.slot === b.slot

/** How far outside the limit a unit is: grams beyond it, summed over its shelves. */
function gramsOverLimit(weights: number[], thresholdGrams: number): number {
  return shelfDeviations(weights).reduce((sum, d) => sum + Math.max(0, Math.abs(d) - thresholdGrams), 0)
}

/**
 * Plan the whole run that brings every shelf of a paternoster within
 * `thresholdGrams` of the average shelf weight, or as close as it can get.
 * The moves are returned in the order to run them.
 *
 * The operator moves one spool at a time, so the run is played through here in
 * the same way: each move sees the weights AND the free slots as they are after
 * the moves before it. A slot emptied by one move can be filled by a later one,
 * so the number of moves is the real total and a finished run leaves nothing for
 * a second Rebalance to find.
 *
 * Each step is one move whenever a single move helps. A shelf that is full of
 * light spools can't be helped that way, so then a step is an exchange: one spool
 * leaves for a free slot elsewhere and another one takes its place.
 *
 * Every step on its own brings the shelves outside the limit closer to it. The
 * run can therefore be cancelled after any step without leaving the carousel
 * worse off. Cancelled halfway through an exchange, the slot it freed is simply
 * filled by the next Rebalance.
 *
 * `skip` holds spools that must stay where they are.
 */
export function planRebalance(
  node: StorageNode,
  spools: Spools,
  containers: Container[] = [],
  thresholdGrams: number,
  skip: ReadonlySet<string> = new Set(),
  maxMoves = 60,
): RebalanceMove[] {
  const shelves = node.slots.length
  if (shelves < 2) return []
  const start = shelfWeights(node, spools, containers)
  const weights = [...start]
  const mean = weights.reduce((a, b) => a + b, 0) / shelves
  let lateral = lateralMoment(node, spools, containers)
  const slots = node.slots.map((row) => [...row])
  const over = (w: number) => Math.max(0, Math.abs(w - mean) - thresholdGrams)
  const square = (w: number) => (w - mean) * (w - mean)
  const grams = (id: string) => effectiveWeight(spools[id], containers)

  const steps: RebalanceMove[][] = []
  while (steps.flat().length < maxMoves) {
    const excess = gramsOverLimit(weights, thresholdGrams)
    if (excess <= 0) break
    const free: StorageLocation[] = []
    slots.forEach((row, shelf) => row.forEach((id, slot) => id || free.push({ shelf, slot })))

    let best: { moves: RebalanceMove[]; gain: number; lateral: number } | null = null
    for (let shelf = 0; shelf < shelves; shelf++) {
      for (let slot = 0; slot < slots[shelf].length; slot++) {
        const id = slots[shelf][slot]
        if (!id || !spools[id] || skip.has(id)) continue
        const g = grams(id)
        if (g <= 0) continue
        for (const to of free) {
          if (to.shelf === shelf) continue
          const a = weights[shelf]
          const b = weights[to.shelf]
          const drop = over(a) + over(b) - over(a - g) - over(b + g)
          if (drop <= 1e-6 || (drop < MIN_REBALANCE_GAIN && drop < excess - 1e-6)) continue
          const lat = lateral + g * (slotOffset(to.slot, slots[to.shelf].length) - slotOffset(slot, slots[shelf].length))
          // The best move evens out the whole unit the most, left to right too.
          const gain = square(a) + square(b) - square(a - g) - square(b + g) + lateral * lateral - lat * lat
          if (gain > 1e-6 && (!best || gain > best.gain + 1e-6)) {
            best = { moves: [{ spoolId: id, from: { shelf, slot }, to }], gain, lateral: lat }
          }
        }
      }
    }
    best ??= bestExchange(excess, free)
    if (!best) break
    for (const m of best.moves) {
      weights[m.from.shelf] -= grams(m.spoolId)
      weights[m.to.shelf] += grams(m.spoolId)
      slots[m.from.shelf][m.from.slot] = null
      slots[m.to.shelf][m.to.slot] = m.spoolId
    }
    lateral = best.lateral
    steps.push(best.moves)
  }

  /** The exchange that evens out the unit the most, or null when none helps. */
  function bestExchange(excess: number, free: StorageLocation[]) {
    // One free slot per shelf, the most central, keeps this quick on big units.
    const offset = (l: StorageLocation) => slotOffset(l.slot, slots[l.shelf].length)
    const room = new Map<number, StorageLocation>()
    for (const f of free) {
      const known = room.get(f.shelf)
      if (!known || Math.abs(offset(f)) < Math.abs(offset(known))) room.set(f.shelf, f)
    }
    const stored = slots.flatMap((row, shelf) =>
      row.flatMap((id, slot) =>
        id && spools[id] && !skip.has(id) ? [{ id, loc: { shelf, slot }, g: grams(id), off: offset({ shelf, slot }) }] : [],
      ),
    )
    let best: { moves: RebalanceMove[]; gain: number; lateral: number } | null = null
    for (const out of stored) {
      const a = out.loc.shelf
      for (const into of stored) {
        const b = into.loc.shelf
        if (a === b || into.g <= out.g || (over(weights[a]) <= 0 && over(weights[b]) <= 0)) continue
        for (const [f, to] of room) {
          if (f === a) continue
          const aAfter = weights[a] - out.g + into.g
          const bAfter = weights[b] - into.g + (f === b ? out.g : 0)
          let drop = over(weights[a]) - over(aAfter) + over(weights[b]) - over(bAfter)
          let gain = square(weights[a]) - square(aAfter) + square(weights[b]) - square(bAfter)
          if (f !== b) {
            drop += over(weights[f]) - over(weights[f] + out.g)
            gain += square(weights[f]) - square(weights[f] + out.g)
          }
          if (drop <= 1e-6 || (drop < MIN_REBALANCE_GAIN && drop < excess - 1e-6)) continue
          const lat = lateral + out.g * (offset(to) - out.off) + into.g * (out.off - into.off)
          gain += lateral * lateral - lat * lat
          if (gain > 1e-6 && (!best || gain > best.gain + 1e-6)) {
            best = {
              moves: [
                { spoolId: out.id, from: out.loc, to, makesRoom: true },
                { spoolId: into.id, from: into.loc, to: out.loc },
              ],
              gain,
              lateral: lat,
            }
          }
        }
      }
    }
    return best
  }

  /** True when this order can be run as is, and every step helps by itself. */
  const works = (list: RebalanceMove[][]) => {
    const w = [...start]
    const now = node.slots.map((row) => [...row])
    let left = gramsOverLimit(w, thresholdGrams)
    return list.every((step) => {
      for (const m of step) {
        if (now[m.from.shelf][m.from.slot] !== m.spoolId || now[m.to.shelf][m.to.slot]) return false
        now[m.from.shelf][m.from.slot] = null
        now[m.to.shelf][m.to.slot] = m.spoolId
        w[m.from.shelf] -= grams(m.spoolId)
        w[m.to.shelf] += grams(m.spoolId)
      }
      const excess = gramsOverLimit(w, thresholdGrams)
      const helped = excess < left - 1e-6
      left = excess
      return helped
    })
  }

  const plan = joinMoves(steps, works)
  const shortest = orderRebalanceSteps(plan, node.machine.currentShelf, shelves)
  return (works(shortest) ? shortest : plan).flat()
}

/**
 * A spool planned to move twice goes straight to its last slot instead, either
 * when it was first due or when it was last due, whenever the run still works.
 */
function joinMoves(steps: RebalanceMove[][], works: (steps: RebalanceMove[][]) => boolean): RebalanceMove[][] {
  const all = steps.flat()
  for (let i = 0; i < all.length; i++) {
    const first = all[i]
    const second = all.slice(i + 1).find((m) => m.spoolId === first.spoolId)
    if (!second || sameSlot(first.from, second.to)) continue
    const swap = (drop: RebalanceMove, keep: RebalanceMove) =>
      steps
        .map((step) =>
          step.filter((m) => m !== drop).map((m) => (m === keep ? { ...m, from: first.from, to: second.to } : m)),
        )
        .filter((step) => step.length > 0)
    const shorter = [swap(second, first), swap(first, second)].find(works)
    if (shorter) return joinMoves(shorter, works)
  }
  return steps
}

/**
 * Order rebalance steps so the carousel travels as little as possible: from
 * where it is now, go to the nearest spool to pick, then to its destination,
 * then from there to the next-nearest spool, and so on. An exchange stays
 * together. Steps that share a slot or a spool keep their planned order, so a
 * spool is never sent to a slot before the one in it has left.
 */
function orderRebalanceSteps(steps: RebalanceMove[][], startShelf: number, shelves: number): RebalanceMove[][] {
  const remaining = [...steps]
  const ordered: RebalanceMove[][] = []
  const linked = (a: RebalanceMove, b: RebalanceMove) =>
    a.spoolId === b.spoolId ||
    sameSlot(a.from, b.from) ||
    sameSlot(a.from, b.to) ||
    sameSlot(a.to, b.from) ||
    sameSlot(a.to, b.to)
  let pos = startShelf
  while (remaining.length > 0) {
    let bestIdx = 0
    let bestDist = Number.POSITIVE_INFINITY
    remaining.forEach((step, i) => {
      if (remaining.slice(0, i).some((earlier) => earlier.some((a) => step.some((b) => linked(a, b))))) return
      const d = loopDistance(pos, step[0].from.shelf, shelves)
      if (d < bestDist) {
        bestDist = d
        bestIdx = i
      }
    })
    const [step] = remaining.splice(bestIdx, 1)
    ordered.push(step)
    pos = step[step.length - 1].to.shelf
  }
  return ordered
}

/**
 * Shelf-index step (+1 / -1) the HOMING sweep travels in, as reported by the
 * node's agent. The Pi agent homes toward decreasing indices by default, so that
 * is the fallback until the first status frame arrives.
 */
export function homeIndexStep(node: StorageNode): 1 | -1 {
  return node.servo?.homeStep === 1 ? 1 : -1
}

/**
 * The fixed index step every carousel move must use, or null when the operator
 * allows the shortest way round. Homing is never affected by this.
 */
export function oneWayStep(node: StorageNode, settings: Pick<Settings, "oneWayRotation">): 1 | -1 | null {
  const mode = settings.oneWayRotation ?? "off"
  if (mode === "off") return null
  const home = homeIndexStep(node)
  return mode === "home" ? home : home === 1 ? -1 : 1
}

/**
 * Rotation from `from` to `to`: the fixed direction when `step` is set, else the
 * shortest way round. "up" moves toward higher indices (matches MOVE_TICK).
 */
export function routeRotation(
  from: number,
  to: number,
  shelves: number,
  step: 1 | -1 | null,
): { direction: "up" | "down"; steps: number } {
  if (step === null) return shortestRotation(from, to, shelves)
  const steps = (((to - from) * step) % shelves + shelves) % shelves
  return { direction: step === 1 ? "up" : "down", steps }
}

/**
 * Shortest rotation from `from` to `to` on a loop of `shelves` positions.
 * Returns the direction and number of steps. "up" moves toward higher indices.
 */
export function shortestRotation(
  from: number,
  to: number,
  shelves: number,
): { direction: "up" | "down"; steps: number } {
  if (from === to) return { direction: "up", steps: 0 }
  const up = (to - from + shelves) % shelves
  const down = (from - to + shelves) % shelves
  if (up <= down) return { direction: "up", steps: up }
  return { direction: "down", steps: down }
}
