"use client"

import { useCallback, useEffect, useRef, type PointerEvent as ReactPointerEvent } from "react"

/**
 * Vertical drag for a resize handle, for mouse, pen and touch alike.
 *
 * `onStart` returns the size in px at the moment the handle is grabbed, and
 * `onDrag` gets that size plus the distance dragged. Spread `handlers` on the
 * handle and give it the `touch-none` class: without it the browser takes a
 * finger over to scroll the page after a few pixels, and the drag stops.
 *
 * The pointer is captured by the handle, and the drag ends on release, on
 * cancel and when the capture is lost, so it can never stay "held" afterwards.
 */
export function useDragHandle(onStart: () => number, onDrag: (size: number) => void, cursor = "ns-resize") {
  const drag = useRef<{ pointerId: number; startY: number; startSize: number } | null>(null)

  const release = useCallback(() => {
    if (!drag.current) return
    drag.current = null
    document.body.style.cursor = ""
    document.body.style.userSelect = ""
  }, [])

  // The handle can disappear in the middle of a drag (layout change, other tab).
  useEffect(() => release, [release])

  const onPointerDown = (e: ReactPointerEvent<HTMLElement>) => {
    if (drag.current || e.button !== 0) return
    e.preventDefault()
    e.currentTarget.setPointerCapture(e.pointerId)
    drag.current = { pointerId: e.pointerId, startY: e.clientY, startSize: onStart() }
    document.body.style.cursor = cursor
    document.body.style.userSelect = "none"
  }

  const onPointerMove = (e: ReactPointerEvent<HTMLElement>) => {
    const d = drag.current
    if (!d || d.pointerId !== e.pointerId) return
    onDrag(d.startSize + (e.clientY - d.startY))
  }

  const end = (e: ReactPointerEvent<HTMLElement>) => {
    if (drag.current?.pointerId === e.pointerId) release()
  }

  return { onPointerDown, onPointerMove, onPointerUp: end, onPointerCancel: end, onLostPointerCapture: end }
}
