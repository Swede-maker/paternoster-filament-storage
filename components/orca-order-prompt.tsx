"use client"

import { useMemo, useState } from "react"
import { ArrowRight } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogFooter } from "@/components/ui/dialog"
import { useFlow, type PendingItem } from "@/components/flow-controller"
import { useStore } from "@/lib/store"
import { getNode, printerSlotLabel, shelfLabel } from "@/lib/selectors"
import type { DispenseRequest } from "@/lib/types"

/**
 * Pick orders sent from the Orca plugin wait here ("awaiting") until someone
 * confirms them on a PAX screen. Confirm starts the normal guided pick, with
 * each spool going to the tool / AMS slot chosen in Orca. Nothing moves before
 * that. Any open PAX screen shows the prompt (not while an operation runs);
 * "Later" hides it on this screen until the next order arrives.
 */
export function OrcaOrderPrompt() {
  const { state, dispatch } = useStore()
  const flow = useFlow()
  const [later, setLater] = useState<Set<string>>(() => new Set())
  const [problem, setProblem] = useState<string | null>(null)

  const order = useMemo(() => {
    const groups = new Map<string, DispenseRequest[]>()
    for (const r of state.dispenseRequests) {
      if (r.status !== "awaiting") continue
      const key = r.orderId ?? r.id
      if (later.has(key)) continue
      groups.set(key, [...(groups.get(key) ?? []), r])
    }
    const first = groups.entries().next()
    return first.done ? null : { id: first.value[0], requests: first.value[1] }
  }, [state.dispenseRequests, later])

  // Never cover a running guided pick; the next order shows once it is over.
  if (!order || state.job) return null

  const printer = state.printers.find((p) => p.id === order.requests[0].printerId) ?? null
  const rows = order.requests.map((r) => {
    const node = getNode(state, r.nodeId)
    const spool = r.spoolId ? state.spools[r.spoolId] : undefined
    const stillThere = !!node && !!spool && node.slots[r.shelf]?.[r.slot] === r.spoolId
    const target = printer && r.printerSlot != null ? printerSlotLabel(printer, r.printerSlot) : null
    const loadedId = printer && r.printerSlot != null ? printer.loaded[r.printerSlot] : null
    const loaded = loadedId && loadedId !== r.spoolId ? state.spools[loadedId] : undefined
    return { r, node, spool, stillThere, target, loaded }
  })
  const runnable = rows.filter((x) => x.stillThere)
  const blocked = runnable.find((x) => x.node && (x.node.machine.fault || (x.node.type ?? "paternoster") === "paternoster" && !x.node.machine.homed))

  const close = () => {
    setProblem(null)
    setLater((prev) => new Set(prev).add(order.id))
  }

  const decline = () => {
    for (const { r } of rows) dispatch({ type: "UPDATE_DISPENSE", id: r.id, changes: { status: "canceled" } })
    setProblem(null)
  }

  const confirm = () => {
    if (state.job) {
      setProblem("Another operation is running. Confirm the order when it has finished.")
      return
    }
    if (blocked) {
      setProblem(`${blocked.node!.name} doesn't know its position. Home it first, then confirm the order.`)
      return
    }
    const items: PendingItem[] = runnable.map(({ r, spool }) => ({
      spool: spool!,
      nodeId: r.nodeId,
      shelf: r.shelf,
      slot: r.slot,
      printerId: printer && r.printerSlot != null ? printer.id : undefined,
      printerSlot: printer && r.printerSlot != null ? r.printerSlot : undefined,
    }))
    if (items.length > 0 && !flow.runPickOrder(items)) {
      setProblem("Another operation is running. Confirm the order when it has finished.")
      return
    }
    // A spool that is loaded where the new one goes comes off the printer now.
    for (const { loaded } of runnable) {
      if (loaded) dispatch({ type: "SEND_TO_HAND", spoolId: loaded.id })
    }
    for (const { r, stillThere } of rows) {
      dispatch({
        type: "UPDATE_DISPENSE",
        id: r.id,
        changes: stillThere
          ? { status: "running" }
          : { status: "error", error: "The spool was no longer in its slot when the order was confirmed." },
      })
    }
    setProblem(null)
  }

  return (
    <Dialog
      open
      onClose={close}
      title="Order from Orca"
      description={
        printer
          ? `Spools to load on ${printer.name}. Nothing moves until you confirm.`
          : "Spools to take out. Nothing moves until you confirm."
      }
      className="max-w-lg"
    >
      <ul className="space-y-2">
        {rows.map(({ r, node, spool, stillThere, target, loaded }) => (
          <li key={r.id} className="flex items-center gap-3 rounded-lg border border-border bg-background/50 p-3">
            <span
              className="h-6 w-6 shrink-0 rounded-full border border-border"
              style={{ background: spool?.color ?? "transparent" }}
              aria-hidden
            />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium text-foreground">
                {spool ? `${spool.colorName || spool.color} · ${spool.material}` : "Unknown spool"}
                {spool?.brand ? <span className="font-normal text-muted-foreground">{` · ${spool.brand}`}</span> : null}
              </p>
              <p className="truncate text-xs text-muted-foreground">
                {node ? `${node.name} · ${shelfLabel(node, r.shelf)} · Slot ${r.slot + 1}` : "Unknown place"}
                {spool ? ` · ${Math.round(spool.grams)} g` : ""}
              </p>
              {!stillThere && <p className="text-xs text-destructive">No longer in this slot, it will be skipped.</p>}
              {stillThere && loaded && (
                <p className="text-xs text-warning">
                  {`${loaded.colorName || loaded.color} ${loaded.material} is loaded on ${target} now. Take it off; PAX marks it as in your hand.`}
                </p>
              )}
            </div>
            <span className="flex shrink-0 items-center gap-1 text-sm font-semibold text-foreground">
              <ArrowRight className="h-4 w-4 text-muted-foreground" aria-hidden />
              {target ?? "Hand"}
            </span>
          </li>
        ))}
      </ul>
      {problem && <p className="mt-3 text-sm text-destructive">{problem}</p>}
      <DialogFooter>
        <Button variant="ghost" onClick={close}>
          Later
        </Button>
        <Button variant="outline" onClick={decline}>
          Decline
        </Button>
        <Button onClick={confirm}>{runnable.length ? "Confirm order" : "Remove order"}</Button>
      </DialogFooter>
    </Dialog>
  )
}
