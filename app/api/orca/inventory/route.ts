import type { NextRequest } from "next/server"
import { loadSystemState } from "@/app/actions/system-state"
import { inventoryList } from "@/lib/orca-link"
import { authorizeOrca } from "@/lib/server/orca-auth"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/**
 * GET /api/orca/inventory?printer=<Orca printer preset name>
 *
 * Every filament spool in PAX with where it is, for the plugin's "All
 * filament" tab. Read-only; picking still goes through /api/orca/pick.
 */
export async function GET(req: NextRequest) {
  const name = req.nextUrl.searchParams.get("printer")
  const { data } = await loadSystemState()
  const auth = authorizeOrca(req, data, name)
  if (!auth.ok) return auth.response
  return Response.json({ ok: true, allowPick: auth.addon.allowPick, spools: inventoryList(auth.data) })
}
