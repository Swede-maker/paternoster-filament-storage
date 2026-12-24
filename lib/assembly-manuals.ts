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
import { CHAIN_TOOLS, chainInModel, chainParts, chainSteps } from "./chain-steps"
import { ELECTRICS_PARTS, ELECTRICS_TOOLS, electricsSteps } from "./electrics-steps"
import { HANG_CHAIN_TOOLS, hangChainSteps } from "./hang-chain-steps"
import type { WiringDiagram } from "./wiring-diagrams"
import { MOTOR_UNIT_PARTS, MOTOR_UNIT_TOOLS, motorUnitSteps, axleCoverStep, mountingSteps, sprocketOnShaftStep, topSprocketStep } from "./motor-unit-steps"

export type ManualItem = {
  name: string
  quantity: number
  /** Size, material, where it comes from: "M5 x 20", "3D printed, PETG". */
  note?: string
}

/** Right, up and towards the viewer, seen from the front of the cabinet. */
export type Direction = [x: number, y: number, z: number]

/** Where a moving part is at a moment. Between two of these it moves from one to the other. */
export type MotionKey = {
  /** Seconds from the start. */
  at: number
  /** From its place, in metres. */
  offset: Direction
  /** Turns around its own length so far, see `spinAxis`. */
  spin?: number
  /** Degrees it leans, and how many times the lean has gone round. */
  lean?: number
  swirl?: number
  /** Comes from the other side, pointing the other way. */
  fromOutside?: boolean
}

/** An animation of how a step is done. The 3D view shows the finished step when it ends. */
export type StepMotion = {
  seconds: number
  /** The camera reaches each view at its time, after gliding there. The first is where it starts. */
  views: {
    at: number
    glide: number
    camera: Direction
    focus: string[]
    /** Show at least this many metres around it. */
    span?: number
    /** Look this far from where the focus is in the finished step: for parts that are elsewhere just then. */
    shift?: Direction
  }[]
  /** Parts that move, there from the first to the last key. */
  tracks: { parts: string[]; keys: MotionKey[]; /** The way the parts point, x without it. */ spinAxis?: "x" | "y" | "z" }[]
  /** Parts that appear or disappear along the way. A part may do so more than once. */
  reveals: { part: string; from: number; to?: number }[]
  /** Wires that are drawn from one end to the other. They are not there before. */
  grows?: { parts: string[]; from: number; to: number }[]
}

/** A screenshot shown under one of the instructions: `after` counts them from 1. Files are in /public. */
export type ManualPicture = { after: number; src: string; alt: string; width: number; height: number }

/** Turned by `turn` radians round a line along x (or `axis`) through `pivot`, then moved by `move`; in metres. */
export type Bend = { parts: string[]; pivot: Direction; turn: number; move: Direction; axis?: Direction }

