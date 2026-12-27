"use client"

import { useEffect, useRef, useState } from "react"
import { StoreProvider, useStore } from "@/lib/store"
import { getStats } from "@/lib/selectors"
import { dayKey } from "@/lib/statistics"
import { FlowProvider } from "@/components/flow-controller"
import { SetupWizard } from "@/components/setup-wizard"
import { HomeView } from "@/components/home-view"
import { ScanView } from "@/components/scan-view"
import { OrdersView } from "@/components/orders-view"
import { HistoryView } from "@/components/history-view"
import { FilamentDryingView } from "@/components/filament-drying-view"
import { JobsButton, JobsView } from "@/components/jobs-view"
import { InventoryView } from "@/components/inventory-view"
import { StatisticsView } from "@/components/statistics-view"
import { SettingsView } from "@/components/settings-view"
import { MotionOverlay } from "@/components/motion-overlay"
import { PositionLostDialog } from "@/components/position-lost-dialog"
import { HomingRequiredDialog } from "@/components/homing-required-dialog"
import { EmergencyStopBar } from "@/components/emergency-stop-bar"
import { BottomNav, type NavTab } from "@/components/bottom-nav"
import { AreaSwitcher } from "@/components/area-switcher"
import { InHandTab } from "@/components/in-hand-tab"
import { ErrorSpools } from "@/components/error-spools"
import { HardwareHomeView } from "@/features/hardware/hardware-home-view"
import { HardwareInventoryView } from "@/features/hardware/hardware-inventory-view"
import { HardwareLockedView } from "@/features/hardware/hardware-locked-view"
import { HardwarePickingView } from "@/features/hardware/hardware-picking-view"
import { PickListDonePrompt } from "@/features/hardware/pick-list-done-prompt"
import { HardwareOrdersView } from "@/features/hardware/hardware-orders-view"
import { HardwareSettingsView } from "@/features/hardware/hardware-settings-view"
import { NodeConnection } from "@/components/node-connection"
import { UpdateBanner } from "@/components/update-banner"
import { OrcaOrderPrompt } from "@/components/orca-order-prompt"
import { PrintersView } from "@/components/printers/printers-view"
import type { TopArea } from "@/lib/types"

export default function Page() {
  return (
    <StoreProvider>
      <FlowProvider>
        <NodeConnection />
        <DailyStorageSnapshot />
        <AppShell />
      </FlowProvider>
    </StoreProvider>
  )
}

/**
 * Records one storage-fullness snapshot per calendar day so the Statistik
 * "storage usage over time" chart has real data points. Renders nothing; the
 * reducer dedupes to a single snapshot per day, so re-running is harmless.
 */
function DailyStorageSnapshot() {
  const { state, dispatch, ready } = useStore()
  useEffect(() => {
    if (!ready) return
    const day = dayKey()
    if ((state.storageSnapshots ?? []).some((s) => s.day === day)) return
    const { usedSlots, totalSlots, totalGrams } = getStats(state)
    if (totalSlots === 0) return
    dispatch({ type: "RECORD_STORAGE_SNAPSHOT", snapshot: { day, usedSlots, totalSlots, totalGrams } })
    // Re-check when the day rolls over or storage totals change materially.
  }, [ready, state, dispatch])
  return null
}

const VIEW_SESSION_KEY = "pax:view"

function readViewSession(): { area: TopArea; tab: NavTab } | null {
  try {
    const raw = sessionStorage.getItem(VIEW_SESSION_KEY)
    if (!raw) return null
    const v = JSON.parse(raw) as { area?: TopArea; tab?: NavTab }
    return v.area && v.tab ? { area: v.area, tab: v.tab } : null
  } catch {
    return null
  }
}

