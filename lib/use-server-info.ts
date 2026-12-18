"use client"

import { useEffect, useState } from "react"

export type ServerInfo = { platform: string; branch: string; devFeatures: boolean }

/**
 * Runtime facts about the server from /api/platform, or null until it has
 * answered (or if it could not be reached).
 */
export function useServerInfo(): ServerInfo | null {
  const [info, setInfo] = useState<ServerInfo | null>(null)
  useEffect(() => {
    let cancelled = false
    fetch("/api/platform", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!cancelled && d) setInfo(d)
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [])
  return info
}
