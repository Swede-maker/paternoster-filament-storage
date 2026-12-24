/**
 * The bill of materials on the GitHub Pages site: pick the cabinet, tick off what is bought and printed,
 * and download the STL files to print, made for the shelf tubes and the hole saw that were picked.
 */
import { type ReactNode, useEffect, useMemo, useState } from "react"
import { ChevronLeft, ChevronRight, Download, LoaderCircle, RotateCcw } from "lucide-react"
import { Button } from "@/components/ui/button"
import { BOM_MANUAL, printList, printListText, printReadmeText, settingsText, shoppingList, toolList, type BomItem, type PrintItem } from "@/lib/bom"
import type { ManualSize } from "@/lib/assembly-manuals"
import { axleCover } from "@/lib/axle-cover"
import { DEFAULT_HOLE_SAW, HOLE_SAWS, holeGuide, toStl } from "@/lib/hole-guide"
import { DEFAULT_TUBE, TUBE_SIZES, shelfEndForTube } from "@/lib/shelf-tube-holes"
import { makeZip } from "@/lib/zip"
import { DISCORD_URL } from "@/lib/community"

// The hole saw is shared with the manual, so it is picked once.
const SAW_KEY = `pax-manual-hole-saw:${BOM_MANUAL.id}`
const TUBE_KEY = "pax-bom-tube"
const ticksKey = (size: ManualSize) => `pax-bom:${BOM_MANUAL.id}:${size.id}`

function useSaved(key: string, allowed: number[], fallback: number) {
  const [value, setValue] = useState(fallback)
  useEffect(() => {
    try {
      const saved = Number(localStorage.getItem(key))
      if (allowed.includes(saved)) setValue(saved)
    } catch {}
  }, [key, allowed])
  const save = (to: number) => {
    setValue(to)
    try {
      localStorage.setItem(key, String(to))
    } catch {}
  }
  return [value, save] as const
}

function useTicks(size: ManualSize) {
  const key = ticksKey(size)
  const [ticks, setTicks] = useState<Set<string>>(new Set())
  useEffect(() => {
    try {
      setTicks(new Set(JSON.parse(localStorage.getItem(key) ?? "[]")))
    } catch {
      setTicks(new Set())
    }
  }, [key])
  const save = (next: Set<string>) => {
    setTicks(next)
    try {
      localStorage.setItem(key, JSON.stringify([...next]))
    } catch {}
  }
  const toggle = (id: string) => {
    const next = new Set(ticks)
    if (next.has(id)) next.delete(id)
    else next.add(id)
    save(next)
  }
  return { ticks, toggle, clear: () => save(new Set()) }
}

/** The file name in the download: the part, and how many to print. */
const zipName = (item: PrintItem) => `${item.name} x${item.quantity}.stl`

async function stlOf(item: PrintItem, tube: number, saw: number): Promise<Uint8Array> {
  const { source } = item
  if (source.kind === "hole-guide") return new Uint8Array(toStl(holeGuide(saw)))
  if (source.kind === "axle-cover") return new Uint8Array(toStl(axleCover(saw)))
  const res = await fetch(`stl/${source.path.split("/").map(encodeURIComponent).join("/")}`)
  if (!res.ok) throw new Error(`${source.path} could not be fetched (${res.status})`)
  const data = await res.arrayBuffer()
  return new Uint8Array(source.kind === "shelf-end" ? shelfEndForTube(data, source.side, tube) : data)
}

function Picker({ label, values, value, onPick, unit, help }: { label: string; values: number[]; value: number; onPick: (v: number) => void; unit: string; help: string }) {
  return (
    <div className="flex flex-col gap-2">
      <p className="text-sm font-medium">{label}</p>
      <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label={label}>
        {values.map((v) => (
          <button
            key={v}
            type="button"
            role="radio"
            aria-checked={v === value}
            onClick={() => onPick(v)}
            className={`h-9 min-w-12 rounded-lg border px-2.5 text-sm tabular-nums transition-colors ${
              v === value ? "border-primary bg-primary text-primary-foreground" : "border-border hover:bg-muted/40"
            }`}
          >
            {v} {unit}
          </button>
        ))}
      </div>
      <p className="text-xs text-muted-foreground text-pretty">{help}</p>
    </div>
  )
}

