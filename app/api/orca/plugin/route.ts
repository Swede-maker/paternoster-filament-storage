import type { NextRequest } from "next/server"
import { loadSystemState } from "@/app/actions/system-state"
import { ORCA_PLUGIN_VERSION, buildOrcaPlugin } from "@/lib/orca-plugin"
import { authorizeOrca } from "@/lib/server/orca-auth"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/**
 * GET /api/orca/plugin?url=<PAX address the plugin uses>
 *
 * The newest plugin file, for the plugin's own Update button. It carries the
 * access key, so it is only handed to a caller that already has that key.
 * The plugin keeps the address it was set up with.
 */
export async function GET(req: NextRequest) {
  const { data } = await loadSystemState()
  const auth = authorizeOrca(req, data)
  if (!auth.ok) return auth.response
  const asked = req.nextUrl.searchParams.get("url") ?? ""
  const url = /^https?:\/\/[^\s"'\\]+$/i.test(asked) ? asked : auth.addon.baseUrl || ""
  if (!url) {
    return Response.json({ ok: false, error: "PAX doesn't know its own address. Download the plugin from PAX instead." }, { status: 400 })
  }
  return Response.json({ ok: true, version: ORCA_PLUGIN_VERSION, source: buildOrcaPlugin(url, auth.addon.token) })
}
