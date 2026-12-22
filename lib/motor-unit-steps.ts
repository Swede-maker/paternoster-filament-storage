/** The steps where the two motor units are put together, beside the cabinet. */
import type { Direction, ManualItem, ManualStep, MotionKey, StepMotion } from "./assembly-manuals"

type Track = StepMotion["tracks"][number]

/** Left is as drawn. The right unit is its mirror image, and so are the ways its parts move. */
type Side = "left" | "right"
const named = (side: Side, names: string[]) => (side === "left" ? names : names.map((name) => `right-${name}`))
const facing = (side: Side, [x, y, z]: Direction): Direction => [side === "left" ? x : -x, y, z]

const KEYS = ["key-outer", "key-inner", "key-hub"]
const SHAFT = ["shaft", ...KEYS]
/** The first bolt is at the front, outermost. The others have a number after the name. */
const corner = (part: string, number: number) => (number === 1 ? part : `${part}-${number}`)
const CORNERS = [1, 2, 3, 4]
const BOLTS = ["bolt", "bolt-socket", "bolt-washer", "bolt-nut"]
const ALL_BOLTS = CORNERS.flatMap((n) => BOLTS.map((part) => corner(part, n)))
const COVER_BOLTS = CORNERS.flatMap((n) => ["cover-bolt", "cover-bolt-socket"].map((part) => corner(part, n)))
/** The mount is fastened at two places at the front and four at the back. */
const FOOT_BOLTS = [
  ["mount", 1],
  ["mount", 2],
  ["rear", 1],
  ["rear", 2],
  ["rear", 3],
  ["rear", 4],
] as const
const FOOT_PARTS = FOOT_BOLTS.flatMap(([kind, n]) => ["bolt", "bolt-socket", "washer", "nut"].map((part) => corner(`${kind}-${part}`, n)))
const UNIT = [...SHAFT, "gearbox", "shaft-washer", "circlip", "motor", ...ALL_BOLTS, "cover", ...COVER_BOLTS, "mount", ...FOOT_PARTS]

/** Comes from `offset`, and then stays in its place until the end. */
const arrives = (parts: string[], offset: Direction, from: number, to: number, end: number): Track => ({
  parts,
  keys: [
    { at: from, offset },
    { at: to, offset: [0, 0, 0] },
    { at: end, offset: [0, 0, 0] },
  ],
})

/** A bolt pushed through both flanges, but not yet into the nut. */
const THROUGH = -0.0095
/** There is no room to put a nut over the end of the bolt, so it comes in from the side before the bolt is all the way up. */
function boltTracks(side: Side, number: number, start: number, tighten: MotionKey[], end: number): Track[] {
  // Corners 1 and 3 are on the outer side, away from the cabinet.
  const aside = facing(side, [number % 2 === 1 ? -0.045 : 0.045, 0, 0])
  return [
    {
      parts: named(side, ["bolt", "bolt-socket"].map((part) => corner(part, number))),
      spinAxis: "y",
      keys: [{ at: start, offset: [0, -0.06, 0] }, { at: start + 1, offset: [0, THROUGH, 0] }, ...tighten, { at: end, offset: [0, 0, 0], spin: tighten.at(-1)?.spin }],
    },
    arrives(named(side, [corner("bolt-washer", number)]), aside, start + 1, start + 1.8, end),
    arrives(named(side, [corner("bolt-nut", number)]), aside, start + 1.6, start + 2.4, end),
  ]
}
const tightenAtOnce = (from: number, to: number): MotionKey[] => [
  { at: from, offset: [0, THROUGH, 0] },
  { at: to, offset: [0, 0, 0], spin: 3 },
]

const INSERT_KEYS: StepMotion = {
  seconds: 6,
  views: [{ at: 0, glide: 0, camera: [0.35, 0.6, -1], focus: SHAFT, span: 0.08 }],
  tracks: [
    arrives(["key-outer"], [0, 0, -0.05], 0.6, 1.8, 6),
    arrives(["key-inner"], [0, 0, -0.05], 2, 3.2, 6),
    arrives(["key-hub"], [0, 0, -0.05], 3.4, 4.6, 6),
  ],
  reveals: [],
}

const PRESS_SHAFT: StepMotion = {
  seconds: 7,
  views: [{ at: 0, glide: 0, camera: [0.9, 0.45, -0.8], focus: ["gearbox", "shaft"], span: 0.13 }],
  tracks: [
    {
      parts: SHAFT,
      keys: [
        { at: 0.4, offset: [0.17, 0, 0] },
        { at: 1.8, offset: [0.09, 0, 0] },
        { at: 2.2, offset: [0.09, 0, 0] },
        { at: 5.4, offset: [0, 0, 0] },
        { at: 7, offset: [0, 0, 0] },
      ],
    },
  ],
  reveals: [],
}

