/**
 * The steps where the two chains are put together on a table, with the shelf arms.
 * The 3D view shows a short piece of the left chain: links 1 to 5 round the plate for the arms.
 */
import type { Direction, ManualItem, ManualStep, MotionKey, StepMotion } from "./assembly-manuals"

type Track = StepMotion["tracks"][number]

/** Between two pins of the chain, in metres. */
const PITCH = 0.034565

const INNER_LINKS = [1, 3, 5]
const plates = (links: number[], side: "wall" | "shelf") => links.map((link) => `chain-plate-${link}-${side}`)
const BUSHINGS = [1, 2, 3, 4, 5, 6].map((pin) => `chain-bushing-${pin}`)
const INSERT_PLATE = "chain-plate-2-shelf"
const PLATE_INSERTS = ["chain-insert-2", "chain-insert-3"]
const ARM_INSERTS = ["arm-insert-4", "arm-insert-5"]
const ARMS = ["shelf-arm-upper", "shelf-arm-lower"]
const ARM_PLATE = "chain-arm-plate"
const screw = (name: string) => [name, `${name}-cross`]
const SCREWS = ["chain-screw-2", "chain-screw-3"]
const LONG_SCREWS = ["chain-long-screw-4", "chain-long-screw-5"]

/** Comes from `offset`, and then stays in its place until the end. */
const arrives = (parts: string[], offset: Direction, from: number, to: number, end: number): Track => ({
  parts,
  keys: [
    { at: from, offset },
    { at: to, offset: [0, 0, 0] },
    { at: end, offset: [0, 0, 0] },
  ],
})

/** An insert put on its hole, and pressed in until it is flush, from `start`. */
const insertTrack = (part: string, start: number, end: number): Track => ({
  parts: [part],
  keys: [
    { at: start, offset: [0.035, 0, 0] },
    { at: start + 0.8, offset: [0.004, 0, 0] },
    { at: start + 1.6, offset: [0.004, 0, 0] },
    { at: start + 2.8, offset: [0, 0, 0] },
    { at: end, offset: [0, 0, 0] },
  ],
})

/** The iron is drawn on the first insert of the blue plate; `dx` and `up` take it to the others. */
const press = (start: number, dx: number, up: number): MotionKey[] => [
  { at: start, offset: [dx + 0.03, up, 0] },
  { at: start + 0.6, offset: [dx + 0.004, up, 0] },
  { at: start + 0.8, offset: [dx + 0.004, up, 0] },
  { at: start + 2, offset: [dx, up, 0] },
  { at: start + 2.5, offset: [dx + 0.03, up, 0] },
]
/** The arms' inserts are 12 mm further from the chain than the plate's. */
const ARM_FACE = 0.012

const PRESS_INSERTS: StepMotion = {
  seconds: 16,
  views: [
    { at: 0, glide: 0, camera: [1, 0.35, 0.6], focus: [INSERT_PLATE], span: 0.075 },
    { at: 8.4, glide: 1.6, camera: [1, 0.35, 0.6], focus: ARM_INSERTS, span: 0.11 },
    { at: 16, glide: 1.6, camera: [1, 0.35, 0.6], focus: [INSERT_PLATE, ...ARMS] },
  ],
  tracks: [
    insertTrack(PLATE_INSERTS[0], 0.4, 16),
    insertTrack(PLATE_INSERTS[1], 3.6, 16),
    insertTrack(ARM_INSERTS[0], 7.6, 16),
    insertTrack(ARM_INSERTS[1], 10.8, 16),
    {
      parts: ["insert-iron"],
      keys: [
        { at: 1, offset: [0.08, 0, 0] },
        ...press(1.6, 0, 0),
        ...press(4.8, 0, PITCH),
        ...press(8.8, ARM_FACE, 2 * PITCH),
        ...press(12, ARM_FACE, 3 * PITCH),
        { at: 15, offset: [0.1, 3 * PITCH, 0] },
      ],
    },
  ],
  reveals: [],
}

/** Through the plates and the bushing, with the tip against the insert; then a turn or two. */
const screwTrack = (name: string, start: number, touching: number, end: number): Track => ({
  parts: screw(name),
  keys: [
    { at: start, offset: [-0.07, 0, 0] },
    { at: start + 1, offset: [touching, 0, 0] },
    { at: start + 1.4, offset: [touching, 0, 0] },
    { at: start + 2.8, offset: [0, 0, 0], spin: 3 },
    { at: end, offset: [0, 0, 0], spin: 3 },
  ],
})

