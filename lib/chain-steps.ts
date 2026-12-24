/**
 * The steps where the two chains are put together on a table, with the shelf arms.
 * The 3D view shows one shelf's length of the left chain: links 1 to 10, the fourth with the plate for the arms.
 */
import type { Bend, Direction, ManualItem, ManualStep, MotionKey, StepMotion } from "./assembly-manuals"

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
const ARM_INSERTS = ["arm-insert-4", "arm-insert-5", "arm-insert-shelf"]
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

/** The iron is drawn on the first insert; `along` and `across` take it to the others. */
const press = (start: number, along: number, across = 0): MotionKey[] => [
  { at: start, offset: [along, 0.03, across] },
  { at: start + 0.6, offset: [along, 0.004, across] },
  { at: start + 0.8, offset: [along, 0.004, across] },
  { at: start + 2, offset: [along, 0, across] },
  { at: start + 2.5, offset: [along, 0.03, across] },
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

/** Turns, after the screws are tight: a little back, so that the joints still move. */
const BACK_OFF = 2.85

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
        // Until it is tight, and then back a little, so the joint can move.
        { at: SCREWED + 0.8, offset: [0, 0, 0], spin: BACK_OFF },
        { at: BUILD_END, offset: [0, 0, 0], spin: BACK_OFF },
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

/** On the table: the bottom arm at A, the top arm 80 mm further at B, turned over for C at its far end. */
const TABLE_ARMS = ["table-arm-bottom", "table-arm-top"]
const TABLE_INSERTS = ["table-insert-a", "table-insert-b", "table-insert-c"]
const TO_B: [number, number] = [0, 0.08]
const TO_C: [number, number] = [-0.1557, 0.03]
const TURNED = 9.4
const ARM_INSERTS_END = 15
/** The top arm is drawn turned over, as it ends up; until it is turned, it is half a turn back. */
const BACK = -0.5
const TURN_OVER: MotionKey[] = [
  { at: 7.4, offset: [0, 0, 0], spin: BACK },
  { at: 8, offset: [0, 0.045, 0], spin: BACK },
  { at: 8.8, offset: [0, 0.045, 0] },
  { at: TURNED, offset: [0, 0, 0] },
  { at: ARM_INSERTS_END, offset: [0, 0, 0] },
]
const ARM_INSERTS_ON_TABLE: StepMotion = {
  seconds: ARM_INSERTS_END,
  views: [
    { at: 0, glide: 0, camera: [0.3, 1, 0.6], focus: TABLE_ARMS },
    { at: 1.4, glide: 1.2, camera: [0.3, 1, 0.6], focus: TABLE_INSERTS.slice(0, 2), span: 0.12 },
    { at: 10.2, glide: 1.4, camera: [0.3, 1, 0.6], focus: ["table-insert-c"], span: 0.1 },
    { at: ARM_INSERTS_END, glide: 1.4, camera: [0.3, 1, 0.6], focus: TABLE_ARMS },
  ],
  tracks: [
    insertTrack(TABLE_INSERTS[0], 0.4, ARM_INSERTS_END),
    { parts: ["table-arm-top"], keys: [{ at: 0, offset: [0, 0, 0], spin: BACK }, ...TURN_OVER] },
    // B goes round with the arm it is in.
    { parts: [TABLE_INSERTS[1]], keys: [...insertTrack(TABLE_INSERTS[1], 3.6, 7).keys.map((key) => ({ ...key, spin: BACK })), ...TURN_OVER] },
    insertTrack(TABLE_INSERTS[2], 9.8, ARM_INSERTS_END),
    {
      parts: ["arm-iron"],
      keys: [
        { at: 1, offset: [0, 0.08, 0] },
        ...press(1.6, 0),
        ...press(4.8, ...TO_B),
        { at: 7.4, offset: [0.07, 0.12, TO_B[1]] },
        { at: 10.4, offset: [TO_C[0], 0.06, TO_C[1]] },
        ...press(11, ...TO_C),
        { at: 14.4, offset: [TO_C[0], 0.1, TO_C[1]] },
      ],
    },
  ],
  reveals: [],
}

const ARM_JOINT = [ARM_PLATE, ...ARMS, ...ARM_INSERTS]
const ARMS_ON = 9.4
const ARMS_TIGHT = 11.4
const FASTEN_END = 15
const longDrop = (pin: number, start: number): Track => ({
  parts: [`threadlock-drop-long-${pin}`],
  keys: [
    { at: start, offset: [0.006, 0, 0] },
    { at: start + 0.5, offset: [0, 0, 0] },
    { at: ARMS_ON, offset: [0, 0, 0] },
  ],
})
/** The arm comes up against the screw tip, and the screw pulls it in. Its tip ends 1 mm into the insert. */
const armTrack = (parts: string[], start: number): Track => ({
  parts,
  keys: [
    { at: start, offset: [0.07, 0, 0] },
    { at: ARMS_ON, offset: [0.001, 0, 0] },
    { at: ARMS_TIGHT - 1.6, offset: [0.001, 0, 0] },
    { at: ARMS_TIGHT, offset: [0, 0, 0] },
    { at: FASTEN_END, offset: [0, 0, 0] },
  ],
})
/** The bottle is drawn at the first M5 x 30 mm screw; the long screws stick out 10 mm further. */
const AT_LONG = 0.01
const FASTEN_ARMS: StepMotion = {
  seconds: FASTEN_END,
  views: [
    { at: 0, glide: 0, camera: [0.9, 0.3, 0.9], focus: [ARM_PLATE, ...LONG_SCREWS], span: 0.12 },
    { at: 3.4, glide: 1.2, camera: [-0.9, 0.3, 0.8], focus: LONG_SCREWS, span: 0.12 },
    { at: 4.8, glide: 1.2, camera: [0.9, 0.35, 0.55], focus: LONG_SCREWS, span: 0.1 },
    { at: 9.6, glide: 1.4, camera: [0.9, 0.3, 0.9], focus: ARM_JOINT },
    { at: FASTEN_END, glide: 1.2, camera: [0.9, 0.3, 0.9], focus: ARM_JOINT },
  ],
  tracks: [
    arrives([ARM_PLATE], [0.06, 0, 0], 0.4, 1.6, FASTEN_END),
    // Through the chain and the purple plate, before the arms go on.
    ...LONG_SCREWS.map((name, i): Track => ({
      parts: screw(name),
      keys: [
        { at: 2 + i * 0.3, offset: [-0.08, 0, 0] },
        { at: 3 + i * 0.3, offset: [0, 0, 0] },
        { at: ARMS_TIGHT - 1.6, offset: [0, 0, 0] },
        { at: ARMS_TIGHT, offset: [0, 0, 0], spin: 3 },
        { at: ARMS_TIGHT + 0.8, offset: [0, 0, 0], spin: BACK_OFF },
        { at: FASTEN_END, offset: [0, 0, 0], spin: BACK_OFF },
      ],
    })),
    {
      parts: [BOTTLE],
      keys: [
        { at: 4.6, offset: [AT_LONG + 0.05, 2 * PITCH + 0.03, 0] },
        { at: 5.3, offset: [AT_LONG, 2 * PITCH, 0] },
        { at: 6, offset: [AT_LONG, 2 * PITCH, 0] },
        { at: 6.6, offset: [AT_LONG, 3 * PITCH, 0] },
        { at: 7.3, offset: [AT_LONG, 3 * PITCH, 0] },
        { at: 8, offset: [AT_LONG + 0.05, 3 * PITCH + 0.03, 0] },
      ],
    },
    longDrop(4, 5.4),
    longDrop(5, 6.8),
    armTrack([ARMS[0], ARM_INSERTS[0], ARM_INSERTS[2]], 7.6),
    armTrack([ARMS[1], ARM_INSERTS[1]], 8.2),
  ],
  reveals: [],
}

/** For both chains and the number of shelves the user picked. */
export const chainParts = (shelves: number): ManualItem[] => [
  { name: "Chain plate, inner", quantity: shelves * 20, note: "Chain-Link-Chamfer, 3D printed" },
  { name: "Chain plate, outer", quantity: shelves * 10, note: "Chain-Link, 3D printed" },
  { name: "Chain plate with heat inserts", quantity: shelves * 8, note: "Chain-Link-Heatinsert, 3D printed" },
  { name: "Chain plate for the shelf arms", quantity: shelves * 2, note: "Chain-Link-Heatinsert-Arm-Mount, 3D printed" },
  { name: "Chain bushing", quantity: shelves * 20, note: "Chain-Link-Bushing, 3D printed" },
  { name: "Heat insert, M5 x 4 x 7 mm", quantity: shelves * 22, note: "16 for each shelf in the chain plates, 6 in the shelf arms" },
  { name: "Cross recess screw, M5 x 30 mm, DIN 7985", quantity: shelves * 16, note: "for the chain" },
  { name: "Cross recess screw, M5 x 40 mm, DIN 7985", quantity: shelves * 4, note: "for the shelf arms" },
]

/** Listed with the shelves; here only for the step where they get their inserts. */
const armParts = (shelves: number): ManualItem[] => [
  { name: "Shelf arm, top", quantity: shelves * 2, note: "Shelf-Chain-Link-Arm-Top, reaches down to the shelf below" },
  { name: "Shelf arm, bottom", quantity: shelves * 2, note: "Shelf-Chain-Link-Arm-Bottom, reaches up to the shelf above" },
]

export const CHAIN_TOOLS = ["Soldering iron with a tip for heat inserts", "Threadlocker, medium strength"]

/** @param earlier what the steps before have put in the model, which is not on the table */
/** Of one section, and where its first pin is, in the model's metres. */
const SECTION = 10 * PITCH
const FIRST_PIN: Direction = [0, 0.460345, 0.3952]
/** The most sections any of the cabinets takes: one for each shelf. */
const MOST_SECTIONS = 11
const SECTION_PREFIX = /^section-(\d+)-(.+)$/
/** The joint screw in a section's top end joins it to the next one. */
const JOINT_SCREW = "chain-screw-11"
const inSection = (k: number, name: string) => (k === 1 ? name : `section-${k}-${name}`)

/** The model has a row of sections; only as many as there are shelves are shown. The last one's joint screw closes the loop, in a step that bends them into a ring. */
export function chainInModel(name: string, shelves: number, step: ManualStep) {
  // The right chain is the left one mirrored, with the same names after its prefix.
  const left = name.startsWith("right-") ? name.slice("right-".length) : name
  const match = SECTION_PREFIX.exec(left)
  const k = match ? Number(match[1]) : 1
  const own = match ? match[2] : left
  if (k > shelves) return false
  return !own.startsWith(JOINT_SCREW) || k < shelves || Boolean(step.bend)
}

const SECTION_SECONDS = 0.9
const joinTracks = (section: string[]): Track[] =>
  Array.from({ length: MOST_SECTIONS - 1 }, (_, i) => {
    const k = i + 2
    const start = 0.6 + i * SECTION_SECONDS
    const end = 1 + MOST_SECTIONS * SECTION_SECONDS + 2
    const tracks: Track[] = [
      // From above, its first inner link into the open end of the section below.
      arrives(section.map((name) => inSection(k, name)), [0, 0.12, 0], start, start + 0.6, end),
      {
        parts: screw(inSection(k - 1, JOINT_SCREW)),
        keys: [
          { at: start + 0.6, offset: [-0.06, 0, 0] },
          { at: start + 1, offset: [0, 0, 0] },
          { at: start + 1.6, offset: [0, 0, 0], spin: 3 },
          { at: start + 2, offset: [0, 0, 0], spin: BACK_OFF },
          { at: end, offset: [0, 0, 0], spin: BACK_OFF },
        ],
      },
    ]
    return tracks
  }).flat()

export function chainSteps(earlier: string[]): ManualStep[] {
  const chainAdds = [...PIECE, ...PLATE_INSERTS, ...BUSHINGS, ...SCREWS.flatMap(screw)]
  /** A whole section, as the steps before build it. */
  const section = [...chainAdds, ARM_PLATE, ...ARMS, ...ARM_INSERTS, ...LONG_SCREWS.flatMap(screw)]
  const everySection = Array.from({ length: MOST_SECTIONS }, (_, i) => inSection(i + 1, "chain-plate-1-wall"))
  /** The sections as the sides of a regular polygon, the first one where it is, the ring bending away from the arms. */
  const ring = (shelves: number): Bend[] => {
    const turn = (2 * Math.PI) / shelves
    let corner: [number, number] = [FIRST_PIN[1], FIRST_PIN[2]]
    return Array.from({ length: shelves }, (_, i) => {
      const pivot: Direction = [0, FIRST_PIN[1] + i * SECTION, FIRST_PIN[2]]
      const bend: Bend = {
        parts: [...section, ...screw(JOINT_SCREW)].map((name) => inSection(i + 1, name)),
        pivot,
        turn: -i * turn,
        move: [0, corner[0] - pivot[1], corner[1] - pivot[2]],
      }
      corner = [corner[0] + SECTION * Math.cos(i * turn), corner[1] - SECTION * Math.sin(i * turn)]
      return bend
    })
  }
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
      adds: chainAdds,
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
        "Build the chains on a table, one section at a time: a section is 10 links, one for each shelf. The picture shows one section.",
        "Each joint is, from the side panel inwards: the screw head, a dark outer plate, a light inner plate, a bushing, a light inner plate and a blue plate with heat inserts.",
        "Lay out the dark plates, the light inner plates with their chamfer towards the bushings, the bushings and the other inner plates.",
        "Push an M5 x 30 mm screw through each joint from the side of the dark plate, so that its end comes out on the other side.",
        "Put a drop of threadlocker on the end of each screw.",
        "Put the blue plates on with their inserts facing out, and screw the screws into the inserts until you feel them get tight. Then turn each one back a little, so that the joint can still move freely.",
        "The fourth link has the purple plate for the shelf arms instead of a blue one. Leave its two joints for the next step, and fasten the arms there before you go on.",
        "The top of the last link stays open. The sections are joined together when all of them are built.",
        "Build the chain for the right side as a mirror image: with the arms pointing the same way, its screw heads are on the other side.",
      ],
    },
    {
      title: "Melt the heat inserts into the shelf arms",
      shows: [...TABLE_ARMS, ...TABLE_INSERTS],
      hides: [...earlier, ...chainAdds],
      motion: ARM_INSERTS_ON_TABLE,
      labels: [
        { part: "table-arm-top", text: "Top arm" },
        { part: "table-arm-bottom", text: "Bottom arm" },
      ],
      camera: [0.3, 1, 0.6],
      focus: TABLE_ARMS,
      parts: forBoth((shelves) => [
        ...some(["Shelf arm, top", "Shelf arm, bottom"], {})(shelves),
        { name: "Heat insert, M5 x 4 x 7 mm", quantity: shelves * 6, note: "two in each top arm, one in each bottom arm" },
      ]),
      instructions: [
        "Lay the arms on the table with the side that will face the middle of the cabinet upwards.",
        "Melt an insert into the hole at the chain end of each arm, from the top, until it is flush. It is pushed towards the side panel.",
        "Turn the top arm over, so that the side that will face the side panel is up.",
        "Melt an insert into the hole at its other end, the one that holds the shelf. This one goes in from the side panel's side.",
        "The bottom arm gets no insert at its other end. There it lies against the top arm of the shelf, and the screw goes through its hole into the top arm's insert.",
        "The arms for the right chain are mirror images, Shelf-Chain-Link-Arm-TopR and BottomR. Their inserts go in the same way: at the chain end from the middle of the cabinet, at the shelf end of the top arm from the side panel's side.",
        "Let them cool before you screw into them.",
      ],
      warning: "The iron and the inserts are hot. Do not touch them until they have cooled.",
    },
    {
      title: "Fasten the shelf arms to the chain",
      adds: [ARM_PLATE, ...ARMS, ...ARM_INSERTS, ...LONG_SCREWS.flatMap(screw)],
      hides: earlier,
      motion: FASTEN_ARMS,
      labels: [
        { part: ARMS[0], text: "Top arm" },
        { part: ARMS[1], text: "Bottom arm" },
      ],
      camera: [0.9, 0.3, 0.9],
      focus: ARM_JOINT,
      parts: forBoth(some(["Chain plate for the shelf arms", "Shelf arm, top", "Shelf arm, bottom", "Cross recess screw, M5 x 40 mm, DIN 7985"], {
        "Chain plate for the shelf arms": "purple in the picture",
        "Shelf arm, top": "with its inserts",
        "Shelf arm, bottom": "with its insert",
      })),
      instructions: [
        "Do this each time you reach a purple plate while you build the chain. The arms can not be fastened once the chain hangs in the cabinet.",
        "Put the purple plate on the link, where a blue one would have been.",
        "Push an M5 x 40 mm screw through each of its two joints, from the side panel side, so that its end comes out through the purple plate.",
        "Put a drop of threadlocker on the end of each screw.",
        "On the lower screw, put the top arm, which reaches down to the shelf below. On the upper screw, the bottom arm, which reaches up to the shelf above. The inserts at their chain ends face away from the chain.",
        "Screw the screws into the inserts in the arms until you feel them get tight. Then turn each one back a little, so that the arms can still move.",
      ],
    },
    {
      title: "Join the sections",
      adds: [...screw(JOINT_SCREW), ...Array.from({ length: MOST_SECTIONS - 1 }, (_, i) => [...section, ...screw(JOINT_SCREW)].map((name) => inSection(i + 2, name))).flat()],
      hides: earlier,
      motion: {
        seconds: 1 + MOST_SECTIONS * SECTION_SECONDS + 2,
        views: [
          { at: 0, glide: 0, camera: [0.8, 0.3, 1], focus: section },
          { at: 1 + MOST_SECTIONS * SECTION_SECONDS + 1.5, glide: 1 + MOST_SECTIONS * SECTION_SECONDS, camera: [0.8, 0.3, 1], focus: everySection },
        ],
        tracks: joinTracks(section),
        reveals: [],
      },
      camera: [0.8, 0.3, 1],
      focus: everySection,
      parts: (shelves) => [{ name: "Cross recess screw, M5 x 30 mm, DIN 7985", quantity: shelves * 2, note: "one for each joint, counted with the chain's screws" }],
      instructions: (shelves) => [
        `Build as many sections as the shelves you picked, the way the steps before show: ${shelves} for each chain, each with its 10 links and its two arms.`,
        "Lay them out in a row, with the arms of all of them pointing the same way.",
        "The top of each section ends in a dark outer plate and a blue plate with an open hole. Slide the first inner link of the next section in between them, with its bushing, until the holes line up.",
        "Put a drop of threadlocker on the end of an M5 x 30 mm screw. Push it through from the side of the dark plate and screw it into the insert in the blue plate.",
        "Tighten it until you feel it get tight, then turn it back a little, so that the joint can still move freely, the same as the others.",
        `Join all ${shelves} sections like this, into one long chain. Its two ends stay open for now.`,
        "Do the same with the chain for the right side.",
      ],
    },
    {
      title: "Close the chain into a loop",
      hides: earlier,
      bend: { from: 0.5, to: 5, groups: ring },
      motion: (shelves) => ({
        seconds: 11,
        views: [
          { at: 0, glide: 0, camera: [1, 0.25, 0.35], focus: everySection },
          { at: 6.4, glide: 1.2, camera: [-0.8, 0.3, 0.6], focus: screw(inSection(shelves, JOINT_SCREW)), span: 0.12 },
          { at: 11, glide: 1.4, camera: [1, 0.25, 0.35], focus: everySection },
        ],
        tracks: [
          {
            parts: screw(inSection(shelves, JOINT_SCREW)),
            keys: [
              { at: 6.4, offset: [-0.06, 0, 0] },
              { at: 7, offset: [0, 0, 0] },
              { at: 7.8, offset: [0, 0, 0], spin: 3 },
              { at: 8.3, offset: [0, 0, 0], spin: BACK_OFF },
              { at: 11, offset: [0, 0, 0], spin: BACK_OFF },
            ],
          },
        ],
        reveals: [],
      }),
      camera: [1, 0.25, 0.35],
      focus: everySection,
      parts: [{ name: "Cross recess screw, M5 x 30 mm, DIN 7985", quantity: 2, note: "one for each chain, counted with the chain's screws" }],
      instructions: (shelves) => [
        "Lay the chain out in a ring on the floor, with all the arms pointing outwards and the ends meeting.",
        "Slide the first inner link of the first section, with its bushing, in between the dark plate and the blue plate at the open end of the last section.",
        "Put a drop of threadlocker on the end of an M5 x 30 mm screw, push it through from the side of the dark plate and screw it into the insert.",
        "Tighten it until you feel it get tight, then turn it back a little, so that the joint can still move freely.",
        `The chain is now a closed loop of ${shelves * 10} links, with ${shelves} pairs of arms. Check that every joint bends easily.`,
        "Build the chain for the right side in the same way. You need two chains, one for each side of the cabinet.",
        "Put both chains aside for now. They are hung on the sprockets later, after the electrics.",
      ],
    },
  ]
}