const LOCK_SHAFT: StepMotion = {
  seconds: 8,
  views: [
    { at: 0, glide: 0, camera: [-1, 0.3, 0.55], focus: ["gearbox"] },
    { at: 1.6, glide: 1.2, camera: [-0.9, 0.3, 0.8], focus: ["circlip"], span: 0.045 },
    { at: 8, glide: 1.4, camera: [-1, 0.3, 0.55], focus: ["gearbox"] },
  ],
  tracks: [arrives(["shaft-washer"], [-0.07, 0, 0], 1, 2.8, 8), arrives(["circlip"], [-0.07, 0, 0], 3.4, 5.4, 8)],
  reveals: [],
}

const JOIN_MOTOR: StepMotion = {
  seconds: 5.5,
  views: [{ at: 0, glide: 0, camera: [-0.7, 0.2, 1], focus: ["motor", "gearbox"], span: 0.22 }],
  tracks: [arrives(["motor"], [0, -0.11, 0], 0.6, 4, 5.5)],
  reveals: [],
}

/** Three strokes with the hex key, which is taken out and turned back between them. */
const STROKES = [4.8, 6.2, 7.6].map((from, i) => ({ from, to: from + 0.8, low: THROUGH * (1 - i / 3), high: THROUGH * (1 - (i + 1) / 3) }))
const SWING = 0.28
const BOLT_MOTOR: StepMotion = {
  seconds: 14.5,
  views: [
    { at: 0, glide: 0, camera: [-0.8, 0.1, 1], focus: ["motor", "gearbox"] },
    { at: 1.4, glide: 1.2, camera: [-0.8, 0.12, 1], focus: ["bolt", "bolt-nut"], span: 0.06 },
    { at: 10.2, glide: 1.4, camera: [-0.8, 0.1, 1], focus: ["motor", "gearbox"] },
  ],
  tracks: [
    ...boltTracks(
      "left",
      1,
      0.8,
      STROKES.flatMap(({ from, to, low, high }, i) => [
        { at: from, offset: [0, low, 0], spin: i * SWING },
        { at: to, offset: [0, high, 0], spin: (i + 1) * SWING },
      ]),
      14.5,
    ),
    {
      parts: ["hex-key"],
      spinAxis: "y",
      keys: [
        { at: 3.5, offset: [0, THROUGH - 0.05, 0], spin: -SWING },
        { at: 4.5, offset: [0, THROUGH, 0], spin: -SWING },
        ...STROKES.flatMap(({ from, to, low, high }, i): MotionKey[] => [
          { at: from, offset: [0, low, 0], spin: -SWING },
          { at: to, offset: [0, high, 0], spin: 0 },
          { at: to + 0.15, offset: [0, high - 0.008, 0], spin: 0 },
          ...(i < 2 ? [{ at: to + 0.45, offset: [0, high - 0.008, 0] as Direction, spin: -SWING }] : []),
        ]),
        { at: 9.4, offset: [0, -0.06, 0], spin: 0 },
      ],
    },
    ...[2, 3, 4].flatMap((n) => boltTracks("left", n, 9.6, tightenAtOnce(12.2, 13.4), 14.5)),
  ],
  reveals: [],
}

/** Against the threads in the gearbox, which start 13 mm into the cover. */
const TOUCHING = -0.0075
const coverBoltTrack = (side: Side, number: number, start: number, from: number, to: number, end: number): Track => ({
  parts: named(side, ["cover-bolt", "cover-bolt-socket"].map((part) => corner(part, number))),
  keys: [
    { at: start, offset: facing(side, [-0.06, 0, 0]) },
    { at: from - 0.2, offset: facing(side, [TOUCHING, 0, 0]) },
    { at: from, offset: facing(side, [TOUCHING, 0, 0]) },
    { at: to, offset: [0, 0, 0], spin: side === "left" ? 4 : -4 },
    { at: end, offset: [0, 0, 0], spin: side === "left" ? 4 : -4 },
  ],
})

const MOUNT_COVER: StepMotion = {
  seconds: 12,
  views: [
    { at: 0, glide: 0, camera: [-1, 0.3, 0.55], focus: ["gearbox"], span: 0.11 },
    { at: 3.4, glide: 1.2, camera: [-0.9, 0.35, 0.9], focus: ["cover"], span: 0.065 },
    { at: 9.4, glide: 1.2, camera: [-1, 0.3, 0.55], focus: ["gearbox"], span: 0.11 },
  ],
  tracks: [
    arrives(["cover"], [-0.09, 0, 0], 0.6, 2.6, 12),
    coverBoltTrack("left", 1, 3, 5.2, 7.4, 12),
    {
      parts: ["cover-key"],
      keys: [
        { at: 4.2, offset: [-0.05, 0, 0] },
        { at: 5, offset: [TOUCHING, 0, 0] },
        { at: 5.2, offset: [TOUCHING, 0, 0] },
        { at: 7.4, offset: [0, 0, 0], spin: 4 },
        { at: 8.2, offset: [-0.06, 0, 0], spin: 4 },
      ],
    },
    ...[2, 3, 4].map((n) => coverBoltTrack("left", n, 8.4, 9.6, 11, 12)),
  ],
  reveals: [],
}

