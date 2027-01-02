"use client"

import { Fragment, useMemo, useState } from "react"
import { Search, X, PackagePlus, Printer, ListChecks, ChevronDown, ChevronUp } from "lucide-react"
import { Button } from "./ui/button"
import { useStore } from "@/lib/store"
import { cn } from "@/lib/utils"
import { Dialog, DialogHeader, DialogBody } from "./ui/dialog"
import { Input } from "./ui/field"
import { SpoolDisc, discColor2 } from "./spool"
import { GoToShelfButton } from "./go-to-shelf-button"
import { storedSpools, searchSpools, loadedSpools, searchLoadedSpools, type StoredEntry } from "@/lib/selectors"
import { groupStoredSpools } from "@/lib/spool-groups"
import { formatGrams, isLightColor, spoolFill } from "@/lib/filament"
import type { Spool } from "@/lib/types"

/** Storage location qualified by node, matching flow-controller's NodeLocation. */
export interface BrowserLocation {
  nodeId: string
  shelf: number
  slot: number
}

function StoredCard({
  entry,
  count = 1,
  showNode,
  interactive,
  selectable,
  marked,
  partlyMarked = false,
  selectionActive,
  onToggleMark,
  onActivate,
}: {
  entry: StoredEntry
  /** >1 when this card stands for a group of identical spools. */
  count?: number
  showNode: boolean
  interactive: boolean
  selectable: boolean
  marked: boolean
  partlyMarked?: boolean
  selectionActive: boolean
  onToggleMark: () => void
  onActivate: () => void
}) {
  const { spool, loc, nodeName, shelfName } = entry
  const grouped = count > 1
  const where = `${showNode ? `${nodeName} · ` : ""}${shelfName} · Slot ${loc.slot + 1}`
  const label = grouped
    ? `${count} identical ${spool.material} ${spool.colorName} spools, nearest at ${where}`
    : `${spool.material} ${spool.colorName}, ${where}`
  return (
    <div className="relative">
      {selectable && (
        <input
          type="checkbox"
          checked={marked}
          ref={(el) => {
            if (el) el.indeterminate = partlyMarked
          }}
          onChange={onToggleMark}
          aria-label={`Mark ${label}`}
          className="absolute left-2.5 top-2.5 z-10 h-6 w-6 cursor-pointer rounded-md border-2 border-primary bg-background accent-primary"
        />
      )}
      {grouped && (
        <span className="absolute right-2 top-2 z-10 rounded-full bg-primary px-2 py-0.5 text-xs font-semibold text-primary-foreground">
          {"×"}
          {count}
        </span>
      )}
      <button
        type="button"
        disabled={!interactive}
        aria-label={label}
        aria-pressed={selectable && selectionActive ? marked : undefined}
        onClick={() => {
          // Once anything is marked, tapping a card adds/removes it instead of
          // opening it, so building a selection is quick.
          if (selectable && selectionActive) onToggleMark()
          else onActivate()
        }}
        className={cn(
          "flex w-full flex-col items-center gap-2 rounded-xl border bg-background/50 p-3 text-center transition-colors",
          marked ? "border-primary bg-primary/10" : "border-border",
          !interactive ? "cursor-default" : "hover:border-primary/60 hover:bg-primary/5",
        )}
      >
        <SpoolDisc color={spool.color} color2={discColor2(spool)} size={56} fill={spoolFill(spool)} boxed={!!spool.containerId} />
        <span className="text-sm font-semibold" style={{ color: isLightColor(spool.color) ? "#d4d4d8" : spool.color }}>
          {spool.material}
        </span>
        <span className="text-xs text-muted-foreground">{spool.colorName}</span>
        <span className="text-[11px] text-muted-foreground/80">
          {spool.brand} · {formatGrams(spool.grams)}
        </span>
        <span className="font-mono text-[10px] text-muted-foreground/70">
          {grouped ? `${count} in storage · nearest ${where}` : where}
        </span>
      </button>
    </div>
  )
}

/**
 * Browse / search all stored filament. Tapping a spool calls onPick with its
 * spool + storage location. `excludeIds` hides spools already queued.
 */
