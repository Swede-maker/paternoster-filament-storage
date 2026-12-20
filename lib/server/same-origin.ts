import "server-only"

/** True when another site sent the request. Like Server Actions: only PAX itself may change things. */
export function crossOrigin(req: Request): boolean {
  const origin = req.headers.get("origin")
  if (!origin) return false
  try {
    return new URL(origin).host !== (req.headers.get("x-forwarded-host") ?? req.headers.get("host"))
  } catch {
    return true
  }
}
