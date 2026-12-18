import type { NextRequest } from "next/server"
import { createOrcaOrder, type OrderItemInput } from "@/lib/server/orca-order"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/**
 * POST /api/orca/order
 * Body: { printer?: string, items: [{ spoolId, slot: number | null }] }
 *
 * Sends a pick order from Orca. It waits in PAX until someone presses
 * Confirm order on a PAX screen; only then does the guided pick start.
 */
export async function POST(req: NextRequest) {
  let body: Record<string, unknown>
  try {
    body = ((await req.json()) ?? {}) as Record<string, unknown>
  } catch {
    return Response.json({ ok: false, error: "Body must be JSON" }, { status: 400 })
  }
  const name = typeof body.printer === "string" ? body.printer.slice(0, 200) : null
  const items: OrderItemInput[] = (Array.isArray(body.items) ? body.items : [])
    .map((i) => (i ?? {}) as Record<string, unknown>)
    .filter((i) => typeof i.spoolId === "string")
    .map((i) => ({
      spoolId: i.spoolId as string,
      slot: typeof i.slot === "number" && Number.isInteger(i.slot) ? i.slot : null,
    }))
  return createOrcaOrder(req, name, items)
}
