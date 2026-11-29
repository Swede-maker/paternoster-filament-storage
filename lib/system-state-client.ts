import type { PersistedState } from "./types"

export interface LoadResult {
  data: PersistedState | null
  version: number
}

async function request<T>(input: string, init?: RequestInit): Promise<T> {
  const res = await fetch(input, { cache: "no-store", ...init })
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as { error?: string } | null
    throw new Error(body?.error ?? `Server answered ${res.status}`)
  }
  return (await res.json()) as T
}

export function loadSystemState() {
  return request<LoadResult>("/api/state")
}

export function getSystemVersion() {
  return request<{ version: number }>("/api/state?versionOnly")
}

export function saveSystemState(data: PersistedState) {
  return request<{ version: number }>("/api/state", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
  })
}
