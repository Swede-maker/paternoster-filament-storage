import { getInstallBranch } from "@/lib/server/updater"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/**
 * GET /api/platform → { platform, branch, devFeatures }
 *
 * Facts about the server that the prerendered pages can only learn at runtime:
 * - platform: the operating system ("win32", "linux", ...). A Windows PC is a
 *   server without a carousel, so the setup wizard starts on Shelf storage.
 * - branch: the git branch this install follows (main, dev, ...).
 * - devFeatures: true on a dev install (or `next dev`), where features that
 *   are still in development, like Addons, can be opened. Installs on main
 *   show them locked.
 */
export async function GET() {
  const branch = await getInstallBranch()
  const devFeatures = branch === "dev" || process.env.NODE_ENV === "development"
  return Response.json(
    { platform: process.platform, branch, devFeatures },
    { headers: { "Cache-Control": "no-store" } },
  )
}
