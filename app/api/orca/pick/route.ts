import type { NextRequest } from "next/server"
import { loadSystemState, saveSystemState } from "@/app/actions/system-state"
import { resolvePrinter } from "@/lib/orca-link"
import { apiSpoolList } from "@/lib/printer-api"
import { authorizeOrca } from "@/lib/server/orca-auth"
import type { DispenseRequest } from "@/lib/types"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

const MAX_PICKS = 16
const DISPENSE_CAP = 200

/**
 * POST /api/orca/pick
 * Body: { printer?: string, picks: [{ spoolId, note? }] }
 *
 * Queues carousel picks for spools chosen in Orca. Only allowed when the user
 * switched it on in PAX. The picks run through the normal dispense queue, so
 * an open PAX screen guides them and "confirm before moving" still applies.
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
  if (!auth.addon.allowPick) {
    return Response.json(
      { ok: false, error: "Carousel picks from Orca are switched off in PAX → Settings → Addons." },
      { status: 403 },
    )
  }

  const picks = (Array.isArray(body.picks) ? body.picks : [])
    .slice(0, MAX_PICKS)
    .map((p) => (p ?? {}) as Record<string, unknown>)
    .filter((p) => typeof p.spoolId === "string")
  if (picks.length === 0) {
    return Response.json({ ok: false, error: "Choose at least one spool to pick." }, { status: 400 })
  }

  const printer = resolvePrinter(auth.data, auth.addon, name)
  const stored = new Map(apiSpoolList({ nodes: auth.data.nodes ?? [], spools: auth.data.spools ?? {} }).map((s) => [s.spoolId, s]))
  const existing = Array.isArray(auth.data.dispenseRequests) ? auth.data.dispenseRequests : []
  const alreadyQueued = new Set(
    existing.filter((r) => r.status === "pending" || r.status === "running").map((r) => r.spoolId),
  )

  const now = Date.now()
  const queued: DispenseRequest[] = []
  const skipped: { spoolId: string; reason: string }[] = []
  const seen = new Set<string>()
  for (const p of picks) {
    const spoolId = p.spoolId as string
    const spot = stored.get(spoolId)
    if (seen.has(spoolId)) continue
    seen.add(spoolId)
    if (!spot) {
      skipped.push({ spoolId, reason: "Not in storage (already loaded or removed)." })
      continue
    }
    if (alreadyQueued.has(spoolId)) {
      skipped.push({ spoolId, reason: "Already waiting to be picked." })
      continue
    }
    queued.push({
      id: globalThis.crypto?.randomUUID?.() ?? `orca_${now}_${Math.random().toString(36).slice(2)}`,
      nodeId: spot.nodeId,
      shelf: spot.shelf,
      slot: spot.slot,
      spoolId,
      printerId: printer?.id ?? null,
      note: typeof p.note === "string" ? p.note.slice(0, 120) : "From Orca",
      status: "pending",
      createdAt: now,
      updatedAt: now,
      source: "orca",
    })
  }

  if (queued.length > 0) {
    await saveSystemState({ ...auth.data, dispenseRequests: [...existing, ...queued].slice(-DISPENSE_CAP) })
  }
  return Response.json({ ok: true, queued: queued.length, skipped }, { status: queued.length ? 202 : 200 })
}
