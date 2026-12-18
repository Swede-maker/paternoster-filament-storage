export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/**
 * GET /api/platform → { platform }
 *
 * The operating system the server runs on ("win32", "linux", ...). The pages
 * are prerendered at build time, so the browser asks here at runtime. A
 * Windows PC is a server without a carousel, so the setup wizard starts on
 * Shelf storage there.
 */
export function GET() {
  return Response.json({ platform: process.platform }, { headers: { "Cache-Control": "no-store" } })
}
