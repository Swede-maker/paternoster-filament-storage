/**
 * The build guides listed under Settings → Assembly Manual.
 *
 * A manual without steps is listed as "Not written yet" and can't be opened.
 *
 * The 3D model of a manual is not part of the repo: it is read from
 * manual-models/<manual id>.glb next to the database (see app/api/manuals).
 * Make one from a STEP file with scripts/step-to-manual-model.mjs; part names
 * used here are the names of the bodies in the CAD file.
 */

export type ManualItem = {
  name: string
  quantity: number
  /** Size, material, where it comes from: "M5 x 20", "3D printed, PETG". */
  note?: string
}

/** Right, up and towards the viewer, seen from the front of the cabinet. */
export type Direction = [x: number, y: number, z: number]

export type ManualStep = {
  title: string
  /** One instruction per entry, in the order they are done. */
  instructions: string[]
  /** Parts of the 3D model that are mounted in this step. */
  adds?: string[]
  /** Where those parts come from, in metres from their place. They stay put without it. */
  from?: Direction
  /** Where to look from. The view stays as the user left it without it. */
  camera?: Direction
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
  /** Parts of the 3D model that hide the rest, which can be made see-through. */
  shell?: string[]
  /** More steps are on the way. */
  unfinished?: boolean
}

const CABINET = ["Back", "Bottom", "SideL", "SideR", "Top", "Bottom-Cover-Back", "Bottom-Cover-Front"]

export const ASSEMBLY_MANUALS: AssemblyManual[] = [
  {
    id: "pax-cabinet-carousel",
    title: "PAX cabinet carousel",
    description: "Build the filament carousel that fits inside a PAX cabinet, from the empty cabinet to the finished unit.",
    parts: [{ name: "IKEA PAX frame", quantity: 1, note: "75 x 58 x 201 cm, assembled" }],
    tools: [],
    shell: CABINET,
    unfinished: true,
    steps: [
      {
        title: "Start with the assembled cabinet",
        adds: CABINET,
        camera: [0.5, 0.25, 1],
        instructions: [
          "Assemble the PAX frame by following the instructions that came with it.",
          "Place it where the carousel will stand, and make sure it is level.",
          "Leave it empty: no shelves, rails or drawers.",
        ],
        warning: "Fasten the cabinet to the wall, as its instructions describe. A tall cabinet can tip over.",
      },
    ],
  },
]