function Row({ item, ticked, onToggle, done }: { item: BomItem | PrintItem; ticked: boolean; onToggle: () => void; done: string }) {
  return (
    <li>
      <label className="flex cursor-pointer items-start gap-3 rounded-lg px-2 py-2 hover:bg-muted/40">
        <input type="checkbox" checked={ticked} onChange={onToggle} className="mt-0.5 h-5 w-5 shrink-0 accent-primary" aria-label={`${item.name}: ${done}`} />
        <span className="w-12 shrink-0 text-right font-semibold tabular-nums">{item.quantity} x</span>
        <span className={`min-w-0 flex-1 [overflow-wrap:anywhere] ${ticked ? "text-muted-foreground line-through" : ""}`}>
          {item.name}
          {item.note && <span className="block text-xs text-muted-foreground">{item.note}</span>}
          {"settings" in item && <span className="block text-xs text-primary">{settingsText(item.settings)}</span>}
        </span>
      </label>
    </li>
  )
}

function Section({ title, items, ticks, toggle, done, children }: { title: string; items: (BomItem | PrintItem)[]; ticks: Set<string>; toggle: (id: string) => void; done: string; children?: ReactNode }) {
  const count = items.filter((item) => ticks.has(item.id)).length
  return (
    <section className="flex flex-col gap-3 rounded-xl border border-border p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-lg font-semibold">{title}</h2>
        <p className="text-sm text-muted-foreground tabular-nums">
          {count} of {items.length} {done}
        </p>
      </div>
      <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted" aria-hidden="true">
        <div className="h-full rounded-full bg-primary transition-[width]" style={{ width: `${(count / Math.max(1, items.length)) * 100}%` }} />
      </div>
      {children}
      <ul className="flex flex-col text-sm">
        {items.map((item) => (
          <Row key={item.id} item={item} ticked={ticks.has(item.id)} onToggle={() => toggle(item.id)} done={done} />
        ))}
      </ul>
    </section>
  )
}

function SizeList() {
  return (
    <ul className="grid gap-2 sm:grid-cols-2">
      {BOM_MANUAL.sizes.map((s) => (
        <li key={s.id}>
          <a href={`#bom/${s.id}`} className="flex items-center justify-between gap-2 rounded-lg border border-border px-3 py-2.5 transition-colors hover:bg-muted/40">
            <span>
              <span className="font-medium">{s.label}</span>
              <span className="block text-xs text-muted-foreground">{s.maxShelves} shelves</span>
            </span>
            <ChevronRight className="h-4 w-4 text-primary" aria-hidden="true" />
          </a>
        </li>
      ))}
    </ul>
  )
}