/** Through the wall of the mount and the gearbox's foot, but not yet into the nut. */
const IN_FOOT = 0.0087
/** As with the motor, the nut has to be there before the bolt is all the way in. */
function footTracks(side: Side, kind: "mount" | "rear", number: number, start: number, end: number): Track[] {
  const out = kind === "mount" ? 1 : -1
  const name = (part: string) => corner(`${kind}-${part}`, number)
  const aside = facing(side, [kind === "rear" && number > 2 ? 0.03 : -0.045, 0, 0])
  return [
    {
      parts: named(side, [name("bolt"), name("bolt-socket")]),
      spinAxis: "z",
      keys: [
        { at: start, offset: [0, 0, out * 0.06] },
        { at: start + 1, offset: [0, 0, out * IN_FOOT] },
        { at: start + 1.9, offset: [0, 0, out * IN_FOOT] },
        { at: start + 3.1, offset: [0, 0, 0], spin: -3 * out },
        { at: end, offset: [0, 0, 0], spin: -3 * out },
      ],
    },
    arrives(named(side, [name("washer"), name("nut")]), aside, start + 1, start + 1.8, end),
  ]
}

const ATTACH_MOUNT: StepMotion = {
  seconds: 14,
  views: [
    { at: 0, glide: 0, camera: [0.8, 0.45, 1], focus: ["mount", "gearbox"] },
    { at: 4.4, glide: 1.4, camera: [-0.75, 0.3, 1], focus: ["mount"], span: 0.1 },
    { at: 9, glide: 1.6, camera: [-0.75, 0.75, -1], focus: ["mount"], span: 0.1 },
    { at: 14, glide: 1.4, camera: [-0.75, 0.3, 1], focus: ["mount", "motor"] },
  ],
  tracks: [
    arrives(["mount"], [0.14, 0, 0], 0.6, 3, 14),
    ...[1, 2].flatMap((n) => footTracks("left", "mount", n, 4, 14)),
    ...CORNERS.flatMap((n) => footTracks("left", "rear", n, 8.8, 14)),
  ],
  reveals: [],
}

const right = (names: string[]) => named("right", names)
const BUILD_RIGHT: StepMotion = {
  seconds: 26,
  views: [
    { at: 0, glide: 0, camera: [-0.9, 0.45, -0.8], focus: right(["gearbox", "shaft"]), span: 0.13 },
    { at: 4.2, glide: 1.4, camera: [1, 0.3, 0.55], focus: right(["gearbox"]) },
    { at: 8, glide: 1.4, camera: [0.8, 0.15, 1], focus: right(["motor", "gearbox"]), span: 0.22 },
  ],
  tracks: [
    arrives(right(SHAFT), [-0.17, 0, 0], 0.5, 2.8, 26),
    arrives(right(["shaft-washer"]), [0.07, 0, 0], 4, 5, 26),
    arrives(right(["circlip"]), [0.07, 0, 0], 5.3, 6.3, 26),
    arrives(right(["motor"]), [0, -0.11, 0], 7.6, 9.8, 26),
    ...CORNERS.flatMap((n) => boltTracks("right", n, 10.4, tightenAtOnce(13, 14.4), 26)),
    arrives(right(["cover"]), [0.09, 0, 0], 14.6, 16, 26),
    ...CORNERS.map((n) => coverBoltTrack("right", n, 16.2, 17.4, 18.8, 26)),
    arrives(right(["mount"]), [-0.14, 0, 0], 19.2, 21, 26),
    ...FOOT_BOLTS.flatMap(([kind, n]) => footTracks("right", kind, n, 21.2, 26)),
  ],
  reveals: [],
}

const WALL_SCREWS = Array.from({ length: 8 }, (_, i) => i + 1)
const wallScrew = (number: number) => ["wall-screw", "wall-screw-socket"].map((part) => corner(part, number))
/** With its tip against the side panel: 25 mm long, through the mount's 6 mm. */
const AT_PANEL = -0.0189

