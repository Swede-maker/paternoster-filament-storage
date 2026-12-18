import { getInstallBranch } from "@/lib/server/updater"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/**
 * GET /api/platform → { platform, labs }
 *
 * Facts about the server that the prerendered pages can only learn at runtime:
 * - platform: the operating system ("win32", "linux", ...). A Windows PC is a
 *   server without a carousel, so the setup wizard starts on Shelf storage.
 * - labs: whether features that are not released yet (Addons) can be opened.
 */
export async function GET() {
  const labs = (await getInstallBranch()) !== "main" || process.env.NODE_ENV === "development"
  return Response.json({ platform: process.platform, labs }, { headers: { "Cache-Control": "no-store" } })
}
