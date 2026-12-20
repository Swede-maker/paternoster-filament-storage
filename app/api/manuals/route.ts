import { downloadedManuals } from "@/lib/server/manual-files"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/** GET /api/manuals → { files }: the names of the manuals downloaded to this device. */
export async function GET() {
  return Response.json({ files: await downloadedManuals() }, { headers: { "Cache-Control": "no-store" } })
}