/** The finished unit is lifted to the hole from outside, screwed on, and the guide is pulled out from inside. */
function mountUnit(side: Side): StepMotion {
  const end = 19
  const out = (x: number) => facing(side, [x, 0, 0])
  // Far enough out for the shaft to be clear of the panel.
  const away = -0.11
  const panel = side === "left" ? ["SideL", "hole-left"] : ["SideR", "hole-right"]
  const outside = { camera: facing(side, [-1, 0.35, 0.75]), focus: named(side, ["mount", "motor"]) }
  return {
    seconds: end,
    views: [
      // From the side of the shaft first, before the panel is there to hide it.
      { at: 0, glide: 0, camera: facing(side, [0.8, 0.35, 0.9]), focus: named(side, ["mount"]), span: 0.2 },
      { at: 4.4, glide: 1.6, ...outside, span: 0.24 },
      { at: 6.6, glide: 1.2, camera: facing(side, [-1, 0.4, 0.5]), focus: named(side, ["mount"]), span: 0.13 },
      { at: 13.6, glide: 2, camera: facing(side, [1, 0.25, 0.7]), focus: named(side, ["guide"]), span: 0.11 },
      { at: end, glide: 1.8, ...outside, span: 0.24 },
    ],
    tracks: [
      {
        parts: named(side, UNIT),
        keys: [
          { at: 0, offset: out(away) },
          { at: 4, offset: out(away) },
          { at: 5.6, offset: [0, 0, 0] },
          { at: end, offset: [0, 0, 0] },
        ],
      },
      {
        parts: named(side, ["guide"]),
        keys: [
          { at: 0.4, offset: out(away + 0.1) },
          { at: 2.4, offset: out(away) },
          { at: 4, offset: out(away) },
          { at: 5.6, offset: [0, 0, 0] },
          { at: 14, offset: [0, 0, 0] },
          { at: 16, offset: out(0.13) },
          { at: 16.6, offset: out(0.13) },
        ],
      },
      ...WALL_SCREWS.map((n): Track => {
        const start = 6.4 + n * 0.12
        const spin = side === "left" ? 8 : -8
        return {
          parts: named(side, wallScrew(n)),
          keys: [
            { at: start, offset: out(-0.07) },
            { at: start + 1, offset: out(AT_PANEL) },
            { at: start + 1.3 + n * 0.3, offset: out(AT_PANEL) },
            { at: start + 2.5 + n * 0.3, offset: [0, 0, 0], spin },
            { at: end, offset: [0, 0, 0], spin },
          ],
        }
      }),
    ],
    reveals: [...panel.map((part) => ({ part, from: 3.2 })), { part: named(side, ["shaft-in-hole"])[0], from: 5.6 }],
  }
}

const HUB_SCREWS = [1, 2, 3, 4, 5]
const hubScrew = (number: number) => ["hub-screw", "hub-screw-cross"].map((part) => corner(part, number))
const TOP_SPROCKET = ["top-wheel", "top-hub", ...HUB_SCREWS.flatMap(hubScrew)]

/** Through the wheel, with its tip against the threads in the hub. */
const AT_HUB = 0.014
const hubScrewTrack = (number: number, start: number, from: number, to: number, end: number): Track => ({
  parts: hubScrew(number),
  keys: [
    { at: start, offset: [0.07, 0, 0] },
    { at: start + 1, offset: [AT_HUB, 0, 0] },
    { at: from, offset: [AT_HUB, 0, 0] },
    { at: to, offset: [0, 0, 0], spin: -8 },
    { at: end, offset: [0, 0, 0], spin: -8 },
  ],
})

const BUILD_SPROCKET: StepMotion = {
  seconds: 13.5,
  views: [
    // From the side first, or the wheel would hide the hub.
    { at: 0, glide: 0, camera: [-0.35, 0.3, 1], focus: ["top-wheel", "top-hub"] },
    { at: 3.8, glide: 1.8, camera: [0.8, 0.4, 1], focus: ["top-hub"], span: 0.07 },
    { at: 13.5, glide: 1.6, camera: [1, 0.4, 1], focus: ["top-wheel", "top-hub"] },
  ],
  tracks: [
    arrives(["top-wheel"], [0.1, 0, 0], 0.5, 2.4, 13.5),
    hubScrewTrack(1, 2.8, 5, 7.8, 13.5),
    {
      parts: ["screwdriver", "screwdriver-blade"],
      keys: [
        { at: 3.8, offset: [AT_HUB + 0.1, 0, 0] },
        { at: 4.7, offset: [AT_HUB, 0, 0] },
        { at: 5, offset: [AT_HUB, 0, 0] },
        { at: 7.8, offset: [0, 0, 0], spin: -8 },
        { at: 8.7, offset: [0.12, 0, 0], spin: -8 },
      ],
    },
    ...[2, 3, 4, 5].map((n) => hubScrewTrack(n, 7.8 + n * 0.2, 9.2 + n * 0.2, 10.6 + n * 0.2, 13.5)),
  ],
  reveals: [],
}