const PIECE = [...plates(INNER_LINKS, "wall"), ...plates(INNER_LINKS, "shelf"), INSERT_PLATE, ...plates([2, 4], "wall")]
const BUILD_CHAIN: StepMotion = {
  seconds: 15,
  views: [
    { at: 0, glide: 0, camera: [0.8, 0.35, 1], focus: PIECE, span: 0.13 },
    { at: 7.4, glide: 1.4, camera: [-0.9, 0.3, 0.8], focus: SCREWS, span: 0.12 },
    { at: 15, glide: 1.6, camera: [0.8, 0.35, 1], focus: PIECE, span: 0.13 },
  ],
  tracks: [
    arrives(plates([2, 4], "wall"), [-0.05, 0, 0], 0.4, 1.4, 15),
    arrives(plates(INNER_LINKS, "wall"), [-0.05, 0, 0], 1, 2, 15),
    ...BUSHINGS.map((part, i) => arrives([part], [0, 0, 0.05], 2.2 + i * 0.15, 3 + i * 0.15, 15)),
    arrives(plates(INNER_LINKS, "shelf"), [0.05, 0, 0], 4, 5, 15),
    arrives([INSERT_PLATE, ...PLATE_INSERTS], [0.05, 0, 0], 5.2, 6.2, 15),
    // The tip goes 3 mm into the plate with the insert.
    screwTrack(SCREWS[0], 7, -0.003, 15),
    screwTrack(SCREWS[1], 9, -0.003, 15),
  ],
  reveals: [],
}

const ARM_JOINT = [ARM_PLATE, ...ARMS, ...ARM_INSERTS]
const FASTEN_ARMS: StepMotion = {
  seconds: 14,
  views: [
    { at: 0, glide: 0, camera: [0.9, 0.3, 0.9], focus: ARM_JOINT },
    { at: 6, glide: 1.4, camera: [-0.9, 0.3, 0.8], focus: LONG_SCREWS, span: 0.12 },
    { at: 14, glide: 1.6, camera: [0.9, 0.3, 0.9], focus: ARM_JOINT },
  ],
  tracks: [
    arrives([ARM_PLATE], [0.06, 0, 0], 0.4, 1.6, 14),
    arrives([ARMS[0], ARM_INSERTS[0]], [0.07, 0, 0], 1.8, 3, 14),
    arrives([ARMS[1], ARM_INSERTS[1]], [0.07, 0, 0], 3.2, 4.4, 14),
    // The tip goes 1 mm into the insert in the arm.
    screwTrack(LONG_SCREWS[0], 5.6, -0.004, 14),
    screwTrack(LONG_SCREWS[1], 7.6, -0.004, 14),
  ],
  reveals: [],
}

/** For both chains and the number of shelves the user picked. */
export const chainParts = (shelves: number): ManualItem[] => [
  { name: "Chain plate, inner", quantity: shelves * 20, note: "Cain-Link-Chamfer, 3D printed" },
  { name: "Chain plate, outer", quantity: shelves * 10, note: "Cain-Link, 3D printed" },
  { name: "Chain plate with heat inserts", quantity: shelves * 8, note: "Cain-Link-Heatinsert, 3D printed" },
  { name: "Chain plate for the shelf arms", quantity: shelves * 2, note: "Cain-Link-Heatinsert-Arm-Mount, 3D printed" },
  { name: "Chain bushing", quantity: shelves * 20, note: "Cain-Link-Bushing, 3D printed" },
  { name: "Heat insert, M5 x 4 x 7 mm", quantity: shelves * 20, note: "16 for each shelf in the chain plates, 4 in the shelf arms" },
  { name: "Cross recess screw, M5 x 30 mm, DIN 7985", quantity: shelves * 16, note: "for the chain" },
  { name: "Cross recess screw, M5 x 40 mm, DIN 7985", quantity: shelves * 4, note: "for the shelf arms" },
]

