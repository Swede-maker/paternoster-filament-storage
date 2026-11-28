import { lastOrcaSeen } from "@/lib/server/orca-auth"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/** GET /api/orca/seen — when the plugin last connected, for the Addons card. */
export function GET() {
  const seen = lastOrcaSeen()
  return Response.json({ lastSeenAt: seen?.at ?? null, printer: seen?.printer ?? null })
}
