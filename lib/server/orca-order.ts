import "server-only"
import type { NextRequest } from "next/server"
import { loadSystemState, saveSystemState } from "@/app/actions/system-state"
import { resolvePrinter } from "@/lib/orca-link"
import { apiSpoolList } from "@/lib/printer-api"
import { authorizeOrca } from "@/lib/server/orca-auth"
import { printerSlotLabel } from "@/lib/selectors"
import type { DispenseRequest } from "@/lib/types"

const MAX_ITEMS = 16
const DISPENSE_CAP = 200

export interface OrderItemInput {
  spoolId: string
  /** 0-based printer slot, or null to take the spool out to hand. */
  slot: number | null
  note?: string
}

/**
 * Turns spools chosen in Orca into one pick order. Every request is stored as
 * "awaiting": nothing moves until someone presses Confirm order on a PAX
 * screen, which then runs the normal guided pick (see OrcaOrderPrompt).
 */
export async function createOrcaOrder(req: NextRequest, printerName: string | null, raw: OrderItemInput[]) {
  const { data } = await loadSystemState()
  const auth = authorizeOrca(req, data, printerName)
  if (!auth.ok) return auth.response
  if (!auth.addon.allowPick) {
    return Response.json(
      { ok: false, error: "Carousel picks from Orca are switched off in PAX → Settings → Addons." },
      { status: 403 },
    )
  }
  const items = raw.slice(0, MAX_ITEMS)
  if (items.length === 0) {
    return Response.json({ ok: false, error: "Choose at least one spool to pick." }, { status: 400 })
  }

  const printer = resolvePrinter(auth.data, auth.addon, printerName)
  const slotCount = printer ? Math.max(printer.loaded.length, 1) : 0
  const stored = new Map(
    apiSpoolList({ nodes: auth.data.nodes ?? [], spools: auth.data.spools ?? {} }).map((s) => [s.spoolId, s]),
  )
  const existing = Array.isArray(auth.data.dispenseRequests) ? auth.data.dispenseRequests : []
  const alreadyQueued = new Set(
    existing
      .filter((r) => r.status === "awaiting" || r.status === "pending" || r.status === "running")
      .map((r) => r.spoolId),
  )

  const now = Date.now()
  const orderId = globalThis.crypto?.randomUUID?.() ?? `order_${now}_${Math.random().toString(36).slice(2)}`
  const queued: DispenseRequest[] = []
  const skipped: { spoolId: string; reason: string }[] = []
  const seen = new Set<string>()
  const usedSlots = new Set<number>()
  for (const item of items) {
    const { spoolId } = item
    if (seen.has(spoolId)) continue
    seen.add(spoolId)
    const spot = stored.get(spoolId)
    if (!spot) {
      skipped.push({ spoolId, reason: "Not in storage (already loaded or removed)." })
      continue
    }
    if (alreadyQueued.has(spoolId)) {
      skipped.push({ spoolId, reason: "Already waiting to be picked." })
      continue
    }
    const slot = printer && item.slot !== null && item.slot >= 0 && item.slot < slotCount ? item.slot : null
    if (slot !== null && usedSlots.has(slot)) {
      skipped.push({ spoolId, reason: `Two spools were chosen for ${printerSlotLabel(printer!, slot)}.` })
      continue
    }
    if (slot !== null) usedSlots.add(slot)
    const target = printer && slot !== null ? printerSlotLabel(printer, slot) : null
    queued.push({
      id: globalThis.crypto?.randomUUID?.() ?? `orca_${now}_${queued.length}`,
      orderId,
      nodeId: spot.nodeId,
      shelf: spot.shelf,
      slot: spot.slot,
      spoolId,
      printerId: printer?.id ?? null,
      printerSlot: slot,
      note: (item.note ?? (target ? `Orca → ${target}` : "From Orca")).slice(0, 120),
      status: "awaiting",
      createdAt: now,
      updatedAt: now,
      source: "orca",
    })
  }

  if (queued.length > 0) {
    await saveSystemState({ ...auth.data, dispenseRequests: [...existing, ...queued].slice(-DISPENSE_CAP) })
  }
  return Response.json(
    { ok: true, orderId: queued.length ? orderId : null, queued: queued.length, skipped },
    { status: queued.length ? 202 : 200 },
  )
}