/** Listed with the shelves; here only for the step where they get their inserts. */
const armParts = (shelves: number): ManualItem[] => [
  { name: "Shelf arm, upper", quantity: shelves * 2 },
  { name: "Shelf arm, lower", quantity: shelves * 2 },
]

export const CHAIN_TOOLS = ["Soldering iron with a tip for heat inserts"]

/** @param earlier what the steps before have put in the model, which is not on the table */
export function chainSteps(earlier: string[]): ManualStep[] {
  const some = (names: string[], notes: Record<string, string>) => (shelves: number) =>
    [...chainParts(shelves), ...armParts(shelves)].filter((item) => names.includes(item.name)).map((item) => ({ ...item, note: notes[item.name] ?? item.note }))
  return [
    {
      title: "Press the heat inserts into the chain plates and the arms",
      adds: [INSERT_PLATE, ...PLATE_INSERTS, ...ARMS, ...ARM_INSERTS],
      hides: earlier,
      motion: PRESS_INSERTS,
      camera: [1, 0.35, 0.6],
      focus: [INSERT_PLATE, ...ARMS],
      parts: some(["Chain plate with heat inserts", "Shelf arm, upper", "Shelf arm, lower", "Heat insert, M5 x 4 x 7 mm"], {
        "Chain plate with heat inserts": "blue in the picture",
      }),
      instructions: [
        "Heat the soldering iron with its tip for heat inserts, to the temperature the inserts are made for.",
        "Put an insert on each of the two holes in a blue chain plate, on the face that will point away from the bushings.",
        "Press it straight down with the iron until it is flush with the plate. Lift the iron straight up.",
        "Press one insert into each shelf arm, in the hole at the end that goes on the chain. Press it in from the arm's outer side, the side that points away from the chain.",
        "Let the parts cool before you screw into them.",
      ],
      warning: "The iron and the inserts are hot. Do not touch them until they have cooled.",
    },
    {
      title: "Put the chain together",
      adds: [...plates(INNER_LINKS, "wall"), ...plates(INNER_LINKS, "shelf"), ...plates([2, 4], "wall"), ...BUSHINGS, ...SCREWS.flatMap(screw)],
      hides: [...earlier, ...ARMS, ...ARM_INSERTS],
      motion: BUILD_CHAIN,
      camera: [0.8, 0.35, 1],
      focus: PIECE,
      parts: some(["Chain plate, inner", "Chain plate, outer", "Chain bushing", "Cross recess screw, M5 x 30 mm, DIN 7985"], {
        "Chain plate, inner": "light grey in the picture",
        "Chain plate, outer": "dark grey in the picture",
      }),
      instructions: [
        "Build the chains on a table. Each one has 10 links for every shelf.",
        "Each joint is, from the side panel inwards: the screw head, a dark outer plate, a light inner plate, a bushing, a light inner plate and a blue plate with heat inserts.",
        "Turn the inner plates so that their chamfer faces the bushings.",
        "Push an M5 x 30 mm screw through from the side of the dark plate and screw it into the insert. Stop when the plates sit together: every joint must still bend easily.",
        "Every tenth link has the purple plate for the shelf arms instead of a blue one. Fasten the arms there as the next step shows, before you go on.",
        "Build the chain for the right side as a mirror image: with the arms pointing the same way, its screw heads are on the other side.",
      ],
    },
    {
      title: "Fasten the shelf arms to the chain",
      adds: [ARM_PLATE, ...LONG_SCREWS.flatMap(screw)],
      hides: earlier,
      motion: FASTEN_ARMS,
      camera: [0.9, 0.3, 0.9],
      focus: ARM_JOINT,
      parts: some(["Chain plate for the shelf arms", "Cross recess screw, M5 x 40 mm, DIN 7985"], {
        "Chain plate for the shelf arms": "purple in the picture",
      }),
      instructions: [
        "Do this each time you reach a purple plate while you build the chain. The arms can not be fastened once the chain hangs in the cabinet.",
        "Put the purple plate on the link, where a blue one would have been.",
        "On its lower hole, put the arm that reaches down to the shelf below. On its upper hole, the arm that reaches up to the shelf above. Their inserts point away from the chain.",
        "Screw an M5 x 40 mm screw through each of the two joints, from the side panel side, through the chain and the purple plate into the insert in the arm.",
        "Tighten them in the same way as the other joints.",
      ],
    },
  ]
}
