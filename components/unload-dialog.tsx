"use client"

import { useEffect, useState } from "react"
import { PackageMinus, Archive, Trash2, Server, Package, Library, MapPin, Pencil, Save, ArrowLeft, Hand } from "lucide-react"
import { useStore } from "@/lib/store"
import { printerSlotLabel, nodeSystem } from "@/lib/selectors"
import { nodeFreeSlots } from "@/lib/balance"
import { formatGrams, formatRemaining, isLightColor, spoolFill } from "@/lib/filament"
import { Dialog, DialogHeader, DialogBody, DialogFooter } from "./ui/dialog"
import { Button } from "./ui/button"
import { Field, Input, Select } from "./ui/field"
import { SpoolDisc, discColor2 } from "./spool"
import { SpoolForm, emptyDraft, type SpoolDraft } from "./spool-form"
import type { Printer, Spool } from "@/lib/types"

/**
 * Shown when a LOADED printer slot is tapped. The user chooses to store the
 * spool back in the paternoster (optionally updating grams) or delete it.
 */
export function UnloadDialog({
  target,
  placeInto,
  onClose,
  onStore,
  onPlace,
}: {
  target: { printer: Printer; slot: number; spool: Spool } | null
  /**
   * When set, the destination slot is already chosen (the user tapped a specific
   * empty storage slot). The unit picker is hidden and the spool is placed
   * directly into that slot via onPlace instead of the auto-store queue. */
  placeInto?: { label: string } | null
  onClose: () => void
  onStore: (printer: Printer, slot: number, spool: Spool, grams?: number, nodeId?: string) => void
  onPlace?: (printer: Printer, slot: number, spool: Spool, grams?: number) => void
}) {
  const { state, dispatch } = useStore()
  // "unload" = the normal store/delete sheet; "edit" = the full spool editor so
  // the user can fix a spool's details (material, colors, dual-color, etc.)
  // without first taking it off the printer.
  const [view, setView] = useState<"unload" | "edit">("unload")
  // ONE draft backs both the quick weight/container fields and the full editor,
  // so a weight typed on the unload sheet is the weight "Edit details" shows.
  const [draft, setDraft] = useState<SpoolDraft>(() => emptyDraft())
  // Which storage unit to store into. Seeded to the unit the user is viewing, but
  // they can redirect to any unit with room (e.g. paternoster vs a dumb shelf).
  const [destNodeId, setDestNodeId] = useState<string>("")
  // Container the spool goes back into (or none). Seeded from the spool's last
  // container so the common case is one tap, but the user can change it here.
  const [containerId, setContainerId] = useState<string>("")
  const containers = state.settings.containers ?? []

  // Units that still have room, with a friendly capacity/label for each. A
  // library is an unbounded catalog, so it always has room (never "Full") no
  // matter how many spools it already holds.
  const options = state.nodes.filter((n) => nodeSystem(n) === "filament").map((n) => {
    const type = n.type ?? "paternoster"
    const isLibrary = type === "library"
    return {
      node: n,
      free: nodeFreeSlots(n),
      unbounded: isLibrary,
      isShelf: type === "shelf",
      isLibrary,
    }
  })
  const hasRoom = options.filter((o) => o.unbounded || o.free > 0)
  const storageFull = hasRoom.length === 0

  useEffect(() => {
    if (!target) return
    setView("unload")
    // Seed the full editor from the loaded spool so "Edit details" opens ready.
    const s = target.spool
    setDraft({
      material: s.material,
      brand: s.brand,
      color: s.color,
      color2: s.color2,
      dualColor: s.dualColor,
      colorName: s.colorName,
      grams: Math.round(s.grams),
      capacity: Math.round(s.capacity ?? s.grams),
      nozzleTemp: s.nozzleTemp,
      containerId: s.containerId,
      density: s.density,
      diameter: s.diameter,
      barcode: s.barcode,
    })
    // A library never fills up; fixed grids need a free slot. Prefer the active
    // unit (the section the user is on) when it has room, else the first unit
    // that does.
    const roomFor = (n: (typeof state.nodes)[number]) =>
      (n.type ?? "paternoster") === "library" || nodeFreeSlots(n) > 0
    const active = state.nodes.find((n) => n.id === state.activeNodeId)
    const activeHasRoom = active && roomFor(active)
    const firstWithRoom = state.nodes.find(roomFor)
    setDestNodeId(activeHasRoom ? active!.id : firstWithRoom?.id ?? "")
    // Seed the container from whatever the spool was in; still valid only if that
    // container still exists in settings, otherwise fall back to "none".
    const stillExists = (state.settings.containers ?? []).some((c) => c.id === target.spool.containerId)
    setContainerId(stillExists ? target.spool.containerId! : "")
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target])

  if (!target) return null
  const { printer, slot } = target
  // Read the LIVE spool, not the snapshot taken when the dialog opened, so saved
  // edits (and weight updates from the printer) show up immediately.
  const spool = state.spools[target.spool.id] ?? target.spool
  // Direct placement into a pre-chosen slot vs. the auto-store queue.
  const placing = !!placeInto

  const gramsVal = Number.isFinite(draft.grams) ? Math.max(0, Math.round(draft.grams)) : undefined
  const gramsChanged = gramsVal !== undefined && gramsVal !== Math.round(spool.grams)
  const containerChanged = (containerId || undefined) !== (spool.containerId || undefined)
  const dirty = gramsChanged || containerChanged

  function saveQuick() {
    const changes: Partial<Spool> = {}
    if (gramsChanged) changes.grams = gramsVal
    if (containerChanged) changes.containerId = containerId || undefined
    dispatch({ type: "UPDATE_SPOOL", id: spool.id, changes })
  }

  function store() {
    const chosen = containerId || undefined
    // Persist the container choice on the spool first, then hand a spool that
    // already reflects it downstream so balance math and the box icon both use
    // the new value (and a cleared container really clears).
    if (chosen !== spool.containerId) {
      dispatch({ type: "UPDATE_SPOOL", id: spool.id, changes: { containerId: chosen } })
    }
    const corrected = { ...spool, containerId: chosen }
    if (placing) onPlace?.(printer, slot, corrected, gramsVal)
    else onStore(printer, slot, corrected, gramsVal, destNodeId || undefined)
  }

  function toHand() {
    if (dirty) saveQuick()
    dispatch({ type: "SEND_TO_HAND", spoolId: spool.id })
    onClose()
  }

  function del() {
    if (confirm(`Delete ${spool.material} ${spool.colorName}? This removes it entirely.`)) {
      dispatch({ type: "DELETE_SPOOL", id: spool.id })
      onClose()
    }
  }

  // Persist full-editor changes onto the loaded spool in place. `quantity` is a
  // form-only field and must never be written to a spool.
  function saveEdit() {
    const { quantity: _q, ...changes } = draft
    dispatch({ type: "UPDATE_SPOOL", id: spool.id, changes })
    // The editor owns the container too; keep the quick picker in step with it.
    setContainerId(changes.containerId ?? "")
    setView("unload")
  }

  // Full spool editor — reachable via "Edit details" from the unload sheet, so
  // a spool can be corrected while it's still loaded on the printer.
  if (view === "edit") {
    return (
      <Dialog open={target !== null} onClose={onClose}>
        <DialogHeader
          icon={<Pencil className="h-5 w-5" />}
          title="Edit spool details"
          description={`${printer.name} · slot ${printerSlotLabel(printer, slot)}`}
        />
        <DialogBody>
          <SpoolForm value={draft} onChange={setDraft} />
        </DialogBody>
        <DialogFooter>
          <Button variant="ghost" onClick={() => setView("unload")}>
            <ArrowLeft className="h-4 w-4" /> Back
          </Button>
          <Button onClick={saveEdit}>
            <Save className="h-4 w-4" /> Save changes
          </Button>
        </DialogFooter>
      </Dialog>
    )
  }

  return (
    <Dialog open={target !== null} onClose={onClose}>
      <DialogHeader
        icon={<PackageMinus className="h-5 w-5" />}
        title={placing ? "Place spool in slot" : "Take spool off printer"}
        description={
          placing
            ? `${printer.name} · slot ${printerSlotLabel(printer, slot)} → ${placeInto!.label}`
            : `${printer.name} · slot ${printerSlotLabel(printer, slot)}`
        }
      />
      <DialogBody className="space-y-5">
        <div className="flex items-center gap-4">
          <SpoolDisc color={spool.color} color2={discColor2(spool)} size={72} fill={spoolFill(spool)} />
          <div>
            <p className="text-lg font-semibold" style={{ color: isLightColor(spool.color) ? "#d4d4d8" : spool.color }}>
              {spool.material} · {spool.colorName}
            </p>
            <p className="text-sm text-muted-foreground">
              {spool.brand} · {formatRemaining(spool)}
            </p>
          </div>
        </div>

        {!placing && options.length > 1 && (
          <Field label="Store in">
            <div className="grid gap-2 sm:grid-cols-2">
              {options.map(({ node, free, isShelf, isLibrary }) => {
                const selected = node.id === destNodeId
                const full = !isLibrary && free === 0
                const Icon = isLibrary ? Library : isShelf ? Package : Server
                return (
                  <button
                    key={node.id}
                    type="button"
                    disabled={full}
                    onClick={() => setDestNodeId(node.id)}
                    className={
                      "flex items-start gap-2 rounded-xl border p-3 text-left transition-colors " +
                      (selected
                        ? "border-primary bg-primary/10"
                        : "border-border bg-background/50 hover:border-primary/50") +
                      (full ? " cursor-not-allowed opacity-50" : "")
                    }
                  >
                    <Icon className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-medium">{node.name}</span>
                      <span className="flex items-center gap-1 text-xs text-muted-foreground">
                        {node.area && (
                          <>
                            <MapPin className="h-3 w-3" />
                            {node.area}
                            <span aria-hidden>·</span>
                          </>
                        )}
                        {isLibrary ? "Library" : isShelf ? "Shelf" : "Paternoster"}
                      </span>
                      <span className="text-[11px] text-muted-foreground">
                        {isLibrary ? "Unlimited" : full ? "Full" : `${free} free`}
                      </span>
                    </span>
                  </button>
                )
              })}
            </div>
          </Field>
        )}

        <Field label="Update remaining weight (optional)">
          <div className="flex items-center gap-2">
            <Input
              type="number"
              inputMode="numeric"
              min={0}
              value={Number.isFinite(draft.grams) ? draft.grams : ""}
              onChange={(e) =>
                setDraft({ ...draft, grams: e.target.value === "" ? Number.NaN : Number(e.target.value) })
              }
              placeholder="grams"
              aria-label="Remaining weight in grams"
            />
            <span className="text-sm text-muted-foreground">g</span>
          </div>
          <p className="mt-1 text-xs text-muted-foreground">
            If the printer already updated the weight, leave this and the system keeps the last value.
          </p>
        </Field>

        <Field label="Store in container / dry box">
          <Select
            value={containerId}
            onChange={(e) => {
              setContainerId(e.target.value)
              setDraft({ ...draft, containerId: e.target.value || undefined })
            }}
            aria-label="Storage container"
          >
            <option value="">No container (bare spool)</option>
            {containers.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} (+{formatGrams(c.weightGrams)})
              </option>
            ))}
          </Select>
          <p className="mt-1 text-xs text-muted-foreground">
            {containers.length === 0
              ? "Set up dry boxes in Settings → Storage containers to select one here."
              : "The container's weight is added when balancing the carousel position."}
          </p>
        </Field>

        {dirty && (
          <div
            role="status"
            className="flex items-center justify-between gap-3 rounded-lg border border-primary/40 bg-primary/10 p-3"
          >
            <p className="text-sm text-foreground text-pretty">
              {gramsChanged && containerChanged
                ? "Weight and container changed."
                : gramsChanged
                  ? `Weight changed to ${formatGrams(gramsVal ?? 0)}.`
                  : "Container changed."}
            </p>
            <Button size="sm" onClick={saveQuick}>
              <Save className="h-4 w-4" /> Save change
            </Button>
          </div>
        )}

        {!placing && (
          <button
            type="button"
            onClick={toHand}
            className="flex min-h-11 w-full items-start gap-3 rounded-xl border border-border bg-background/50 p-3 text-left transition-colors hover:border-primary/60 hover:bg-primary/5"
          >
            <Hand className="mt-0.5 h-5 w-5 shrink-0 text-primary" aria-hidden />
            <span className="min-w-0">
              <span className="block text-sm font-medium">Send to &quot;In my hand&quot;</span>
              <span className="block text-xs text-muted-foreground">
                Take it off the printer without storing it. You can store it or load it later.
              </span>
            </span>
          </button>
        )}

        {!placing && storageFull && (
          <p className="rounded-lg border border-warning/40 bg-warning/10 p-3 text-sm text-warning">
            Storage is full — you can still delete the spool, but there is nowhere to store it.
          </p>
        )}
      </DialogBody>
      <DialogFooter>
        <Button variant="destructive" onClick={del}>
          <Trash2 className="h-4 w-4" /> Delete
        </Button>
        <Button variant="outline" onClick={() => setView("edit")}>
          <Pencil className="h-4 w-4" /> Edit details
        </Button>
        <Button onClick={store} disabled={placing ? false : storageFull || !destNodeId}>
          <Archive className="h-4 w-4" /> {placing ? "Place here" : "Store spool"}
        </Button>
      </DialogFooter>
    </Dialog>
  )
}
