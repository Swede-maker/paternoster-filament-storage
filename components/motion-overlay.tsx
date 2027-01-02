"use client"

import { useEffect, useState } from "react"
import {
  Loader2,
  CheckCircle2,
  ArrowUpCircle,
  ArrowDownCircle,
  MapPin,
  Layers,
  QrCode,
  ScanLine,
  Plus,
  Shuffle,
  Lock,
  ClipboardList,
} from "lucide-react"
import { useStore } from "@/lib/store"
import { Button } from "./ui/button"
import { Input, Field } from "./ui/field"
import { SpoolDisc, discColor2 } from "./spool"
import { PartBox } from "@/features/hardware/part-box"
import { HardwareForm } from "@/features/hardware/hardware-form"
import { placeNewPart, pickRemainderDestination, queuedReservations } from "@/lib/hardware-flow"
import { formatGrams, isLightColor } from "@/lib/filament"
import { printerSlotLabel, shelfLabel, getNode, partWeightGrams } from "@/lib/selectors"
import { findBinding, shortTagId } from "@/lib/tags"
import { TagScanner } from "./tag-scanner"
import { TwinStopCard } from "./twin-stop-card"
import { NoSlotLeft } from "./no-slot-left"
import type { HardwarePart, Printer, Spool, StorageNode } from "@/lib/types"

/**
 * Full-screen operation overlay shown whenever a job is running. Displays the
 * rotating state and the "confirm pick / confirm store" gate, plus the optional
 * grams prompt when storing.
 */
