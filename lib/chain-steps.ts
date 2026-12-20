/**
 * The steps where the two chains are put together on a table, with the shelf arms.
 * The 3D view shows one shelf's length of the left chain: links 1 to 10, the fourth with the plate for the arms.
 */
import type { Direction, ManualItem, ManualStep, MotionKey, StepMotion } from "./assembly-manuals"

type Track = StepMotion["tracks"][number]

/** Between two pins of the chain, in metres. */
const PITCH = 0.034565

const INNER_LINKS = [1, 3, 5, 7, 9]
const OUTER_LINKS = [2, 4, 6, 8, 10]
const BLUE_LINKS = [2, 6, 8, 10]
const plates = (links: number[], side: "wall" | "shelf") => links.map((link) => `chain-plate-${link}-${side}`)
const BUSHINGS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((pin) => `chain-bushing-${pin}`)
const BLUE_PLATES = plates(BLUE_LINKS, "shelf")
const INSERT_PINS = BLUE_LINKS.flatMap((link) => [link, link + 1])
const PLATE_INSERTS = INSERT_PINS.map((pin) => `chain-insert-${pin}`)
const ARM_INSERTS = ["arm-insert-4", "arm-insert-5"]
const ARMS = ["shelf-arm-upper", "shelf-arm-lower"]
const ARM_PLATE = "chain-arm-plate"
const screw = (name: string) => [name, `${name}-cross`]
/** Pin 4 and 5 are the joints at the plate for the arms; pin 11 waits for the next length. */
const SCREW_PINS = [2, 3, 6, 7, 8, 9, 10]
const SCREWS = SCREW_PINS.map((pin) => `chain-screw-${pin}`)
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

/** The blue plates come up against the screw tips, and the screws pull them in. */
const TOUCHING = 0.005
const ON_TIPS = 12.4
const SCREWED = 15.4
const BUILD_END = 19

const PIECE = [...plates(INNER_LINKS, "wall"), ...plates(INNER_LINKS, "shelf"), ...plates(OUTER_LINKS, "wall"), ...BLUE_PLATES]
/** The first blue link, where the camera looks at the screw tips. */
const FIRST_JOINT = ["chain-screw-2", "chain-screw-3"]
const BOTTLE = "threadlock-bottle"
const drop = (pin: number) => `threadlock-drop-${pin}`
/** A drop leaves the nozzle and stays on the tip until the plate covers it. */
const dropTrack = (pin: number, start: number): Track => ({
  parts: [drop(pin)],
  keys: [
    { at: start, offset: [0.006, 0, 0] },
    { at: start + 0.5, offset: [0, 0, 0] },
    { at: ON_TIPS, offset: [0, 0, 0] },
  ],
})
const BUILD_CHAIN: StepMotion = {
  seconds: BUILD_END,
  views: [
    { at: 0, glide: 0, camera: [0.8, 0.35, 1], focus: PIECE },
    { at: 6.4, glide: 1.4, camera: [0.9, 0.35, 0.55], focus: FIRST_JOINT, span: 0.1 },
    { at: 16, glide: 1.8, camera: [0.8, 0.35, 1], focus: PIECE },
  ],
  tracks: [
    arrives(plates(OUTER_LINKS, "wall"), [-0.05, 0, 0], 0.3, 1.3, BUILD_END),
    arrives(plates(INNER_LINKS, "wall"), [-0.05, 0, 0], 0.9, 1.9, BUILD_END),
    ...BUSHINGS.map((part, i) => arrives([part], [0, 0, 0.05], 2.1 + i * 0.1, 2.9 + i * 0.1, BUILD_END)),
    arrives(plates(INNER_LINKS, "shelf"), [0.05, 0, 0], 4, 5, BUILD_END),
    // Pushed through until the heads sit on the plates, the tips out on the other side.
    ...SCREWS.map((name, i): Track => ({
      parts: screw(name),
      keys: [
        { at: 5.2 + i * 0.12, offset: [-0.07, 0, 0] },
        { at: 6.2 + i * 0.12, offset: [0, 0, 0] },
        { at: SCREWED - 2, offset: [0, 0, 0] },
        { at: SCREWED, offset: [0, 0, 0], spin: 3 },
        { at: BUILD_END, offset: [0, 0, 0], spin: 3 },
      ],
    })),
    {
      parts: [BOTTLE],
      keys: [
        { at: 7.8, offset: [0.05, 0.03, 0] },
        { at: 8.6, offset: [0, 0, 0] },
        { at: 9.4, offset: [0, 0, 0] },
        { at: 10, offset: [0, PITCH, 0] },
        { at: 10.8, offset: [0, PITCH, 0] },
        { at: 11.6, offset: [0.05, PITCH + 0.03, 0] },
      ],
    },
    dropTrack(2, 8.8),
    dropTrack(3, 10.2),
    // The rest while the camera is on the first link.
    ...SCREW_PINS.slice(2).map((pin) => dropTrack(pin, 10.2)),
    {
      parts: [...BLUE_PLATES, ...PLATE_INSERTS],
      keys: [
        { at: 11.4, offset: [0.05, 0, 0] },
        { at: ON_TIPS, offset: [TOUCHING, 0, 0] },
        { at: SCREWED - 2, offset: [TOUCHING, 0, 0] },
        { at: SCREWED, offset: [0, 0, 0] },
        { at: BUILD_END, offset: [0, 0, 0] },
      ],
    },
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

export const CHAIN_TOOLS = ["Soldering iron with a tip for heat inserts", "Threadlocker, medium strength"]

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
      parts: forBoth(some(["Chain plate, inner", "Chain plate with heat inserts", "Chain plate, outer", "Chain bushing", "Cross recess screw, M5 x 30 mm, DIN 7985"], {
        "Chain plate, inner": "light grey in the picture",
        "Chain plate, outer": "dark grey in the picture",
        "Chain plate with heat inserts": "blue, from step 16",
        "Cross recess screw, M5 x 30 mm, DIN 7985": "",
      })),
      instructions: [
        "Build the chains on a table, one shelf's length at a time: 10 links on each chain. The picture shows one length.",
        "Each joint is, from the side panel inwards: the screw head, a dark outer plate, a light inner plate, a bushing, a light inner plate and a blue plate with heat inserts.",
        "Lay out the dark plates, the light inner plates with their chamfer towards the bushings, the bushings and the other inner plates.",
        "Push an M5 x 30 mm screw through each joint from the side of the dark plate, so that its end comes out on the other side.",
        "Put a drop of threadlocker on the end of each screw.",
        "Put the blue plates on with their inserts facing out, and screw the screws into the inserts. Stop when the plates sit together: every joint must still bend easily.",
        "The fourth link has the purple plate for the shelf arms instead of a blue one. Leave its two joints for the next step, and fasten the arms there before you go on.",
        "The top of the last link stays open. Join it to the first link of the next length in the same way.",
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
