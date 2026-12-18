"use client"

import { useEffect, useState } from "react"
import { useServerInfo } from "@/lib/use-server-info"
import { CheckCircle2, Loader2, TriangleAlert, X } from "lucide-react"
import { BUILD_ID } from "@/lib/build-id"
import { cn } from "@/lib/utils"
import type { UpdateStatus } from "@/lib/server/updater"

const KEY = "pax:update-in-flight"
const EVENT = "pax:update-started"
const POLL_MS = 3000
/** The updater service itself is killed after an hour. */
const GIVE_UP_MS = 60 * 60_000
/** The updater normally reacts within seconds of the request. */
const STUCK_MS = 60_000

type Marker = {
  startedAt: number
  /** The app has been offline (building) at least once during this update. */
  sawOutage?: boolean
  /** Set when the update is over; the message then stays until dismissed. */
  outcome?: "done" | "failed" | "unknown"
  /** What is installed after a successful update. */
  installed?: string
}

// sessionStorage, so the message survives the reload into the new version.
function readMarker(): Marker | null {
  try {
    const raw = sessionStorage.getItem(KEY)
    const marker = raw ? (JSON.parse(raw) as Marker) : null
    return marker && typeof marker.startedAt === "number" ? marker : null
  } catch {
    return null
  }
}

function writeMarker(marker: Marker | null) {
  try {
    if (marker) sessionStorage.setItem(KEY, JSON.stringify(marker))
    else sessionStorage.removeItem(KEY)
  } catch {
    // Storage disabled: the banner still works until the page reloads.
  }
}

/** Call right after the update was accepted by the server. */
export function markUpdateStarted() {
  const marker: Marker = { startedAt: Date.now() }
  writeMarker(marker)
  window.dispatchEvent(new CustomEvent<Marker>(EVENT, { detail: marker }))
}

async function fetchStatus(): Promise<UpdateStatus | null> {
  try {
    const res = await fetch("/api/update", { cache: "no-store", signal: AbortSignal.timeout(5000) })
    if (!res.ok) return null
    return (await res.json()) as UpdateStatus
  } catch {
    return null
  }
}

const inProgress = (phase: UpdateStatus["phase"]) => phase === "requested" || phase === "running"

/**
 * App-wide message for a running update: shown from the moment "Update now" is
 * accepted until the updater reports its result, on every tab of the app. When
 * the update is done it reloads the page into the new version and says so.
 *
 * "Done" comes from the updater's own result, never from the checked-out git
 * commit: that changes as soon as the code is downloaded, minutes before the
 * build, and reloading on it used to hide the update right after it started.
 *
 * It polls on a fixed timer on purpose: SWR backs off while requests fail, and
 * the app is offline for most of an update.
 */
