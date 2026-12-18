import type { NextRequest } from "next/server"
import { loadSystemState } from "@/app/actions/system-state"
import { inventoryList, loadedSlots, printerSummaries, resolvePrinter } from "@/lib/orca-link"
import { authorizeOrca } from "@/lib/server/orca-auth"
import { ORCA_PLUGIN_VERSION } from "@/lib/orca-plugin"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/**
 * GET /api/orca/loaded?printer=<Orca printer preset name>
 *
 * What is loaded in each slot of the matching PAX printer. When the name
 * matches nothing, `printer` is null and the plugin lists `printers` so the
 * user can see which name to set in PAX.
 */
export async function GET(req: NextRequest) {
  const name = req.nextUrl.searchParams.get("printer")
  const { data } = await loadSystemState()
  const auth = authorizeOrca(req, data, name)
  if (!auth.ok) return auth.response

  const printer = resolvePrinter(auth.data, auth.addon, name)
  if (!printer) {
    return Response.json({
      ok: true,
      pluginVersion: ORCA_PLUGIN_VERSION,
      printer: null,
      printers: printerSummaries(auth.data, auth.addon),
      message: name
        ? `No PAX printer matches "${name}". Set its Orca name in PAX → Settings → Addons.`
        : "No printers are set up in PAX yet.",
    })
  }
  return Response.json({
    ok: true,
    pluginVersion: ORCA_PLUGIN_VERSION,
    printer: { id: printer.id, name: printer.name },
    allowPick: auth.addon.allowPick,
    slots: loadedSlots(auth.data, printer),
    // What "Pick from PAX" can choose from: spools on a shelf.
    spools: inventoryList(auth.data).filter((s) => s.where === "storage"),
  })
}
