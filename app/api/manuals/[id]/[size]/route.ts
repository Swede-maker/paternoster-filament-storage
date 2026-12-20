import { downloadManual, findManual, readManual, removeManual } from "@/lib/server/manual-files"
import { crossOrigin } from "@/lib/server/same-origin"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

type Context = { params: Promise<{ id: string; size: string }> }

async function find({ params }: Context) {
  const { id, size } = await params
  return findManual(id, size)
}

/** The 3D model (.glb) of a downloaded manual. */
export async function GET(req: Request, ctx: Context) {
  const choice = await find(ctx)
  if (!choice) return new Response(null, { status: 404 })
  const headers = { "Cache-Control": "no-cache", ETag: `"${choice.size.sha256}"` }
  try {
    const data = await readManual(choice)
    if (req.headers.get("if-none-match") === headers.ETag) return new Response(null, { status: 304, headers })
    return new Response(new Uint8Array(data), { headers: { ...headers, "Content-Type": "model/gltf-binary" } })
  } catch {
    return new Response(null, { status: 404 })
  }
}

/** Downloads the manual to this device. */
export async function POST(req: Request, ctx: Context) {
  if (crossOrigin(req)) return Response.json({ error: "Cross-origin request rejected" }, { status: 403 })
  const choice = await find(ctx)
  if (!choice) return Response.json({ error: "Unknown manual" }, { status: 404 })
  const error = await downloadManual(choice)
  return error ? Response.json({ error }, { status: 502 }) : Response.json({ ok: true })
}

/** Removes the downloaded manual from this device. */
export async function DELETE(req: Request, ctx: Context) {
  if (crossOrigin(req)) return Response.json({ error: "Cross-origin request rejected" }, { status: 403 })
  const choice = await find(ctx)
  if (!choice) return Response.json({ error: "Unknown manual" }, { status: 404 })
  try {
    await removeManual(choice)
    return Response.json({ ok: true })
  } catch {
    return Response.json({ error: "The manual could not be removed. Try again." }, { status: 500 })
  }
}
