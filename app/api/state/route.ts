import type { NextRequest } from "next/server"
import { getSystemVersion, loadSystemState, saveSystemState } from "@/app/actions/system-state"
import type { PersistedState } from "@/lib/types"
import { BUILD_HEADER, BUILD_ID } from "@/lib/build-id"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/**
 * The browser's load/save endpoint. A fixed URL instead of Server Actions:
 * action ids change with every build, so a tab left open across an update could
 * no longer save ("Server Action ... was not found on the server").
 *
 * GET               → { data, version }
 * GET ?versionOnly  → { version }
 * PUT  body: state  → { version }
 */
export async function GET(req: NextRequest) {
  const headers = { "Cache-Control": "no-store" }
  if (req.nextUrl.searchParams.has("versionOnly"))
    return Response.json({ ...(await getSystemVersion()), build: BUILD_ID }, { headers })
  return Response.json(await loadSystemState(), { headers })
}

/** Same-origin only, like Server Actions: another site must not overwrite the inventory. */
function crossOrigin(req: NextRequest) {
  const origin = req.headers.get("origin")
  if (!origin) return false
  try {
    return new URL(origin).host !== (req.headers.get("x-forwarded-host") ?? req.headers.get("host"))
  } catch {
    return true
  }
}

export async function PUT(req: NextRequest) {
  if (crossOrigin(req)) return Response.json({ error: "Cross-origin save rejected" }, { status: 403 })
  // A tab running an older build (open since before an update) must not save:
  // its code may not know newer data and would quietly undo it. Tabs from
  // before this check existed send no build id at all and are refused too.
  if (req.headers.get(BUILD_HEADER) !== BUILD_ID) {
    return Response.json(
      { error: "This tab runs an older version of the app. Reload the page.", stale: true },
      { status: 409 },
    )
  }
  let data: PersistedState
  try {
    data = (await req.json()) as PersistedState
  } catch {
    return Response.json({ error: "Invalid JSON" }, { status: 400 })
  }
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    return Response.json({ error: "Expected a state object" }, { status: 400 })
  }
  return Response.json(await saveSystemState(data))
}
