import type { NextRequest } from "next/server"
import { loadSystemState } from "@/app/actions/system-state"
import { printerSummaries } from "@/lib/orca-link"
import { authorizeOrca } from "@/lib/server/orca-auth"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/** GET /api/orca/status — connection test for the plugin plus the printer list. */
export async function GET(req: NextRequest) {
  const { data } = await loadSystemState()
  const auth = authorizeOrca(req, data)
  if (!auth.ok) return auth.response
  return Response.json({
    ok: true,
    app: "PAX Storage System",
    allowPick: auth.addon.allowPick,
    printers: printerSummaries(auth.data, auth.addon),
  })
}