export type ManualStep = {
  title: string
  /** One instruction per entry, in the order they are done; or worked out for the number of shelves. */
  instructions: string[] | ((shelves: number, size: ManualSize) => string[])
  /** Parts of the 3D model that are mounted in this step. */
  adds?: string[]
  /** Where those parts come from, in metres from their place. They stay put without it. */
  from?: Direction
  /** Names written on parts in the 3D view, where it helps to tell them apart. */
  /** `above`: over the part instead of on it, for a part so small that its label would hide it. */
  labels?: { part: string; text: string; above?: boolean }[]
  /** Parts of the 3D model that are only there during this step, such as tools. */
  shows?: string[]
  /** Parts that would be in the way of seeing this step. */
  hides?: string[]
  /** Parts drawn see-through in this step, such as a panel in front of what the step is about. */
  glass?: string[]
  /** Plays when the step is opened, and again when the user asks for it. */
  motion?: StepMotion | ((shelves: number) => StepMotion)
  /** Groups of parts turned round the x axis into new places, such as a chain laid in a ring, between two moments of the motion. */
  /** `before`: groups the parts start in instead of their home, such as a chain one link back. */
  /** `frames`: poses the parts go through one after the other, at an even speed, such as a chain going round; every part in every frame. */
  /** `rise`: a part that stands higher in the taller cabinet; the groups, worked out for the 201 cm one at height `y`, rise with it. */
  bend?: { from: number; to: number; groups: (shelves: number) => Bend[]; before?: (shelves: number) => Bend[]; frames?: (shelves: number) => Bend[][]; rise?: { part: string; y: number } }
  /** Where to look from. The view stays as the user left it without it. */
  camera?: Direction
  /** Goes with `camera`: the parts to look at. The whole model without it. */
  focus?: string[]
  /** What to pick up before starting this step, or how many for the number of shelves. */
  parts?: ManualItem[] | ((shelves: number, size: ManualSize) => ManualItem[])
  /** Lets the user download the Hole-Guide for their hole saw. */
  holeGuide?: boolean
  /** Lets the user download the Axle-Cover for their hole saw. */
  axleCover?: boolean
  /** Something that can break or hurt if it is missed. */
  warning?: string
  /** Something good to know before the step, such as what can be left out. */
  info?: string
  /** Screenshots, for a step done on a computer. */
  pictures?: ManualPicture[]
  /** Web pages the step needs, such as downloads. */
  links?: { text: string; href: string }[]
  /** A 2D drawing of what is connected to what in this step. */
  diagram?: WiringDiagram
}

/** What the user picks between: the same build for another cabinet. */
export type ManualSize = {
  id: string
  label: string
  /** Width x height x depth. */
  measures: string
  /** How many shelves fit between the top and the bottom. */
  maxShelves: number
  /** Of the tubes between the shelf ends, in mm. */
  tubeLength: number
  /** Of the model file. A new model gets a new checksum, and with it a new file name. */
  bytes: number
  sha256: string
}

export type AssemblyManual = {
  id: string
  title: string
  description: string
  /** The fewest shelves that go round without touching each other. */
  minShelves: number
  /** For parts of the 3D model there once for each shelf: whether this one is, with this many shelves. */
  inModel?: (part: string, shelves: number, step: ManualStep) => boolean
  /** Everything the build needs, for the cabinet and number of shelves the user picked. */
  parts: (size: ManualSize, shelves: number) => ManualItem[]
  tools: string[]
  sizes: ManualSize[]
  steps: ManualStep[]
  /** Parts of the 3D model that hide the rest, which can be made see-through. */
  shell?: string[]
  /** More steps are on the way. */
  unfinished?: boolean
}

const CABINET = ["Back", "Bottom", "SideL", "SideR", "Top", "Bottom-Cover-Back", "Bottom-Cover-Front"]

const TOOLS = ["tool-top", "tool-front", "alignment-tool"]
/** From inside the cabinet at the left side panel, and from outside at the same panel. */
const INSIDE: Direction = [1, 0.12, 0.55]
const OUTSIDE: Direction = [-1, 0.2, 0.6]

const PENCIL = ["pencil", "pencil-wood", "pencil-lead"]
/** The pencil goes into the alignment tool, round along the edge of its hole, and out again. */
const MARKING: StepMotion = {
  seconds: 7.5,
  views: [
    { at: 0, glide: 0, camera: INSIDE, focus: TOOLS },
    { at: 1.6, glide: 1.4, camera: [0.8, 0.3, 0.75], focus: ["alignment-tool"], span: 0.13 },
    { at: 7.5, glide: 1.4, camera: INSIDE, focus: TOOLS },
  ],
  tracks: [
    {
      parts: PENCIL,
      keys: [
        { at: 0.6, offset: [0.22, 0, 0] },
        { at: 2.2, offset: [0, 0, 0] },
        { at: 2.5, offset: [0, 0, 0], lean: 2.6, spin: 0.1 },
        { at: 5, offset: [0, 0, 0], lean: 2.6, swirl: 4, spin: 0.6 },
        { at: 5.3, offset: [0, 0, 0], swirl: 4, spin: 0.6 },
        { at: 6.4, offset: [0.22, 0, 0], swirl: 4, spin: 0.6 },
      ],
    },
  ],
  reveals: [{ part: "pencil-mark", from: 2.5 }],
}

