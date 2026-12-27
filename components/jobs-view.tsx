"use client"

import { useState } from "react"
import {
  AlertTriangle,
  ArrowDownToLine,
  ArrowRight,
  ArrowUpFromLine,
  Check,
  ListChecks,
  Loader2,
  Pencil,
  Play,
  Trash2,
  X,
} from "lucide-react"
import { useStore } from "@/lib/store"
import { remainingJob, resolveJob, savedJobs, type JobLine } from "@/lib/filament-jobs"
import { getNode, printerSlotLabel, shelfLabel } from "@/lib/selectors"
import { getDryers } from "@/lib/dryers"
import { spoolFill } from "@/lib/filament"
import { cn } from "@/lib/utils"
import type { AppState, FilamentJob } from "@/lib/types"
import { useFlow } from "./flow-controller"
import { SlotPickerDialog } from "./slot-picker-dialog"
import { SpoolDisc, discColor2 } from "./spool"
import { Button } from "./ui/button"

/**
 * "Jobs" tab: filament queues saved from Home or the storage list. They are
 * shared, so a queue made at the computer is started from the tablet beside the
 * storage. Nothing moves until Start is pressed here.
 */
export function JobsView({ onGoHome }: { onGoHome: () => void }) {
  const { state } = useStore()
  const jobs = savedJobs(state)

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-4 p-4 sm:p-6">
      <div className="flex items-center gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/15 text-primary">
          <ListChecks className="h-5 w-5" aria-hidden />
        </span>
        <div>
          <h1 className="text-lg font-semibold text-foreground">Jobs</h1>
          <p className="text-sm text-muted-foreground">Queues ready to run. Make them on one device, start them on another.</p>
        </div>
      </div>

      {jobs.length === 0 ? (
        <div className="flex min-h-[240px] flex-col items-center justify-center gap-3 rounded-2xl border border-dashed border-border bg-card/40 p-6 text-center">
          <ListChecks className="h-8 w-8 text-muted-foreground" aria-hidden />
          <div>
            <p className="text-sm font-medium text-foreground">No jobs waiting</p>
            <p className="mt-1 text-sm text-muted-foreground text-balance">
              Queue spools on Home or in All Filament In Storage, then press Send to Jobs.
            </p>
          </div>
          <Button onClick={onGoHome}>Go to Home</Button>
        </div>
      ) : (
        <ul className={cn("grid items-start gap-4", jobs.length > 1 && "lg:grid-cols-2")}>
          {jobs.map((job) => (
            <JobCard key={job.id} job={job} otherRunning={jobs.some((j) => j.startedAt)} onGoHome={onGoHome} />
          ))}
        </ul>
      )}
    </div>
  )
}

/** Top-bar button that opens Jobs, with the number of jobs waiting. */
export function JobsButton({ active, onClick }: { active: boolean; onClick: () => void }) {
  const { state } = useStore()
  const count = Object.keys(state.filamentJobs).length
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={`Jobs: ${count} waiting`}
      aria-current={active ? "page" : undefined}
      className={cn(
        "flex shrink-0 items-center gap-2 rounded-full border px-2 py-1.5 text-sm font-medium transition-colors sm:px-3",
        active
          ? "border-primary bg-primary/20 text-primary"
          : count > 0
            ? "border-primary/50 bg-primary/10 text-foreground hover:bg-primary/20"
            : "border-border bg-card/60 text-muted-foreground hover:text-foreground",
      )}
    >
      <ListChecks className="h-4 w-4 shrink-0" aria-hidden />
      <span className="hidden sm:inline">Jobs</span>
      <span
        className={cn(
          "flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full px-1.5 text-xs font-semibold tabular-nums",
          count > 0 ? "bg-primary text-primary-foreground" : "bg-secondary text-muted-foreground",
        )}
      >
        {count}
      </span>
    </button>
  )
}

