import { planRebalance, shelfDeviations, shelfWeights } from "./balance"
import type { ActiveJob, AppState, QueueItem, StorageNode } from "./types"

export const DEFAULT_BALANCE_THRESHOLD = 500

/** The balance-warning setting with defaults applied. */
export function balanceWarningSetting(state: AppState): { enabled: boolean; thresholdGrams: number } {
  const s = state.settings.balanceWarning
  return {
    enabled: s?.enabled ?? false,
    thresholdGrams: s && s.thresholdGrams > 0 ? s.thresholdGrams : DEFAULT_BALANCE_THRESHOLD,
  }
}

/** Per-shelf weight + deviation from the average for a node. */
export function nodeShelfBalance(state: AppState, node: StorageNode) {
  const weights = shelfWeights(node, state.spools, state.settings.containers ?? [])
  return { weights, deviations: shelfDeviations(weights) }
}

/**
 * Build the guided rebalance job for a paternoster: for each planned move, a
 * "take" stop at the spool's current slot followed directly by a "put" stop at
 * its new slot. Holds the whole run, so its length is the real number of moves.
 * Returns null when nothing would improve the balance. Spools in `skip` stay put.
 */
export function buildRebalanceJob(
  state: AppState,
  node: StorageNode,
  skip?: ReadonlySet<string>,
): ActiveJob | null {
  const { thresholdGrams } = balanceWarningSetting(state)
  const moves = planRebalance(node, state.spools, state.settings.containers ?? [], thresholdGrams, skip)
  if (moves.length === 0) return null
  const items: QueueItem[] = moves.flatMap((m) => [
    {
      spoolId: m.spoolId,
      nodeId: node.id,
      shelf: m.from.shelf,
      slot: m.from.slot,
      rebalanceStep: "take" as const,
      makesRoom: m.makesRoom,
      done: false,
    },
    {
      spoolId: m.spoolId,
      nodeId: node.id,
      shelf: m.to.shelf,
      slot: m.to.slot,
      from: { nodeId: node.id, shelf: m.from.shelf, slot: m.from.slot },
      rebalanceStep: "put" as const,
      makesRoom: m.makesRoom,
      done: false,
    },
  ])
  return { mode: "rebalance", items, currentIndex: 0 }
}

/**
 * Why no move can help, for the operator. A shelf that is too light but full can
 * only be fixed by exchanging one of its spools for a heavier one.
 */
export function noRebalanceReason(state: AppState, node: StorageNode, shelfName: (shelf: number) => string): string {
  const { thresholdGrams } = balanceWarningSetting(state)
  const { deviations } = nodeShelfBalance(state, node)
  const full = deviations.flatMap((d, shelf) =>
    d < -thresholdGrams && (node.slots[shelf] ?? []).every(Boolean) ? [shelfName(shelf)] : [],
  )
  if (full.length === 0) return "No better arrangement possible with the current spools"
  return `${full.join(", ")} ${full.length === 1 ? "is" : "are"} full of light spools. Swap one for a heavier spool.`
}
