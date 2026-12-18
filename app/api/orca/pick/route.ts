import type { NextRequest } from "next/server"
import { createOrcaOrder, type OrderItemInput } from "@/lib/server/orca-order"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/**
 * POST /api/orca/pick
 * Body: { printer?: string, picks: [{ spoolId, note? }] }
 *
 * Used by plugin 1.0. The spools become a pick order like /api/orca/order,
 * so they too wait for Confirm order in PAX before anything moves.
 */
export async function POST(req: NextRequest) {
  let body: Record<string, unknown>
  try {
    body = ((await req.json()) ?? {}) as Record<string, unknown>
  } catch {
    return Response.json({ ok: false, error: "Body must be JSON" }, { status: 400 })
  }
  const name = typeof body.printer === "string" ? body.printer.slice(0, 200) : null
  const items: OrderItemInput[] = (Array.isArray(body.picks) ? body.picks : [])
    .map((p) => (p ?? {}) as Record<string, unknown>)
    .filter((p) => typeof p.spoolId === "string")
    .map((p) => ({ spoolId: p.spoolId as string, slot: null, note: typeof p.note === "string" ? p.note : undefined }))
  return createOrcaOrder(req, name, items)
}
