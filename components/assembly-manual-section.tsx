"use client"

import dynamic from "next/dynamic"
import { useEffect, useRef, useState } from "react"
import { BookOpen, ChevronLeft, ChevronRight, ListChecks, RotateCcw, TriangleAlert, Wrench } from "lucide-react"
import { ASSEMBLY_MANUALS, type AssemblyManual, type ManualItem } from "@/lib/assembly-manuals"
import { Button } from "./ui/button"
import { Dialog } from "./ui/dialog"

// The 3D library is big; it is only downloaded when a manual is opened.
const Manual3DView = dynamic(() => import("./manual-3d-view"), { ssr: false })

// Page 0 is the overview (parts and tools); page n is step n. Kept per device,
// so a phone left in the workshop opens where the build stopped.
const progressKey = (id: string) => `pax-manual-page:${id}`

function readPage(manual: AssemblyManual): number {
  try {
    const page = Number(localStorage.getItem(progressKey(manual.id)))
    return Number.isInteger(page) && page > 0 ? Math.min(page, manual.steps.length) : 0
  } catch {
    return 0
  }
}

/** Settings → Assembly Manual: the list of build guides. */
export function AssemblyManualSection() {
  const [open, setOpen] = useState<AssemblyManual | null>(null)

  return (
    <>
      <p className="text-sm text-muted-foreground text-pretty">
        Step-by-step guides for building the hardware. Pick what you want to build.
      </p>
      <ul className="flex flex-col gap-3">
        {ASSEMBLY_MANUALS.map((manual) => (
          <li key={manual.id} className="flex flex-col gap-3 rounded-xl border border-border bg-background p-4">
            <div className="flex flex-col gap-1">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-sm font-semibold">{manual.title}</h3>
                <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground">
                  {manual.steps.length === 0
                    ? "Not written yet"
                    : `${manual.steps.length} ${manual.steps.length === 1 ? "step" : "steps"}${manual.unfinished ? " so far" : ""}`}
                </span>
              </div>
              <p className="text-xs leading-relaxed text-muted-foreground text-pretty">{manual.description}</p>
            </div>
            {manual.steps.length > 0 && (
              <Button className="h-11 self-start" onClick={() => setOpen(manual)}>
                <BookOpen className="h-4 w-4" /> Open manual
              </Button>
            )}
          </li>
        ))}
      </ul>
      {open && <ManualDialog manual={open} onClose={() => setOpen(null)} />}
    </>
  )
}

function ManualDialog({ manual, onClose }: { manual: AssemblyManual; onClose: () => void }) {
  const [page, setPage] = useState(() => readPage(manual))
  const top = useRef<HTMLDivElement>(null)
  const total = manual.steps.length
  const step = page > 0 ? manual.steps[page - 1] : null

  useEffect(() => {
    try {
      localStorage.setItem(progressKey(manual.id), String(page))
    } catch {
      /* storage blocked: the manual still works, it just starts over next time */
    }
    // A new step starts at its picture, not where the last one was scrolled to.
    top.current?.closest('[role="dialog"]')?.scrollTo({ top: 0 })
  }, [manual.id, page])

  return (
    <Dialog
      open
      onClose={onClose}
      className="max-w-3xl"
      title={manual.title}
      description={step ? `Step ${page} of ${total}` : "Before you start"}
    >
      <div ref={top} className="flex flex-col gap-5">
        <div
          role="progressbar"
          aria-label="Build progress"
          aria-valuemin={0}
          aria-valuemax={total}
          aria-valuenow={page}
          className="h-1.5 overflow-hidden rounded-full bg-muted"
        >
          <div className="h-full rounded-full bg-primary transition-[width]" style={{ width: `${(page / total) * 100}%` }} />
        </div>

        {step ? (
          <>
            <h3 className="text-lg font-semibold text-pretty">{step.title}</h3>
            <Manual3DView manual={manual} step={page - 1} />
            {step.warning && (
              <p className="flex items-start gap-2 rounded-xl border border-warning/40 bg-warning/10 p-3 text-sm text-pretty">
                <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0 text-warning" aria-hidden="true" />
                {step.warning}
              </p>
            )}
            {step.parts && step.parts.length > 0 && <ItemList title="Parts for this step" items={step.parts} />}
            <ol className="flex list-decimal flex-col gap-2 pl-5 text-base leading-relaxed marker:font-semibold marker:text-primary">
              {step.instructions.map((text, i) => (
                <li key={i} className="pl-1 text-pretty">
                  {text}
                </li>
              ))}
            </ol>
            {manual.unfinished && page === total && (
              <p className="text-sm text-muted-foreground">That is all for now. More steps are on the way.</p>
            )}
          </>
        ) : (
          <>
            <p className="text-sm text-muted-foreground text-pretty">{manual.description}</p>
            {manual.parts.length > 0 && <ItemList title="All parts" items={manual.parts} />}
            {manual.tools.length > 0 && (
              <div className="flex flex-col gap-2">
                <h3 className="flex items-center gap-2 text-sm font-semibold">
                  <Wrench className="h-4 w-4 text-primary" aria-hidden="true" /> Tools
                </h3>
                <ul className="list-disc pl-5 text-sm leading-relaxed">
                  {manual.tools.map((tool) => (
                    <li key={tool}>{tool}</li>
                  ))}
                </ul>
              </div>
            )}
          </>
        )}

        <div className="sticky bottom-0 -mx-5 -mb-5 flex items-center justify-between gap-2 border-t border-border bg-popover px-5 py-3">
          <Button variant="outline" className="h-11" disabled={page === 0} onClick={() => setPage(page - 1)}>
            <ChevronLeft className="h-4 w-4" /> Back
          </Button>
          {page === total ? (
            <div className="flex gap-2">
              <Button variant="outline" className="h-11" onClick={() => setPage(0)}>
                <RotateCcw className="h-4 w-4" /> Start over
              </Button>
              <Button className="h-11" onClick={onClose}>
                Done
              </Button>
            </div>
          ) : (
            <Button className="h-11" onClick={() => setPage(page + 1)}>
              {page === 0 ? "Start building" : "Next step"} <ChevronRight className="h-4 w-4" />
            </Button>
          )}
        </div>
      </div>
    </Dialog>
  )
}

function ItemList({ title, items }: { title: string; items: ManualItem[] }) {
  return (
    <div className="flex flex-col gap-2">
      <h3 className="flex items-center gap-2 text-sm font-semibold">
        <ListChecks className="h-4 w-4 text-primary" aria-hidden="true" /> {title}
      </h3>
      <ul className="divide-y divide-border rounded-xl border border-border text-sm">
        {items.map((item, i) => (
          <li key={i} className="flex items-baseline gap-3 px-3 py-2">
            <span className="w-10 shrink-0 font-mono font-semibold text-primary">{item.quantity}×</span>
            <span className="min-w-0">
              {item.name}
              {item.note && <span className="text-muted-foreground"> · {item.note}</span>}
            </span>
          </li>
        ))}
      </ul>
    </div>
  )
}