export function UpdateBanner() {
  const [marker, setMarker] = useState<Marker | null>(null)
  const [phase, setPhase] = useState<UpdateStatus["phase"] | null>(null)
  const [offline, setOffline] = useState(false)
  const [now, setNow] = useState(() => Date.now())
  const machine = useServerInfo()?.platform === "win32" ? "PC" : "Pi"

  useEffect(() => {
    let cancelled = false
    const saved = readMarker()
    if (saved) setMarker(saved)
    else {
      // Opened while an update started elsewhere is already running.
      void fetchStatus().then((status) => {
        if (cancelled || !status || !inProgress(status.phase)) return
        const started = status.startedAt ? new Date(status.startedAt).getTime() : NaN
        setMarker((m) => m ?? { startedAt: Number.isFinite(started) ? started : Date.now() })
      })
    }
    const onStart = (e: Event) => {
      setPhase(null)
      setOffline(false)
      setNow(Date.now())
      setMarker((e as CustomEvent<Marker>).detail)
    }
    window.addEventListener(EVENT, onStart)
    return () => {
      cancelled = true
      window.removeEventListener(EVENT, onStart)
    }
  }, [])

  const startedAt = marker && !marker.outcome ? marker.startedAt : null
  useEffect(() => {
    if (startedAt === null) return
    let stopped = false

    const change = (changes: Partial<Marker>) => {
      const next = { ...(readMarker() ?? { startedAt }), ...changes }
      writeMarker(next)
      setMarker(next)
    }

    const tick = async () => {
      const status = await fetchStatus()
      if (stopped) return
      setOffline(!status)
      if (status) setPhase(status.phase)
      if (status?.phase === "done" || status?.phase === "failed") {
        stopped = true
        const current = status.current
        change({
          outcome: status.phase,
          installed: current ? `${current.hash} ${current.subject}` : undefined,
        })
        // The server answers with the new build, so this can't land on the
        // browser's own error page.
        if (status.build && status.build !== BUILD_ID) window.location.reload()
        return
      }
      if (Date.now() - startedAt > GIVE_UP_MS) {
        stopped = true
        change({ outcome: "unknown" })
        return
      }
      if (!status) change({ sawOutage: true })
    }
    void tick()
    const poll = window.setInterval(tick, POLL_MS)
    const clock = window.setInterval(() => setNow(Date.now()), 1000)
    return () => {
      stopped = true
      window.clearInterval(poll)
      window.clearInterval(clock)
    }
  }, [startedAt])

  if (!marker) return null

  if (marker.outcome) {
    const done = marker.outcome === "done"
    return (
      <div
        role={done ? "status" : "alert"}
        className={cn(
          "flex shrink-0 items-start gap-3 border-b px-4 py-3 text-sm leading-relaxed",
          done ? "border-success/40 bg-success/10" : "border-destructive/40 bg-destructive/10",
        )}
      >
        {done ? (
          <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-success" aria-hidden />
        ) : (
          <TriangleAlert className="mt-0.5 h-5 w-5 shrink-0 text-destructive" aria-hidden />
        )}
        <p className="min-w-0 flex-1 break-words">
          <span className={cn("font-semibold", done ? "text-success" : "text-destructive")}>
            {done ? "Update finished. " : marker.outcome === "failed" ? "The update failed. " : "No result from the update. "}
          </span>
          {done
            ? `You can use the app again.${marker.installed ? ` Installed: ${marker.installed}` : ""}`
            : marker.outcome === "failed"
              ? "Open Settings → Update to see what went wrong and try again."
              : `It has been running for over an hour. Check that the ${machine} is on, then look in Settings → Update.`}
        </p>
        <button
          type="button"
          aria-label="Dismiss"
          onClick={() => {
            writeMarker(null)
            setMarker(null)
          }}
          className="-my-1 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-muted-foreground hover:bg-secondary hover:text-foreground"
        >
          <X className="h-5 w-5" />
        </button>
      </div>
    )
  }

  const seconds = Math.max(0, Math.floor((now - marker.startedAt) / 1000))
  const clock = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`
  const stuck = !offline && phase === "requested" && seconds * 1000 > STUCK_MS
  const step = offline
    ? "Installing and building the new version. The app is offline meanwhile, usually 5–15 minutes."
    : stuck
      ? "Nothing has started yet. Open Settings → Update for help."
      : marker.sawOutage
        ? "The app is back. Finishing the last steps…"
        : phase === "running"
          ? "Downloading the new version…"
          : "Starting the updater…"

  return (
    <div role="alert" className="flex shrink-0 items-start gap-3 border-b-2 border-warning bg-warning/15 px-4 py-3">
      <Loader2 className="mt-0.5 h-6 w-6 shrink-0 animate-spin text-warning" aria-hidden />
      <div className="min-w-0 flex-1 text-sm leading-relaxed">
        <p className="text-base font-bold text-warning">
          Updating — do not use the app or turn off the {machine}
          {/* Not announced every second by screen readers. */}
          <span className="ml-2 font-mono text-sm font-medium" aria-hidden>
            {clock}
          </span>
        </p>
        <p>{step}</p>
        <p className="text-muted-foreground">
          Changes may not be saved, and the carousel cannot be controlled or stopped from the app until this is done.
          The page reloads by itself.
        </p>
      </div>
    </div>
  )
}