export function PickBrowser({
  open,
  onClose,
  onPick,
  onInspect,
  onInspectLoaded,
  onNew,
  onInspectMany,
  excludeIds = [],
  title = "Pick filament from storage",
  readOnly = false,
}: {
  open: boolean
  onClose: () => void
  /** When omitted (or readOnly), tapping a spool does nothing — pure search. */
  onPick?: (spool: Spool, loc: BrowserLocation) => void
  /** When provided (and no onPick), tapping a spool opens an action menu
   *  (load onto a printer / take out / cancel). */
  onInspect?: (spool: Spool, loc: BrowserLocation) => void
  /** When provided, tapping a spool that is loaded on a printer opens the
   *  take-off dialog so it can be moved into storage. */
  onInspectLoaded?: (spool: Spool, printerId: string, slot: number) => void
  /** When provided, shows a "Create new spool" option that loads a fresh spool
   *  straight onto the printer (no storage step). */
  onNew?: () => void
  /** When provided (search mode), stored spools get a checkbox; acting on two or
   *  more marked spools calls this with all of them. */
  onInspectMany?: (entries: { spool: Spool; loc: BrowserLocation }[]) => void
  excludeIds?: string[]
  title?: string
  readOnly?: boolean
}) {
  const { state } = useStore()
  const [q, setQ] = useState("")
  const [selected, setSelected] = useState<Set<string>>(() => new Set())
  const selectable = Boolean(onInspectMany) && !onPick

  function close() {
    setSelected(new Set())
    onClose()
  }

  function toggle(id: string) {
    setSelected((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  function toggleMany(ids: string[], mark: boolean) {
    setSelected((prev) => {
      const next = new Set(prev)
      for (const id of ids) {
        if (mark) next.add(id)
        else next.delete(id)
      }
      return next
    })
  }

  const [expanded, setExpanded] = useState<Set<string>>(() => new Set())
  function toggleExpanded(key: string) {
    setExpanded((prev) => {
      const next = new Set(prev)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })
  }

  const loading = Boolean(onPick)
  const entries = useMemo(() => {
    // Choosing filament for a printer: empty spools are only in the way.
    const all = storedSpools(state).filter((e) => !excludeIds.includes(e.spool.id) && !(loading && e.spool.empty))
    return searchSpools(all, q)
  }, [state, q, excludeIds, loading])

  // Identical spools collapse into one card. Each keeps its own id and slot;
  // tapping the card takes whichever one is quickest to fetch, routed from the
  // spools already queued.
  const groups = useMemo(() => {
    const queued = storedSpools(state).filter((e) => excludeIds.includes(e.spool.id))
    return groupStoredSpools(state, entries, queued)
  }, [state, entries, excludeIds])

  function activate(entry: StoredEntry) {
    const nodeLoc = { nodeId: entry.nodeId, shelf: entry.loc.shelf, slot: entry.loc.slot }
    if (onPick) onPick(entry.spool, nodeLoc)
    else onInspect?.(entry.spool, nodeLoc)
  }

  // Spools sitting on a printer can't be picked from storage, but they should
  // still be findable so nobody goes hunting for a spool that is in the AMS.
  const onPrinter = useMemo(() => {
    const all = loadedSpools(state).filter((e) => !excludeIds.includes(e.spool.id))
    return searchLoadedSpools(all, q)
  }, [state, q, excludeIds])

  const nothingFound = entries.length === 0 && onPrinter.length === 0

  // Resolve marks against ALL stored spools (not just the filtered view) so a
  // spool stays marked while the user searches for the next one.
  const selectedEntries = useMemo(() => {
    if (selected.size === 0) return []
    return storedSpools(state)
      .filter((e) => selected.has(e.spool.id))
      .map((e) => ({ spool: e.spool, loc: { nodeId: e.nodeId, shelf: e.loc.shelf, slot: e.loc.slot } }))
  }, [state, selected])
  const selectedCount = selectedEntries.length
  const allVisibleSelected = entries.length > 0 && entries.every((e) => selected.has(e.spool.id))

  function actOnSelected() {
    const list = selectedEntries
    setSelected(new Set())
    if (list.length === 1) onInspect?.(list[0].spool, list[0].loc)
    else if (list.length > 1) onInspectMany?.(list)
  }

  return (
    <Dialog open={open} onClose={close} className="max-w-2xl">
      <DialogHeader
        icon={<Search className="h-5 w-5" />}
        title={title}
        description={
          onInspect && !onPick
            ? selectable
              ? "Tap a stored spool to act on it, or tick several to act on them together. Tap a spool on a printer to move it into storage."
              : "Tap a stored spool to load it onto a printer or take it out. Tap a spool on a printer to move it into storage."
            : readOnly
              ? "Browse all filament in storage and on your printers."
              : onNew
                ? "Pick a stored spool, or create a brand-new one."
                : "Tap a spool to add it to the queue."
        }
      />
      <DialogBody className="space-y-4">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search color, type, brand, slot…"
            className="pl-10"
            autoFocus
          />
          {q && (
            <button
              type="button"
              onClick={() => setQ("")}
              className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-1 text-muted-foreground hover:text-foreground"
              aria-label="Clear search"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        {onNew && !readOnly && (
          <button
            type="button"
            onClick={onNew}
            className="flex w-full items-center gap-3 rounded-xl border border-dashed border-primary/50 bg-primary/5 p-3 text-left transition-colors hover:border-primary hover:bg-primary/10"
          >
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-primary/15 text-primary">
              <PackagePlus className="h-5 w-5" />
            </span>
            <span className="min-w-0">
              <span className="block text-sm font-semibold text-primary">Create new spool</span>
              <span className="block text-xs text-muted-foreground">
                A fresh spool you have in hand — loads straight onto the printer.
              </span>
            </span>
          </button>
        )}

        {nothingFound ? (
          <p className="py-10 text-center text-sm text-muted-foreground">
            {q
              ? "No filament matches your search."
              : onNew
                ? "No stored filament yet — create a new spool above."
                : "No filament in storage yet."}
          </p>
        ) : (
          <div className="max-h-[50vh] space-y-4 overflow-y-auto scrollbar-thin">
            {entries.length > 0 && (
              <section aria-label="In storage">
                {(onPrinter.length > 0 || selectable) && (
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <h3 className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                      In storage
                    </h3>
                    {selectable && (
                      <button
                        type="button"
                        onClick={() =>
                          setSelected((prev) => {
                            const next = new Set(prev)
                            for (const e of entries) {
                              if (allVisibleSelected) next.delete(e.spool.id)
                              else next.add(e.spool.id)
                            }
                            return next
                          })
                        }
                        className="rounded-md px-2 py-1 text-xs font-medium text-primary hover:bg-primary/10"
                      >
                        {allVisibleSelected ? "Unmark all" : q ? "Mark all results" : "Mark all"}
                      </button>
                    )}
                  </div>
                )}
                <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                  {groups.map((group) => {
                    const collapsed = group.entries.length > 1 && !expanded.has(group.key)
                    if (collapsed) {
                      const ids = group.entries.map((e) => e.spool.id)
                      const allMarked = ids.every((id) => selected.has(id))
                      const someMarked = ids.some((id) => selected.has(id))
                      return (
                        <li key={group.key} className="flex flex-col gap-1.5">
                          <StoredCard
                            entry={group.best}
                            count={group.entries.length}
                            showNode={state.nodes.length > 1}
                            interactive={Boolean(onPick || onInspect)}
                            selectable={selectable}
                            marked={allMarked}
                            partlyMarked={someMarked && !allMarked}
                            selectionActive={selected.size > 0}
                            onToggleMark={() => toggleMany(ids, !allMarked)}
                            onActivate={() => activate(group.best)}
                          />
                          <button
                            type="button"
                            onClick={() => toggleExpanded(group.key)}
                            aria-expanded={false}
                            className="flex min-h-11 items-center justify-center gap-1 rounded-lg text-xs font-medium text-primary hover:bg-primary/10"
                          >
                            <ChevronDown className="h-3.5 w-3.5" aria-hidden />
                            Show all {group.entries.length}
                          </button>
                          {!onPick && (
                            <GoToShelfButton nodeId={group.best.nodeId} shelf={group.best.loc.shelf} onDone={close} className="w-full" />
                          )}
                        </li>
                      )
                    }
                    return (
                      <Fragment key={group.key}>
                        {group.entries.length > 1 && (
                          <li className="col-span-full flex items-center justify-between gap-2 pt-1">
                            <span className="text-xs text-muted-foreground">
                              {group.entries.length} identical spools · {group.best.spool.material} {group.best.spool.colorName}
                            </span>
                            <button
                              type="button"
                              onClick={() => toggleExpanded(group.key)}
                              aria-expanded
                              className="flex min-h-11 items-center gap-1 rounded-lg px-2 text-xs font-medium text-primary hover:bg-primary/10"
                            >
                              <ChevronUp className="h-3.5 w-3.5" aria-hidden />
                              Group
                            </button>
                          </li>
                        )}
                        {group.entries.map((entry) => (
                          <li key={entry.spool.id} className="flex flex-col gap-1.5">
                            <StoredCard
                              entry={entry}
                              showNode={state.nodes.length > 1}
                              interactive={Boolean(onPick || onInspect)}
                              selectable={selectable}
                              marked={selected.has(entry.spool.id)}
                              selectionActive={selected.size > 0}
                              onToggleMark={() => toggle(entry.spool.id)}
                              onActivate={() => activate(entry)}
                            />
                            {!onPick && (
                              <GoToShelfButton nodeId={entry.nodeId} shelf={entry.loc.shelf} onDone={close} className="w-full" />
                            )}
                          </li>
                        ))}
                      </Fragment>
                    )
                  })}
                </ul>
              </section>
            )}

            {onPrinter.length > 0 && (
              <section aria-label="Loaded on a printer">
                <h3 className="mb-2 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  <Printer className="h-3.5 w-3.5" />
                  Loaded on a printer
                </h3>
                <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                  {onPrinter.map(({ spool, printerId, index, printerName, printerKind, slotLabel, unitName, unitSlot }) => {
                    const where =
                      printerKind === "ams"
                        ? `${unitName ?? "AMS"} · Slot ${unitSlot ?? "?"}`
                        : printerKind === "toolchanger"
                          ? `Tool ${slotLabel}`
                          : "Loaded"
                    const tappable = Boolean(onInspectLoaded)
                    return (
                    <li key={spool.id}>
                      <button
                        type="button"
                        disabled={!tappable}
                        onClick={() => onInspectLoaded?.(spool, printerId, index)}
                        className={cn(
                          "flex w-full flex-col items-center gap-2 rounded-xl border border-dashed border-border bg-background/30 p-3 text-center transition-colors",
                          tappable ? "hover:border-primary/60 hover:bg-secondary/40" : "cursor-default",
                        )}
                        aria-label={`${spool.material} ${spool.colorName}, loaded on ${printerName} — ${where}. ${tappable ? "Tap to take off the printer and store it." : ""}`}
                        title={`${printerName} — ${where}${tappable ? " · tap to move into storage" : ""}`}
                      >
                        <SpoolDisc color={spool.color} color2={discColor2(spool)} size={56} fill={spoolFill(spool)} />
                        <span
                          className="text-sm font-semibold"
                          style={{ color: isLightColor(spool.color) ? "#d4d4d8" : spool.color }}
                        >
                          {spool.material}
                        </span>
                        <span className="text-xs text-muted-foreground">{spool.colorName}</span>
                        <span className="text-[11px] text-muted-foreground/80">
                          {spool.brand} · {formatGrams(spool.grams)}
                        </span>
                        <span className="inline-flex flex-col items-center gap-0.5 rounded-md bg-primary/10 px-2 py-1 font-mono text-[10px] text-primary">
                          <span className="flex items-center gap-1 font-semibold">
                            <Printer className="h-3 w-3" />
                            {printerName}
                          </span>
                          <span className="text-primary/80">{where}</span>
                        </span>
                        {tappable && (
                          <span className="text-[10px] text-muted-foreground">Tap to move into storage</span>
                        )}
                      </button>
                    </li>
                    )
                  })}
                </ul>
              </section>
            )}
          </div>
        )}

        {selectable && selectedCount > 0 && (
          <div
            role="region"
            aria-label="Marked spools"
            className="flex items-center gap-2 rounded-xl border border-primary/50 bg-primary/10 p-2 pl-3"
          >
            <ListChecks className="h-5 w-5 shrink-0 text-primary" aria-hidden />
            <span className="min-w-0 flex-1 text-sm font-medium">
              {selectedCount} {selectedCount === 1 ? "spool" : "spools"} marked
            </span>
            <button
              type="button"
              onClick={() => setSelected(new Set())}
              className="rounded-md px-2 py-1.5 text-sm text-muted-foreground hover:text-foreground"
            >
              Clear
            </button>
            <Button size="sm" onClick={actOnSelected}>
              {selectedCount === 1 ? "Open" : `Act on ${selectedCount}`}
            </Button>
          </div>
        )}
      </DialogBody>
    </Dialog>
  )
}
