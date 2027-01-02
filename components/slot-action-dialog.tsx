"use client"

import { useEffect, useState } from "react"
import {
  CircleDashed,
  Pencil,
  Trash2,
  PackagePlus,
  PackageCheck,
  Save,
  Printer as PrinterIcon,
  HandMetal,
  ArrowLeftRight,
  ArrowLeft,
  Server,
  Package,
  Boxes,
  MapPin,
  Plus,
  X,
  Droplets,
  RotateCcw,
  AlertTriangle,
  Flame,
} from "lucide-react"
import { getDryers } from "@/lib/dryers"
import { useFlow } from "./flow-controller"
import { SendToDryerDialog } from "./send-to-dryer-dialog"
import { useStore } from "@/lib/store"
import { activeNode, nodeSystem, shelfLabel, reminderDueAt, isReminderDue } from "@/lib/selectors"
import { nodeFreeSlots } from "@/lib/balance"
import { cn } from "@/lib/utils"
import { Dialog, DialogHeader, DialogBody, DialogFooter } from "./ui/dialog"
import { Button } from "./ui/button"
import { SpoolForm, emptyDraft, draftToSpoolFields, type SpoolDraft } from "./spool-form"
import { EmptySpoolFields, useEmptySpoolDraft } from "./empty-spool-form"
import { SpoolTagSection } from "./spool-tag-section"
import { SpoolDisc, discColor2 } from "./spool"
import { newId, spoolFill } from "@/lib/filament"
import type { NodeLocation } from "./flow-controller"
import type { Printer, Spool } from "@/lib/types"

/**
 * Action sheet for a tapped storage slot.
 *
 * Empty slots can be filled directly. Occupied slots open an action hub: load
 * the spool onto a printer, take it out into your hand, move it to another
 * storage unit, or edit / delete it — so a stored spool can leave its slot
 * without first forcing the user to pick a printer.
 */
