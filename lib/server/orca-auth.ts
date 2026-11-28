import "server-only"
import { timingSafeEqual } from "node:crypto"
import type { NextRequest } from "next/server"
import { isAllowedTarget } from "./pi-relay"
import type { OrcaAddon, PersistedState } from "@/lib/types"

/**
 * Gatekeeper for every /api/orca/* call from the Orca plugin. Three checks, in
 * order: the addon is installed, the caller is on the home network, and the
 * access key matches. Removing the addon in PAX therefore cuts the plugin off
 * immediately, regardless of the key it carries.
 */

interface SeenRecord {
  at: number
  printer: string | null
}

const SEEN_KEY = "__pax_orca_last_seen__"
const g = globalThis as Record<string, unknown>

export function lastOrcaSeen(): SeenRecord | null {
  return (g[SEEN_KEY] as SeenRecord | undefined) ?? null
}

function markSeen(printer: string | null) {
  g[SEEN_KEY] = { at: Date.now(), printer } satisfies SeenRecord
}

/**
 * The caller's address. Next's own server fills `x-forwarded-for` from the
 * socket when no proxy set it, which is the normal case for PAX on a Pi.
 */
function clientAddress(req: NextRequest): string {
  const first = (req.headers.get("x-forwarded-for") ?? "").split(",")[0]?.trim() ?? ""
  return first.replace(/^::ffff:/i, "")
}

function isHomeNetwork(address: string): boolean {
  const a = address.toLowerCase()
  if (!a) return false
  if (a === "::1") return true
  if (/^f[cd][0-9a-f]{2}:/.test(a)) return true // fc00::/7 unique local
  if (/^fe[89ab][0-9a-f]:/.test(a)) return true // fe80::/10 link-local
  return /^\d{1,3}(\.\d{1,3}){3}$/.test(a) && isAllowedTarget(a)
}

function sameKey(expected: string, provided: string | null): boolean {
  if (!expected || !provided) return false
  const a = Buffer.from(expected)
  const b = Buffer.from(provided)
  return a.length === b.length && timingSafeEqual(a, b)
}

const fail = (status: number, error: string) => ({
  ok: false as const,
  response: Response.json({ ok: false, error }, { status }),
})

export function authorizeOrca(
  req: NextRequest,
  data: PersistedState | null,
  printer: string | null = null,
): { ok: true; addon: OrcaAddon; data: PersistedState } | ReturnType<typeof fail> {
  if (!isHomeNetwork(clientAddress(req))) {
    return fail(403, "PAX only accepts Orca from your home network.")
  }
  const addon = data?.settings?.addons?.orca
  if (!data || !addon?.installed) {
    return fail(404, "The Orca addon is turned off in PAX. Install it in Settings → Addons.")
  }
  if (!sameKey(addon.token, req.headers.get("x-pax-token"))) {
    return fail(401, "This plugin's access key is no longer valid. Download the plugin again from PAX.")
  }
  markSeen(printer)
  return { ok: true, addon, data }
}