/** A side panel is 18 mm thick; the saw goes halfway from each side. */
const PANEL = 0.018
/** Halfway from the inside, round to the outside, and the rest from there. */
const DRILLING: StepMotion = {
  seconds: 14,
  views: [
    { at: 0, glide: 0, camera: INSIDE, focus: TOOLS },
    { at: 1.4, glide: 1.2, camera: [0.75, 0.25, 0.8], focus: ["hole-left"], span: 0.2 },
    { at: 7.6, glide: 2, camera: OUTSIDE, focus: ["hole-left"], span: 0.2 },
    { at: 14, glide: 1.8, camera: INSIDE, focus: TOOLS },
  ],
  tracks: [
    {
      parts: ["drill", "drill-dark"],
      keys: [
        { at: 0.6, offset: [0.25, 0, 0] },
        { at: 1.8, offset: [0.024, 0, 0] },
        { at: 2.1, offset: [0.024, 0, 0] },
        { at: 4.6, offset: [-PANEL / 2, 0, 0] },
        { at: 5.7, offset: [0.25, 0, 0] },
      ],
    },
    {
      parts: ["hole-saw", "hole-saw-slots"],
      keys: [
        { at: 0.6, offset: [0.25, 0, 0] },
        { at: 1.8, offset: [0.024, 0, 0] },
        { at: 2.1, offset: [0.024, 0, 0] },
        { at: 4.6, offset: [-PANEL / 2, 0, 0], spin: 5 },
        { at: 5.7, offset: [0.25, 0, 0], spin: 7 },
      ],
    },
    {
      parts: ["drill", "drill-dark"],
      keys: [
        { at: 7, offset: [-PANEL - 0.25, 0, 0], fromOutside: true },
        { at: 8.2, offset: [-PANEL - 0.024, 0, 0], fromOutside: true },
        { at: 8.5, offset: [-PANEL - 0.024, 0, 0], fromOutside: true },
        { at: 11, offset: [-PANEL / 2, 0, 0], fromOutside: true },
        { at: 12.1, offset: [-PANEL - 0.25, 0, 0], fromOutside: true },
      ],
    },
    {
      parts: ["hole-saw", "hole-saw-slots"],
      keys: [
        { at: 7, offset: [-PANEL - 0.25, 0, 0], fromOutside: true },
        { at: 8.2, offset: [-PANEL - 0.024, 0, 0], fromOutside: true },
        { at: 8.5, offset: [-PANEL - 0.024, 0, 0], fromOutside: true },
        { at: 11, offset: [-PANEL / 2, 0, 0], spin: 5, fromOutside: true },
        { at: 12.1, offset: [-PANEL - 0.25, 0, 0], spin: 7, fromOutside: true },
      ],
    },
  ],
  reveals: [
    { part: "pencil-mark", from: 0, to: 4 },
    { part: "cut-inside", from: 4, to: 11 },
    { part: "cut-outside", from: 3.6, to: 11 },
    { part: "hole-left", from: 11 },
  ],
}

/** The chains and then the electrics box are put together on a table, so what is already built is out of the picture. */
function withChain(steps: ManualStep[]): ManualStep[] {
  const cabinet = steps.flatMap((step) => step.adds ?? [])
  const shown = (some: ManualStep[]) => some.flatMap((step) => [...(step.adds ?? []), ...(step.shows ?? [])])
  const chain = [...steps, ...chainSteps(cabinet)]
  const electrics = [...chain, ...electricsSteps(shown(chain), cabinet)]
  return [...electrics, ...hangChainSteps(shown(electrics), cabinet)]
}

