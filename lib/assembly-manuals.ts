/**
 * The build guides listed under Settings → Assembly Manual.
 *
 * A manual without steps is listed as "Not written yet" and can't be opened.
 *
 * The 3D models are not part of the app. Each size of a manual is one file,
 * downloaded when someone wants to build it (see lib/server/manual-files.ts).
 * Make them with scripts/manual-models; part names used here are the names of
 * the bodies in the CAD file.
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

/** What the user picks between: the same build for another cabinet. */
export type ManualSize = {
  id: string
  label: string
  /** Width x height x depth. */
  measures: string
  /** Of the model file. A new model gets a new checksum, and with it a new file name. */
  bytes: number
  sha256: string
}

export type AssemblyManual = {
  id: string
  title: string
  description: string
  /** Everything the whole build needs. */
  parts: ManualItem[]
  tools: string[]
  sizes: ManualSize[]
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
    description: "Build the filament carousel that fits inside an IKEA PAX cabinet, from the empty cabinet to the finished unit.",
    parts: [{ name: "IKEA PAX frame", quantity: 1, note: "the size you picked, 58 cm deep, assembled" }],
    tools: [],
    sizes: [
      {
        id: "75x201",
        label: "75 x 201 cm",
        measures: "74.8 x 201.2 x 58 cm",
        bytes: 857788,
        sha256: "1ff72b81d8aae63b4737af207d322a3c9ebb3c849929c38e0964000ee59f5aee",
      },
      {
        id: "100x201",
        label: "100 x 201 cm",
        measures: "99.8 x 201.2 x 58 cm",
        bytes: 857788,
        sha256: "40848ef969375ec07bb2cd66d0e1db946ff59d4964824ae3aa55e5152da23f8b",
      },
      {
        id: "75x236",
        label: "75 x 236 cm",
        measures: "74.8 x 236.4 x 58 cm",
        bytes: 1361360,
        sha256: "4cf3be22ff769354a45f1d0d33215ff691128e68a841aa245bd886f38cc2f3c9",
      },
      {
        id: "100x236",
        label: "100 x 236 cm",
        measures: "99.8 x 236.4 x 58 cm",
        bytes: 1361360,
        sha256: "5ab21ae4870e287c7f00e0799e5a61426d8e7ffe97cf1ee9a7ff430eb348374b",
      },
    ],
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

/** The name of a model file, both where it is downloaded from and on the device. */
export function manualFile(manual: AssemblyManual, size: ManualSize): string {
  return `${manual.id}-${size.id}-${size.sha256.slice(0, 8)}.glb`
}