function Bom({ size }: { size: ManualSize }) {
  const [tube, setTube] = useSaved(TUBE_KEY, TUBE_SIZES, DEFAULT_TUBE)
  const [saw, setSaw] = useSaved(SAW_KEY, HOLE_SAWS, DEFAULT_HOLE_SAW)
  const { ticks, toggle, clear } = useTicks(size)
  const buy = useMemo(() => shoppingList(size, tube), [size, tube])
  const tools = useMemo(() => toolList(saw), [saw])
  const print = useMemo(() => printList(size, tube, saw), [size, tube, saw])
  const groups = [...new Set(print.map((item) => item.group))]
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function download() {
    setBusy(true)
    setError(null)
    try {
      const folder = `PAX-${size.id}-print-files`
      const files = await Promise.all(print.map(async (item) => ({ name: `${folder}/${item.group}/${zipName(item)}`, data: await stlOf(item, tube, saw) })))
      const named = (item: PrintItem) => `${item.group}/${zipName(item)}`
      const text = (body: string) => new TextEncoder().encode(body)
      const zip = makeZip([
        { name: `${folder}/README.txt`, data: text(printReadmeText(size, tube, saw, print, named)) },
        { name: `${folder}/PRINT-LIST.txt`, data: text(printListText(size, tube, saw, print, named)) },
        ...files,
      ])
      const url = URL.createObjectURL(zip)
      const link = document.createElement("a")
      link.href = url
      link.download = `${folder}.zip`
      link.click()
      setTimeout(() => URL.revokeObjectURL(url), 60_000)
    } catch (e) {
      setError(e instanceof Error ? `The download failed: ${e.message}. Try again.` : "The download failed. Try again.")
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <header className="flex flex-col gap-2">
        <a href="#bom" className="inline-flex items-center gap-1 text-sm text-primary underline-offset-2 hover:underline">
          <ChevronLeft className="h-4 w-4" aria-hidden="true" /> Other cabinet
        </a>
        <h1 className="text-2xl font-semibold text-pretty">
          Bill of materials <span className="font-normal text-muted-foreground">· {size.label} · {size.maxShelves} shelves</span>
        </h1>
        <p className="text-base text-pretty text-muted-foreground">
          Everything for a cabinet full of shelves. Tick off what you have bought and printed: this browser remembers it for this cabinet.
        </p>
      </header>

      <section className="flex flex-col gap-4 rounded-xl border border-border p-4">
        <h2 className="text-lg font-semibold">Your sizes</h2>
        <Picker
          label="Shelf tubes"
          values={TUBE_SIZES}
          value={tube}
          onPick={setTube}
          unit="mm"
          help="How thick your tubes are. The holes in the shelf ends are made to fit them, with the same play as for 20 mm tubes."
        />
        <Picker
          label="Hole saw"
          values={HOLE_SAWS}
          value={saw}
          onPick={setSaw}
          unit="mm"
          help="For the holes for the top sprockets. Hole-Guide and Axle-Cover are made to fit its hole. 26 mm or larger is easiest; 25 mm is a very tight fit for the hub."
        />
      </section>

      <Section title="To buy" items={buy} ticks={ticks} toggle={toggle} done="bought" />

      <Section title="To print" items={print} ticks={ticks} toggle={toggle} done="printed">
        <div className="flex flex-col gap-2 rounded-lg bg-muted/40 p-3">
          <Button onClick={download} disabled={busy} className="self-start">
            {busy ? <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Download className="h-4 w-4" aria-hidden="true" />}
            {busy ? "Making the ZIP file…" : "Download all STL files (ZIP)"}
          </Button>
          <p className="text-xs text-muted-foreground text-pretty">
            Every file below, made for {tube} mm tubes and a {saw} mm hole saw. Each file name ends with how many to print. README.txt has the recommended print settings, and PRINT-LIST.txt lists every file.
          </p>
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
        </div>
        <p className="text-xs text-muted-foreground">
          Folders: {groups.join(", ")}. The files are also on{" "}
          <a className="text-primary underline-offset-2 hover:underline" href="https://github.com/Swede-maker/paternoster-filament-storage/tree/main/3D-print-files">
            GitHub
          </a>
          , with the STEP files.
        </p>
      </Section>

      <Section title="Tools" items={tools} ticks={ticks} toggle={toggle} done="at hand" />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <span className="flex flex-col gap-1">
          <a className="text-sm text-primary underline-offset-2 hover:underline" href={`#${BOM_MANUAL.id}/${size.id}`}>
            Open the Assembly Manual for this cabinet
          </a>
          <a className="text-sm text-primary underline-offset-2 hover:underline" href={DISCORD_URL} target="_blank" rel="noopener noreferrer">
            Questions? Ask in the PAX Discord
          </a>
        </span>
        <Button
          variant="outline"
          size="sm"
          onClick={() => {
            if (confirm("Clear every tick for this cabinet?")) clear()
          }}
        >
          <RotateCcw className="h-4 w-4" aria-hidden="true" /> Clear the ticks
        </Button>
      </div>
    </>
  )
}

/** "#bom" lists the cabinets; "#bom/75x201" is that cabinet's bill of materials. */
export function BomPage({ sizeId }: { sizeId?: string }) {
  const size = BOM_MANUAL.sizes.find((s) => s.id === sizeId)
  useEffect(() => {
    document.title = size ? `Bill of materials, ${size.label} – PAX cabinet carousel` : "Bill of materials – PAX cabinet carousel"
  }, [size])
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-3xl flex-col gap-6 px-4 py-8">
      {size ? (
        <Bom key={size.id} size={size} />
      ) : (
        <>
          <header className="flex flex-col gap-2">
            <a href="#" className="inline-flex items-center gap-1 text-sm text-primary underline-offset-2 hover:underline">
              <ChevronLeft className="h-4 w-4" aria-hidden="true" /> Assembly Manuals
            </a>
            <h1 className="text-2xl font-semibold">Bill of materials</h1>
            <p className="text-base text-pretty text-muted-foreground">
              What to buy and what to print for a PAX cabinet carousel, with the STL files in one download. Which cabinet do you have?
            </p>
          </header>
          <SizeList />
        </>
      )}
    </main>
  )
}