export function SlotActionDialog({
  target,
  canLoad,
  fillPrinters = [],
  onLoad,
  onTakeOut,
  onMove,
  onPickFillPrinter,
  onClose,
}: {
  target: { shelf: number; slot: number } | null
  /** Whether at least one printer has a free slot to load into. */
  canLoad: boolean
  /**
   * Printers that currently hold a removable spool. When filling an empty slot
   * these appear as tabs above the create form so the user can instead pull a
   * spool straight off a printer. */
  fillPrinters?: Printer[]
  onLoad: (spool: Spool, loc: NodeLocation) => void
  /** `deleteAfter` → the spool record is deleted once it's out, instead of landing "in hand". */
  onTakeOut: (spool: Spool, loc: NodeLocation, deleteAfter: boolean) => void
  onMove: (spool: Spool, loc: NodeLocation, destNodeId: string) => void
  /** User picked a printer tab while filling an empty slot. */
  onPickFillPrinter?: (printer: Printer) => void
  onClose: () => void
}) {
  const { state, dispatch } = useStore()
  const { outItems } = useFlow()
  const node = activeNode(state)
  const open = target !== null
  const [dryerOpen, setDryerOpen] = useState(false)

  const existingId = target ? node.slots[target.shelf]?.[target.slot] : null
  const existing: Spool | null = existingId ? state.spools[existingId] ?? null : null

  // "actions" hub, inline "edit" form, "move" destination picker, or the
  // "dry" reminder editor.
  const [view, setView] = useState<"actions" | "edit" | "move" | "dry" | "takeout">("actions")
  // Draft day-count for a new dry reminder (defaults to 30 days).
  const [dryDays, setDryDays] = useState(30)
  const [draft, setDraft] = useState<SpoolDraft>(
    emptyDraft(state.settings.defaultSpoolWeight, state.settings.defaultDiameter),
  )

  // An empty spool has its own short form: brand and weight.
  const emptySpool = useEmptySpoolDraft(existing?.empty ? existing : null)
  const [fillWithEmpty, setFillWithEmpty] = useState(false)

  // Reset editor state whenever the target changes.
  useEffect(() => {
    if (!target) return
    setFillWithEmpty(false)
    emptySpool.reset()
    if (existing) {
      setView("actions")
      setDryDays(existing.dryReminder?.days ?? 30)
      setDraft({
        material: existing.material,
        brand: existing.brand,
        color: existing.color,
        color2: existing.color2,
        dualColor: existing.dualColor,
        colorName: existing.colorName,
        grams: Math.round(existing.grams),
        capacity: Math.round(existing.capacity ?? existing.grams),
        nozzleTemp: existing.nozzleTemp,
        // Carry the current container through so the editor reflects reality and a
        // save doesn't silently keep a stale container the form never showed.
        containerId: existing.containerId,
        density: existing.density,
        diameter: existing.diameter,
        barcode: existing.barcode,
      })
    } else {
      // Empty slot → create-new form. (Filling from a printer is handled upstream
      // by the tabbed spool picker before this dialog ever opens.)
      setView("edit")
      setDraft(emptyDraft(state.settings.defaultSpoolWeight, state.settings.defaultDiameter))
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target?.shelf, target?.slot])

  if (!target) return null

  const loc: NodeLocation = { nodeId: node.id, shelf: target.shelf, slot: target.slot }
  // Other units that can accept the spool. A library is unbounded, so it always
  // has room; fixed grids (paternoster/shelf) need at least one free slot.
  const moveTargets = state.nodes.filter(
    (n) =>
      n.id !== node.id &&
      // A spool can only move between filament units, never into hardware.
      nodeSystem(n) === "filament" &&
      ((n.type ?? "paternoster") === "library" || nodeFreeSlots(n) > 0),
  )

  function saveEdit() {
    if (!existing) return
    if (existing.empty) {
      dispatch({ type: "UPDATE_SPOOL", id: existing.id, changes: emptySpool.commit() })
      onClose()
      return
    }
    // `quantity` is a form-only field; never persist it on a spool.
    const { quantity: _q, ...changes } = draft
    dispatch({ type: "UPDATE_SPOOL", id: existing.id, changes })
    onClose()
  }

  function fillEmpty() {
    const spool: Spool = { id: newId("spool"), createdAt: Date.now(), ...(fillWithEmpty ? emptySpool.commit() : draftToSpoolFields(draft)) }
    dispatch({ type: "UPSERT_SPOOL", spool })
    dispatch({ type: "SET_STORAGE_SLOT", nodeId: node.id, shelf: target!.shelf, slot: target!.slot, spoolId: spool.id })
    onClose()
  }

  function del() {
    if (!existing) return
    if (confirm(`Delete ${existing.material} ${existing.colorName}? This cannot be undone.`)) {
      dispatch({ type: "DELETE_SPOOL", id: existing.id })
      onClose()
    }
  }

  // A library has no physical shelf/slot, so label it by the unit name instead
  // of the meaningless "Shelf 1 · Slot N".
  const slotLabel =
    (node.type ?? "paternoster") === "library"
      ? node.name
      : `${shelfLabel(node, target.shelf)} · Slot ${target.slot + 1}`

  if (existing && dryerOpen) {
    return (
      <SendToDryerDialog
        open
        preselected={[existing.id]}
        onClose={() => {
          setDryerOpen(false)
          onClose()
        }}
      />
    )
  }

  const isEmptySpool = !!existing?.empty
  const hasDryers = getDryers(state).length > 0 && !isEmptySpool
  const alreadyQueued = existing ? outItems.some((i) => i.spool.id === existing.id) : false

  // ---- Occupied slot: action hub ----
  if (existing && view === "actions") {
    return (
      <Dialog open={open} onClose={onClose}>
        <DialogHeader icon={<PackageCheck className="h-5 w-5" />} title="What do you want to do?" description={slotLabel} />
        <DialogBody className="space-y-5">
          <SpoolSummary spool={existing} />
          <div className="flex flex-col gap-2">
            {!isEmptySpool && (
              <Button size="lg" className="w-full justify-start" onClick={() => onLoad(existing, loc)} disabled={!canLoad}>
                <PrinterIcon className="h-5 w-5" /> Load onto a printer
              </Button>
            )}
            {!isEmptySpool && !canLoad && (
              <p className="-mt-1 px-1 text-xs text-muted-foreground">
                No printer with a free slot. Add a printer or free a slot first.
              </p>
            )}
            <Button
              size="lg"
              variant="secondary"
              className="w-full justify-start"
              onClick={() => setView("takeout")}
            >
              <HandMetal className="h-5 w-5" /> Take out of storage
            </Button>
            {hasDryers && (
              <Button
                size="lg"
                variant="secondary"
                className="w-full justify-start"
                disabled={alreadyQueued}
                onClick={() => setDryerOpen(true)}
              >
                <Flame className="h-5 w-5" />
                <span className="flex-1 text-left">Send to a dryer</span>
                {alreadyQueued && (
                  <span className="rounded-full bg-secondary px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
                    In queue
                  </span>
                )}
              </Button>
            )}
            {moveTargets.length > 0 && (
              <Button
                size="lg"
                variant="secondary"
                className="w-full justify-start"
                onClick={() => setView("move")}
              >
                <ArrowLeftRight className="h-5 w-5" /> Move to another unit
              </Button>
            )}
            {!isEmptySpool && (
              <Button
                size="lg"
                variant="secondary"
                className="w-full justify-start"
                onClick={() => setView("dry")}
              >
                <Droplets className="h-5 w-5" />
                <span className="flex-1 text-left">
                  {existing.dryReminder ? "Dry reminder" : "Set dry reminder"}
                </span>
                {existing.dryReminder && (
                  <span
                    className={cn(
                      "rounded-full px-2 py-0.5 text-[11px] font-medium",
                      isReminderDue(existing) ? "bg-warning/20 text-warning" : "bg-secondary text-muted-foreground",
                    )}
                  >
                    {reminderStatus(existing)}
                  </span>
                )}
              </Button>
            )}
            <div className="mt-1 flex gap-2">
              <Button variant="outline" className="flex-1" onClick={() => setView("edit")}>
                <Pencil className="h-4 w-4" /> Edit
              </Button>
              <Button variant="destructive" className="flex-1" onClick={del}>
                <Trash2 className="h-4 w-4" /> Delete
              </Button>
            </div>
          </div>
        </DialogBody>
      </Dialog>
    )
  }

  // ---- Take out: keep it in hand, or take out and delete ----
  if (existing && view === "takeout") {
    return (
      <Dialog open={open} onClose={onClose}>
        <DialogHeader icon={<HandMetal className="h-5 w-5" />} title="Take out of storage" description={slotLabel} />
        <DialogBody className="space-y-5">
          <SpoolSummary spool={existing} />
          <div className="flex flex-col gap-2">
            <button
              type="button"
              onClick={() => onTakeOut(existing, loc, false)}
              className="flex items-start gap-3 rounded-xl border border-border bg-background/50 p-3 text-left transition-colors hover:border-primary/60"
            >
              <HandMetal className="mt-0.5 h-5 w-5 shrink-0 text-primary" aria-hidden />
              <span className="min-w-0">
                <span className="block text-sm font-medium">Take out and keep in hand</span>
                <span className="block text-xs leading-relaxed text-muted-foreground">
                  {'Shows up under "Spools without storage location" as pending until you place it somewhere.'}
                </span>
              </span>
            </button>
            <button
              type="button"
              onClick={() => {
                if (confirm(`Take out ${existing.material} ${existing.colorName} and delete it? This cannot be undone.`)) {
                  onTakeOut(existing, loc, true)
                }
              }}
              className="flex items-start gap-3 rounded-xl border border-border bg-background/50 p-3 text-left transition-colors hover:border-destructive/60"
            >
              <Trash2 className="mt-0.5 h-5 w-5 shrink-0 text-destructive" aria-hidden />
              <span className="min-w-0">
                <span className="block text-sm font-medium">Take out and delete</span>
                <span className="block text-xs leading-relaxed text-muted-foreground">
                  For empty or discarded spools. It&apos;s removed from the system once it&apos;s out.
                </span>
              </span>
            </button>
          </div>
        </DialogBody>
        <DialogFooter>
          <Button variant="ghost" onClick={() => setView("actions")}>
            <ArrowLeft className="h-4 w-4" /> Back
          </Button>
        </DialogFooter>
      </Dialog>
    )
  }

  // ---- Move: choose a destination unit ----
  if (existing && view === "move") {
    return (
      <Dialog open={open} onClose={onClose}>
        <DialogHeader icon={<ArrowLeftRight className="h-5 w-5" />} title="Move to which unit?" description={slotLabel} />
        <DialogBody className="space-y-3">
          <div className="grid gap-2 sm:grid-cols-2">
            {moveTargets.map((n) => {
              const nType = n.type ?? "paternoster"
              const isShelf = nType === "shelf"
              const isLibrary = nType === "library"
              const Icon = isLibrary ? Boxes : isShelf ? Package : Server
              const typeLabel = isLibrary ? "Library" : isShelf ? "Shelf" : "Paternoster"
              return (
                <button
                  key={n.id}
                  type="button"
                  onClick={() => onMove(existing, loc, n.id)}
                  className="flex items-start gap-2 rounded-xl border border-border bg-background/50 p-3 text-left transition-colors hover:border-primary/60"
                >
                  <Icon className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-medium">{n.name}</span>
                    <span className="flex items-center gap-1 text-xs text-muted-foreground">
                      {n.area && (
                        <>
                          <MapPin className="h-3 w-3" />
                          {n.area}
                          <span aria-hidden>·</span>
                        </>
                      )}
                      {typeLabel}
                    </span>
                    <span className="text-[11px] text-muted-foreground">
                      {isLibrary ? "unlimited" : `${nodeFreeSlots(n)} free`}
                    </span>
                  </span>
                </button>
              )
            })}
          </div>
        </DialogBody>
        <DialogFooter>
          <Button variant="ghost" onClick={() => setView("actions")}>
            <ArrowLeft className="h-4 w-4" /> Back
          </Button>
        </DialogFooter>
      </Dialog>
    )
  }

  // ---- Dry reminder editor ----
  if (existing && view === "dry") {
    const reminder = existing.dryReminder
    const dueAt = reminderDueAt(existing)
    const due = isReminderDue(existing)
    return (
      <Dialog open={open} onClose={onClose}>
        <DialogHeader icon={<Droplets className="h-5 w-5" />} title="Dry reminder" description={slotLabel} />
        <DialogBody className="space-y-5">
          <SpoolSummary spool={existing} />

          {reminder && (
            <div
              className={cn(
                "flex items-start gap-2 rounded-xl border p-3 text-sm",
                due ? "border-warning/40 bg-warning/10 text-warning" : "border-border bg-secondary/40 text-muted-foreground",
              )}
            >
              {due && <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />}
              <p>
                {due ? "This filament is due to be dried " : "Reminder set — "}
                {dueAt ? `(${new Date(dueAt).toLocaleDateString(undefined, { month: "short", day: "numeric" })})` : ""}
                {". "}
                <span className="text-foreground">Currently every {reminder.days} days.</span>
              </p>
            </div>
          )}

          <div>
            <label htmlFor="dry-days" className="mb-1.5 block text-sm font-medium">
              Remind me to dry this after
            </label>
            <div className="flex items-center gap-3">
              <input
                id="dry-days"
                type="range"
                min={1}
                max={180}
                value={dryDays}
                onChange={(e) => setDryDays(Number(e.target.value))}
                className="h-2 flex-1 cursor-pointer appearance-none rounded-full bg-secondary accent-primary"
              />
              <div className="flex items-baseline gap-1 tabular-nums">
                <input
                  type="number"
                  min={1}
                  max={365}
                  value={dryDays}
                  onChange={(e) => setDryDays(Math.max(1, Math.min(365, Number(e.target.value) || 1)))}
                  className="w-16 rounded-lg border border-input bg-background px-2 py-1 text-right text-sm"
                />
                <span className="text-sm text-muted-foreground">days</span>
              </div>
            </div>
          </div>
        </DialogBody>
        <DialogFooter className="flex-wrap">
          <Button variant="ghost" onClick={() => setView("actions")}>
            <ArrowLeft className="h-4 w-4" /> Back
          </Button>
          {reminder ? (
            <>
              <Button
                variant="outline"
                onClick={() => {
                  dispatch({ type: "RESET_DRY_REMINDER", spoolId: existing.id })
                  onClose()
                }}
              >
                <RotateCcw className="h-4 w-4" /> Reset countdown
              </Button>
              <Button
                variant="destructive"
                onClick={() => {
                  dispatch({ type: "CLEAR_DRY_REMINDER", spoolId: existing.id })
                  onClose()
                }}
              >
                <Trash2 className="h-4 w-4" /> Delete reminder
              </Button>
              <Button
                onClick={() => {
                  dispatch({ type: "SET_DRY_REMINDER", spoolId: existing.id, days: dryDays })
                  onClose()
                }}
              >
                <Save className="h-4 w-4" /> Update
              </Button>
            </>
          ) : (
            <Button
              onClick={() => {
                dispatch({ type: "SET_DRY_REMINDER", spoolId: existing.id, days: dryDays })
                onClose()
              }}
            >
              <Droplets className="h-4 w-4" /> Set reminder
            </Button>
          )}
        </DialogFooter>
      </Dialog>
    )
  }

  // Empty-slot create form gets a tab row: a new spool (the default), an empty
  // spool, or a printer to instead pull a spool off.
  const showFillTabs = !existing
  const emptyForm = existing ? isEmptySpool : fillWithEmpty
  const tabClass = (active: boolean) =>
    cn(
      "flex shrink-0 items-center gap-1 rounded-lg border px-3 py-1.5 text-sm font-medium transition-colors",
      active ? "border-primary bg-primary/15 text-primary" : "border-border text-muted-foreground hover:text-foreground",
    )

  // ---- Edit an existing spool, or fill an empty slot ----
  return (
    <Dialog open={open} onClose={onClose} hideClose={showFillTabs}>
      {showFillTabs && (
        <div className="-mx-5 -mt-5 mb-4 flex items-center gap-2 border-b border-border px-4 py-3">
          <div className="flex flex-1 items-center justify-center gap-1.5 overflow-x-auto scrollbar-thin">
            <button
              type="button"
              aria-pressed={!fillWithEmpty}
              onClick={() => setFillWithEmpty(false)}
              className={tabClass(!fillWithEmpty)}
            >
              <Plus className="h-4 w-4" /> New spool
            </button>
            <button
              type="button"
              aria-pressed={fillWithEmpty}
              onClick={() => setFillWithEmpty(true)}
              className={tabClass(fillWithEmpty)}
            >
              <CircleDashed className="h-4 w-4" /> Empty spool
            </button>
            {onPickFillPrinter && fillPrinters.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => onPickFillPrinter(p)}
                className={tabClass(false)}
              >
                {p.name}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-muted-foreground hover:bg-secondary hover:text-foreground"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
      )}
      <DialogHeader
        icon={existing ? <Pencil className="h-5 w-5" /> : <PackagePlus className="h-5 w-5" />}
        title={existing ? (isEmptySpool ? "Edit empty spool" : "Edit spool") : "Fill this slot"}
        description={slotLabel}
      />
      <DialogBody>
        {emptyForm ? (
          <EmptySpoolFields value={emptySpool.draft} onChange={emptySpool.setDraft} />
        ) : (
          <SpoolForm value={draft} onChange={setDraft} showProfiles showBarcode />
        )}
        {existing && !isEmptySpool && (
          <div className="mt-4">
            <SpoolTagSection spool={existing} />
          </div>
        )}
      </DialogBody>
      <DialogFooter>
        {existing ? (
          <>
            <Button variant="ghost" onClick={() => setView("actions")}>
              <ArrowLeft className="h-4 w-4" /> Back
            </Button>
            <Button onClick={saveEdit} disabled={isEmptySpool && !emptySpool.valid}>
              <Save className="h-4 w-4" /> Save changes
            </Button>
          </>
        ) : (
          <>
            <Button variant="ghost" onClick={onClose}>
              Cancel
            </Button>
            <Button onClick={fillEmpty} disabled={fillWithEmpty && !emptySpool.valid}>
              <PackagePlus className="h-4 w-4" /> Place here
            </Button>
          </>
        )}
      </DialogFooter>
    </Dialog>
  )
}

/** Short "due in N days" / "due" label for the reminder chip. */
function reminderStatus(spool: Spool): string {
  const dueAt = reminderDueAt(spool)
  if (dueAt == null) return ""
  const days = Math.round((dueAt - Date.now()) / 86_400_000)
  if (days <= 0) return "Dry now"
  if (days === 1) return "1 day"
  return `${days} days`
}

/** Compact spool identity row shown atop the action hub. */
function SpoolSummary({ spool }: { spool: Spool }) {
  return (
    <div className="flex items-center gap-3">
      <SpoolDisc color={spool.color} color2={discColor2(spool)} size={48} fill={spoolFill(spool)} />
      <div className="min-w-0">
        <p className="truncate text-sm font-semibold">
          {spool.material} · {spool.colorName}
        </p>
        <p className="truncate text-xs text-muted-foreground">
          {spool.empty ? `${Math.round(spool.grams)} g` : spool.brand}
        </p>
      </div>
    </div>
  )
}
