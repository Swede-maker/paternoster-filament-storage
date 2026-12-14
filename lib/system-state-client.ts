import type { PersistedState } from "./types"
import { BUILD_HEADER, BUILD_ID } from "./build-id"

export interface LoadResult {
  data: PersistedState | null
  version: number
}

/** The server runs a newer build than this tab: reload before saving anything. */
export class StaleBuildError extends Error {
  constructor() {
    super("A new version of the app is installed. Reloading…")
    this.name = "StaleBuildError"
  }
}

async function request<T>(input: string, init?: RequestInit): Promise<T> {
  const res = await fetch(input, { cache: "no-store", ...init })
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as { error?: string; stale?: boolean } | null
    if (body?.stale) throw new StaleBuildError()
    throw new Error(body?.error ?? `Server answered ${res.status}`)
  }
  return (await res.json()) as T
}

export function loadSystemState() {
  return request<LoadResult>("/api/state")
}

/** Version of the shared document, plus the build the server is running. */
export async function getSystemVersion() {
  const res = await request<{ version: number; build?: string }>("/api/state?versionOnly")
  if (res.build && res.build !== BUILD_ID) throw new StaleBuildError()
  return res
}

export function saveSystemState(data: PersistedState) {
  return request<{ version: number }>("/api/state", {
    method: "PUT",
    headers: { "Content-Type": "application/json", [BUILD_HEADER]: BUILD_ID },
    body: JSON.stringify(data),
  })
}