export function MotionOverlay() {
  const { state, dispatch } = useStore()
  const job = state.job
  const [grams, setGrams] = useState<string>("")
  // Which spool the weight field was filled in for, so a quick tap on the next
  // stop can never save the previous spool's weight on this one.
  const [gramsFor, setGramsFor] = useState<string | null>(null)
  // How many pieces to take out at a hardware pick stop, entered live per box.
  const [takeQty, setTakeQty] = useState<string>("1")
  // How many pieces actually fit at a hardware place/store stop (defaults to
  // all of them; lowering it splits the rest off to another slot).
  const [storeQty, setStoreQty] = useState<string>("")
  // Scan-to-confirm state for disambiguating identical spools (see below).
  const [scanOpen, setScanOpen] = useState(false)
  const [scanError, setScanError] = useState<string | null>(null)
  // "Queue another part" form, opened from the + in the progress row so the
  // operator can pile up placements without leaving the running operation.
  const [addOpen, setAddOpen] = useState(false)
  const [queueError, setQueueError] = useState<string | null>(null)
  // Clear any stale scan warning whenever we advance to a new stop.
  useEffect(() => setScanError(null), [job?.currentIndex])

  const item = job?.items[job.currentIndex] ?? null
  // The overlay follows the node that hosts the current job item.
  const node = item ? state.nodes.find((n) => n.id === item.nodeId) ?? null : null
  const { status, direction, targetShelf, currentShelf } = node?.machine ?? {
    status: "idle" as const,
    direction: null,
    targetShelf: null,
    currentShelf: 0,
  }
  // An item is either a filament spool or a hardware part box. For a part,
  // `spool` stays null (so all spool-only UI — disc, grams prompt, tag scan —
  // is skipped) and we render the part identity instead.
  const isPart = item?.occupantKind === "part"
  const spool = item && !isPart ? state.spools[item.spoolId] : null
  const part = item && isPart ? state.parts[item.spoolId] ?? null : null
  const printer: Printer | undefined = item?.printerId
    ? state.printers.find((p) => p.id === item.printerId)
    : undefined

  // Full count this hardware stop wants to put in the slot: the add amount for a
  // store-more, or the whole new box for a placement.
  const partFull = part ? (item?.partOp?.kind === "add" ? item.partOp.count : part.count) : 0
  useEffect(() => {
    if (part && status === "awaiting-store-confirm") setStoreQty(String(partFull))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [job?.currentIndex, status, part?.id])
  const storeQtyNum = Math.max(0, Math.round(Number.parseFloat(storeQty) || 0))
  const partPlaced = Math.min(partFull, storeQtyNum)
  const partRemainder = partFull - partPlaced
  // Where the leftover would go, so the operator sees the plan before confirming.
  const remainderDest =
    part && partRemainder > 0
      ? // queuedReservations includes the current (not yet done) stop, so the
        // remainder is never offered the slot being filled right now.
        pickRemainderDestination(state, part, [part.id], queuedReservations(state))
      : null

  // Other linked units that are rotating into place in the background.
  const multiNode = state.nodes.length > 1
  const prepping = multiNode
    ? state.nodes.filter((n) => n.id !== item?.nodeId && n.machine.status === "moving")
    : []

  // Seed grams input when arriving at a store/place stop. Prefer the override the
  // user entered while assembling the queue (item.grams) so it isn't lost and they
  // don't have to re-type it; fall back to the spool's last known weight.
  useEffect(() => {
    if (status === "awaiting-store-confirm" && spool) {
      setGrams(String(Math.round(item?.grams ?? spool.grams)))
      setGramsFor(spool.id)
    }
  }, [status, spool, item?.grams])

  // Reset the take-out quantity to 1 each time the carousel reaches a new
  // hardware pick stop, so the operator deliberately dials in the amount.
  // A picking-list stop instead defaults to what the list still needs (capped
  // to what's in the box) — the operator can still adjust up or down.
  const listLine = item?.pickListRef
    ? state.hwPickLists?.find((l) => l.id === item.pickListRef!.listId)?.lines.find((ln) => ln.id === item.pickListRef!.lineId)
    : undefined
  const listName = item?.pickListRef ? state.hwPickLists?.find((l) => l.id === item.pickListRef!.listId)?.name : undefined
  const listRemaining = listLine ? Math.max(0, listLine.requested - listLine.picked) : 0
  useEffect(() => {
    if (status === "awaiting-pick-confirm" && part) {
      setTakeQty(String(listLine ? Math.max(1, Math.min(part.count, listRemaining)) : 1))
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status, part?.id])

  // When the machine stops at a shelf awaiting a pick/store confirm, bring the
  // carousel (with its flashing target slot) to the top of the screen so it
  // stays visible above the docked panel on small screens.
  useEffect(() => {
    if (status === "awaiting-pick-confirm" || status === "awaiting-store-confirm") {
      document.getElementById("pax-carousel")?.scrollIntoView({ behavior: "smooth", block: "start" })
    }
  }, [status])

  if (!job) return null

  const total = job.items.length
  const step = job.currentIndex + 1
  const isStore = job.mode === "store" || job.mode === "place"
  const isRebalance = job.mode === "rebalance"
  // On a rebalance pick, preview where this spool goes next (the paired put).
  const rebalanceDest =
    isRebalance && item?.rebalanceStep === "take" ? job.items[job.currentIndex + 1] ?? null : null
  // When the last "Doesn't fit" found nowhere to go, the item is left on the
  // slot it just rejected — so "current slot is in the rejected list" means
  // the system has run out of slots to offer.
  const slotsExhausted =
    !!item &&
    (item.rejectedSlots ?? []).some(
      (r) => r.nodeId === item.nodeId && r.shelf === item.shelf && r.slot === item.slot,
    )
  
  // --- Identical-spool disambiguation ---------------------------------------
  // When several physically identical spools (same material + colour) are being
  // stored in one job, the operator can't tell which one a given slot wants. We
  // detect that here, surface the expected spool's QR id, and offer a scan that
  // auto-corrects the plan so the scanned spool takes the current slot.
  const sig = (s: Spool) =>
    `${s.material}|${(s.color || "").toLowerCase()}|${(s.color2 || "").toLowerCase()}|${(s.colorName || "").trim().toLowerCase()}`
  const group =
    isStore && spool
      ? job.items.filter((it) => {
          if (it.done) return false
          const s = state.spools[it.spoolId]
          return s ? sig(s) === sig(spool) : false
        })
      : []
  const expectedTagId = spool?.tagId
  // Only caution when the operator actually has a way to tell the spools apart:
  // more than one indistinguishable spool is still unplaced AND this spool
  // carries a QR/RFID tag. If tags aren't in use there's no ID to verify, so we
  // stay out of the way entirely.
  const ambiguous = group.length > 1 && !!expectedTagId
  const canScan = ambiguous

  const commitStore = () => {
    const g = gramsFor === spool?.id ? Number.parseInt(grams) : (item?.grams ?? Number.NaN)
    dispatch({ type: "CONFIRM_STOP", grams: Number.isFinite(g) ? Math.max(0, g) : undefined })
  }

  // Queue another hardware part behind the running operation. placeNewPart
  // reserves already-queued slots, so the new box gets its own balanced slot and
  // is appended to the current place job (or runs right after a pick/store one).
  const handleQueue = (part: HardwarePart, chosenNodeId?: string) => {
    const ok = placeNewPart(state, dispatch, part, chosenNodeId ?? item?.nodeId)
    setQueueError(ok ? null : "All hardware storage is full. Free a slot or add a unit first.")
  }

  // Resolve a raw scan to a spool id: prefer a direct spool-tag match among the
  // job's spools, then fall back to a stored binding.
  const resolveScannedSpool = (scanned: string): string | null => {
    const direct = job.items.find((it) => state.spools[it.spoolId]?.tagId === scanned)
    if (direct) return direct.spoolId
    const b = findBinding(state, scanned)
    return b?.target.kind === "spool" ? b.target.spoolId : null
  }

  const handleConfirmScan = (scanned: string) => {
    setScanOpen(false)
    if (!item) return
    const sid = resolveScannedSpool(scanned)
    if (!sid) {
      setScanError(`QR ${shortTagId(scanned)} isn't recognised. Scan one of the spools from this batch.`)
      return
    }
    // Right spool already — just store it.
    if (sid === item.spoolId) {
      setScanError(null)
      commitStore()
      return
    }
    // A different but identical spool still waiting in this job → auto-correct
    // so the one in hand takes this slot, then store.
    const scannedSpool = state.spools[sid]
    const inGroup =
      !!scannedSpool &&
      !!spool &&
      sig(scannedSpool) === sig(spool) &&
      job.items.some((it) => !it.done && it.spoolId === sid)
    if (inGroup) {
      setScanError(null)
      dispatch({ type: "SWAP_JOB_SPOOL", scannedSpoolId: sid })
      commitStore()
      return
    }
    setScanError(`That spool (QR ${shortTagId(scanned)}) isn't one of the spools left in this batch.`)
  }

  return (
    <>
      {/*
        Docked bottom-LEFT on wide screens (over the sidebar) so the card never
        covers the carousel's flashing target slot; centered on phones where the
        sidebar isn't shown.
      */}
      <div className="pointer-events-none fixed inset-x-0 bottom-14 z-50 flex justify-center p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] lg:inset-x-auto lg:left-0 lg:justify-start">
      <div className="pointer-events-auto max-h-[58vh] w-full max-w-md overflow-y-auto rounded-2xl border border-primary/30 bg-card/95 p-5 shadow-2xl backdrop-blur-md scrollbar-thin lg:max-h-[80vh] lg:w-[26rem]">
        {/* progress */}
        <div className="mb-4 flex items-center justify-between text-xs text-muted-foreground">
          <span className="uppercase tracking-wider">
            {isRebalance
              ? item?.rebalanceStep === "take"
                ? "Rebalance · pick spool"
                : "Rebalance · place spool"
              : isPart
              ? job.mode === "pick"
                ? "Retrieving hardware"
                : "Placing hardware"
              : job.mode === "pick"
              ? "Picking filament"
              : // A single store-mode job can carry placements (brand-new spools),
                // stores (off a printer), and moves. Label by the current item so
                // the wording matches what's actually happening.
                item && !item.from && item.printerId == null
                ? "Placing filament"
                : "Storing filament"}
          </span>
          <div className="flex items-center gap-2">
            <span className="font-mono">
              {isRebalance ? `Spool ${Math.floor(job.currentIndex / 2) + 1} / ${Math.ceil(total / 2)}` : `${step} / ${total}`}
            </span>
            {isPart && (
              <button
                type="button"
                onClick={() => {
                  setQueueError(null)
                  setAddOpen(true)
                }}
                className="inline-flex items-center gap-1 rounded-md border border-primary/40 bg-primary/10 px-2 py-2.5 text-[11px] font-medium text-primary transition-colors hover:bg-primary/20"
                aria-label="Queue another part behind this operation"
                title="Queue another part"
              >
                <Plus className="h-3.5 w-3.5" strokeWidth={2.5} /> Queue
              </button>
            )}
          </div>
        </div>
        {queueError && (
          <p className="-mt-2 mb-3 text-xs font-medium text-warning text-pretty">{queueError}</p>
        )}

        {/* spool identity */}
        {spool && (
          <div className="mb-5 flex items-center gap-4">
            <SpoolDisc color={spool.color} color2={discColor2(spool)} size={72} fill={spool.empty ? 0 : 1} />
            <div>
              <p className="text-lg font-semibold" style={{ color: isLightColor(spool.color) ? "#d4d4d8" : spool.color }}>
                {spool.material} · {spool.colorName}
              </p>
              <p className="text-sm text-muted-foreground">
                {spool.brand} · {formatGrams(spool.grams)}
              </p>
            </div>
          </div>
        )}

        {item?.makesRoom && (
          <p className="-mt-2 mb-4 text-sm text-muted-foreground text-pretty">
            Exchange: this spool makes room for a heavier one
            {node ? ` on ${shelfLabel(node, (item.from ?? item).shelf)}` : ""}.
          </p>
        )}

        {/* the other twin carousel's stop, worked in parallel */}
        <TwinStopCard />

        {/* hardware part identity */}
        {part && (
          <div className="mb-5 flex items-center gap-4">
            <PartBox color={part.color} size={72} imageUrl={part.imageUrl} name={part.name} />
            <div>
              <p className="text-lg font-semibold text-foreground">{part.name}</p>
              <p className="text-sm text-muted-foreground">
                {part.category ? `${part.category} · ` : ""}
                {part.count} pcs · {formatGrams(partWeightGrams(part))}
              </p>
            </div>
          </div>
        )}

        {/* body per status */}
        {status === "moving" && (
          <MovingState direction={direction} from={currentShelf} to={targetShelf} />
        )}

        {status === "awaiting-move-confirm" && (
          <div className="text-center">
            <p className="mb-4 text-sm text-muted-foreground">
              Ready to rotate to <span className="font-semibold text-foreground">Shelf {(targetShelf ?? 0) + 1}</span>.
              Confirm to start the carousel.
            </p>
            <Button
              size="lg"
              className="w-full"
              onClick={() => node && dispatch({ type: "CONFIRM_MOVE", nodeId: node.id })}
            >
              {direction === "up" ? <ArrowUpCircle className="h-5 w-5" /> : <ArrowDownCircle className="h-5 w-5" />}
              Confirm & rotate
            </Button>
          </div>
        )}

        {status === "awaiting-pick-confirm" && item && (
          <div className="text-center">
            <StopLocation
              node={node}
              showNodeName={multiNode}
              shelf={item.shelf}
              slot={item.slot}
              verb={isPart ? "Take hardware from" : "Take spool from"}
            />
            {printer && item.printerSlot != null && (
              <p className="mb-4 text-sm text-muted-foreground">
                Load into <span className="font-semibold text-primary">{printer.name}</span> slot{" "}
                <span className="font-mono text-foreground">{printerSlotLabel(printer, item.printerSlot)}</span>
              </p>
            )}
            {isPart && part && item.partOp?.kind === "take" ? (
              (() => {
                const qty = Math.max(0, Math.round(Number.parseFloat(takeQty) || 0))
                const capped = Math.min(qty, part.count)
                return (
                  <>
                    {listLine && (
                      <div className="mb-3 flex items-center justify-between gap-3 rounded-lg border border-border bg-background/50 px-3 py-2 text-left text-xs">
                        <span className="flex items-center gap-1.5 text-muted-foreground">
                          <ClipboardList className="h-3.5 w-3.5 shrink-0" aria-hidden />
                          <span className="truncate">{listName ?? "Picking list"}</span>
                        </span>
                        <span className="shrink-0 font-mono text-foreground">
                          {listLine.picked} / {listLine.requested} picked · {listRemaining} left
                        </span>
                      </div>
                    )}
                    <Field label={`How many to take out? (max ${part.count})`} className="mb-4 text-left">
                      <Input
                        type="number"
                        inputMode="numeric"
                        min={1}
                        max={part.count}
                        value={takeQty}
                        autoFocus
                        onChange={(e) => setTakeQty(e.target.value)}
                      />
                      <p className="mt-1.5 text-xs text-muted-foreground">
                        Leaves <span className="font-mono text-foreground">{Math.max(0, part.count - capped)}</span> pcs.
                        {part.lockedSlot ? " The slot stays locked to this part." : " Taking all empties the slot."}
                      </p>
                      {listLine && capped !== listRemaining && (
                        <p className="mt-1 text-xs text-warning text-pretty">
                          {capped < listRemaining
                            ? `${listRemaining - capped} pcs will stay open on the list to pick later.`
                            : `${capped - listRemaining} more than the list asks for.`}
                        </p>
                      )}
                    </Field>
                    <Button
                      size="lg"
                      className="w-full"
                      disabled={capped <= 0}
                      onClick={() => dispatch({ type: "CONFIRM_STOP", takeCount: capped })}
                    >
                      <CheckCircle2 className="h-5 w-5" /> Take {capped} &amp; confirm
                    </Button>
                  </>
                )
              })()
            ) : rebalanceDest ? (
              <>
                <p className="mb-4 text-sm text-muted-foreground text-pretty">
                  Hold on to it — next the carousel rotates to{" "}
                  <span className="font-mono font-semibold text-foreground">
                    {node ? shelfLabel(node, rebalanceDest.shelf) : `Shelf ${rebalanceDest.shelf + 1}`} · Slot{" "}
                    {rebalanceDest.slot + 1}
                  </span>{" "}
                  where you place it.
                </p>
                <Button size="lg" className="w-full" onClick={() => dispatch({ type: "CONFIRM_STOP" })}>
                  <CheckCircle2 className="h-5 w-5" /> Picked — go to new slot
                </Button>
              </>
            ) : (
              <Button size="lg" className="w-full" onClick={() => dispatch({ type: "CONFIRM_STOP" })}>
                <CheckCircle2 className="h-5 w-5" /> Confirm pick
              </Button>
            )}
          </div>
        )}

        {status === "awaiting-store-confirm" && item && (
          <div>
            <StopLocation
              node={node}
              showNodeName={multiNode}
              shelf={item.shelf}
              slot={item.slot}
              verb={
                isPart
                  ? "Place hardware in"
                  : item.from
                  ? "Move spool to"
                  : item.printerId != null
                  ? "Store spool in"
                  : "Place spool in"
              }
            />
            {item.from &&
              (() => {
                // Remind the user where the spool is coming from during a move.
                const src = getNode(state, item.from.nodeId)
                const srcShelf = src ? shelfLabel(src, item.from.shelf) : `Shelf ${item.from.shelf + 1}`
                return (
                  <p className="-mt-2 mb-4 text-center text-xs text-muted-foreground">
                    Taking from{" "}
                    <span className="font-mono text-foreground">
                      {src ? `${src.name} · ` : ""}
                      {srcShelf} · Slot {item.from.slot + 1}
                    </span>
                  </p>
                )
              })()}
            {ambiguous && (
              <div className="mb-4 rounded-xl border border-warning/40 bg-warning/5 p-3">
                <p className="flex items-center gap-2 text-sm font-medium text-foreground">
                  <Layers className="h-4 w-4 text-warning" />
                  {group.length} identical spools left in this batch
                </p>
                <p className="mt-1 text-xs text-muted-foreground text-pretty">
                  They look the same, so make sure you grab the right one.
                  {expectedTagId && (
                    <>
                      {" "}
                      This slot expects the spool labelled{" "}
                      <span className="font-mono font-semibold text-foreground">QR {shortTagId(expectedTagId)}</span>.
                    </>
                  )}
                </p>
                {canScan && (
                  <Button variant="outline" size="sm" className="mt-2 w-full" onClick={() => setScanOpen(true)}>
                    <ScanLine className="h-4 w-4" /> Scan spool to confirm
                  </Button>
                )}
                {scanError && <p className="mt-2 text-xs font-medium text-destructive text-pretty">{scanError}</p>}
              </div>
            )}
            {isStore && !isPart && !spool?.empty && (
              <Field label="Update remaining weight (optional)" className="mb-4">
                <div className="flex items-center gap-2">
                  <Input
                    type="number"
                    inputMode="numeric"
                    value={grams}
                    onChange={(e) => setGrams(e.target.value)}
                    placeholder="grams"
                  />
                  <span className="text-sm text-muted-foreground">g</span>
                </div>
                <p className="mt-1 text-xs text-muted-foreground">
                  Leave as-is to keep the last known weight, or update it if the printer already did.
                </p>
              </Field>
            )}
            {isPart && part && (
              <Field label={`How many fit in this slot? (of ${partFull})`} className="mb-4">
                <Input
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={partFull}
                  value={storeQty}
                  onChange={(e) => setStoreQty(e.target.value)}
                />
                {partRemainder > 0 ? (
                  remainderDest ? (
                    <p className="mt-1.5 text-xs text-muted-foreground text-pretty">
                      The other <span className="font-mono text-foreground">{partRemainder}</span> pcs will be queued
                      as the next stop:{" "}
                      {(() => {
                        const n = getNode(state, remainderDest.nodeId)
                        const where = `${multiNode && n ? `${n.name} · ` : ""}${
                          n ? shelfLabel(n, remainderDest.shelf) : `Shelf ${remainderDest.shelf + 1}`
                        } · Slot ${remainderDest.slot + 1}`
                        return remainderDest.kind === "existing" ? (
                          <>
                            added to the existing {state.parts[remainderDest.partId]?.lockedSlot ? "locked " : ""}
                            box in <span className="font-mono text-foreground">{where}</span>.
                          </>
                        ) : (
                          <>
                            a new box in <span className="font-mono text-foreground">{where}</span>.
                          </>
                        )
                      })()}
                    </p>
                  ) : (
                    <p className="mt-1.5 text-xs font-medium text-warning text-pretty">
                      No free slot for the remaining {partRemainder} pcs — all hardware storage is full.
                    </p>
                  )
                ) : (
                  <p className="mt-1.5 text-xs text-muted-foreground">
                    Lower this if the slot is too small; the rest gets its own slot.
                  </p>
                )}
                {part.lockedSlot && (
                  <p className="mt-1.5 flex items-center gap-1 text-xs text-muted-foreground">
                    <Lock className="h-3 w-3" aria-hidden /> This slot is locked to {part.name}.
                  </p>
                )}
              </Field>
            )}
            <Button
              size="lg"
              variant={ambiguous ? "outline" : "primary"}
              className="w-full"
              disabled={isPart && (partPlaced < 1 || (partRemainder > 0 && !remainderDest))}
              onClick={() =>
                isPart
                  ? dispatch({ type: "CONFIRM_STOP", storeCount: partPlaced })
                  : commitStore()
              }
            >
              <CheckCircle2 className="h-5 w-5" />{" "}
              {ambiguous
                ? "Confirm without scanning"
                : isPart && partRemainder > 0
                ? `Store ${partPlaced} here & continue`
                : isRebalance
                ? job.currentIndex + 1 < total
                  ? "Placed — next spool"
                  : "Placed — finish"
                : "Confirm store"}
            </Button>
            {/* The offered slot may be physically too tight for this spool. Let
                the operator ask for another one; slots already turned down are
                remembered on the item so the same one is never offered again. */}
            {!isPart && slotsExhausted && <NoSlotLeft item={item} />}
            {!isPart && !slotsExhausted && (
              <>
                <Button
                  size="md"
                  variant="outline"
                  className="mt-2 w-full"
                  onClick={() => dispatch({ type: "REJECT_STORE_SLOT" })}
                >
                  <Shuffle className="h-4 w-4" /> Doesn&apos;t fit — find a different slot
                </Button>
                {(item.rejectedSlots?.length ?? 0) > 0 && (
                  <p className="mt-1.5 text-center text-xs text-muted-foreground text-pretty">
                    {item.rejectedSlots!.length === 1
                      ? "1 slot skipped for this spool."
                      : `${item.rejectedSlots!.length} slots skipped for this spool.`}{" "}
                    Skipped slots won&apos;t be offered again.
                  </p>
                )}
              </>
            )}
          </div>
        )}

        {/* other units getting ready in parallel */}
        {prepping.length > 0 && (status === "awaiting-pick-confirm" || status === "awaiting-store-confirm") && (
          <p className="mt-3 flex items-center justify-center gap-2 text-center text-xs text-muted-foreground">
            <Loader2 className="h-3.5 w-3.5 animate-spin text-primary" />
            {prepping.map((n) => n.name).join(", ")} rotating into place…
          </p>
        )}

        {/* cancel */}
        <button
          type="button"
          onClick={() => {
            const question = !isRebalance
              ? 'Cancel the current operation? Spools not stored yet go to "In my hand".'
              : item?.rebalanceStep === "put"
                ? 'Cancel Rebalance? The spool you are holding goes to "In my hand". Spools already placed stay where they are.'
                : "Cancel Rebalance? Spools already placed stay where they are."
            if (confirm(question)) {
              dispatch({ type: "CANCEL_JOB" })
            }
          }}
          className="mx-auto mt-4 block text-xs text-muted-foreground underline-offset-2 hover:text-destructive hover:underline"
        >
          Cancel operation
        </button>
        </div>
      </div>

      <TagScanner
        open={scanOpen}
        title="Scan this spool"
        description="Point the camera at the spool's QR label, or use a wireless reader, to confirm which spool goes in this slot."
        onScan={handleConfirmScan}
        onClose={() => setScanOpen(false)}
      />

      {/* Queue-another-part form, launched from the + in the progress row. */}
      <HardwareForm open={addOpen} onClose={() => setAddOpen(false)} onSubmit={handleQueue} defaultNodeId={item?.nodeId} />
    </>
  )
}

function MovingState({
  direction,
  from,
  to,
}: {
  direction: "up" | "down" | null
  from: number
  to: number | null
}) {
  return (
    <div className="flex flex-col items-center gap-3 py-4">
      <div className="relative flex h-16 w-16 items-center justify-center">
        <Loader2 className="h-16 w-16 animate-spin text-primary/30" />
        {direction === "up" ? (
          <ArrowUpCircle className="absolute h-8 w-8 text-primary" />
        ) : (
          <ArrowDownCircle className="absolute h-8 w-8 text-primary" />
        )}
      </div>
      <p className="text-sm text-muted-foreground">
        Rotating {direction === "up" ? "up" : "down"} · Shelf{" "}
        <span className="font-mono text-foreground">{from + 1}</span> →{" "}
        <span className="font-mono text-primary">{(to ?? 0) + 1}</span>
      </p>
    </div>
  )
}

function StopLocation({
  node,
  showNodeName,
  shelf,
  slot,
  verb,
}: {
  node: StorageNode | null
  showNodeName?: boolean
  shelf: number
  slot: number
  verb: string
}) {
  const isShelf = (node?.type ?? "paternoster") === "shelf"
  // Shelf nodes get their custom shelf name (e.g. "Middle"); paternosters keep
  // their numbered shelves. The node prefix appears when several units exist.
  const shelfName = node ? shelfLabel(node, shelf) : `Shelf ${shelf + 1}`
  const area = node?.shelfMeta?.[shelf]?.area?.trim() || node?.area?.trim()
  return (
    <div className="mb-3">
      <div className="flex items-center justify-center gap-2 rounded-xl border border-warning/50 bg-warning/10 p-3">
        <MapPin className="h-5 w-5 text-warning" />
        <span className="text-sm text-muted-foreground">
          {verb}{" "}
          <span className="font-mono font-semibold text-foreground">
            {showNodeName && node ? `${node.name} · ` : ""}
            {shelfName} · Slot {slot + 1}
          </span>
        </span>
      </div>
      <p className="mt-1.5 text-center text-xs text-muted-foreground">
        {area ? `Area: ${area}. ` : ""}
        {isShelf ? "The slot is highlighted on the shelf view." : "The slot is flashing yellow in the carousel."}
      </p>
    </div>
  )
}