/** Glued over the hub before the sprocket goes on it. */
const AXLE_COVER = ["axle-glue", "axle-cover"]
const GLUE_BOTTLE = ["glue-bottle", "glue-tip"]
/** The bottle runs along the top of the hub from its end towards the wide end, and the glue follows it. */
const GLUE_ALONG = 0.019
const GLUE_ON_HUB: StepMotion = {
  seconds: 12,
  views: [
    { at: 0, glide: 0, camera: [0.6, 0.55, 1], focus: ["top-hub"], span: 0.11 },
    { at: 7.4, glide: 1.4, camera: [0.9, 0.3, 1], focus: ["top-hub", "axle-cover"], span: 0.12 },
  ],
  tracks: [
    {
      parts: GLUE_BOTTLE,
      keys: [
        { at: 0.6, offset: [0, 0.09, 0] },
        { at: 1.8, offset: [0, 0, 0] },
        { at: 2, offset: [0, 0, 0] },
        { at: 5, offset: [GLUE_ALONG, 0, 0] },
        { at: 6.2, offset: [GLUE_ALONG, 0.09, 0] },
      ],
    },
    // On from the narrow end of the hub, the end with the flat last, until the flat stops against the hub.
    arrives(["axle-cover"], [-0.055, 0, 0], 7, 10.6, 12),
  ],
  reveals: [
    ...GLUE_BOTTLE.map((part) => ({ part, from: 0.6, to: 6.2 })),
    { part: "axle-cover", from: 7 },
  ],
  grows: [{ parts: ["axle-glue"], from: 2, to: 5 }],
}

const CENTRE_BOLT = ["hub-bolt", "hub-bolt-socket", "hub-bolt-washer"]
/** 27.6 mm from the head to the end of the shaft, with the washer, so the last 12.4 mm are in the thread. */
const AT_SHAFT = 0.0124
const SPROCKET_ON_SHAFT: StepMotion = {
  seconds: 12,
  views: [
    { at: 0, glide: 0, camera: [1, 0.3, 0.7], focus: ["top-wheel"] },
    { at: 3.8, glide: 1.4, camera: [1, 0.35, 0.55], focus: ["top-hub"], span: 0.1 },
    { at: 12, glide: 1.6, camera: [1, 0.3, 0.7], focus: ["top-wheel"] },
  ],
  tracks: [
    arrives([...TOP_SPROCKET, ...AXLE_COVER], [0.07, 0, 0], 0.5, 3, 12),
    arrives(["hub-bolt-washer"], [0.07, 0, 0], 3.2, 4.2, 12),
    {
      parts: ["hub-bolt", "hub-bolt-socket"],
      keys: [
        { at: 3.6, offset: [0.08, 0, 0] },
        { at: 4.6, offset: [AT_SHAFT, 0, 0] },
        { at: 5.4, offset: [AT_SHAFT, 0, 0] },
        { at: 8.6, offset: [0, 0, 0], spin: -6 },
        { at: 12, offset: [0, 0, 0], spin: -6 },
      ],
    },
    {
      parts: ["hub-key"],
      keys: [
        { at: 4.4, offset: [AT_SHAFT + 0.06, 0, 0] },
        { at: 5.2, offset: [AT_SHAFT, 0, 0] },
        { at: 5.4, offset: [AT_SHAFT, 0, 0] },
        { at: 8.6, offset: [0, 0, 0], spin: -6 },
        { at: 9.4, offset: [0.08, 0, 0], spin: -6 },
      ],
    },
  ],
  reveals: [],
}
const centreBolt: ManualItem = { name: "Hex socket bolt, M6 x 40 mm", quantity: 2, note: "one for each top sprocket, into the end of the shaft" }
const centreWasher: ManualItem = { name: "Washer, M6", quantity: 2, note: "under the bolt in the middle of each top sprocket" }

const hubPart: ManualItem = { name: "Hub for the top sprocket", quantity: 2, note: "18 mm hole with a slot for the key" }
const coverParts: ManualItem[] = [
  hubPart,
  { name: "Axle-Cover", quantity: 2, note: "3D printed for your hole saw, green in the picture" },
  { name: "CA glue (super glue) or 2-component epoxy", quantity: 1 },
]
const sprocketParts: ManualItem[] = [
  { name: "Top sprocket", quantity: 2, note: "19 teeth, yellow in the picture" },
  hubPart,
  { name: "Cross recess screw, M5 x 20 mm, DIN 7985", quantity: 10, note: "five for each top sprocket" },
]

const perUnit = {
  shaft: { name: "Output shaft for the worm gearbox", quantity: 1, note: "RV40, 18 mm, for one side" },
  shortKeys: { name: "Key, 6 x 6 x 20 mm", quantity: 2, note: "inside the gearbox" },
  longKey: { name: "Key, 6 x 6 x 30 mm", quantity: 1, note: "for the top sprocket" },
  gearbox: { name: "Worm gearbox NMRV40, 50:1", quantity: 1, note: "14 mm input, 18 mm hollow shaft" },
  washer: { name: "Washer for the output shaft", quantity: 1, note: "18 x 26 x 3 mm" },
  circlip: { name: "Circlip for an 18 mm shaft", quantity: 1 },
  motor: { name: "NEMA 34 stepper motor", quantity: 1, note: "34HS31-6004D-E1000, 14 mm shaft" },
  bolts: { name: "Hex socket bolt, M6 x 30 mm", quantity: 4 },
  nuts: { name: "Nut, M6", quantity: 4 },
  boltWashers: { name: "Washer, M6", quantity: 4 },
  cover: { name: "Motor-Backplate-Cover", quantity: 1, note: "3D printed, blue in the picture" },
  coverBolts: { name: "Hex socket bolt, M6 x 20 mm", quantity: 4, note: "for the cover" },
  mount: { name: "Motor mount", quantity: 1, note: "3D printed, Motor-MountL for the left side and Motor-MountR for the right" },
  mountBolts: { name: "Hex socket bolt, M6 x 20 mm", quantity: 6, note: "for the mount" },
  mountNuts: { name: "Nut, M6", quantity: 6, note: "for the mount" },
  mountWashers: { name: "Washer, M6", quantity: 6, note: "for the mount" },
} satisfies Record<string, ManualItem>

