/**
 * The build guides listed under Settings → Assembly Manual.
 *
 * A manual without steps is listed as "Not written yet" and can't be opened.
 * Pictures go in public/manuals/<manual id>/ and are written here as
 * "/manuals/<manual id>/<file>".
 */

export type ManualItem = {
  name: string
  quantity: number
  /** Size, material, where it comes from: "M5 x 20", "3D printed, PETG". */
  note?: string
}

export type ManualStep = {
  title: string
  /** One instruction per entry, in the order they are done. */
  instructions: string[]
  image?: { src: string; alt: string }
  /** What to pick up before starting this step. */
  parts?: ManualItem[]
  /** Something that can break or hurt if it is missed. */
  warning?: string
}

export type AssemblyManual = {
  id: string
  title: string
  description: string
  /** Everything the whole build needs. */
  parts: ManualItem[]
  tools: string[]
  steps: ManualStep[]
}

export const ASSEMBLY_MANUALS: AssemblyManual[] = [
  {
    id: "pax-cabinet-carousel",
    title: "PAX cabinet carousel",
    description: "Build the filament carousel that fits inside a PAX cabinet, from the first part to the finished unit.",
    parts: [],
    tools: [],
    steps: [],
  },
]
