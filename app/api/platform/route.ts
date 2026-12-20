import { getInstallBranch } from "@/lib/server/updater"
import { lanAddress } from "@/lib/server/lan-address"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/**
 * GET /api/platform → { platform, labs, address }
 *
 * Facts about the server that the prerendered pages can only learn at runtime:
 * - platform: the operating system ("win32", "linux", ...). A Windows PC is a
 *   server without a carousel, so the setup wizard starts on Shelf storage.
 * - labs: whether features that are not released yet (Addons, Assembly Manual) are available.
 * - address: the IPv4 address other devices can open the app at (or null).
 */
export async function GET() {
  const [branch, address] = await Promise.all([getInstallBranch(), lanAddress()])
  const labs = branch !== "main" || process.env.NODE_ENV === "development"
  return Response.json({ platform: process.platform, labs, address }, { headers: { "Cache-Control": "no-store" } })
}