/** For the whole build: one unit on each side. */
const woodScrews: ManualItem = {
  name: "Torx wood screw with a flat underside, 4 x 25 mm",
  quantity: 8,
  note: "24 mm works too: 6 mm mount and 18 mm side panel",
}

export const MOTOR_UNIT_PARTS: ManualItem[] = [
  ...sprocketParts,
  ...coverParts.slice(1),
  centreBolt,
  centreWasher,
  ...[...Object.values(perUnit), woodScrews].map((item) => ({ ...item, quantity: item.quantity * 2 })),
]

export const MOTOR_UNIT_TOOLS = ["Circlip pliers", "5 mm hex key", "10 mm wrench", "Torx bit for the wood screws", "Phillips screwdriver, PH2", "Water pump pliers, if the Hole-Guide sits tight", "Gloves, for the glue", "Press, clamp or soft mallet for the gearbox shaft"]

/** @param cabinet what stands in the way while this is done on a table */
export function motorUnitSteps(cabinet: string[]): ManualStep[] {
  return [
    {
      title: "Left motor: put the keys in the shaft",
      adds: SHAFT,
      hides: cabinet,
      motion: INSERT_KEYS,
      camera: [0.35, 0.6, -1],
      focus: SHAFT,
      parts: [perUnit.shaft, perUnit.shortKeys, perUnit.longKey],
      instructions: [
        "Do this and the next steps on a table. They build the motor unit for the left side of the cabinet.",
        "Press a 20 mm key into each of the two slots on the long side of the collar.",
        "Press the 30 mm key into the slot on the short side of the collar. The top sprocket will sit there.",
        "Check that all three keys lie flat in the bottom of their slots.",
      ],
    },
    {
      title: "Left motor: press the shaft into the gearbox",
      adds: ["gearbox"],
      hides: cabinet,
      motion: PRESS_SHAFT,
      camera: [0.9, 0.45, -0.8],
      focus: ["gearbox", "shaft"],
      parts: [perUnit.gearbox],
      instructions: [
        "Place the gearbox as in the picture. The side the shaft goes in from will face the cabinet.",
        "Line up the two short keys with the slot inside the gearbox.",
        "Press the shaft in, long side first, until its collar is tight against the gearbox.",
        "The other end now sticks out a little on the far side, with a groove for the circlip.",
      ],
      warning: "Check the direction before you press. The left and right units are mirror images of each other.",
    },
    {
      title: "Left motor: lock the shaft",
      adds: ["shaft-washer", "circlip"],
      hides: cabinet,
      motion: LOCK_SHAFT,
      camera: [-1, 0.3, 0.55],
      focus: ["gearbox"],
      parts: [perUnit.washer, perUnit.circlip],
      instructions: [
        "Turn to the side where the end of the shaft sticks out.",
        "Put the washer on the shaft.",
        "Open the circlip with the pliers and let it snap into the groove outside the washer.",
        "Turn the circlip a little to check that it sits in the groove all the way round. The shaft can no longer be pulled out.",
      ],
      warning: "Wear safety glasses. A circlip can fly off the pliers.",
    },
    {
      title: "Left motor: put the motor on the gearbox",
      adds: ["motor"],
      hides: cabinet,
      motion: JOIN_MOTOR,
      camera: [-0.7, 0.2, 1],
      focus: ["motor", "gearbox"],
      parts: [perUnit.motor],
      instructions: [
        "Turn the motor so that its cables are on the side away from the output shaft.",
        "Line up the key on the motor shaft with the slot in the gearbox.",
        "Slide them together until the two square flanges meet, with their four holes in line.",
      ],
    },
    {
      title: "Left motor: bolt the motor to the gearbox",
      adds: ALL_BOLTS,
      hides: cabinet,
      motion: BOLT_MOTOR,
      camera: [-0.8, 0.1, 1],
      focus: ["motor", "gearbox"],
      parts: [perUnit.bolts, perUnit.boltWashers, perUnit.nuts],
      instructions: [
        "Push a bolt through the motor's flange and the gearbox's flange, from the motor side. Stop when it is just through.",
        "Hold a washer and a nut over the hole on the gearbox side. There is no room to put them on once the bolt is all the way in.",
        "Screw the bolt into the nut with the hex key, while you hold the nut with the wrench.",
        "Do the same with the other three. Tighten them a little at a time, corner to corner.",
      ],
    },
    {
      title: "Left motor: cover the end of the shaft",
      adds: ["cover", ...COVER_BOLTS],
      hides: cabinet,
      motion: MOUNT_COVER,
      camera: [-1, 0.3, 0.55],
      focus: ["gearbox"],
      parts: [perUnit.cover, perUnit.coverBolts],
      instructions: [
        "Turn to the side with the circlip.",
        "Place the cover over the end of the shaft, with its open side against the gearbox.",
        "Line up its four holes with the threaded holes in the gearbox.",
        "Fasten it with four M6 x 20 mm bolts. They go straight into the gearbox, without nuts.",
        "Tighten them corner to corner. Stop when the cover sits tight, so that the plastic does not crack.",
      ],
    },
    {
      title: "Left motor: put on the mount",
      adds: ["mount", ...FOOT_PARTS],
      hides: cabinet,
      motion: ATTACH_MOUNT,
      camera: [-0.75, 0.3, 1],
      focus: ["mount", "motor"],
      parts: [perUnit.mount, perUnit.mountBolts, perUnit.mountWashers, perUnit.mountNuts],
      instructions: [
        "Use the mount for the left side, Motor-MountL.",
        "Turn its flat base towards the long end of the shaft, and its open side down towards the motor. The wall with four holes goes on the same side as the motor's cables.",
        "Slide it over the shaft and the gearbox until the holes line up with the holes in the gearbox's feet.",
        "Put two M6 x 20 mm bolts through the slots on the side without cables, and four through the holes on the cable side. Each gets a washer and a nut on the inside.",
        "Hold the washer and the nut in place before the bolt is all the way in. There is little room behind the feet.",
        "Tighten all six when they are in place.",
      ],
    },
    {
      title: "Build the right motor, mirrored",
      adds: right(UNIT),
      // The finished left unit would be in the picture from some sides.
      hides: [...cabinet, ...UNIT],
      motion: BUILD_RIGHT,
      camera: [0.8, 0.15, 1],
      focus: right(["motor", "gearbox"]),
      parts: Object.values(perUnit),
      instructions: [
        "Put the three keys in the other shaft.",
        "Press the shaft into the other gearbox from the opposite side, compared with the left one.",
        "Lock it with the washer and the circlip on the side where the end sticks out.",
        "Put the motor on, with its cables away from the output shaft, and fasten it with four bolts, washers and nuts.",
        "Fasten the cover over the end of the shaft with four M6 x 20 mm bolts.",
        "Put on the mount for the right side, Motor-MountR, in the same way.",
        "Place the two units next to each other. They should be mirror images, with the long key ends facing each other.",
      ],
    },
  ]
}

