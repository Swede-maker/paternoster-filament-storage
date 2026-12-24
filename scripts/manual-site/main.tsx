/**
 * The assembly manuals as a web page of their own, for GitHub Pages: the same
 * steps, parts, wiring diagrams and screenshots as in the app, without the 3D
 * view. Built by build.mjs next to this file.
 */
import { useEffect, useState } from "react"
import { createRoot } from "react-dom/client"
import { ChevronRight, ClipboardList, MessagesSquare } from "lucide-react"
import { ManualBook } from "@/components/manual-book"
import { ASSEMBLY_MANUALS } from "@/lib/assembly-manuals"
import { BomPage } from "./bom"
import { DISCORD_URL } from "@/lib/community"

// Screenshots are at /manual/... in the app; here they are next to this page.
const MANUALS = ASSEMBLY_MANUALS.filter((manual) => manual.steps.length > 0).map((manual) => ({
  ...manual,
  steps: manual.steps.map((step) =>
    step.pictures ? { ...step, pictures: step.pictures.map((picture) => ({ ...picture, src: picture.src.replace(/^\//, "") })) } : step,
  ),
}))

/** "#pax-cabinet-carousel/75x201" opens that manual, "#bom" the bill of materials; anything else the list. */
function useHash() {
  const [hash, setHash] = useState(() => location.hash.slice(1))
  useEffect(() => {
    const changed = () => setHash(location.hash.slice(1))
    addEventListener("hashchange", changed)
    return () => removeEventListener("hashchange", changed)
  }, [])
  return hash
}

function Site() {
  const [id, sizeId] = useHash().split("/")
  const manual = MANUALS.find((m) => m.id === id)
  const size = manual?.sizes.find((s) => s.id === sizeId)

  useEffect(() => {
    document.title = manual && size ? `${manual.title}, ${size.label} – Assembly Manual` : "PAX Assembly Manuals"
  }, [manual, size])

  if (manual && size) return <ManualBook key={`${manual.id}/${size.id}`} manual={manual} size={size} home="#" />
  if (id === "bom") return <BomPage sizeId={sizeId} />

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-2xl flex-col gap-6 px-4 py-8">
      <header className="flex flex-col gap-2">
        <h1 className="text-2xl font-semibold">PAX Assembly Manuals</h1>
        <p className="text-base text-pretty text-muted-foreground">
          Step-by-step guides for building a PAX filament carousel. Pick your cabinet to begin. The page remembers where
          you are, so you can follow it on a tablet or phone in the workshop.
        </p>
      </header>
      {MANUALS.map((m) => (
        <section key={m.id} className="flex flex-col gap-3 rounded-xl border border-border p-4">
          <h2 className="text-lg font-semibold">{m.title}</h2>
          <p className="text-sm text-pretty">{m.description}</p>
          <p className="text-sm text-muted-foreground">
            {m.steps.length} steps{m.unfinished ? ", more on the way" : ""}. Which cabinet do you have?
          </p>
          <ul className="grid gap-2 sm:grid-cols-2">
            {m.sizes.map((s) => (
              <li key={s.id}>
                <a
                  href={`#${m.id}/${s.id}`}
                  className="flex items-center justify-between gap-2 rounded-lg border border-border px-3 py-2.5 transition-colors hover:bg-muted/40"
                >
                  <span>
                    <span className="font-medium">{s.label}</span>
                    <span className="block text-xs text-muted-foreground">Up to {s.maxShelves} shelves</span>
                  </span>
                  <ChevronRight className="h-4 w-4 text-primary" aria-hidden="true" />
                </a>
              </li>
            ))}
          </ul>
        </section>
      ))}
      <a
        href="#bom"
        className="flex items-center justify-between gap-3 rounded-xl border border-border p-4 transition-colors hover:bg-muted/40"
      >
        <span className="flex items-start gap-3">
          <ClipboardList className="mt-0.5 h-5 w-5 shrink-0 text-primary" aria-hidden="true" />
          <span>
            <span className="text-lg font-semibold">Bill of materials</span>
            <span className="block text-sm text-pretty text-muted-foreground">
              What to buy and what to print for your cabinet, with a box to tick for each, and all the STL files in one download.
            </span>
          </span>
        </span>
        <ChevronRight className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
      </a>
      <a
        href={DISCORD_URL}
        target="_blank"
        rel="noopener noreferrer"
        className="flex items-center justify-between gap-3 rounded-xl border border-border p-4 transition-colors hover:bg-muted/40"
      >
        <span className="flex items-start gap-3">
          <MessagesSquare className="mt-0.5 h-5 w-5 shrink-0 text-primary" aria-hidden="true" />
          <span>
            <span className="text-lg font-semibold">Discord</span>
            <span className="block text-sm text-pretty text-muted-foreground">
              Questions about building or using PAX, ideas, or improvements? Join the PAX Discord server.
            </span>
          </span>
        </span>
        <ChevronRight className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
      </a>
      <p className="text-sm text-muted-foreground">
        The software and the source of these guides are on{" "}
        <a className="text-primary underline-offset-2 hover:underline" href="https://github.com/Swede-maker/paternoster-filament-storage">
          GitHub
        </a>
        .
      </p>
    </main>
  )
}

createRoot(document.getElementById("root")!).render(<Site />)
