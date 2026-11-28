import type { NextRequest } from "next/server"
import { loadSystemState } from "@/app/actions/system-state"
import { matchSlots, resolvePrinter, type MatchRequestSlot } from "@/lib/orca-link"
import { authorizeOrca } from "@/lib/server/orca-auth"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

const MAX_SLOTS = 32

/**
 * POST /api/orca/match
 * Body: { printer?: string, slots: [{ index, material?, color?, grams? }] }
 *
 * Ranks inventory spools for each Orca slot by material, then how close the
 * color looks, then whether there is enough filament. Read-only.
 */
export async function POST(req: NextRequest) {
  let body: Record<string, unknown>
  try {
    body = ((await req.json()) ?? {}) as Record<string, unknown>
  } catch {
    return Response.json({ ok: false, error: "Body must be JSON" }, { status: 400 })
  }
  const name = typeof body.printer === "string" ? body.printer.slice(0, 200) : null

  const { data } = await loadSystemState()
  const auth = authorizeOrca(req, data, name)
  if (!auth.ok) return auth.response

  const raw = Array.isArray(body.slots) ? body.slots.slice(0, MAX_SLOTS) : []
  const slots: MatchRequestSlot[] = raw
    .map((s, i) => {
      const o = (s ?? {}) as Record<string, unknown>
      return {
        index: Number.isInteger(o.index) ? (o.index as number) : i,
        material: typeof o.material === "string" ? o.material.slice(0, 40) : "",
        color: typeof o.color === "string" ? o.color.slice(0, 16) : "",
        grams: typeof o.grams === "number" && Number.isFinite(o.grams) ? o.grams : undefined,
      }
    })
    .filter((s) => s.index >= 0 && s.index < 256)
  if (slots.length === 0) {
    return Response.json({ ok: false, error: "Send at least one slot to match." }, { status: 400 })
  }

  const printer = resolvePrinter(auth.data, auth.addon, name)
  return Response.json({
    ok: true,
    printer: printer ? { id: printer.id, name: printer.name } : null,
    allowPick: auth.addon.allowPick,
    slots: matchSlots(auth.data, printer, slots),
  })
}