function JobCard({ job, otherRunning, onGoHome }: { job: FilamentJob; otherRunning: boolean; onGoHome: () => void }) {
  const { state, dispatch } = useStore()
  const flow = useFlow()
  const [deleting, setDeleting] = useState(false)
  const [releasing, setReleasing] = useState(false)
  /** The line whose printer slot is being chosen again. */
  const [reslot, setReslot] = useState<JobLine | null>(null)

  const lines = resolveJob(state, job)
  const out = lines.filter((l) => l.side === "out")
  const inn = lines.filter((l) => l.side === "in")
  const ready = lines.filter((l) => l.status === "ready").length
  const blocked = lines.filter((l) => l.status === "blocked").length
  const running = !!job.startedAt
  const busy = !!state.job || otherRunning
  const title = [out.length > 0 && `Take out ${out.length}`, inn.length > 0 && `Place in ${inn.length}`]
    .filter(Boolean)
    .join(" · ")

  const printers = state.printers.filter((p) => {
    const taken = flow.queuedPrinterSlots(p.id)
    return p.loaded.some((id, slot) => id == null && !taken.includes(slot))
  })

  function removeLine(line: JobLine) {
    const key = line.side === "out" ? "outItems" : "inItems"
    const next = { ...job, [key]: job[key].filter((i) => i.spoolId !== line.item.spoolId) }
    if (next.outItems.length + next.inItems.length === 0) dispatch({ type: "FILAMENT_JOB_REMOVE", id: job.id })
    else dispatch({ type: "FILAMENT_JOB_SAVE", job: next })
  }

  function setPrinterSlot(printerId: string, printerSlot: number) {
    if (reslot) {
      const outItems = job.outItems.map((i) => (i.spoolId === reslot.item.spoolId ? { ...i, printerId, printerSlot } : i))
      dispatch({ type: "FILAMENT_JOB_SAVE", job: { ...job, outItems } })
    }
    setReslot(null)
  }

  /** The device that ran it is gone, so nothing will finish it. */
  function release() {
    const rest = remainingJob(state, job)
    dispatch(rest ? { type: "FILAMENT_JOB_SAVE", job: rest } : { type: "FILAMENT_JOB_REMOVE", id: job.id })
  }

  return (
    <li
      className={cn(
        "flex flex-col gap-4 rounded-2xl border bg-card p-4",
        running ? "border-primary/60" : blocked > 0 ? "border-warning/50" : "border-border",
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 className="text-base font-semibold text-foreground">{title}</h2>
          <p className="text-xs text-muted-foreground">{createdLabel(job.createdAt)}</p>
        </div>
        {!running && (
          <div className="-mr-1 -mt-1 flex shrink-0">
            <button
              type="button"
              onClick={() => {
                flow.editJob(job.id)
                onGoHome()
              }}
              title="Take it back to the queue on Home"
              className="flex h-11 items-center gap-1.5 rounded-lg px-3 text-xs font-medium text-muted-foreground hover:bg-secondary hover:text-foreground"
            >
              <Pencil className="h-4 w-4" aria-hidden /> Edit
            </button>
            <button
              type="button"
              onClick={() => setDeleting(true)}
              aria-label={`Delete job: ${title}`}
              title="Delete job"
              className="flex h-11 w-11 items-center justify-center rounded-lg text-muted-foreground hover:bg-secondary hover:text-destructive"
            >
              <Trash2 className="h-4 w-4" aria-hidden />
            </button>
          </div>
        )}
      </div>

      {out.length > 0 && (
        <Section icon={<ArrowUpFromLine className="h-3.5 w-3.5" aria-hidden />} label="Take out">
          {out.map((l) => (
            <Line key={l.item.spoolId} line={l} state={state} locked={running} onRemove={() => removeLine(l)}>
              {l.needsPrinterSlot && !running && (
                <Button size="sm" variant="outline" disabled={printers.length === 0} onClick={() => setReslot(l)}>
                  {printers.length === 0 ? "No free slot" : "Choose slot"}
                </Button>
              )}
            </Line>
          ))}
        </Section>
      )}
      {inn.length > 0 && (
        <Section icon={<ArrowDownToLine className="h-3.5 w-3.5" aria-hidden />} label="Place in">
          {inn.map((l) => (
            <Line key={l.item.spoolId} line={l} state={state} locked={running} onRemove={() => removeLine(l)} />
          ))}
        </Section>
      )}

      {running && releasing && !state.job ? (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-warning/40 bg-warning/10 p-3">
          <span className="min-w-40 flex-1 text-sm text-foreground">
            Check that nothing is moving and that no other device is running it. Then it can be started here.
          </span>
          <Button size="sm" variant="ghost" onClick={() => setReleasing(false)}>
            It is running
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              setReleasing(false)
              release()
            }}
          >
            Make it ready
          </Button>
        </div>
      ) : running ? (
        <div className="flex flex-wrap items-center gap-2 rounded-xl bg-primary/10 p-3 text-sm text-primary">
          <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden />
          <span className="flex-1">{state.job ? "Running now" : "Running on another device"}</span>
          {!state.job && (
            <Button size="sm" variant="ghost" onClick={() => setReleasing(true)}>
              Not running?
            </Button>
          )}
        </div>
      ) : deleting ? (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-destructive/40 bg-destructive/10 p-3">
          <span className="min-w-40 flex-1 text-sm text-foreground">Delete this job? The spools stay in the app.</span>
          <Button size="sm" variant="ghost" onClick={() => setDeleting(false)}>
            Keep it
          </Button>
          <Button size="sm" variant="destructive" onClick={() => dispatch({ type: "FILAMENT_JOB_REMOVE", id: job.id })}>
            <Trash2 className="h-4 w-4" aria-hidden /> Delete job
          </Button>
        </div>
      ) : (
        <div className="flex flex-col gap-2">
          <Button
            size="lg"
            className="w-full"
            disabled={busy || blocked > 0 || ready === 0}
            onClick={() => {
              if (flow.startJob(job.id)) onGoHome()
            }}
          >
            <Play className="h-5 w-5" aria-hidden /> Start
          </Button>
          {(busy || blocked > 0 || ready === 0) && (
            <p className="text-center text-xs text-muted-foreground">
              {busy
                ? "Another job is running. Start this one when it is finished."
                : blocked > 0
                  ? `Fix or remove the ${blocked === 1 ? "spool" : `${blocked} spools`} marked above first.`
                  : "Everything here is already done. You can delete the job."}
            </p>
          )}
        </div>
      )}

      <SlotPickerDialog
        printer={reslot ? (printers.find((p) => p.id === reslot.item.printerId) ?? printers[0] ?? null) : null}
        printers={printers}
        queuedSlotsFor={flow.queuedPrinterSlots}
        title={reslot?.spool ? `New slot for ${reslot.spool.material} ${reslot.spool.colorName}` : undefined}
        onClose={() => setReslot(null)}
        onPick={(p, slot) => setPrinterSlot(p.id, slot)}
      />
    </li>
  )
}