export const ASSEMBLY_MANUALS: AssemblyManual[] = [
  {
    id: "pax-cabinet-carousel",
    title: "PAX cabinet carousel",
    description: "Build the filament carousel that fits inside an IKEA PAX cabinet, from the empty cabinet to the finished unit.",
    minShelves: 4,
    inModel: chainInModel,
    parts: (size, shelves) => [
      { name: "IKEA PAX frame", quantity: 1, note: `${size.label}, 58 cm deep, assembled` },
      { name: "Shelf end", quantity: shelves * 2 },
      { name: "Shelf tube", quantity: shelves * 3, note: `20 mm thick, ${size.tubeLength} mm long` },
      { name: "Curved shelf support", quantity: shelves },
      { name: "Shelf arm, top", quantity: shelves * 2, note: "Shelf-Chain-Link-Arm-Top, reaches down to the shelf below" },
      { name: "Shelf arm, bottom", quantity: shelves * 2, note: "Shelf-Chain-Link-Arm-Bottom, reaches up to the shelf above" },
      { name: "Bearing 625-2RS", quantity: shelves * 2, note: "5 x 16 x 5 mm, one in each shelf end" },
      { name: "Bearing-Washer, 3D printed", quantity: shelves * 2, note: "the thin ring under the 625 bearing" },
      { name: "Bushing in front of the 625 bearing", quantity: shelves * 2 },
      { name: "Hex socket screw, M5 x 25 mm, DIN 912", quantity: shelves * 2, note: "through the ends of the shelf arms, where the shelves hang" },
      { name: "Wood screw, 3 x 25 mm, pan head", quantity: 2, note: "for the home sensor" },
      { name: "Wood screw, 3 x 10 mm, pan head", quantity: shelves * 6, note: "one through each tube's cup, at both ends of the shelf" },
      { name: "Threadlocker, medium strength", quantity: 1, note: "for the screws the shelves hang by" },
      { name: "Aluminium foil", quantity: 1, note: "a small piece on the chain, for the home sensor" },
      ...((tall) => [
        { name: "Chain guide, 3D printed", quantity: tall ? 16 : 12, note: tall ? "upper, two middle and lower, front and back, on each side" : "upper, middle and lower, front and back, on each side" },
        { name: "Torx wood screw with a flat underside, 4 x 20 mm", quantity: tall ? 88 : 68, note: "for the chain guides" },
      ])(size.id.endsWith("x236")),
      { name: "Double-sided tape", quantity: 1, note: "small pieces, to hold the chain guides while they are screwed on" },
      ...chainParts(shelves),
      { name: "Idle sprocket", quantity: 2, note: "19 teeth, at the bottom" },
      { name: "Bearing 6001-2RS", quantity: 2, note: "12 x 28 x 8 mm, one in each idle sprocket" },
      { name: "Idle-Axle mountLower", quantity: 2, note: "3D printed, one for each idle sprocket" },
      { name: "Hexagon bolt, M12 x 25 mm", quantity: 2, note: "the axle of each idle sprocket" },
      { name: "Shaft collar, 12 mm", quantity: 2, note: "30 mm across and 10 mm wide, with its two screws" },
      { name: "Torx wood screw with a flat underside, 4 x 25 mm", quantity: 8, note: "four for each idle mount" },
      ...MOTOR_UNIT_PARTS,
      ...ELECTRICS_PARTS,
    ],
    tools: [
      "Drill",
      "Hole saw, 26 mm or larger",
      "Pencil",
      "Double-sided tape or a few small screws",
      "3D printed: 2 x Tool, 1 x Motor-Axle-Alignment-Tool and 1 x Hole-Guide",
      ...MOTOR_UNIT_TOOLS,
      ...CHAIN_TOOLS,
      ...HANG_CHAIN_TOOLS,
      ...ELECTRICS_TOOLS,
    ],
    sizes: [
      {
        id: "75x201",
        label: "75 x 201 cm",
        measures: "74.8 x 201.2 x 58 cm",
        maxShelves: 9,
        tubeLength: 605,
        bytes: 14299640,
        sha256: "d4bfe4ffde18ccfd7aa46d2cfedf7e449ec8d48a2493baac459d6de061285231",
      },
      {
        id: "100x201",
        label: "100 x 201 cm",
        measures: "99.8 x 201.2 x 58 cm",
        maxShelves: 9,
        tubeLength: 855,
        bytes: 14299916,
        sha256: "f768341b0a89667195e36c04f90aff0ab818ab2da493c573272272364cddbeaf",
      },
      {
        id: "75x236",
        label: "75 x 236 cm",
        measures: "74.8 x 236.4 x 58 cm",
        maxShelves: 11,
        tubeLength: 605,
        bytes: 14854940,
        sha256: "d0ec856d542197c54caa4ceaf73a3487406aae26b796933738756109f568292c",
      },
      {
        id: "100x236",
        label: "100 x 236 cm",
        measures: "99.8 x 236.4 x 58 cm",
        maxShelves: 11,
        tubeLength: 855,
        bytes: 14855224,
        sha256: "dc501b0fc4d4ef9235aec4fac4d02e6c573b925c7b1b02696c1abf4dfa5ecd14",
      },
    ],
    shell: CABINET,
    unfinished: true,
    steps: withChain([
      {
        title: "Start with the assembled cabinet",
        adds: CABINET,
        camera: [0.5, 0.25, 1],
        instructions: [
          "Assemble the PAX frame by following the instructions that came with it.",
          "Place it where the carousel will stand, and make sure it is level.",
          "Make sure you can reach the outside of both side panels. You will drill through them.",
          "Leave it empty: no shelves, rails or drawers.",
        ],
        warning: "Fasten the cabinet to the wall, as its instructions describe. A tall cabinet can tip over.",
      },
      {
        title: "Mark the holes for the top sprockets",
        shows: [...TOOLS, "pencil-mark"],
        hides: ["SideR"],
        motion: MARKING,
        camera: INSIDE,
        focus: TOOLS,
        parts: [
          { name: "Tool", quantity: 2, note: "3D printed, blue and green in the picture" },
          { name: "Motor-Axle-Alignment-Tool", quantity: 1, note: "3D printed, yellow in the picture" },
        ],
        instructions: [
          "Start on the inside of the left side panel. Hold the first Tool (blue) flat against the panel, tight against the inside of the top. Its short side points down.",
          "Hold the second Tool (green) against the same panel, lower down, with its edge flush with the front opening. Its long side points inwards.",
          "Put the Motor-Axle-Alignment-Tool (yellow) in the corner between them, tight against both.",
          "Keep it in place with double-sided tape on its back, or with screws through its slots.",
          "Mark the panel with a pencil in the middle of the round hole. The mark should be about 216 mm below the inside of the top and 287 mm from the front opening.",
          "Remove the tools and do the same on the right side panel.",
        ],
      },
      {
        title: "Drill the holes for the top sprockets",
        adds: ["hole-left", "hole-right"],
        hides: ["SideR", "hole-right"],
        motion: DRILLING,
        camera: INSIDE,
        focus: TOOLS,
        instructions: [
          "Use a hole saw of 26 mm or larger. 25 mm is a very tight fit for the hub.",
          "Put the centre drill on the mark and drill halfway through the panel from the inside. The centre drill has to go all the way through, so that it shows the middle on the outside.",
          "Finish the hole from the outside, with the centre drill in the same small hole. This keeps the surface from chipping on both sides.",
          "Do the same on the other side panel.",
        ],
        warning: "Wear safety glasses, and check that nothing is behind the panel before you drill.",
      },
      ...motorUnitSteps([...CABINET, "hole-left", "hole-right"]),
      ...mountingSteps(),
      axleCoverStep([...CABINET, "hole-left", "hole-right"]),
      topSprocketStep([...CABINET, "hole-left", "hole-right"]),
      sprocketOnShaftStep(),
    ]),
  },
]

/** The name of a model file, both where it is downloaded from and on the device. */
export function manualFile(manual: AssemblyManual, size: ManualSize): string {
  return `${manual.id}-${size.id}-${size.sha256.slice(0, 8)}.glb`
}
