"use client"

import { type ReactNode, useEffect, useRef, useState } from "react"
import { ChevronLeft, ChevronRight, ExternalLink, ListChecks, RotateCcw, Info, TriangleAlert, Wrench } from "lucide-react"
import type { AssemblyManual, ManualItem, ManualSize } from "@/lib/assembly-manuals"
import { DEFAULT_HOLE_SAW, HOLE_SAWS } from "@/lib/hole-guide"
import { cn } from "@/lib/utils"
import { HoleGuidePicker } from "./hole-guide-picker"
import { ManualPictureView } from "./manual-picture"
import { WiringDiagramView } from "./wiring-diagram"
import { Button } from "./ui/button"

/**
 * The steps of one manual, one page at a time. `view` draws the 3D view of a
 * step; without it the text fills the page, as in the copy on the web.
 */
export function ManualBook({
  manual,
  size,
  view,
  home,
}: {
  manual: AssemblyManual
  size: ManualSize
  view?: (step: number, shelves: number) => ReactNode
  /** Where the title leads back to, such as the list of manuals. */
  home?: string
}) {
  // Page 0 is the overview (parts and tools); page n is step n. Kept per device
  // and size, so a phone left in the workshop opens where the build stopped.
  const key = `pax-manual-page:${manual.id}:${size.id}`
  const [page, setPage] = useState(0)
  const shelvesKey = `pax-manual-shelves:${manual.id}:${size.id}`
  const [shelves, setShelves] = useState(size.maxShelves)
  // The hole saw is the same whichever cabinet it is used on.
  const sawKey = `pax-manual-hole-saw:${manual.id}`
  const [saw, setSaw] = useState(DEFAULT_HOLE_SAW)
  const text = useRef<HTMLDivElement>(null)
  const total = manual.steps.length
  const step = page > 0 ? manual.steps[page - 1] : null
  const stepParts = typeof step?.parts === "function" ? step.parts(shelves, size) : (step?.parts ?? [])
  const stepInstructions = typeof step?.instructions === "function" ? step.instructions(shelves, size) : (step?.instructions ?? [])

  // Read after the first render: the server does not know this device's page.
  useEffect(() => {
    try {
      const saved = Number(localStorage.getItem(key))
      if (Number.isInteger(saved) && saved > 0) setPage(Math.min(saved, total))
      const count = Number(localStorage.getItem(shelvesKey))
      if (Number.isInteger(count) && count >= manual.minShelves && count <= size.maxShelves) setShelves(count)
      const savedSaw = Number(localStorage.getItem(sawKey))
      if (HOLE_SAWS.includes(savedSaw)) setSaw(savedSaw)
    } catch {
      /* storage blocked: the manual still works, it just starts over next time */
    }
  }, [key, total, shelvesKey, sawKey, manual.minShelves, size.maxShelves])

  function pickShelves(count: number) {
    setShelves(count)
    try {
      localStorage.setItem(shelvesKey, String(count))
    } catch {
      /* see above */
    }
  }

  function pickSaw(mm: number) {
    setSaw(mm)
    try {
      localStorage.setItem(sawKey, String(mm))
    } catch {
      /* see above */
    }
  }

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
            {home ? (
              <a href={home} className="underline-offset-2 hover:underline">
                {manual.title}
              </a>
            ) : (
              manual.title
            )}{" "}
            <span className="font-normal text-muted-foreground">· {size.label} · {shelves} shelves</span>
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
        {step && view?.(page - 1, shelves)}
        <div
          ref={text}
          className={cn(
            "flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto scrollbar-thin",
            step && view ? "lg:max-w-md" : "mx-auto w-full max-w-2xl",
          )}
        >
          {step ? (
            <>
              <h2 className="text-xl font-semibold text-pretty">{step.title}</h2>
              {step.info && (
                <p className="flex items-start gap-2 rounded-xl border border-primary/40 bg-primary/10 p-3 text-sm text-pretty">
                  <Info className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                  {step.info}
                </p>
              )}
              {step.warning && (
                <p className="flex items-start gap-2 rounded-xl border border-warning/40 bg-warning/10 p-3 text-sm text-pretty">
                  <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0 text-warning" aria-hidden="true" />
                  {step.warning}
                </p>
              )}
              {step.holeGuide && <HoleGuidePicker value={saw} onPick={pickSaw} />}
              {step.axleCover && <HoleGuidePicker value={saw} onPick={pickSaw} parts={["axle-cover"]} />}
              {stepParts.length > 0 && <ItemList title="Parts for this step" items={stepParts} />}
              {step.diagram && <WiringDiagramView diagram={step.diagram} />}
              {step.links && (
                <ul className="flex flex-col gap-1.5 text-sm">
                  {step.links.map((link) => (
                    <li key={link.href}>
                      <a
                        href={link.href}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1.5 font-medium text-primary underline-offset-2 hover:underline"
                      >
                        <ExternalLink className="h-4 w-4 shrink-0" aria-hidden="true" /> {link.text}
                      </a>
                    </li>
                  ))}
                </ul>
              )}
              <ol className="flex list-decimal flex-col gap-2 pl-8 text-base leading-relaxed marker:font-semibold marker:text-primary">
                {stepInstructions.map((instruction, i) => (
                  <li key={i} className="pl-1 text-pretty [overflow-wrap:anywhere]">
                    {instruction}
                    {step.pictures
                      ?.filter((picture) => picture.after === i + 1)
                      .map((picture) => <ManualPictureView key={picture.src} picture={picture} />)}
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
              <ShelfPicker min={manual.minShelves} max={size.maxShelves} value={shelves} onPick={pickShelves} />
              {manual.steps.some((s) => s.holeGuide || s.axleCover) && (
                <HoleGuidePicker
                  value={saw}
                  onPick={pickSaw}
                  parts={[
                    ...(manual.steps.some((s) => s.holeGuide) ? ["hole-guide" as const] : []),
                    ...(manual.steps.some((s) => s.axleCover) ? ["axle-cover" as const] : []),
                  ]}
                />
              )}
              <ItemList
                title={`Parts for ${shelves} shelves${manual.unfinished ? " so far" : ""}`}
                items={manual.parts(size, shelves)}
              />
              {manual.unfinished && (
                <p className="text-sm text-muted-foreground text-pretty">
                  The list is not complete yet. Chain pins and the remaining screws will be added with their steps.
                </p>
              )}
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

function ShelfPicker({
  min,
  max,
  value,
  onPick,
}: {
  min: number
  max: number
  value: number
  onPick: (count: number) => void
}) {
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-2 text-base font-semibold">How many shelves do you want?</legend>
      <div className="flex flex-wrap gap-2">
        {Array.from({ length: max - min + 1 }, (_, i) => min + i).map((count) => (
          <label
            key={count}
            className={cn(
              "flex h-11 w-11 cursor-pointer items-center justify-center rounded-lg border border-border font-mono text-base transition-colors hover:bg-muted/40 has-focus-visible:ring-2 has-focus-visible:ring-ring",
              count === value && "border-primary bg-primary/10 font-semibold",
            )}
          >
            <input
              type="radio"
              className="sr-only"
              name="shelves"
              value={count}
              checked={count === value}
              onChange={() => onPick(count)}
            />
            {count}
          </label>
        ))}
      </div>
      <p className="text-sm text-muted-foreground text-pretty">
        Up to {max} fit in this cabinet. Fewer shelves need a shorter chain and fewer parts.
      </p>
    </fieldset>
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