/** Both units are screwed to the outside of the cabinet. */
export function mountingSteps(): ManualStep[] {
  const guide: ManualItem = { name: "Hole-Guide", quantity: 1, note: "3D printed for your hole saw, purple in the picture. Used on both sides." }
  return (["left", "right"] as const).map((side) => ({
    title: side === "left" ? "Screw the left motor to the cabinet" : "Screw the right motor to the cabinet",
    adds: [...WALL_SCREWS.flatMap((n) => named(side, wallScrew(n))), ...named(side, ["shaft-in-hole"])],
    hides: side === "left" ? ["SideR", "hole-right", ...right(UNIT)] : ["SideL", "hole-left", ...UNIT, ...WALL_SCREWS.flatMap(wallScrew)],
    motion: mountUnit(side),
    camera: facing(side, [-1, 0.35, 0.75]),
    focus: named(side, ["mount", "motor"]),
    holeGuide: true,
    parts: [guide, woodScrews],
    instructions: [
      ...(side === "right" ? ["Do the same as on the left side, with the same Hole-Guide."] : []),
      "Push the Hole-Guide onto the end of the shaft, with its slot around the key, until it stops.",
      "Lift the motor unit to the hole from outside the cabinet, and slide the guide into the hole. It keeps the shaft in the middle.",
      "Turn the unit so that the motor hangs straight down and the base of the mount lies flat against the side panel.",
      "Fasten the mount with eight wood screws, and push the unit upwards while you drive them in. Otherwise its weight rests on the guide, which then gets stuck.",
      "Pull the guide out from inside the cabinet. If it sits tight, use water pump pliers. The hub of the top sprocket will take its place.",
      "Check that the shaft is still in the middle of the hole.",
      "Feel for screw tips on the inside of the panel. With 25 mm screws they can come through by about a millimetre; file off any that do.",
    ],
    warning: "The unit is heavy. Have someone hold it until all the screws are in. Do not use screws longer than 25 mm, and keep your hand away from the inside of the panel while you drive them in.",
  }))
}

