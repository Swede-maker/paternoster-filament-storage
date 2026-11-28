import { loopSteps, queueNodePositions, type StoredEntry } from "./selectors"
import type { AppState, Spool } from "./types"

/** Identical stored spools shown as one search result; each keeps its own id and slot. */
export interface SpoolGroup {
  key: string
  entries: StoredEntry[]
  /** The member that is quickest to fetch right now. */
  best: StoredEntry
}

/** Same material, brand, color(s), container and remaining weight → interchangeable. */
export function spoolGroupKey(spool: Spool): string {
  const norm = (v?: string) => (v ?? "").trim().toLowerCase()
  return [
    norm(spool.material),
    norm(spool.brand),
    norm(spool.colorName),
    norm(spool.color),
    spool.dualColor ? norm(spool.color2) : "",
    spool.containerId ?? "",
    Math.round(spool.grams),
  ].join("|")
}

/**
 * Rank stored spools by how cheap they are to fetch:
 * 1. a unit the queue already visits (finish one unit before the next),
 * 2. the unit the user is looking at,
 * 3. fewest carousel shelves of travel from where the carousel will be,
 * 4. lowest slot.
 * `queued` are spools already in the take-out queue; the carousel is assumed
 * to be parked at the last of them in each unit.
 */
function makeRanker(state: AppState, queued: StoredEntry[]) {
  const positions = queueNodePositions(state)
  const lastShelf = new Map<string, number>()
  for (const q of queued) lastShelf.set(q.nodeId, q.loc.shelf)
  const queuedNodes = new Set(queued.map((q) => q.nodeId))

  return (e: StoredEntry): [number, number, number] => {
    const nodeRank = queuedNodes.has(e.nodeId) ? 0 : e.nodeId === state.activeNodeId ? 1 : 2
    const pos = positions[e.nodeId]
    const steps = pos
      ? loopSteps(lastShelf.get(e.nodeId) ?? pos.currentShelf, e.loc.shelf, pos.shelves, pos.step)
      : 0
    return [nodeRank, steps, e.loc.slot]
  }
}

function compareRank(a: [number, number, number], b: [number, number, number]): number {
  return a[0] - b[0] || a[1] - b[1] || a[2] - b[2]
}

/** Collapse identical spools into groups, keeping the first-seen order. */
export function groupStoredSpools(state: AppState, entries: StoredEntry[], queued: StoredEntry[] = []): SpoolGroup[] {
  const rank = makeRanker(state, queued)
  const byKey = new Map<string, StoredEntry[]>()
  for (const e of entries) {
    const key = spoolGroupKey(e.spool)
    const list = byKey.get(key)
    if (list) list.push(e)
    else byKey.set(key, [e])
  }
  return [...byKey.entries()].map(([key, list]) => {
    const sorted = [...list].sort((a, b) => compareRank(rank(a), rank(b)))
    return { key, entries: sorted, best: sorted[0] }
  })
}
