"use client"

import { useEffect, useState } from "react"
import { Maximize2, X } from "lucide-react"
import type { ManualPicture } from "@/lib/assembly-manuals"

/** A screenshot in a step, small in the text and full size when tapped. */
export function ManualPictureView({ picture }: { picture: ManualPicture }) {
  const [large, setLarge] = useState(false)
  useEffect(() => {
    if (!large) return
    const close = (event: KeyboardEvent) => event.key === "Escape" && setLarge(false)
    window.addEventListener("keydown", close)
    return () => window.removeEventListener("keydown", close)
  }, [large])
  const image = (
    // A plain image: it is a screenshot in /public, shown as it is.
    // eslint-disable-next-line @next/next/no-img-element
    <img src={picture.src} alt={picture.alt} width={picture.width} height={picture.height} loading="lazy" className="h-auto w-full" />
  )
  return (
    <figure className="mt-2 mb-1">
      <button
        type="button"
        onClick={() => setLarge(true)}
        className="group relative block w-full overflow-hidden rounded-lg border border-border text-left focus-visible:outline-2 focus-visible:outline-primary"
        aria-label={`Enlarge the picture: ${picture.alt}`}
      >
        {image}
        <span className="absolute right-2 bottom-2 inline-flex items-center gap-1 rounded-md bg-slate-900/75 px-2 py-1 text-xs text-white">
          <Maximize2 className="h-3 w-3" aria-hidden="true" /> Enlarge
        </span>
      </button>
      {large && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={picture.alt}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-3"
          onClick={() => setLarge(false)}
        >
          <button
            type="button"
            onClick={() => setLarge(false)}
            className="absolute top-3 right-3 rounded-full bg-white p-2 text-slate-900"
            aria-label="Close"
            autoFocus
          >
            <X className="h-5 w-5" />
          </button>
          {/* On a phone it scrolls sideways, so that the text in the picture can be read. */}
          <div className="max-h-full w-full max-w-6xl overflow-auto rounded-lg" onClick={(event) => event.stopPropagation()}>
            <div className="min-w-[640px]">{image}</div>
          </div>
        </div>
      )}
    </figure>
  )
}