/** The wheel and the hub are screwed together on a table, before they go on the shaft. */
/** The Axle-Cover keeps the long key on the shaft from sliding out past the end of the hub. */
export function axleCoverStep(cabinet: string[]): ManualStep {
  const sides = [...UNIT, ...WALL_SCREWS.flatMap(wallScrew), "shaft-in-hole"]
  return {
    title: "Glue the Axle-Covers onto the hubs",
    adds: ["top-hub", ...AXLE_COVER, ...right(["top-hub", ...AXLE_COVER])],
    shows: GLUE_BOTTLE,
    // Only one of them is shown, on its own on the table.
    hides: [...cabinet, ...sides, ...right(sides), ...right(["top-hub", ...AXLE_COVER])],
    motion: GLUE_ON_HUB,
    axleCover: true,
    camera: [0.9, 0.3, 1],
    focus: ["top-hub", "axle-cover"],
    labels: [
      { part: "top-hub", text: "Hub" },
      { part: "axle-cover", text: "Axle-Cover" },
    ],
    info: "The long key on the motor shaft reaches past the end of the hub. The Axle-Cover goes over the hub and covers that end of the key, so the key cannot slide out. Pick your hole saw below: the cover is made to fit through its hole.",
    parts: coverParts,
    instructions: [
      "Print two Axle-Covers for your hole saw, standing up, without supports.",
      "Do this on a table. Inside one end of the cover there is a flat. Try the cover on the hub first, dry: push it on over the narrow end of the hub, the end without the flat first, until the flat stops against the end of the hub.",
      "Turn the cover so that the flat lines up with the slot for the key inside the hub. Pull it off again.",
      "Spread a thin layer of CA glue or epoxy all round the narrow part of the hub. Keep it away from the end of the hub and from the slot for the key.",
      "Push the cover on at once, the same way as when you tried it, until the flat stops against the hub. Check that the flat still lines up with the slot.",
      "Wipe off any glue that comes out, and let it set as long as the glue says before you go on.",
      "Do the same with the other hub.",
    ],
    warning: "CA glue bonds skin in seconds. Wear gloves, and keep the glue out of the hole of the hub and the slot for the key: the hub must still slide onto the shaft.",
  }
}

export function topSprocketStep(cabinet: string[]): ManualStep {
  const sides = [...UNIT, ...WALL_SCREWS.flatMap(wallScrew), "shaft-in-hole"]
  const covered = ["top-hub", ...AXLE_COVER]
  return {
    title: "Put the top sprockets together",
    // The hubs came with their covers in the step before.
    adds: [...TOP_SPROCKET.filter((name) => name !== "top-hub"), ...right(TOP_SPROCKET.filter((name) => name !== "top-hub"))],
    // Only one of them is shown, without what is already on the cabinet.
    hides: [...cabinet, ...sides, ...right(sides), ...right([...TOP_SPROCKET, ...covered])],
    motion: BUILD_SPROCKET,
    camera: [1, 0.4, 1],
    focus: ["top-wheel", "top-hub"],
    parts: [sprocketParts[0], { name: "Hub with its Axle-Cover", quantity: 2, note: "from the step before" }, sprocketParts[2]],
    instructions: [
      "Do this on a table. The two top sprockets are put together in the same way.",
      "Place the sprocket against the wide, flat end of the hub. The side with the shallow ring in the middle faces the hub.",
      "Line up the five small holes round the middle with the threaded holes in the hub.",
      "Put an M5 x 20 mm screw through each hole from the sprocket's side, and start all five by hand. Screws longer than 24 mm come out at the back, where the side panel is.",
      "Tighten them a little at a time, crosswise, until the sprocket sits flat against the hub all the way round.",
      "Do the same with the other sprocket and hub.",
    ],
  }
}

/** Each sprocket goes on its shaft from inside the cabinet, held by a bolt into the end of the shaft. */
export function sprocketOnShaftStep(): ManualStep {
  const rightSide = right([...UNIT, ...WALL_SCREWS.flatMap(wallScrew), "shaft-in-hole", ...TOP_SPROCKET, ...AXLE_COVER, ...CENTRE_BOLT])
  return {
    title: "Put the top sprockets on the shafts",
    // The sprockets were put together in the step before; a part is mounted in one step only.
    adds: [...CENTRE_BOLT, ...right(CENTRE_BOLT)],
    hides: ["SideR", "hole-right", ...rightSide],
    motion: SPROCKET_ON_SHAFT,
    camera: [1, 0.3, 0.7],
    focus: ["top-wheel"],
    parts: [{ name: "Top sprocket with its hub", quantity: 2, note: "from the step before" }, centreBolt, centreWasher],
    instructions: [
      "Work from inside the cabinet, on the left side first.",
      "Turn the sprocket so that the slot in the hub lines up with the key on the shaft.",
      "Slide the hub onto the shaft, through the hole in the side panel, until it stops against the end of the shaft.",
      "Put a washer on the M6 x 40 mm bolt, put the bolt through the middle of the sprocket and screw it into the threaded hole in the end of the shaft.",
      "Tighten it with the hex key. It keeps the sprocket from sliding off the shaft.",
      "Check that the hub does not rub against the side panel.",
      "Do the same on the right side.",
    ],
  }
}
