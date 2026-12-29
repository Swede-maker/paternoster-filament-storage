"use client"

import type { ReactNode } from "react"
import { useCallback, useRef } from "react"
import { ShelfOverview } from "./shelf-overview"
import { ManualControl } from "./manual-control"
import { useDragHandle } from "@/lib/use-drag-handle"
import { usePersistentNumber, useIsDesktop } from "@/lib/use-persistent"

/** Manual Control never shrinks below this: room for its heading and Emergency Stop, the rest scrolls. */
const MIN_CONTROL_PX = 120
/** Height of the drag handle itself (h-3). */
const HANDLE_PX = 12
/** Shelf Overview never shrinks below one visible row + heading. */
const MIN_SHELF_PX = 96

/**
 * Sidebar body with a draggable divider between the Shelf Overview and the
 * Manual Control block. Drag the handle to give the shelf list more (or less)
 * room; the height is saved per device. Only active on the desktop two-column
 * layout, where the sidebar has a bounded height to redistribute — on mobile
 * the two sections simply stack at their natural heights.
 *
 * `overview` / `control` default to the filament Shelf Overview + Manual
 * Control, but the hardware area passes its own (part-colored overview, same
 * controls bound to the hardware unit) so both areas share this drag behavior.
 * `storageKey` keeps each area's divider height independent.
 */
export function ResizableSidebar({
  overview,
  control,
  storageKey = "pax:sidebar:shelfHeightV1",
}: {
  overview?: ReactNode
  control?: ReactNode
  storageKey?: string
} = {}) {
  const isDesktop = useIsDesktop()
  const [shelfHeight, setShelfHeight] = usePersistentNumber(storageKey, 220, MIN_SHELF_PX, 2000)
  const overviewNode = overview ?? <ShelfOverview />
  const controlNode = control ?? <ManualControl />
  const containerRef = useRef<HTMLDivElement>(null)
  const shelfRef = useRef<HTMLDivElement>(null)

  // Cap so Manual Control keeps at least MIN_CONTROL_PX of the sidebar.
  const resize = useCallback(
    (height: number) => {
      const containerH = containerRef.current?.clientHeight ?? 0
      const maxShelf = Math.max(MIN_SHELF_PX, containerH - HANDLE_PX - MIN_CONTROL_PX)
      setShelfHeight(Math.min(maxShelf, Math.max(MIN_SHELF_PX, height)))
    },
    [setShelfHeight],
  )

  // Start from the height on screen: the saved one can be taller than fits here.
  const currentHeight = () => shelfRef.current?.offsetHeight ?? shelfHeight
  const handle = useDragHandle(currentHeight, resize, "row-resize")

  // Keyboard resize for accessibility: arrows nudge the divider.
  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return
    e.preventDefault()
    resize(currentHeight() + (e.key === "ArrowUp" ? -24 : 24))
  }

  // Mobile / narrow: no bounded height to divide, so stack naturally.
  if (!isDesktop) {
    return (
      <>
        {overviewNode}
        {controlNode}
      </>
    )
  }

  return (
    <div ref={containerRef} className="flex min-h-0 flex-1 flex-col">
      {/* Shelf overview gets a user-controlled fixed height; its inner list
          scrolls within it. */}
      <div
        ref={shelfRef}
        style={{ height: shelfHeight, maxHeight: `max(${MIN_SHELF_PX}px, calc(100% - ${HANDLE_PX + MIN_CONTROL_PX}px))` }}
        className="flex min-h-0 shrink-0 flex-col"
      >
        {overviewNode}
      </div>

      {/* Drag handle; on touch screens the area to grab is taller than the strip. */}
      <div
        role="separator"
        aria-orientation="horizontal"
        aria-label="Resize shelf overview"
        aria-valuenow={Math.round(shelfHeight)}
        tabIndex={0}
        {...handle}
        onKeyDown={onKeyDown}
        className="group relative z-20 flex h-3 shrink-0 cursor-row-resize touch-none items-center justify-center border-y border-border/60 bg-background/40 outline-none before:absolute before:inset-0 hover:bg-secondary/60 pointer-coarse:before:-top-4 pointer-coarse:before:-bottom-2 focus-visible:bg-secondary/60"
      >
        <span className="h-0.5 w-8 rounded-full bg-muted-foreground/40 transition-colors group-hover:bg-primary/70 group-focus-visible:bg-primary/70" />
      </div>

      {/* Manual control takes the remainder and scrolls if needed. */}
      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto scrollbar-thin">
        {controlNode}
      </div>
    </div>
  )
}
