"use client"

import dynamic from "next/dynamic"
import { useEffect, useRef, useState } from "react"
import { ChevronLeft, ChevronRight, ListChecks, RotateCcw, TriangleAlert, Wrench } from "lucide-react"
import { ASSEMBLY_MANUALS, type AssemblyManual, type ManualItem, type ManualSize } from "@/lib/assembly-manuals"
import { Button } from "./ui/button"

// The 3D library is big; it is only downloaded by the manual itself.
const Manual3DView = dynamic(() => import("./manual-3d-view"), { ssr: false })

/** The page of one manual. The ids are checked by the server before it gets here. */
export function ManualReader({ id, sizeId }: { id: string; sizeId: string }) {
  const manual = ASSEMBLY_MANUALS.find((m) => m.id === id)
  const size = manual?.sizes.find((s) => s.id === sizeId)
  return manual && size ? <Reader manual={manual} size={size} /> : null
}

function Reader({ manual, size }: { manual: AssemblyManual; size: ManualSize }) {
  // Page 0 is the overview (parts and tools); page n is step n. Kept per device
  // and size, so a phone left in the workshop opens where the build stopped.
  const key = `pax-manual-page:${manual.id}:${size.id}`
  const [page, setPage] = useState(0)
  const text = useRef<HTMLDivElement>(null)
  const total = manual.steps.length
  const step = page > 0 ? manual.steps[page - 1] : null

  // Read after the first render: the server does not know this device's page.
  useEffect(() => {
    try {
      const saved = Number(localStorage.getItem(key))
      if (Number.isInteger(saved) && saved > 0) setPage(Math.min(saved, total))
    } catch {
      /* storage blocked: the manual still works, it just starts over next time */
    }
  }, [key, total])

  function go(to: number) {
    setPage(to)
    try {
      localStorage.setItem(key, String(to))
    } catch {
      /* see above */
    }
    // A new step starts at the top, not where the last one was scrolled to.
    text.current?.scrollTo({ top: 0 })
  }

  return (
    <main className="flex h-dvh flex-col bg-background text-foreground">
      <header className="border-b border-border px-4 py-3">
        <div className="mx-auto flex w-full max-w-7xl flex-wrap items-baseline justify-between gap-x-4">
          <h1 className="text-lg font-semibold text-pretty">
            {manual.title} <span className="font-normal text-muted-foreground">· {size.label}</span>
          </h1>
          <p className="text-sm text-muted-foreground">{step ? `Step ${page} of ${total}` : "Before you start"}</p>
        </div>
        <div
          role="progressbar"
          aria-label="Build progress"
          aria-valuemin={0}
          aria-valuemax={total}
          aria-valuenow={page}
          className="mx-auto mt-3 h-1.5 w-full max-w-7xl overflow-hidden rounded-full bg-muted"
        >
          <div className="h-full rounded-full bg-primary transition-[width]" style={{ width: `${(page / total) * 100}%` }} />
        </div>
      </header>

      <div className="mx-auto flex min-h-0 w-full max-w-7xl flex-1 flex-col gap-4 p-4 lg:flex-row">
        {step && (
          <Manual3DView
            manual={manual}
            sizeId={size.id}
            step={page - 1}
            className="h-[45dvh] shrink-0 lg:h-auto lg:flex-1"
          />
        )}
        <div
          ref={text}
          className={`flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto scrollbar-thin ${step ? "lg:max-w-md" : "mx-auto w-full max-w-2xl"}`}
        >
          {step ? (
            <>
              <h2 className="text-xl font-semibold text-pretty">{step.title}</h2>
              {step.warning && (
                <p className="flex items-start gap-2 rounded-xl border border-warning/40 bg-warning/10 p-3 text-sm text-pretty">
                  <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0 text-warning" aria-hidden="true" />
                  {step.warning}
                </p>
              )}
              {step.parts && step.parts.length > 0 && <ItemList title="Parts for this step" items={step.parts} />}
              <ol className="flex list-decimal flex-col gap-2 pl-6 text-base leading-relaxed marker:font-semibold marker:text-primary">
                {step.instructions.map((instruction, i) => (
                  <li key={i} className="pl-1 text-pretty">
                    {instruction}
                  </li>
                ))}
              </ol>
              {manual.unfinished && page === total && (
                <p className="text-sm text-muted-foreground">That is all for now. More steps are on the way.</p>
              )}
            </>
          ) : (
            <>
              <p className="text-base leading-relaxed text-pretty">{manual.description}</p>
              <p className="text-sm text-muted-foreground">Cabinet outside: {size.measures} (width x height x depth)</p>
              {manual.parts.length > 0 && <ItemList title="All parts" items={manual.parts} />}
              {manual.tools.length > 0 && (
                <div className="flex flex-col gap-2">
                  <h2 className="flex items-center gap-2 text-sm font-semibold">
                    <Wrench className="h-4 w-4 text-primary" aria-hidden="true" /> Tools
                  </h2>
                  <ul className="list-disc pl-5 text-sm leading-relaxed">
                    {manual.tools.map((tool) => (
                      <li key={tool}>{tool}</li>
                    ))}
                  </ul>
                </div>
              )}
            </>
          )}
        </div>
      </div>

      <footer className="border-t border-border px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        <div className="mx-auto flex w-full max-w-7xl items-center justify-between gap-2">
          <Button variant="outline" disabled={page === 0} onClick={() => go(page - 1)}>
            <ChevronLeft className="h-4 w-4" /> Back
          </Button>
          {page === total ? (
            <Button variant="outline" onClick={() => go(0)}>
              <RotateCcw className="h-4 w-4" /> Start over
            </Button>
          ) : (
            <Button onClick={() => go(page + 1)}>
              {page === 0 ? "Start building" : "Next step"} <ChevronRight className="h-4 w-4" />
            </Button>
          )}
        </div>
      </footer>
    </main>
  )
}

function ItemList({ title, items }: { title: string; items: ManualItem[] }) {
  return (
    <div className="flex flex-col gap-2">
      <h2 className="flex items-center gap-2 text-sm font-semibold">
        <ListChecks className="h-4 w-4 text-primary" aria-hidden="true" /> {title}
      </h2>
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
