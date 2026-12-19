"use client"

import { useMemo, useState } from "react"
import { Hand, Trash2, TriangleAlert } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogFooter } from "@/components/ui/dialog"
import { SpoolDisc } from "@/components/spool"
import { getErrorSpools } from "@/lib/lost-spools"
import { useStore } from "@/lib/store"

/**
 * Header button that only appears when PAX has spools without any place. Its
 * dialog says what happened to each one, with an error code, and lets the user
 * take it to "In my hand" or delete it. Nothing is ever removed automatically.
 */
export function ErrorSpools() {
  const { state, dispatch } = useStore()
  const [open, setOpen] = useState(false)
  const [selected, setSelected] = useState<Set<string>>(() => new Set())
  const [confirming, setConfirming] = useState(false)
  const errors = useMemo(() => getErrorSpools(state), [state])
  const chosen = errors.filter((e) => selected.has(e.spool.id))

  if (errors.length === 0) return null

  function close() {
    setOpen(false)
    setSelected(new Set())
    setConfirming(false)
  }

  function toggle(id: string) {
    setConfirming(false)
    setSelected((prev) => {
      const next = new Set(prev)
      if (!next.delete(id)) next.add(id)
      return next
    })
  }

  function apply(type: "SEND_TO_HAND" | "DELETE_SPOOL") {
    for (const { spool } of chosen) {
      if (type === "DELETE_SPOOL") dispatch({ type, id: spool.id })
      else dispatch({ type, spoolId: spool.id })
    }
    setSelected(new Set())
    setConfirming(false)
    // The component goes away with the last error; start closed next time.
    if (chosen.length === errors.length) setOpen(false)
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={`Error spools: ${errors.length}`}
        className="flex min-w-0 items-center gap-2 rounded-full border border-destructive/50 bg-destructive/10 px-3 py-1.5 text-sm font-medium text-foreground transition-colors hover:bg-destructive/20"
      >
        <TriangleAlert className="h-4 w-4 shrink-0 text-destructive" aria-hidden />
        <span className="hidden truncate sm:inline">Error spools</span>
        <span className="flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-destructive px-1.5 text-xs font-semibold tabular-nums text-destructive-foreground">
          {errors.length}
        </span>
      </button>

      <Dialog
        open={open}
        onClose={close}
        title="Error spools"
        description="PAX has these spools saved but doesn't know where they are. Select the ones you still have and move them to In my hand, and delete the rest."
      >
        <label className="mb-2 flex cursor-pointer items-center gap-3 px-3 text-sm text-muted-foreground">
          <input
            type="checkbox"
            checked={chosen.length === errors.length}
            onChange={() => {
              setConfirming(false)
              setSelected(chosen.length === errors.length ? new Set() : new Set(errors.map((e) => e.spool.id)))
            }}
            className="h-4 w-4 cursor-pointer accent-primary"
          />
          {chosen.length > 0 ? `${chosen.length} selected` : "Select all"}
        </label>
        <ul
          aria-label="Error spools"
          className="-mx-1 flex max-h-[50dvh] flex-col gap-2 overflow-y-auto overscroll-contain px-1 scrollbar-thin"
        >
          {errors.map(({ spool, code, title, detail, at }) => (
            <li key={spool.id}>
              <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-border bg-card p-3">
                <input
                  type="checkbox"
                  checked={selected.has(spool.id)}
                  onChange={() => toggle(spool.id)}
                  aria-label={`Select ${spool.material} ${spool.colorName}`}
                  className="mt-3 h-4 w-4 shrink-0 cursor-pointer accent-primary"
                />
                <SpoolDisc color={spool.color} color2={spool.dualColor ? spool.color2 : undefined} size={40} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium">
                    {spool.material} · {spool.colorName}
                  </span>
                  <span className="block truncate text-xs text-muted-foreground">
                    {[spool.brand, `${Math.round(spool.grams)} g`, new Date(at).toLocaleDateString()]
                      .filter(Boolean)
                      .join(" · ")}
                  </span>
                  <span className="mt-1.5 block text-xs font-medium text-foreground">
                    <span className="mr-1.5 rounded bg-destructive/15 px-1.5 py-0.5 font-mono text-destructive">
                      {code}
                    </span>
                    {title}
                  </span>
                  <span className="mt-1 block text-xs leading-relaxed text-muted-foreground">{detail}</span>
                </span>
              </label>
            </li>
          ))}
        </ul>
        {chosen.length > 0 && (
          <DialogFooter className="flex-wrap items-center">
            {confirming ? (
              <>
                <p role="alert" className="mr-auto text-sm text-foreground">
                  {`Delete ${chosen.length} ${chosen.length === 1 ? "spool" : "spools"} permanently?`}
                </p>
                <Button variant="outline" onClick={() => setConfirming(false)}>
                  Cancel
                </Button>
                <Button variant="destructive" onClick={() => apply("DELETE_SPOOL")}>
                  <Trash2 className="h-4 w-4" aria-hidden /> Delete
                </Button>
              </>
            ) : (
              <>
                <Button variant="outline" className="text-destructive" onClick={() => setConfirming(true)}>
                  <Trash2 className="h-4 w-4" aria-hidden /> Delete {chosen.length}
                </Button>
                <Button onClick={() => apply("SEND_TO_HAND")}>
                  <Hand className="h-4 w-4" aria-hidden /> Move {chosen.length} to my hand
                </Button>
              </>
            )}
          </DialogFooter>
        )}
      </Dialog>
    </>
  )
}
