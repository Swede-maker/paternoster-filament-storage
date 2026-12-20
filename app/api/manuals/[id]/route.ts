import { readFile, stat } from "node:fs/promises"
import path from "node:path"
import { ASSEMBLY_MANUALS } from "@/lib/assembly-manuals"
import { labsEnabled } from "@/lib/server/labs"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/** Next to the database, so an update never touches the models. */
const MODEL_DIR = path.join(path.dirname(process.env.PATERNOSTER_DB_PATH ?? path.join(process.cwd(), "paternoster.db")), "manual-models")

/** GET /api/manuals/<manual id> → the manual's 3D model (.glb), or 404 when this device has none. */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  // Only ids from the list, so the name can never point at another file.
  const manual = (await labsEnabled()) ? ASSEMBLY_MANUALS.find((m) => m.id === id) : undefined
  if (!manual) return new Response(null, { status: 404 })
  const file = path.join(MODEL_DIR, `${manual.id}.glb`)
  try {
    const info = await stat(file)
    const etag = `"${info.size}-${Math.round(info.mtimeMs)}"`
    const headers = { "Cache-Control": "no-cache", ETag: etag }
    if (req.headers.get("if-none-match") === etag) return new Response(null, { status: 304, headers })
    return new Response(new Uint8Array(await readFile(file)), { headers: { ...headers, "Content-Type": "model/gltf-binary" } })
  } catch {
    return new Response(null, { status: 404 })
  }
}