function Section({ icon, label, children }: { icon: React.ReactNode; label: string; children: React.ReactNode }) {
  return (
    <section>
      <h3 className="mb-2 flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
        {icon} {label}
      </h3>
      <ul className="flex flex-col gap-1.5">{children}</ul>
    </section>
  )
}

function Line({
  line,
  state,
  locked,
  onRemove,
  children,
}: {
  line: JobLine
  state: AppState
  locked: boolean
  onRemove: () => void
  children?: React.ReactNode
}) {
  const { spool, status, note } = line
  const done = status === "done"
  const { from, to } = route(state, line)
  const name = spool ? `${spool.material} ${spool.colorName?.trim() || ""}`.trim() : "Deleted spool"
  return (
    <li className={cn("flex items-center gap-3 rounded-xl bg-background/50 py-2 pl-3 pr-1", done && "opacity-60")}>
      <SpoolDisc
        color={spool?.color ?? "#52525b"}
        color2={spool ? discColor2(spool) : undefined}
        size={40}
        fill={spool ? spoolFill(spool) : 0}
        boxed={!!spool?.containerId}
      />
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium text-foreground">{name}</p>
        {!done && (
          <p className="flex flex-wrap items-center gap-x-1.5 text-xs text-muted-foreground">
            <span>{from}</span>
            <ArrowRight className="h-3 w-3 shrink-0" aria-label="to" />
            <span className="font-medium text-foreground">{to}</span>
          </p>
        )}
        {note && (
          <p className={cn("mt-0.5 flex items-start gap-1 text-xs", done ? "text-muted-foreground" : "text-warning")}>
            {done ? (
              <Check className="mt-0.5 h-3 w-3 shrink-0" aria-hidden />
            ) : (
              <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" aria-hidden />
            )}
            {note}
          </p>
        )}
      </div>
      {children}
      {!locked && (
        <button
          type="button"
          onClick={onRemove}
          aria-label={`Remove ${name} from the job`}
          title="Remove from the job (keeps the spool)"
          className="flex h-11 w-10 shrink-0 items-center justify-center rounded-lg text-muted-foreground hover:text-destructive"
        >
          <X className="h-4 w-4" aria-hidden />
        </button>
      )}
    </li>
  )
}

function route(state: AppState, { side, item }: JobLine): { from: string; to: string } {
  const place = (at: { nodeId: string; shelf: number; slot: number }) => {
    const node = getNode(state, at.nodeId)
    if (!node) return "Storage"
    return node.type === "library" ? node.name : `${node.name} · ${shelfLabel(node, at.shelf)} · Slot ${at.slot + 1}`
  }
  const printer = state.printers.find((p) => p.id === item.printerId)
  const printerAt =
    printer && item.printerSlot != null
      ? printer.kind === "single"
        ? printer.name
        : `${printer.name} ${printerSlotLabel(printer, item.printerSlot)}`
      : null
  if (side === "in") return { from: item.from ? place(item.from) : (printerAt ?? "Your hand"), to: place(item) }
  const dryer = item.dryerId ? getDryers(state).find((d) => d.id === item.dryerId)?.name : undefined
  return { from: place(item), to: printerAt ?? dryer ?? (item.deleteAfter ? "Out, then deleted" : "Your hand") }
}

function createdLabel(at: number): string {
  const d = new Date(at)
  const time = d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
  if (d.toDateString() === new Date().toDateString()) return `Made today at ${time}`
  return `Made ${d.toLocaleDateString("en-GB", { day: "numeric", month: "short" })} at ${time}`
}
