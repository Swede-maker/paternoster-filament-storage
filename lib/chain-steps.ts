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

const BENCH_INSERTS = ["bench-insert-1", "bench-insert-2"]
/** An insert put on its hole from above, and melted in until it is flush, from `start`. */
const insertTrack = (part: string, start: number, end: number): Track => ({
  parts: [part],
  keys: [
    { at: start, offset: [0, 0.035, 0] },
    { at: start + 0.8, offset: [0, 0.004, 0] },
    { at: start + 1.6, offset: [0, 0.004, 0] },
    { at: start + 2.8, offset: [0, 0, 0] },
    { at: end, offset: [0, 0, 0] },
  ],
})

/** The iron is drawn on the first insert; `along` takes it to the second. */
const press = (start: number, along: number): MotionKey[] => [
  { at: start, offset: [along, 0.03, 0] },
  { at: start + 0.6, offset: [along, 0.004, 0] },
  { at: start + 0.8, offset: [along, 0.004, 0] },
  { at: start + 2, offset: [along, 0, 0] },
  { at: start + 2.5, offset: [along, 0.03, 0] },
]

const PRESS_INSERTS: StepMotion = {
  seconds: 9.5,
  views: [{ at: 0, glide: 0, camera: [0.35, 0.9, 0.8], focus: ["bench-plate"], span: 0.075 }],
  tracks: [
    insertTrack(BENCH_INSERTS[0], 0.4, 9.5),
    insertTrack(BENCH_INSERTS[1], 3.6, 9.5),
    {
      parts: ["insert-iron"],
      keys: [{ at: 1, offset: [0, 0.08, 0] }, ...press(1.6, 0), ...press(4.8, PITCH), { at: 8.6, offset: [PITCH, 0.1, 0] }],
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
  /** The counts are for the left and the right chain together. */
  const forBoth = (list: (shelves: number) => ManualItem[]) => (shelves: number) =>
    list(shelves).map((item) => ({ ...item, note: item.note ? `${item.note}, for both chains` : "for both chains" }))
  return [
    {
      title: "Melt the heat inserts into the chain plates",
      shows: ["bench-plate", ...BENCH_INSERTS],
      hides: earlier,
      motion: PRESS_INSERTS,
      camera: [0.35, 0.9, 0.8],
      focus: ["bench-plate"],
      parts: forBoth((shelves) => [
        ...some(["Chain plate with heat inserts"], { "Chain plate with heat inserts": "blue in the picture" })(shelves),
        { name: "Heat insert, M5 x 4 x 7 mm", quantity: shelves * 16, note: "two in each blue plate" },
      ]),
      instructions: [
        "Heat the soldering iron with its tip for heat inserts, to the temperature the inserts are made for.",
        "Lay a blue chain plate flat on the table, with the face that will point away from the bushings upwards.",
        "Put an insert on each of its two holes.",
        "Melt them in with the iron, straight down, until they are flush with the plate. Lift the iron straight up.",
        "Do the same with all the blue plates, and let them cool before you screw into them.",
      ],
      warning: "The iron and the inserts are hot. Do not touch them until they have cooled.",
    },
    {
      title: "Put the chain together",
      adds: [...PIECE, ...PLATE_INSERTS, ...BUSHINGS, ...SCREWS.flatMap(screw)],
      hides: earlier,
      motion: BUILD_CHAIN,
      camera: [0.8, 0.35, 1],
      focus: PIECE,
      parts: forBoth(some(["Chain plate, inner", "Chain plate, outer", "Chain bushing", "Cross recess screw, M5 x 30 mm, DIN 7985"], {
        "Chain plate, inner": "light grey in the picture",
        "Chain plate, outer": "dark grey in the picture",
        "Cross recess screw, M5 x 30 mm, DIN 7985": "",
      })),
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
      adds: [ARM_PLATE, ...ARMS, ...ARM_INSERTS, ...LONG_SCREWS.flatMap(screw)],
      hides: earlier,
      motion: FASTEN_ARMS,
      camera: [0.9, 0.3, 0.9],
      focus: ARM_JOINT,
      parts: forBoth((shelves) => [
        ...some(["Chain plate for the shelf arms", "Shelf arm, upper", "Shelf arm, lower", "Cross recess screw, M5 x 40 mm, DIN 7985"], {
          "Chain plate for the shelf arms": "purple in the picture",
        })(shelves),
        { name: "Heat insert, M5 x 4 x 7 mm", quantity: shelves * 4, note: "one in each shelf arm" },
      ]),
      instructions: [
        "First melt a heat insert into each shelf arm, in the hole at the end that goes on the chain. Put it in from the arm's outer side, the side that will point away from the chain.",
        "Do this each time you reach a purple plate while you build the chain. The arms can not be fastened once the chain hangs in the cabinet.",
        "Put the purple plate on the link, where a blue one would have been.",
        "On its lower hole, put the arm that reaches down to the shelf below. On its upper hole, the arm that reaches up to the shelf above. Their inserts point away from the chain.",
        "Screw an M5 x 40 mm screw through each of the two joints, from the side panel side, through the chain and the purple plate into the insert in the arm.",
        "Tighten them in the same way as the other joints.",
      ],
    },
  ]
}