function AppShell() {
  const { state, dispatch, ready, loadError, saveError } = useStore()
  const [tab, setTab] = useState<NavTab>("home")
  // Which area is on screen is a LOCAL, per-device view choice — never persisted
  // or synced. Keeping it out of the shared document means a background sync
  // reconcile (which can overwrite persisted settings mid-operation) can never
  // yank the user back to the other area while they're working.
  // `null` until the store is ready; then seeded ONCE from the saved start-area
  // preference. Later changes to that preference never move the user mid-session.
  const [areaState, setArea] = useState<TopArea | null>(null)
  if (ready && areaState === null) {
    // A browser reload restores the area and tab this browser tab was on
    // (sessionStorage is per tab, so other devices/tabs keep their own view).
    const restored = readViewSession()
    if (restored) {
      setArea(restored.area)
      setTab(restored.tab)
    } else {
      const saved = state.settings.startArea ?? "filament"
      const hasUnits = (a: "filament" | "hardware") =>
        state.nodes.some((n) => (n.system === "hardware" ? "hardware" : "filament") === a)
      const other = saved === "filament" ? "hardware" : "filament"
      setArea(!hasUnits(saved) && hasUnits(other) ? other : saved)
    }
  }
  const area: TopArea = areaState ?? "filament"

  // On startup into a non-filament area, focus a storage unit from that area so
  // activeNode doesn't still point at a filament unit.
  const focusedStartNode = useRef(false)
  useEffect(() => {
    if (areaState === null || focusedStartNode.current) return
    focusedStartNode.current = true
    if (areaState !== "hardware") return
    const active = state.nodes.find((n) => n.id === state.activeNodeId)
    if (active?.system === "hardware") return
    const firstHw = state.nodes.find((n) => n.system === "hardware")
    if (firstHw) dispatch({ type: "SET_ACTIVE_NODE", id: firstHw.id })
  }, [areaState, state.nodes, state.activeNodeId, dispatch])

  useEffect(() => {
    if (areaState === null) return
    try {
      sessionStorage.setItem(VIEW_SESSION_KEY, JSON.stringify({ area: areaState, tab }))
    } catch {
      // Private mode / storage disabled: a reload just opens Home.
    }
  }, [areaState, tab])

  // Switching area is a full context change: focus that area's first storage
  // unit (so activeNode resolves to a node in the shown area) and reset to the
  // area's Home tab so we never land on a tab that area doesn't have. The
  // printers area has no storage nodes, so it only resets the tab.
  function changeArea(next: TopArea) {
    if (next === area) return
    if (next !== "printers") {
      const firstInArea = state.nodes.find((n) => (n.system === "hardware" ? "hardware" : "filament") === next)
      if (firstInArea) dispatch({ type: "SET_ACTIVE_NODE", id: firstInArea.id })
    }
    setArea(next)
    setTab("home")
  }

  if (!ready) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-background text-muted-foreground">
        <span className="animate-pulse text-sm">Starting PAX…</span>
      </div>
    )
  }

  // The database could not be read. We must NOT show the setup wizard here —
  // doing so would risk overwriting the user's real saved data with an empty
  // setup. Show a recoverable error instead. The most common cause after an
  // update is the better-sqlite3 native module needing a rebuild.
  if (loadError) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-background p-6">
        <div className="max-w-md rounded-2xl border border-border bg-card p-6 text-center">
          <h1 className="text-lg font-semibold text-foreground">Could not load your data</h1>
          <p className="mt-2 text-sm text-muted-foreground text-pretty">
            Your saved setup is safe on disk, but the app could not read the database. This often happens after an
            update when the database module needs rebuilding on the server.
          </p>
          <p className="mt-3 rounded-lg bg-muted px-3 py-2 text-left font-mono text-xs text-muted-foreground break-words">
            {loadError}
          </p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="mt-4 w-full rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground"
          >
            Try again
          </button>
          <p className="mt-3 text-xs text-muted-foreground">
            {"If it persists, run "}
            <span className="font-mono">pnpm rebuild better-sqlite3</span>
            {" on the server and restart."}
          </p>
        </div>
      </div>
    )
  }

  if (!state.configured) {
    return <SetupWizard />
  }

  return (
    // Pinned to the viewport so iOS Safari can't scroll the document itself
    // (which dragged the bottom nav up and left empty space under it). Only
    // <main> scrolls.
    <div className="fixed inset-0 flex flex-col overflow-hidden overscroll-none bg-background text-foreground">
      {/* Top-level area switcher — the only place the two worlds meet. */}
      <header className="grid shrink-0 grid-cols-[auto_1fr_auto] items-center gap-2 lg:grid-cols-[1fr_auto_1fr] lg:gap-3 border-b border-border bg-panel px-3 py-2">
        <div className="flex min-w-0 justify-start gap-2">
          {area !== "hardware" && (
            <>
              <InHandTab
                onQueued={() => {
                  changeArea("filament")
                  setTab("home")
                }}
                onContinueDryer={() => {
                  changeArea("filament")
                  setTab("drying")
                }}
              />
              <JobsButton
                active={area === "filament" && tab === "jobs"}
                onClick={() => {
                  changeArea("filament")
                  setTab("jobs")
                }}
              />
            </>
          )}
        </div>
        <div className="flex min-w-0 justify-center">
          <AreaSwitcher area={area} onChange={changeArea} />
        </div>
        <div className="flex min-w-0 justify-end">{area !== "hardware" && <ErrorSpools />}</div>
      </header>
      <UpdateBanner />
      <OrcaOrderPrompt />
      {saveError && (
        <div
          role="alert"
          className="shrink-0 border-b border-destructive/40 bg-destructive/10 px-4 py-2 text-sm leading-relaxed text-foreground"
        >
          <span className="font-semibold text-destructive">{"Changes are not being saved. "}</span>
          {"What you see here only exists on this device right now — don't refresh or close this page. "}
          <span className="text-muted-foreground">({saveError})</span>
        </div>
      )}
      {/* Home is a fixed dashboard that fills the viewport (no page scroll on
          desktop). Every other view is document-flow and can exceed the
          viewport, so it must scroll on desktop too — otherwise its lower cards
          get clipped. "relative" keeps hidden (absolute) content inside: outside it
          made the whole shell scrollable, and showing the carousel then pushed the
          header and the tabs away. */}
      <main
        className={
          tab === "home" && area !== "printers"
            ? "relative flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain lg:overflow-hidden"
            : "relative flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain"
        }
      >
        {area === "printers" ? (
          <PrintersView onGoFilament={() => changeArea("filament")} />
        ) : area === "hardware" ? (
          <>
          <PickListDonePrompt />
          {tab === "orders" ? (
            <HardwareOrdersView />
          ) : tab === "inventory" ? (
            <HardwareInventoryView onGoHome={() => setTab("home")} />
          ) : tab === "locked" ? (
            <HardwareLockedView onGoHome={() => setTab("home")} />
          ) : tab === "picking" ? (
            <HardwarePickingView onGoHome={() => setTab("home")} />
          ) : tab === "settings" ? (
            <HardwareSettingsView />
          ) : (
            <HardwareHomeView />
          )}
          </>
        ) : tab === "home" ? (
          <HomeView />
        ) : tab === "jobs" ? (
          <JobsView onGoHome={() => setTab("home")} />
        ) : tab === "scan" ? (
          <ScanView />
        ) : tab === "orders" ? (
          <OrdersView />
        ) : tab === "history" ? (
          <HistoryView />
        ) : tab === "drying" ? (
          <FilamentDryingView />
        ) : tab === "inventory" ? (
          <InventoryView onGoHome={() => setTab("home")} />
        ) : tab === "statistics" ? (
          <StatisticsView />
        ) : (
          <SettingsView />
        )}
      </main>
      <BottomNav tab={tab} onChange={setTab} area={area} />
      <MotionOverlay />
      {/* Safety: blocks the screen when a carousel stops after losing its
          position, and waits for the operator to choose to home (or not). */}
      <PositionLostDialog />
      {/* Safety: a real carousel that has never been homed asks before its
          first sweep instead of spinning the moment its Pi connects. */}
      <HomingRequiredDialog />
      <EmergencyStopBar />
    </div>
  )
}
