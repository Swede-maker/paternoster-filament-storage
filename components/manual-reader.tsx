"use client"

import dynamic from "next/dynamic"
import { ASSEMBLY_MANUALS } from "@/lib/assembly-manuals"
import { ManualBook } from "./manual-book"

// The 3D library is big; it is only downloaded by the manual itself.
const Manual3DView = dynamic(() => import("./manual-3d-view"), { ssr: false })

/** The page of one manual. The ids are checked by the server before it gets here. */
export function ManualReader({ id, sizeId }: { id: string; sizeId: string }) {
  const manual = ASSEMBLY_MANUALS.find((m) => m.id === id)
  const size = manual?.sizes.find((s) => s.id === sizeId)
  return manual && size ? (
    <ManualBook
      manual={manual}
      size={size}
      view={(step, shelves) => (
        <Manual3DView
          manual={manual}
          sizeId={size.id}
          step={step}
          shelves={shelves}
          className="h-[45dvh] shrink-0 lg:h-auto lg:flex-1"
        />
      )}
    />
  ) : null
}
