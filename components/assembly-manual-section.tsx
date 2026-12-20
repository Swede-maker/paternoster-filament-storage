"use client"

import { useState } from "react"
import useSWR from "swr"
import { Check, Download, ExternalLink, Loader2, Trash2 } from "lucide-react"
import { ASSEMBLY_MANUALS, manualFile, type AssemblyManual } from "@/lib/assembly-manuals"
import { cn } from "@/lib/utils"
import { Button } from "./ui/button"

async function fetchFiles(url: string): Promise<string[]> {
  const res = await fetch(url, { cache: "no-store" })
  if (!res.ok) throw new Error(`Server answered ${res.status}`)
  return ((await res.json()) as { files: string[] }).files
}

/** Settings → Assembly Manual: pick a build, download its manual and open it in a tab of its own. */
export function AssemblyManualSection() {
  const { data: files, error, mutate } = useSWR("/api/manuals", fetchFiles)

  return (
    <>
      <p className="text-sm text-muted-foreground text-pretty">
        Step-by-step guides in 3D for building the hardware. Download only the one you are going to build. It opens in a
        new tab, so you can keep using PAX here while you build.
      </p>
      {error && !files && (
        <p role="alert" className="text-sm text-destructive">
          Could not check which manuals are downloaded. Retrying…
        </p>
      )}
      <ul className="flex flex-col gap-3">
        {ASSEMBLY_MANUALS.map((manual) => (
          <li key={manual.id}>
            <ManualCard manual={manual} files={files} refresh={() => mutate()} />
          </li>
        ))}
      </ul>
    </>
  )
}

function ManualCard({
  manual,
  files,
  refresh,
}: {
  manual: AssemblyManual
  /** Undefined until the server has answered. */
  files: string[] | undefined
  refresh: () => Promise<unknown>
}) {
  const [picked, setPicked] = useState<string | null>(null)
  const [busy, setBusy] = useState<"download" | "remove" | null>(null)
  const [problem, setProblem] = useState<string | null>(null)

  const has = (sizeId: string) => {
    const size = manual.sizes.find((s) => s.id === sizeId)
    return size !== undefined && files?.includes(manualFile(manual, size)) === true
  }
  // Until the user picks, stand on the one they are already building.
  const sizeId = picked ?? manual.sizes.find((s) => has(s.id))?.id ?? null
  const size = manual.sizes.find((s) => s.id === sizeId)
  const downloaded = size !== undefined && has(size.id)
  const outdated =
    size !== undefined && !downloaded && files?.some((name) => name.startsWith(`${manual.id}-${size.id}-`)) === true

  async function run(action: "download" | "remove") {
    if (!size) return
    setBusy(action)
    setProblem(null)
    // Stay on this size, also when removing it changes what is downloaded.
    setPicked(size.id)
    try {
      const res = await fetch(`/api/manuals/${manual.id}/${size.id}`, { method: action === "download" ? "POST" : "DELETE" })
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as { error?: string } | null
        setProblem(body?.error ?? `Server answered ${res.status}`)
      }
    } catch {
      setProblem("Could not reach PAX. Check the connection and try again.")
    }
    await refresh().catch(() => {})
    setBusy(null)
  }

  return (
    <article className="flex flex-col gap-4 rounded-xl border border-border bg-background p-4">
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
        <>
          <fieldset disabled={busy !== null} className="flex flex-col gap-2">
            <legend className="mb-2 text-sm font-medium">Which cabinet do you have?</legend>
            <div className="grid grid-cols-2 gap-2">
              {manual.sizes.map((s) => (
                <label
                  key={s.id}
                  className={cn(
                    "flex cursor-pointer flex-col gap-0.5 rounded-lg border border-border p-3 text-sm transition-colors hover:bg-muted/40 has-focus-visible:ring-2 has-focus-visible:ring-ring",
                    s.id === sizeId && "border-primary bg-primary/10",
                  )}
                >
                  <input
                    type="radio"
                    className="sr-only"
                    name={`size-${manual.id}`}
                    checked={s.id === sizeId}
                    onChange={() => {
                      setPicked(s.id)
                      setProblem(null)
                    }}
                  />
                  <span className="font-medium">{s.label}</span>
                  <span className="flex items-center gap-1 text-xs text-muted-foreground">
                    {has(s.id) ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-primary" aria-hidden="true" /> Downloaded
                      </>
                    ) : (
                      `${(s.bytes / 1e6).toFixed(1)} MB`
                    )}
                  </span>
                </label>
              ))}
            </div>
            <p className="text-xs text-muted-foreground">Width x height. All are the 58 cm deep PAX frame.</p>
          </fieldset>

          {problem && (
            <p role="alert" className="text-sm text-destructive text-pretty">
              {problem}
            </p>
          )}

          <div className="flex flex-wrap gap-2">
            {downloaded && size ? (
              <>
                <a
                  href={`/manual/${manual.id}/${size.id}`}
                  target="_blank"
                  rel="noopener"
                  className="inline-flex h-11 items-center justify-center gap-2 rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <ExternalLink className="h-4 w-4" /> Open in a new tab
                </a>
                <Button variant="outline" disabled={busy !== null} onClick={() => run("remove")}>
                  {busy === "remove" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />} Remove
                </Button>
              </>
            ) : (
              <Button disabled={!size || !files || busy !== null} onClick={() => run("download")}>
                {busy === "download" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
                {busy === "download" ? "Downloading…" : outdated ? "Download the new version" : "Download manual"}
              </Button>
            )}
          </div>
        </>
      )}
    </article>
  )
}
