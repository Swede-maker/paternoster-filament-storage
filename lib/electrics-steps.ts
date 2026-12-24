/**
 * The steps where the electrics box is built and wired on a table: power supplies, motor drives,
 * the rack with the ESP32, the Raspberry Pi and the opto module, and every wire between them.
 * The pins follow the ESP32 firmware in pi-agent/esp32-servo (closed-loop stepper profile, link over UART).
 */
import type { Direction, ManualItem, ManualStep, MotionKey, StepMotion } from "./assembly-manuals"
import {
  DRIVE_SIGNALS_DIAGRAM,
  LOW_VOLTAGE_DIAGRAM,
  MAINS_DIAGRAM,
  MOTORS_DIAGRAM,
  MOTOR_POWER_DIAGRAM,
  SENSORS_DIAGRAM,
  SWITCHES_DIAGRAM,
  UART_DIAGRAM,
} from "./wiring-diagrams"

const FRAME = "elec-frame"
const SUPPLIES_60 = ["elec-supply-60-a", "elec-supply-60-b"]
const SUPPLY_24 = "elec-supply-24"
const SUPPLY_5 = "elec-supply-5"
const DRIVES = ["elec-drive-a", "elec-drive-b"]
const HOLDERS = ["elec-esp32-holder", "elec-pi-holder", "elec-opto-holder"]
const BOARDS = ["elec-esp32", "elec-esp32-usb", "elec-pi", "elec-opto", "elec-opto-terminals", "elec-opto-chips", "elec-opto-small"]
const RACK = "elec-pcb-rack"
const WAGO = "elec-wago"
/** Where the heat inserts are, in metres from the first: to the right, and to the front. The same places as in electrics.mjs. */
const INSERT_AT: [right: number, front: number][] = [[0, 0], [0.0264, -0.0073], [0.0264, -0.0493], [0, -0.0567], [0.0806, -0.0607], [0.2031, 0.0243]]
const INSERTS = INSERT_AT.map((_, i) => `elec-insert-${i + 1}`)
/** The same for the screws under the 60 V supplies: four for T1, then four for T2. */
const SCREW_AT: [right: number, front: number][] = [0, -0.12].flatMap((x): [number, number][] => [[x, 0], [x + 0.051, 0], [x + 0.051, -0.1498], [x, -0.1498]])
const screw = (i: number) => [`elec-screw-${i + 1}`, `elec-screw-${i + 1}-cross`]
const SCREWS = SCREW_AT.flatMap((_, i) => screw(i))
/** An M3 screw in each heat insert: the first four hold T4, the last two T3. */
const m3 = (i: number) => [`elec-m3-${i + 1}`, `elec-m3-${i + 1}-socket`]
const M3_SCREWS = INSERT_AT.flatMap((_, i) => m3(i))
/** For the drives: two below, left and right, which go in first, and two on top. */
const m4 = (i: number) => [`elec-m4-${i + 1}`, `elec-m4-${i + 1}-socket`]
const M4_SCREWS = [0, 1, 2, 3].flatMap(m4)
const NUTS = [1, 2, 3, 4].map((i) => `elec-nut-${i}`)
/** From the first M4 screw, in metres. The same places as in electrics.mjs; the upper ones are 1 mm further in. */
const M4_AT: Direction[] = [[0, 0, 0], [0.14, 0, 0], [0, 0.1387, -0.001], [0.14, 0.1387, -0.001]]
/** The heat inserts in the back of the rack, in metres from the first. The same places as in electrics.mjs. */
const RACK_INSERT_AT: Direction[] = [[0, 0, 0], [-0.0782, 0, 0], [-0.0751, 0.10403, 0], [-0.00309, 0.08752, 0]]
const RACK_INSERTS = RACK_INSERT_AT.map((_, i) => `elec-rack-insert-${i + 1}`)
/** The screws through the back of the frame, one into each of them. */
const RACK_SCREWS = RACK_INSERT_AT.map((_, i) => `elec-rack-screw-${i + 1}`)
/** The four holes of a board, round from the front left, in metres from the first. The same places as in electrics.mjs. */
const holes = (across: number, deep: number): Direction[] => [[0, 0, 0], [across, 0, 0], [across, 0, -deep], [0, 0, -deep]]
const four = (name: string) => [1, 2, 3, 4].map((i) => `${name}-${i}`)
const ESP = { holder: HOLDERS[0], boards: ["elec-esp32", "elec-esp32-usb"], at: holes(0.0232, 0.047), inserts: four("elec-esp-insert"), screws: four("elec-esp-screw") }
const PI = { holder: HOLDERS[1], boards: ["elec-pi"], at: holes(0.049, 0.058), inserts: four("elec-pi-insert"), screws: four("elec-pi-screw") }
const OPTO = { holder: HOLDERS[2], boards: ["elec-opto", "elec-opto-terminals", "elec-opto-chips", "elec-opto-small"], at: holes(0.032, 0.023), inserts: four("elec-opto-insert"), screws: four("elec-opto-screw") }
type Tier = typeof ESP
const TIERS: Tier[] = [ESP, PI, OPTO]
const withSockets = (screws: string[]) => screws.flatMap((name) => [name, `${name}-socket`])
const HOLDER_INSERTS = TIERS.flatMap((tier) => tier.inserts)
const BOARD_SCREWS = TIERS.flatMap((tier) => withSockets(tier.screws))
/** A holder with all that is on it. */
const whole = (tier: Tier) => [tier.holder, ...tier.boards, ...tier.inserts, ...withSockets(tier.screws)]
/** The frames round the places on the opto module's holder that are not used. */
const EXTRA_PLACES = [1, 2, 3].map((i) => `elec-opto-extra-${i}`)
/** The WAGO holder's two heat inserts, in the back of the frame, and the screws from the front. */
const WAGO_AT: Direction[] = [[0, 0, 0], [-0.038, 0, 0]]
const WAGO_INSERTS = ["elec-wago-insert-1", "elec-wago-insert-2"]
const WAGO_SCREWS = ["elec-wago-screw-1", "elec-wago-screw-2"]
const BOX = [FRAME, ...INSERTS, ...SCREWS, ...M3_SCREWS, ...M4_SCREWS, ...NUTS, ...SUPPLIES_60, SUPPLY_24, SUPPLY_5, ...DRIVES, RACK, ...RACK_INSERTS, ...withSockets(RACK_SCREWS), ...HOLDERS, ...BOARDS, ...HOLDER_INSERTS, ...BOARD_SCREWS, WAGO, ...WAGO_INSERTS, ...withSockets(WAGO_SCREWS)]

/** From the front, where the terminals of the drives and the supplies are, a little from the right and above. */
const FRONT: Direction = [0.55, 0.75, 1]
/** The back panel, at the front of the box as it lies on the table. The cables from outside come in through its slots. */
const BACK = "elec-back"
/** At the back of the rack, where its heat inserts are. */
const BEHIND: Direction = [0.8, 0.5, -1]

const PRESSES = 2
const pressed = (inserts: string[]) => 1 + inserts.length * PRESSES
/** Each insert is put on its hole, and the iron melts it in, one after the other. `out` points out of the holes. */
const meltTracks = (inserts: string[], iron: string, at: Direction[], out: Direction, begin: number, seconds: number): StepMotion["tracks"] => {
  const off = (distance: number, [x, y, z]: Direction = [0, 0, 0]): Direction => [x + out[0] * distance, y + out[1] * distance, z + out[2] * distance]
  return [
    ...inserts.map((part, i) => {
      const start = begin + 0.2 + i * PRESSES
      const keys: MotionKey[] = [
        { at: start, offset: off(0.035) },
        { at: start + 0.6, offset: off(0.0035) },
        { at: start + 1.3, offset: off(0.0035) },
        { at: start + 2.1, offset: off(0) },
        { at: seconds, offset: off(0) },
      ]
      return { parts: [part], keys }
    }),
    {
      parts: [iron],
      keys: at.flatMap((place, i): MotionKey[] => {
        const start = begin + 0.9 + i * PRESSES
        return [
          { at: start, offset: off(0.05, place) },
          { at: start + 0.5, offset: off(0.0035, place) },
          { at: start + 0.6, offset: off(0.0035, place) },
          { at: start + 1.4, offset: off(0, place) },
          { at: start + 1.7, offset: off(0.05, place) },
        ]
      }),
    },
  ]
}
const melt = (inserts: string[], iron: string, at: Direction[], out: Direction, views: StepMotion["views"]): StepMotion => {
  const seconds = pressed(inserts) + 1.5
  return { seconds, views, tracks: meltTracks(inserts, iron, at, out, 0, seconds), reveals: [] }
}

const MELT_INSERTS = melt(INSERTS, "elec-iron", INSERT_AT.map(([x, z]): Direction => [x, 0, z]), [0, 1, 0], [
  { at: 0, glide: 0, camera: [0.35, 0.8, 1], focus: INSERTS.slice(0, 4), span: 0.09 },
  { at: 1 + 4 * PRESSES, glide: 0.9, camera: [0.35, 0.8, 1], focus: INSERTS, span: 0.15 },
  { at: pressed(INSERTS) + 1.4, glide: 1.2, camera: FRONT, focus: [FRAME] },
])
const MELT_RACK_INSERTS = melt(RACK_INSERTS, "elec-rack-iron", RACK_INSERT_AT, [0, 0, -1], [
  { at: 0, glide: 0, camera: BEHIND, focus: [RACK] },
])

/** One holder after the other, side by side on the table: the ESP32's upside down, as its inserts go in from underneath. */
const EACH_HOLDER = 4 * PRESSES + 2.2
const HOLDERS_DONE = 3 * EACH_HOLDER
const UP: Direction = [0, 1, 0]
const FROM_THE_TABLE: Direction = [0.35, 1.1, 1]
const MELT_HOLDER_INSERTS: StepMotion = {
  seconds: HOLDERS_DONE,
  views: [
    { at: 0, glide: 0, camera: FROM_THE_TABLE, focus: [ESP.holder] },
    { at: EACH_HOLDER + 0.4, glide: 1.2, camera: FROM_THE_TABLE, focus: [PI.holder] },
    { at: 2 * EACH_HOLDER + 0.4, glide: 1.2, camera: FROM_THE_TABLE, focus: [OPTO.holder] },
    { at: HOLDERS_DONE - 0.1, glide: 1, camera: FROM_THE_TABLE, focus: HOLDERS },
  ],
  tracks: [
    // Upside down, what was at the back is at the front.
    ...meltTracks(ESP.inserts, "elec-esp-iron", ESP.at.map(([x, y, z]): Direction => [x, y, -z]), UP, 0.3, HOLDERS_DONE),
    ...meltTracks(PI.inserts, "elec-pi-iron", PI.at, UP, EACH_HOLDER + 0.5, HOLDERS_DONE),
    ...meltTracks(OPTO.inserts, "elec-opto-iron", OPTO.at, UP, 2 * EACH_HOLDER + 0.5, HOLDERS_DONE),
  ],
  reveals: [],
}
/** Where the holders lie for that, in metres from their places in the rack. */
const ON_THE_TABLE: ManualStep["bend"] = {
  from: -1,
  to: 0,
  groups: () => [
    // Turned over about the middle of the holder.
    { parts: [ESP.holder, ...ESP.inserts, "elec-esp-iron"], pivot: [0.0085, -0.9476, 0.7735], turn: Math.PI, move: [-0.08, 0.04, 0] },
    { parts: [OPTO.holder, ...OPTO.inserts, "elec-opto-iron", ...EXTRA_PLACES], pivot: [0, 0, 0], turn: 0, move: [0.08, -0.0514, -0.02] },
  ],
}

const EACH_BOARD_SCREW = 1.5
/** Some screws, one at a time, and the key that turns them. `side` is where they come from. */
const fastenTracks = (
  { screws, at }: Pick<Tier, "screws" | "at">,
  key: string,
  begin: number,
  seconds: number,
  side: "top" | "front" | "back" = "top",
): StepMotion["tracks"] => {
  const spinAxis: "y" | "z" = side === "top" ? "y" : "z"
  // Clockwise as seen from the side they come from.
  const turn = side === "back" ? 4 : -4
  const out = ({ top: [0, 1, 0], front: [0, 0, 1], back: [0, 0, -1] } satisfies Record<string, Direction>)[side]
  const off = (distance: number, [x, y, z]: Direction = [0, 0, 0]): Direction => [x + out[0] * distance, y + out[1] * distance, z + out[2] * distance]
  return [
    ...screws.map((name, i) => {
      const start = begin + i * EACH_BOARD_SCREW
      const keys: MotionKey[] = [
        { at: start, offset: off(0.035) },
        { at: start + 0.4, offset: off(0.004) },
        { at: start + 0.5, offset: off(0.004) },
        { at: start + 1.3, offset: [0, 0, 0], spin: turn },
        { at: seconds, offset: [0, 0, 0], spin: turn },
      ]
      return { parts: withSockets([name]), spinAxis, keys }
    }),
    {
      parts: [key],
      spinAxis,
      keys: at.flatMap((place, i): MotionKey[] => {
        const start = begin + i * EACH_BOARD_SCREW
        return [
          { at: start + 0.1, offset: off(0.05, place), spin: i * turn },
          { at: start + 0.5, offset: off(0.004, place), spin: i * turn },
          { at: start + 1.3, offset: off(0, place), spin: (i + 1) * turn },
        ]
      }),
    },
  ]
}
/** From behind and above, where the USB ports are. */
const PORTS: Direction = [0.8, 0.9, -0.9]
/** A board is put on its holder and screwed on. */
const mountBoard = (tier: Tier, key: string, camera: Direction): StepMotion => {
  const seconds = 2 + 4 * EACH_BOARD_SCREW + 0.8
  return {
    seconds,
    views: [{ at: 0, glide: 0, camera, focus: [tier.holder, ...tier.boards] }],
    tracks: [
      {
        parts: tier.boards,
        keys: [
          { at: 0.3, offset: [0, 0.05, 0] },
          { at: 1.6, offset: [0, 0, 0] },
          { at: seconds, offset: [0, 0, 0] },
        ],
      },
      ...fastenTracks(tier, key, 2, seconds),
    ],
    reveals: [],
  }
}

const EACH_HOLE = 1.9
const DRILLED = 0.4 + 4 * EACH_HOLE
const PI_ON = DRILLED + 2.4
const PI_DONE = PI_ON + 4 * EACH_BOARD_SCREW + 0.8
/** The holes of the Pi are opened up with the Pi on its own; then it is put on its holder and screwed on. */
const DRILL_AND_MOUNT_PI: StepMotion = {
  seconds: PI_DONE,
  views: [
    { at: 0, glide: 0, camera: PORTS, focus: PI.boards, span: 0.06 },
    { at: PI_ON - 0.2, glide: 1.2, camera: PORTS, focus: [PI.holder, ...PI.boards] },
  ],
  tracks: [
    {
      parts: PI.boards,
      keys: [
        { at: 0, offset: [0, 0, 0] },
        { at: DRILLED, offset: [0, 0, 0] },
        { at: DRILLED + 0.6, offset: [0, 0.04, 0] },
        { at: DRILLED + 1.8, offset: [0, 0, 0] },
        { at: PI_DONE, offset: [0, 0, 0] },
      ],
    },
    {
      parts: ["elec-drill-bit"],
      spinAxis: "y",
      keys: PI.at.flatMap(([x, , z], i): MotionKey[] => {
        const start = 0.4 + i * EACH_HOLE
        const spin = i * -30
        return [
          { at: start, offset: [x, 0.025, z], spin },
          { at: start + 0.5, offset: [x, 0, z], spin: spin - 8 },
          { at: start + 1.3, offset: [x, -0.004, z], spin: spin - 22 },
          { at: start + 1.7, offset: [x, 0.025, z], spin: spin - 30 },
        ]
      }),
    },
    ...fastenTracks(PI, "elec-pi-key", PI_ON, PI_DONE),
  ],
  reveals: [PI.holder, ...PI.inserts].map((part) => ({ part, from: DRILLED + 0.4 })),
}

const EACH_SLIDE = 2.2
const ALL_IN = 3 * EACH_SLIDE + 0.6
/** The holders go into the rack from the front, from the bottom up. */
const SLIDE_HOLDERS: StepMotion = {
  seconds: ALL_IN,
  views: [{ at: 0, glide: 0, camera: [0.7, 0.45, 1], focus: [RACK], span: 0.13 }],
  tracks: TIERS.map((tier, i) => ({
    parts: whole(tier),
    keys: [
      { at: 0.3 + i * EACH_SLIDE, offset: [0, 0, 0.15] },
      { at: 2 + i * EACH_SLIDE, offset: [0, 0, 0] },
      { at: ALL_IN, offset: [0, 0, 0] },
    ],
  })),
  reveals: [],
}

const RACK_SCREWED = 3.6 + RACK_SCREWS.length * EACH_BOARD_SCREW
const RACK_DONE = RACK_SCREWED + 1.8
/** The rack comes down into the frame with everything in it, and is screwed on from the back. */
const MOUNT_RACK: StepMotion = {
  seconds: RACK_DONE,
  views: [
    { at: 0, glide: 0, camera: FRONT, focus: BOX },
    { at: 3.5, glide: 1.3, camera: [0.5, 0.4, -1], focus: RACK_INSERTS },
    { at: RACK_DONE - 0.1, glide: 1.3, camera: FRONT, focus: BOX },
  ],
  tracks: [
    {
      parts: [RACK, ...RACK_INSERTS, ...TIERS.flatMap(whole)],
      keys: [
        { at: 0.4, offset: [0, 0.18, 0] },
        { at: 2, offset: [0, 0, 0] },
        { at: RACK_DONE, offset: [0, 0, 0] },
      ],
    },
    ...fastenTracks({ screws: RACK_SCREWS, at: RACK_INSERT_AT }, "elec-rack-key", 3.6, RACK_DONE, "back"),
  ],
  reveals: [],
}

const WAGO_COMES = 6.2
const WAGO_SCREWED = WAGO_COMES + 2 + WAGO_SCREWS.length * EACH_BOARD_SCREW
const WAGO_DONE = WAGO_SCREWED + 1.8
/** Two inserts into the back of the frame, and then the holder and its screws from the front. */
const MOUNT_WAGO: StepMotion = {
  seconds: WAGO_DONE,
  views: [
    { at: 0, glide: 0, camera: [0.6, 0.5, -1], focus: WAGO_INSERTS, span: 0.075 },
    { at: WAGO_COMES, glide: 1.3, camera: [0.12, 0.6, 1], focus: [WAGO], span: 0.06 },
    { at: WAGO_DONE - 0.1, glide: 1.3, camera: FRONT, focus: BOX },
  ],
  tracks: [
    ...meltTracks(WAGO_INSERTS, "elec-wago-iron", WAGO_AT, [0, 0, -1], 0.3, WAGO_DONE),
    {
      parts: [WAGO],
      keys: [
        { at: WAGO_COMES, offset: [0, 0.03, 0.08] },
        { at: WAGO_COMES + 1.6, offset: [0, 0, 0] },
        { at: WAGO_DONE, offset: [0, 0, 0] },
      ],
    },
    ...fastenTracks({ screws: WAGO_SCREWS, at: WAGO_AT }, "elec-wago-key", WAGO_COMES + 2, WAGO_DONE, "front"),
  ],
  reveals: [],
}

const UNDER = 4.6
const EACH_SCREW = 1.1
const SCREWED = UNDER + SCREW_AT.length * EACH_SCREW
/** T1 and then T2 slide in from the open front; the screws go in from underneath. */
const SLIDE_IN: StepMotion = {
  seconds: SCREWED + 1.8,
  views: [
    { at: 0, glide: 0, camera: FRONT, focus: [FRAME], span: 0.22 },
    { at: UNDER, glide: 1.2, camera: [0.35, -1, 0.55], focus: SUPPLIES_60 },
    { at: SCREWED + 1.6, glide: 1.3, camera: FRONT, focus: [FRAME] },
  ],
  tracks: [
    ...SUPPLIES_60.map((part, i) => ({
      parts: [part],
      keys: [
        { at: 0.2 + i * 1.5, offset: [0, 0, 0.26] },
        { at: 1.7 + i * 1.5, offset: [0, 0, 0] },
        { at: SCREWED + 1.8, offset: [0, 0, 0] },
      ] as MotionKey[],
    })),
    ...SCREW_AT.map((_, i) => {
      const start = UNDER + i * EACH_SCREW
      const keys: MotionKey[] = [
        { at: start, offset: [0, -0.04, 0] },
        { at: start + 0.4, offset: [0, -0.005, 0] },
        { at: start + 0.5, offset: [0, -0.005, 0] },
        { at: start + 1, offset: [0, 0, 0], spin: 3 },
        { at: SCREWED + 1.8, offset: [0, 0, 0], spin: 3 },
      ]
      return { parts: screw(i), spinAxis: "y" as const, keys }
    }),
    {
      parts: ["elec-screwdriver"],
      spinAxis: "y",
      keys: SCREW_AT.flatMap(([x, z], i): MotionKey[] => {
        const start = UNDER + i * EACH_SCREW
        return [
          { at: start + 0.1, offset: [x, -0.05, z], spin: i * 3 },
          { at: start + 0.5, offset: [x, -0.005, z], spin: i * 3 },
          { at: start + 1, offset: [x, 0, z], spin: i * 3 + 3 },
        ]
      }),
    },
  ],
  reveals: [],
}

const EACH_M3 = 1.4
const T3_COMES = 2 + 4 * EACH_M3 + 0.2
/** The last screw is on the other side of T3; the camera needs a moment to get there. */
const ROUND_T3 = 1
const MOUNTED = T3_COMES + 1.8 + 2 * EACH_M3 + ROUND_T3 + 1.8
const m3Start = (i: number) => (i < 4 ? 2 + i * EACH_M3 : T3_COMES + 1.8 + (i - 4) * (EACH_M3 + ROUND_T3))
/** T4 is put in its place and screwed on, and then T3, one screw at a time. */
const SCREW_ON_T4_AND_T3: StepMotion = {
  seconds: MOUNTED,
  views: [
    { at: 0, glide: 0, camera: FRONT, focus: [FRAME] },
    { at: 1.9, glide: 1, camera: [0.1, 1, 0.9], focus: [SUPPLY_5], span: 0.075 },
    { at: T3_COMES + 0.9, glide: 0.9, camera: FRONT, focus: [FRAME] },
    { at: T3_COMES + 1.9, glide: 0.8, camera: [-0.5, 1, 0.5], focus: ["elec-m3-5"], span: 0.055 },
    { at: m3Start(5) + 0.1, glide: 1, camera: [0.9, 0.75, 0.6], focus: ["elec-m3-6"], span: 0.055 },
    { at: MOUNTED - 0.1, glide: 1.2, camera: FRONT, focus: [FRAME] },
  ],
  tracks: [
    ...[SUPPLY_5, SUPPLY_24].map((part, i) => ({
      parts: [part],
      keys: [
        { at: 0.2 + i * (T3_COMES - 0.2), offset: [0, 0.16, 0] },
        { at: 1.5 + i * (T3_COMES - 0.2), offset: [0, 0, 0] },
        { at: MOUNTED, offset: [0, 0, 0] },
      ] as MotionKey[],
    })),
    ...INSERT_AT.map((_, i) => {
      const start = m3Start(i)
      const keys: MotionKey[] = [
        { at: start, offset: [0, 0.04, 0] },
        { at: start + 0.4, offset: [0, 0.006, 0] },
        { at: start + 0.5, offset: [0, 0.006, 0] },
        { at: start + 1.2, offset: [0, 0, 0], spin: -4 },
        { at: MOUNTED, offset: [0, 0, 0], spin: -4 },
      ]
      return { parts: m3(i), spinAxis: "y" as const, keys }
    }),
    // The key is there only while there is a screw to turn.
    ...[[0, 1, 2, 3], [4, 5]].map((screws) => ({
      parts: ["elec-hex-key"],
      spinAxis: "y" as const,
      keys: screws.flatMap((i): MotionKey[] => {
        const start = m3Start(i)
        const [x, z] = INSERT_AT[i]
        const foot = i === 0 || i === 3 ? 0 : -0.001
        return [
          { at: start + 0.1, offset: [x, 0.055, z], spin: i * -4 },
          { at: start + 0.5, offset: [x, 0.006 + foot, z], spin: i * -4 },
          { at: start + 1.2, offset: [x, foot, z], spin: i * -4 - 4 },
        ]
      }),
    })),
  ],
  reveals: [],
}

const M4_START = [4.2, 5.7, 11.4, 12.9]
const DRIVES_ON = 16
/** Nuts in from the back, the lower screws a little way in, the drives down over them, and the upper screws tight. */
const HANG_DRIVES: StepMotion = {
  seconds: DRIVES_ON,
  views: [
    { at: 0, glide: 0, camera: [0.45, 0.45, -1], focus: [FRAME] },
    { at: 4, glide: 1.3, camera: [0.25, 0.55, 1], focus: ["elec-m4-1", "elec-m4-2"] },
    { at: 7.9, glide: 0.8, camera: FRONT, focus: [FRAME, ...DRIVES], span: 0.2 },
    { at: 11.3, glide: 0.9, camera: [0.25, 1, 0.75], focus: ["elec-m4-3", "elec-m4-4"] },
    { at: DRIVES_ON - 0.1, glide: 1.2, camera: FRONT, focus: [FRAME, ...DRIVES] },
  ],
  tracks: [
    ...NUTS.map((part, i) => ({
      parts: [part],
      keys: [
        { at: 0.3 + i * 0.5, offset: [0, 0, -0.045] },
        { at: 1 + i * 0.5, offset: [0, 0, 0] },
        { at: DRIVES_ON, offset: [0, 0, 0] },
      ] as MotionKey[],
    })),
    ...M4_START.map((start, i) => {
      const keys: MotionKey[] = [
        { at: start, offset: [0, 0, 0.04] },
        { at: start + 0.4, offset: [0, 0, 0.006] },
        { at: start + 0.5, offset: [0, 0, 0.006] },
        { at: start + 1.3, offset: [0, 0, 0], spin: -4 },
        { at: DRIVES_ON, offset: [0, 0, 0], spin: -4 },
      ]
      return { parts: m4(i), spinAxis: "z" as const, keys }
    }),
    ...["elec-drive-b", "elec-drive-a"].map((part, i) => ({
      parts: [part],
      keys: [
        { at: 8 + i * 1.2, offset: [0, 0.17, 0] },
        { at: 9.4 + i * 1.2, offset: [0, 0, 0] },
        { at: DRIVES_ON, offset: [0, 0, 0] },
      ] as MotionKey[],
    })),
    ...[[0, 1], [2, 3]].map((screws) => ({
      parts: ["elec-hex-key-3"],
      spinAxis: "z" as const,
      keys: screws.flatMap((i): MotionKey[] => {
        const [x, y, z] = M4_AT[i]
        const start = M4_START[i]
        return [
          { at: start + 0.1, offset: [x, y, z + 0.055], spin: i * -4 },
          { at: start + 0.5, offset: [x, y, z + 0.006], spin: i * -4 },
          { at: start + 1.3, offset: [x, y, z], spin: i * -4 - 4 },
        ]
      }),
    })),
  ],
  reveals: [],
}

/** A wire as it is drawn: its parts, how long it takes, and the housings that go on its pins, at its start and at its end. */
type Drawn = { parts: string[]; seconds?: number; first?: string; last?: string }
type Stage = { camera: Direction; focus?: string[]; span?: number; wires: Drawn[] }
const partsOf = ({ parts, first, last }: Drawn) => [...parts, ...(first ? [first] : []), ...(last ? [last] : [])]
const wiresOf = (stages: Stage[]) => stages.flatMap((stage) => stage.wires.flatMap(partsOf))
/** One wire after the other. Every stage has its own view, and at the end the whole box is shown. */
function drawWires(stages: Stage[]): StepMotion {
  const views: StepMotion["views"] = []
  const grows: NonNullable<StepMotion["grows"]> = []
  const reveals: StepMotion["reveals"] = []
  let time = 0
  stages.forEach(({ camera, focus, span = 0.06, wires }, i) => {
    // A glide ends at its time: it starts when the wires before it are done.
    views.push({ at: i === 0 ? 0 : time + 1.2, glide: i === 0 ? 0 : 1.2, camera, focus: focus ?? wires.flatMap(partsOf), span })
    time += i === 0 ? 0.6 : 1.3
    for (const { parts, seconds = 1.6, first, last } of wires) {
      if (first) reveals.push({ part: first, from: time })
      grows.push({ parts, from: time, to: time + seconds })
      time += seconds + 0.2
      if (last) reveals.push({ part: last, from: time - 0.2 })
    }
    time += 0.6
  })
  views.push({ at: time + 1.4, glide: 1.4, camera: FRONT, focus: BOX })
  return { seconds: time + 1.5, views, tracks: [], reveals, grows }
}

/** The mains wires to a supply: L, N and earth, which is green with a yellow stripe. */
const mains = (to: string, seconds: number): Drawn[] =>
  [["l"], ["n"], ["pe", "pe-stripe"]].map((names) => ({ parts: names.map((name) => `elec-mains-${to}-${name}`), seconds }))
const MAINS: Stage[] = [
  // From a bit further out, to see the cable come in through the slot.
  { camera: [0.05, 0.45, 1], focus: [BACK], span: 0.05, wires: [{ parts: ["elec-mains-cable"], seconds: 1.8 }] },
  { camera: [0.15, 0.8, 1], focus: mains("t2", 0).flatMap(partsOf), span: 0.05, wires: mains("t2", 1.1) },
  { camera: [0.15, 0.75, 1], span: 0.08, wires: mains("t1", 1.6) },
  { camera: [-0.45, 0.9, 1], span: 0.08, wires: mains("t3", 2) },
]

const wire = (name: string, seconds?: number): Drawn => ({ parts: [name], seconds })
/** A wire that ends on a pin of a board, with a housing. */
const toPin = (name: string, seconds?: number): Drawn => ({ parts: [name], seconds, last: `${name}-pin` })

const MOTOR_POWER: Stage[] = [
  { camera: [0.5, 0.7, 1], wires: [wire("elec-60v-a-plus", 2.6), wire("elec-60v-a-minus", 2.6)] },
  { camera: [0.35, 0.7, 1], wires: [wire("elec-60v-b-plus", 2.6), wire("elec-60v-b-minus", 2.6)] },
]

const LOW_VOLTAGE: Stage[] = [
  { camera: [0.1, 1, 0.8], wires: [wire("elec-24v-plus"), wire("elec-24v-minus")] },
  { camera: [-0.35, 0.6, 1], wires: [toPin("elec-5v-pi-plus", 2.4), toPin("elec-5v-pi-minus", 2.4)] },
  { camera: [-0.3, 0.45, 1], wires: [wire("elec-5v-usb-plus", 0.6), wire("elec-5v-usb-minus", 0.6), { ...wire("elec-5v-usb-cable", 3), last: "elec-5v-usb-plug" }] },
  { camera: [0.35, 0.4, 1], wires: [wire("elec-5v-a", 2.8), wire("elec-5v-a-jumper-1", 0.7), wire("elec-5v-a-jumper-2", 0.7)] },
  { camera: [0.35, 0.4, 1], wires: [wire("elec-5v-b", 2.4), wire("elec-5v-b-jumper-1", 0.7), wire("elec-5v-b-jumper-2", 0.7)] },
]

const signals = (drive: "a" | "b") => [1, 2, 3, 4, 5].map((i) => toPin(`elec-signal-${drive}-${i}`, 2))
const DRIVE_SIGNALS: Stage[] = [
  { camera: [-0.15, 0.45, 1], wires: signals("a") },
  { camera: [0.15, 0.45, 1], wires: signals("b") },
]

const UART_LINK: Stage[] = [
  {
    camera: [0.3, 0.6, 1],
    wires: [
      { ...wire("elec-uart-tx", 2.6), first: "elec-uart-tx-pin-pi", last: "elec-uart-tx-pin-esp" },
      { ...wire("elec-uart-rx", 2.6), first: "elec-uart-rx-pin-pi", last: "elec-uart-rx-pin-esp" },
      { ...wire("elec-uart-ground", 2.6), first: "elec-uart-ground-pin-pi" },
    ],
  },
]

const SENSORS = ["shelf", "home"].map((name) => `elec-sensor-${name}`)
const SENSOR_WIRES: Stage[] = [
  { camera: [-0.3, 0.8, 1], wires: SENSORS.map((name) => wire(`${name}-cable`, 1.6)) },
  { camera: [-0.5, 0.6, 1], wires: [...SENSORS.map((name) => wire(`${name}-plus`)), ...SENSORS.map((name) => wire(`${name}-minus`))] },
  { camera: [-0.4, 0.8, 1], focus: ["elec-opto"], wires: SENSORS.map((name) => wire(`${name}-signal`, 1)) },
  { camera: [-0.5, 0.6, 1], wires: [wire("elec-opto-ground-in", 2), wire("elec-opto-ground-in-jumper", 0.7)] },
  { camera: [0.45, 0.5, 1], wires: [toPin("elec-opto-v1", 2.4), toPin("elec-opto-v2", 2.4), wire("elec-opto-ground-out", 2.4), wire("elec-opto-ground-out-jumper", 0.7)] },
]

/** The motor cable and the encoder cable of each drive, first in along the front edge, then core by core. */
const motorCables = (drive: "a" | "b"): Stage[] => {
  const cores = (cable: string, count: number, seconds: number) => Array.from({ length: count }, (_, i) => wire(`elec-${cable}-${drive}-${i + 1}`, seconds))
  const [motor, encoder] = [cores("motor", 4, 1), cores("encoder", 6, 0.9)]
  return [
    { camera: drive === "a" ? [0.4, 0.75, 1] : [-0.2, 0.75, 1], wires: [wire(`elec-motor-${drive}-cable`, 2.6), wire(`elec-encoder-${drive}-cable`, 2.6)] },
    { camera: drive === "a" ? [0.45, 0.35, 1] : [-0.45, 0.35, 1], focus: [...motor, ...encoder].flatMap(partsOf), span: 0.05, wires: [...motor, ...encoder] },
  ]
}
const MOTOR_CABLES: Stage[] = [...motorCables("a"), ...motorCables("b")]

/** The lights that show that everything has power. */
const LIGHTS = ["t1", "t2", "drive-a", "drive-b", "pi", "esp32"].map((name) => `elec-light-${name}`)
const LIGHT_VIEW = { camera: [0.05, 0.12, 1] as Direction, focus: [...LIGHTS.slice(2), "elec-esp32", "elec-pi"] }
/** Past all the terminals once more, and then the lights come on. */
const POWER_ON: StepMotion = {
  seconds: 23,
  views: [
    { at: 0, glide: 0, camera: [0.15, 0.8, 1], focus: MAINS[2].wires.flatMap(partsOf), span: 0.08 },
    { at: 4.2, glide: 1.4, camera: [0.1, 1, 0.8], focus: ["elec-24v-plus", "elec-24v-minus"], span: 0.06 },
    { at: 8.2, glide: 1.4, camera: [-0.3, 0.4, 1], focus: MOTOR_CABLES[3].wires.flatMap(partsOf), span: 0.06 },
    { at: 12.2, glide: 1.4, camera: [0.3, 0.4, 1], focus: MOTOR_CABLES[1].wires.flatMap(partsOf), span: 0.06 },
    { at: 15.6, glide: 1.4, camera: FRONT, focus: BOX },
    { at: 21, glide: 2, ...LIGHT_VIEW },
  ],
  tracks: [],
  reveals: LIGHTS.map((part, i) => ({ part, from: i < 2 ? 17 : i < 4 ? 17.5 : 18 })),
}

/** The home sensor on the table with a piece of foil at its end, and the light of its channel on the opto module. */
const SENSOR_BODY = [1, 2, 3, 4, 5].map((i) => `elec-sensor-body-${i}`)
const FOIL = "elec-foil"
/** When the foil is at the sensor. It stays there the last time. */
const FOIL_AT: [number, number][] = [[2.6, 4.4], [8.4, 10], [12, 13.6], [17.2, 19], [21, 23]]
const SENSOR_TEST_VIEW = { camera: [0.5, 0.85, 1] as Direction, focus: [FOIL, ...SENSOR_BODY, "elec-opto"] }
const SENSOR_TEST: StepMotion = {
  seconds: 25,
  views: [
    { at: 0, glide: 0, camera: [-1, 0.9, 0.55], focus: [FOIL, ...SENSOR_BODY], span: 0.07 },
    { at: 7.2, glide: 1.6, ...SENSOR_TEST_VIEW },
    { at: 16.4, glide: 1.8, camera: [0.15, 1, 0.8], focus: ["elec-opto"], span: 0.05 },
    { at: 25, glide: 1.6, ...SENSOR_TEST_VIEW },
  ],
  tracks: [
    {
      parts: [FOIL],
      keys: [
        { at: 0, offset: [0, 0, 0.05] },
        ...FOIL_AT.flatMap(([from, to], i): MotionKey[] => [
          { at: from - 0.8, offset: [0, 0, 0.05] },
          { at: from, offset: [0, 0, 0] },
          { at: i + 1 < FOIL_AT.length ? to : 25, offset: [0, 0, 0] },
          ...(i + 1 < FOIL_AT.length ? [{ at: to + 0.7, offset: [0, 0, 0.05] as Direction }] : []),
        ]),
      ],
    },
  ],
  reveals: [
    ...["elec-light-sensor", "elec-in2-dark"].flatMap((part) => FOIL_AT.map(([from, to], i) => ({ part, from, to: i + 1 < FOIL_AT.length ? to : undefined }))),
    ...FOIL_AT.map(([from], i) => ({ part: "elec-light-in2", from: i ? FOIL_AT[i - 1][1] : 0, to: from })),
  ],
}

const SUPPLY_LABELS = [
  { part: "elec-supply-60-a", text: "T1 · 60 V" },
  { part: "elec-supply-60-b", text: "T2 · 60 V" },
  { part: SUPPLY_24, text: "T3 · 24 V" },
  { part: SUPPLY_5, text: "T4 · 5 V" },
]
const DRIVE_LABELS = [
  { part: "elec-drive-a", text: "Drive A" },
  { part: "elec-drive-b", text: "Drive B" },
]
const BOARD_LABELS = [
  { part: "elec-esp32", text: "ESP32" },
  { part: "elec-pi", text: "Raspberry Pi 5" },
  { part: "elec-opto", text: "Opto module" },
]

export const ELECTRICS_PARTS: ManualItem[] = [
  { name: "Power supply, 60 V DC", quantity: 2, note: "StepperOnline LE-350-60, T1 and T2, one for each motor drive; their screws are in the box" },
  { name: "Power supply, 24 V DC", quantity: 1, note: "Mean Well LRS-100-24, T3, for the sensors and T4" },
  { name: "DC-DC converter, 5 V", quantity: 1, note: "EA50-5V, T4, 12/24 V in" },
  { name: "Closed-loop stepper drive", quantity: 2, note: "StepperOnline CL86Y" },
  { name: "Raspberry Pi 5", quantity: 1 },
  { name: "ESP32 DevKit, 30 pins, USB-C", quantity: 1 },
  { name: "Optocoupler module, PC817, 2 channels", quantity: 1, note: "for the two sensors" },
  { name: "WAGO holder", quantity: 1, note: "optional, for WAGO connectors above the PCB rack" },
  { name: "Heat insert, M3 x 5 x 4 mm, for the WAGO holder", quantity: WAGO_INSERTS.length, note: "optional" },
  { name: "Socket head screw, M3 x 14 or M3 x 16 mm", quantity: WAGO_SCREWS.length, note: "optional, for the WAGO holder" },
  { name: "Inductive sensor, NPN, normally open", quantity: 2, note: "Heschen SN04-N, one for home and one for the shelves; the shelf sensor is optional, not needed with closed-loop steppers" },
  { name: "Frame-Electronic", quantity: 1, note: "3D printed" },
  { name: "Heat insert, M3 x 5 x 4 mm", quantity: INSERTS.length + RACK_INSERTS.length + HOLDER_INSERTS.length + 10, note: "the kind used in Voron printers: 6 for Frame-Electronic, 4 for PCB-Rack, 12 for the holders of the boards and 10 for Frame-Body" },
  { name: "Socket head screw, M3 x 8 or M3 x 10 mm", quantity: M3_SCREWS.length / 2, note: "for T3 and T4" },
  { name: "Socket head screw, M3 x 12 mm", quantity: ESP.screws.length, note: "for the ESP32" },
  { name: "Button head screw, M3 x 6 mm", quantity: PI.screws.length, note: "for the Raspberry Pi" },
  { name: "Socket head screw, M3 x 8 mm", quantity: OPTO.screws.length, note: "for the opto module" },
  { name: "Socket head screw, M3 x 10 mm", quantity: RACK_SCREWS.length, note: "for PCB-Rack" },
  { name: "Socket head screw, M4 x 12 mm", quantity: 4, note: "for the motor drives" },
  { name: "Socket head screw, M4 x 10 mm", quantity: 4, note: "Frame-Body to the sides of T1 and T2" },
  { name: "Button head screw, M3 x 8 mm", quantity: 10, note: "ISO 7380, Front and Back to Frame-Body" },
  { name: "Nut, M4", quantity: NUTS.length, note: "for the motor drives" },
  { name: "PCB-Rack, ESP32-Frame, RPI-Frame and Opto-Frame", quantity: 1, note: "3D printed, one of each" },
]

export const ELECTRICS_TOOLS = ["Hex keys, 2, 2.5 and 3 mm", "Soldering iron with a tip for M3 heat inserts", "Drill bit, 3 mm", "Screwdriver for the terminals", "Wire stripper and crimping tool with ferrules", "Multimeter"]

const MAINS_WARNING =
  "230 V can kill. Keep the box unplugged while you work on it. Let a qualified electrician do or check the mains wiring, and earth every power supply."

/** A top sprocket, its hub, its Axle-Cover and the bolt in the middle turn round the shaft, which runs along x. The right ones are named right-. */
const SPROCKET_CENTRE = ["top-wheel", "top-hub", "axle-cover", "axle-glue", "hub-bolt", "hub-bolt-socket", "hub-bolt-washer"]
/** The five hub screws, 17.93 mm from the shaft; the first is straight down. In the model's axes: y up, z to the front. */
const SPROCKET_SCREWS = [1, 2, 3, 4, 5].map((n) => {
  const a = -Math.PI / 2 + ((n - 1) / 5) * 2 * Math.PI
  const suffix = n === 1 ? "" : `-${n}`
  return { parts: [`hub-screw${suffix}`, `hub-screw-cross${suffix}`], y: 0.01793 * Math.sin(a), z: -0.01793 * Math.cos(a) }
})
type Sprocket = "left" | "right"
const onSide = (side: Sprocket, names: string[]) => (side === "left" ? names : names.map((name) => `right-${name}`))
/** Seen from inside the cabinet, from the other side. */
const sprocketView = (side: Sprocket, at: number, glide: number): StepMotion["views"][number] => ({
  at,
  glide,
  camera: [side === "left" ? 1 : -1, 0.3, 0.7],
  focus: onSide(side, ["top-wheel"]),
  span: 0.3,
})
/** Taps on the up arrow. Each turns the sprockets a little, the front up and the top backwards: a negative turn round x. Drawn larger than it is, about 2.3 degrees, so it can be seen. */
const TAP_TURN = -0.03
const TAP_SECONDS = 0.7
function sprocketTaps(sides: Sprocket[], taps: number[], views: StepMotion["views"], seconds: number): StepMotion {
  // The turn so far at a time, eased in each tap. Spin is mixed straight between keys, so there are many of them.
  const turnAt = (time: number) =>
    taps.reduce((sum, start) => {
      const t = Math.min(1, Math.max(0, (time - start) / TAP_SECONDS))
      return sum + TAP_TURN * t * t * (3 - 2 * t)
    }, 0)
  const times = [0, ...taps.flatMap((start) => Array.from({ length: 11 }, (_, i) => start + (i / 10) * TAP_SECONDS)), seconds]
  return { seconds, views, tracks: sprocketTracks(sides, turnAt, times), reveals: [] }
}

/** The top sprockets, their hubs and hub screws, turned round the shaft by `turnAt(time)` turns at each of `times`. */
export function sprocketTracks(sides: Sprocket[], turnAt: (time: number) => number, times: number[]): StepMotion["tracks"] {
  const keysFor = (y: number, z: number): MotionKey[] =>
    times.map((at) => {
      const a = turnAt(at) * 2 * Math.PI
      return { at, offset: [0, y * Math.cos(a) - z * Math.sin(a) - y, y * Math.sin(a) + z * Math.cos(a) - z], spin: turnAt(at) }
    })
  return sides.flatMap((side) => [
    { parts: onSide(side, SPROCKET_CENTRE), keys: keysFor(0, 0) },
    ...SPROCKET_SCREWS.map(({ parts, y, z }) => ({ parts: onSide(side, parts), keys: keysFor(y, z) })),
  ])
}

export function electricsSteps(earlier: string[], cabinet: string[]): ManualStep[] {
  const others = earlier.filter((name) => !BOX.includes(name))
  const wiring = (step: Omit<ManualStep, "hides" | "camera" | "focus">): ManualStep => ({
    hides: others,
    glass: [BACK],
    camera: FRONT,
    focus: BOX,
    ...step,
  })
  /** Hides all but some parts of the box, for what is put together beside it. */
  const only = (keep: string[]) => [...others, ...BOX.filter((name) => !keep.includes(name))]
  return [
    {
      title: "Melt the heat inserts into the electrics frame",
      adds: [FRAME, ...INSERTS],
      hides: others,
      motion: MELT_INSERTS,
      camera: FRONT,
      focus: [FRAME],
      parts: [
        { name: "Frame-Electronic", quantity: 1, note: "3D printed" },
        { name: "Heat insert, M3 x 5 x 4 mm", quantity: INSERTS.length, note: "the kind used in Voron printers" },
      ],
      instructions: [
        "The chains are done, so the electrics come next. They are built in their own box on the table.",
        "Lay Frame-Electronic on the table with its open side towards you.",
        "Heat the soldering iron with a tip for M3 heat inserts, to the temperature the inserts are made for.",
        "Put an insert on each of the six holes on top of the beams: four on the left, one in the middle and one at the front on the right.",
        "Melt them in from above, straight down, until they are flush with the beam. Lift the iron straight up.",
        "Let them cool before you screw into them.",
      ],
      warning: "The iron and the inserts are hot. Do not touch them until they have cooled.",
    },
    {
      title: "Slide in the 60 V power supplies",
      adds: [...SUPPLIES_60, ...SCREWS],
      hides: others,
      motion: SLIDE_IN,
      camera: FRONT,
      focus: [FRAME],
      labels: SUPPLY_LABELS.slice(0, 2),
      parts: [
        { name: "Power supply, 60 V DC", quantity: 2, note: "StepperOnline LE-350-60" },
        { name: "Screw for the 60 V power supply", quantity: 8, note: "four for each, in the box with the supply from StepperOnline" },
      ],
      instructions: [
        "Set the 115/230 V switch on the side of both supplies to the voltage of your mains, 230 V in Europe. The wrong setting can destroy them.",
        "Slide T1 into the right side of the frame from the open front, under the beams, with its terminals towards you.",
        "Slide T2 into the left side in the same way. T1 is for drive A and T2 for drive B, so each supply sits on the same side as its drive.",
        "Tilt the frame so that you can reach underneath, and hold the supplies so that they do not slide out.",
        "Line up the four holes under each supply with the holes in the frame.",
        "Screw each supply on from underneath with the four screws that came with it. Put all four in loosely first, then tighten them.",
      ],
    },
    {
      title: "Mount the 5 V and 24 V power supplies",
      adds: [SUPPLY_5, SUPPLY_24, ...M3_SCREWS],
      hides: others,
      motion: SCREW_ON_T4_AND_T3,
      camera: FRONT,
      focus: [FRAME],
      labels: SUPPLY_LABELS.slice(2),
      parts: [
        { name: "DC-DC converter, 5 V", quantity: 1, note: "EA50-5V" },
        { name: "Power supply, 24 V DC", quantity: 1, note: "Mean Well LRS-100-24" },
        { name: "Socket head screw, M3 x 8 or M3 x 10 mm", quantity: M3_SCREWS.length / 2, note: "four for T4 and two for T3" },
      ],
      instructions: [
        "Put the 5 V converter (T4) on the beams to the left, with its four holes over the four heat inserts.",
        "Screw it on with four M3 screws, one at a time, with a 2.5 mm hex key.",
        "Put the 24 V power supply (T3) on the beams to the right, with its terminals to the left and its two holes over the last two heat inserts.",
        "Screw it on with two M3 screws in the same way.",
        "Tighten the screws until the supplies sit still, but not harder: the inserts can be pulled out of the plastic.",
      ],
    },
    {
      title: "Mount the motor drives",
      adds: [...DRIVES, ...M4_SCREWS, ...NUTS],
      hides: others,
      motion: HANG_DRIVES,
      camera: FRONT,
      focus: [FRAME, ...DRIVES],
      labels: DRIVE_LABELS,
      parts: [
        { name: "Closed-loop stepper drive", quantity: 2, note: "StepperOnline CL86Y" },
        { name: "Socket head screw, M4 x 12 mm", quantity: 4, note: "two for each drive" },
        { name: "Nut, M4", quantity: NUTS.length, note: "two for each drive" },
      ],
      instructions: [
        "Press an M4 nut into each of the four hexagonal holes in the back of the frame.",
        "From the front, screw an M4 x 12 mm screw into each of the two lower nuts with a 3 mm hex key. Leave a gap behind the head, so that the drive still slides in easily.",
        "Slide each drive down from above, with its terminals to the front, so that the slot at the bottom goes in behind the head of the lower screw.",
        "The left one is drive B, for motor B, and the right one is drive A, for motor A.",
        "Put a screw through the slot at the top of each drive, into the upper nut, and tighten it.",
      ],
    },
    {
      title: "Upload the software to the ESP32",
      // Only the board: this is done at the computer, before it goes into the box.
      shows: ESP.boards,
      hides: only(ESP.boards),
      camera: [0.3, 0.9, 1],
      focus: ESP.boards,
      labels: [{ part: "elec-esp32-usb", text: "USB-C" }],
      info: "This is done at a computer, before the ESP32 goes into the box. You only do it once: the ESP32 keeps the software when it loses power.",
      parts: [{ name: "USB cable for the ESP32", quantity: 1, note: "one that carries data, not only power; USB-C on this board" }],
      links: [
        { text: "The code on GitHub", href: "https://github.com/Swede-maker/paternoster-filament-storage" },
        { text: "Visual Studio Code", href: "https://code.visualstudio.com/Download" },
        { text: "USB driver for CH340 boards", href: "https://www.wch-ic.com/downloads/CH341SER_EXE.html" },
        { text: "USB driver for CP2102 boards", href: "https://www.silabs.com/developer-tools/usb-to-uart-bridge-vcp-drivers" },
      ],
      instructions: [
        "Open the code on GitHub, click the green Code button and pick Download ZIP. Right-click the downloaded file and choose Extract All.",
        "The ESP32's software is in the folder pi-agent/esp32-servo. It is the folder with platformio.ini in it.",
        "Download Visual Studio Code for your computer and install it. The default choices are fine.",
        "Open Visual Studio Code. It asks you to sign in: click Continue without Signing In, and then Get Started.",
        "Click Extensions on the left (or press Ctrl+Shift+X), search for PlatformIO IDE and click Install. It then downloads its tools, which takes a few minutes. Restart Visual Studio Code when it asks you to.",
        "Choose File, Open Folder, and pick the esp32-servo folder from the ZIP. PlatformIO finds platformio.ini and shows its buttons in the bar at the bottom. The first time, it downloads what it needs for the ESP32; let it finish.",
        "Plug the ESP32 into the computer with the USB cable. Click the house at the bottom (PIO Home) and then Devices: the ESP32 is listed as a COM port, such as USB-SERIAL CH340. If no new port shows up, install the driver for the chip next to the USB socket (CH340 or CP2102), or try another cable.",
        "Click the arrow at the bottom (Upload). PlatformIO builds the software and uploads it; it finds the port by itself. The first time takes a few minutes.",
        "If it stops at Connecting..., hold down the BOOT button on the ESP32 until the upload starts.",
        "It is done when the terminal shows SUCCESS.",
        "To check it: click the plug at the bottom (Serial Monitor). The ESP32 writes a line starting with ST several times a second. Close the monitor, and unplug the ESP32.",
      ],
      pictures: [
        { after: 1, src: "/manual/esp32/1-download-zip.webp", alt: "GitHub: the green Code button, and Download ZIP", width: 1200, height: 750 },
        { after: 2, src: "/manual/esp32/2-firmware-folder.webp", alt: "GitHub: the folder pi-agent/esp32-servo, with platformio.ini", width: 1200, height: 750 },
        { after: 3, src: "/manual/esp32/3-install-vscode.webp", alt: "The download page of Visual Studio Code", width: 1200, height: 750 },
        { after: 4, src: "/manual/esp32/4-skip-sign-in.webp", alt: "Visual Studio Code: Continue without Signing In", width: 1200, height: 800 },
        { after: 5, src: "/manual/esp32/5-install-platformio.webp", alt: "Visual Studio Code: Extensions, PlatformIO IDE and its Install button", width: 1200, height: 800 },
        { after: 6, src: "/manual/esp32/6-open-folder.webp", alt: "The esp32-servo folder open, and the PlatformIO buttons at the bottom", width: 1440, height: 900 },
        { after: 7, src: "/manual/esp32/7-devices.webp", alt: "PIO Home, Devices: the ESP32 on COM3 as USB-SERIAL CH340", width: 1440, height: 900 },
        { after: 10, src: "/manual/esp32/8-upload-success.webp", alt: "The upload finished with SUCCESS", width: 1440, height: 900 },
        { after: 11, src: "/manual/esp32/9-serial-monitor.webp", alt: "The Serial Monitor: the ESP32 writes its ST lines", width: 1440, height: 325 },
      ],
      warning: "Upload with the ESP32 loose on the table, connected only to the computer. Never with the box's power on.",
    },
    {
      title: "Install the software on the Raspberry Pi",
      // Only the board: this too is done before it goes into the box.
      shows: PI.boards,
      hides: only(PI.boards),
      camera: [0.3, 0.9, 1],
      focus: PI.boards,
      info: "This is done at a computer and on the Raspberry Pi itself, before the Pi goes into the box. There is plenty of help online on Raspberry Pi Imager if you get stuck.",
      parts: [
        { name: "microSD card", quantity: 1, note: "16 GB or more" },
        { name: "USB-C power supply for the Raspberry Pi", quantity: 1, note: "only for this step; in the box, T4 powers it" },
      ],
      links: [
        { text: "Raspberry Pi Imager", href: "https://www.raspberrypi.com/software/" },
        { text: "The install command on GitHub", href: "https://github.com/Swede-maker/paternoster-filament-storage#1-install" },
      ],
      instructions: [
        "Install Raspberry Pi Imager on your computer, and put the microSD card in the computer.",
        "In Imager, choose your Raspberry Pi, Raspberry Pi OS (64-bit) and the card. Before it writes, edit the settings: a user name and password, your Wi-Fi, and turn on SSH.",
        "Put the card in the Raspberry Pi and power it. Give it a few minutes to start the first time.",
        "On your computer, open a terminal (PowerShell on Windows) and log in: ssh your-user-name@raspberrypi.local, or the name you gave it in Imager. Answer yes the first time, and type the password.",
        "Run the install command from the README on GitHub. Copy it with the button at the right of the box:",
        "curl -fsSL https://raw.githubusercontent.com/Swede-maker/paternoster-filament-storage/main/setup.sh | sudo bash",
        "It asks what the Pi should be: pick Master, then Raspberry Pi, then with carousel. For the motors pick 2, closed-loop steppers, and for the ESP32 pick UART. Then enter the number of shelves.",
        "It installs everything by itself, which takes a while. When it is done, it prints the app's address and the hotspot password: write the password down.",
        "Restart the Pi once (sudo reboot), as the UART needs it. Then shut it down (sudo poweroff), wait until its light stops blinking, and unplug it.",
      ],
      pictures: [{ after: 5, src: "/manual/pi/1-install-command.webp", alt: "GitHub: the install command in the README, and its copy button", width: 1200, height: 658 }],
      warning: "The install command runs as administrator on the Pi. Only run it on a Pi you set up for PAX.",
    },
    {
      title: "Melt the heat inserts into the PCB rack",
      adds: [RACK, ...RACK_INSERTS],
      // Only the rack: it is made ready beside the box.
      hides: only([RACK, ...RACK_INSERTS]),
      motion: MELT_RACK_INSERTS,
      camera: BEHIND,
      focus: [RACK],
      parts: [
        { name: "PCB-Rack", quantity: 1, note: "3D printed" },
        { name: "Heat insert, M3 x 5 x 4 mm", quantity: RACK_INSERTS.length, note: "the kind used in Voron printers" },
      ],
      instructions: [
        "Put the box aside for a moment and take PCB-Rack.",
        "Lay it down with its back facing up. The back is the side with four holes for heat inserts: one in each foot at the bottom, and one on each side further up.",
        "Put an insert on each hole and melt it in, straight down, until it is flush with the plastic. Lift the iron straight up.",
        "Let them cool before you screw into them.",
      ],
      warning: "The iron and the inserts are hot. Do not touch them until they have cooled.",
    },
    {
      title: "Melt the heat inserts into the holders of the boards",
      adds: [...HOLDERS, ...HOLDER_INSERTS],
      shows: EXTRA_PLACES,
      hides: only([...HOLDERS, ...HOLDER_INSERTS]),
      motion: MELT_HOLDER_INSERTS,
      bend: ON_THE_TABLE,
      camera: FROM_THE_TABLE,
      focus: HOLDERS,
      labels: [
        { part: ESP.holder, text: "ESP32-Frame" },
        { part: PI.holder, text: "RPI-Frame" },
        { part: OPTO.inserts[0], text: "Opto-Frame" },
        ...EXTRA_PLACES.map((part) => ({ part, text: "Extra" })),
      ],
      parts: [
        { name: "ESP32-Frame, RPI-Frame and Opto-Frame", quantity: 1, note: "3D printed, one of each" },
        { name: "Heat insert, M3 x 5 x 4 mm", quantity: HOLDER_INSERTS.length, note: "four in each holder" },
      ],
      instructions: [
        "ESP32-Frame: turn it upside down and melt four inserts in from underneath. Push each one about 2.5 mm into its hole, until it stops against the edge inside.",
        "RPI-Frame: melt four inserts in from above, until they are flush with the plastic.",
        "Opto-Frame: melt four inserts in from above, in the four holes at the front.",
        "The places marked Extra on Opto-Frame are for your own modifications. Leave them empty, or put inserts in them if you plan to add more boards.",
        "Let everything cool before you screw into it.",
      ],
      warning: "The iron and the inserts are hot. Do not touch them until they have cooled.",
    },
    {
      title: "Mount the ESP32 on its holder",
      adds: [...ESP.boards, ...withSockets(ESP.screws)],
      hides: only(whole(ESP)),
      motion: mountBoard(ESP, "elec-esp-key", PORTS),
      camera: PORTS,
      focus: [ESP.holder, ...ESP.boards],
      labels: [{ part: "elec-esp32-usb", text: "USB-C" }],
      parts: [
        { name: "ESP32 DevKit, 30 pins, USB-C", quantity: 1 },
        { name: "Socket head screw, M3 x 12 mm", quantity: ESP.screws.length },
      ],
      instructions: [
        "Put the ESP32 on the four posts of ESP32-Frame, with its pins up and its USB-C port to the back. The back is the end that goes into the rack first.",
        "Screw it on with four M3 x 12 mm screws and a 2.5 mm hex key. They go through the posts, down into the inserts underneath.",
        "Tighten them gently, so that the board does not bend.",
      ],
    },
    {
      title: "Mount the Raspberry Pi on its holder",
      adds: [...PI.boards, ...withSockets(PI.screws)],
      hides: only(whole(PI)),
      motion: DRILL_AND_MOUNT_PI,
      camera: PORTS,
      focus: [PI.holder, ...PI.boards],
      parts: [
        { name: "Raspberry Pi 5", quantity: 1 },
        { name: "Button head screw, M3 x 6 mm", quantity: PI.screws.length },
      ],
      instructions: [
        "The mounting holes of the Raspberry Pi are 2.7 mm, too small for M3. Open the four holes up to 3 mm, very carefully.",
        "Turn the drill bit by hand or at the lowest speed, straight down, with hardly any pressure. Stay inside the metal ring round each hole.",
        "Brush off all the dust, so that no metal is left on the board.",
        "Put the Pi on RPI-Frame with its USB and network ports to the back.",
        "Screw it on with four M3 x 6 mm button head screws and a 2 mm hex key. Tighten them gently.",
      ],
      warning: "A slip with the drill can ruin the Pi. Drill with the power disconnected, and touch bare metal first to get rid of static electricity.",
    },
    {
      title: "Mount the opto module on its holder",
      adds: [...OPTO.boards, ...withSockets(OPTO.screws)],
      hides: only(whole(OPTO)),
      motion: mountBoard(OPTO, "elec-opto-key", [0.5, 1, 0.9]),
      camera: [0.5, 1, 0.9],
      focus: [OPTO.holder, ...OPTO.boards],
      parts: [
        { name: "Optocoupler module, PC817, 2 channels", quantity: 1 },
        { name: "Socket head screw, M3 x 8 mm", quantity: OPTO.screws.length },
      ],
      instructions: [
        "Put the opto module on Opto-Frame, over the four inserts at the front.",
        "Screw it on with four M3 x 8 mm screws and a 2.5 mm hex key. Tighten them gently.",
      ],
    },
    {
      title: "Slide the holders into the rack",
      hides: only([RACK, ...RACK_INSERTS, ...TIERS.flatMap(whole)]),
      motion: SLIDE_HOLDERS,
      camera: [0.7, 0.45, 1],
      focus: [RACK, ...HOLDERS],
      labels: BOARD_LABELS,
      instructions: [
        "Stand PCB-Rack up with its open front towards you. The heat inserts are in the back.",
        "Slide the ESP32 into the grooves at the bottom, with its USB-C port first.",
        "Slide the Raspberry Pi into the middle, with its USB ports first.",
        "Slide the opto module in at the top, with the module towards you.",
        "Push each holder in until it stops.",
      ],
    },
    {
      title: "Mount the rack in the frame",
      adds: withSockets(RACK_SCREWS),
      motion: MOUNT_RACK,
      hides: others,
      camera: FRONT,
      focus: BOX,
      parts: [{ name: "Socket head screw, M3 x 10 mm", quantity: RACK_SCREWS.length }],
      instructions: [
        "Stand the rack in the middle of the frame, between the two drives, with its back against the frame.",
        "Line up the four holes in the back of the frame with the heat inserts in the rack.",
        "Screw the rack on from the back with four M3 x 10 mm screws and a 2.5 mm hex key. Their heads sink into the frame.",
        "Put all four in loosely first, then tighten them.",
      ],
    },
    {
      title: "OPTIONAL: Mount the WAGO holder",
      adds: [WAGO, ...WAGO_INSERTS, ...withSockets(WAGO_SCREWS)],
      motion: MOUNT_WAGO,
      hides: others,
      camera: FRONT,
      focus: BOX,
      parts: [
        { name: "WAGO holder", quantity: 1, note: "optional" },
        { name: "Heat insert, M3 x 5 x 4 mm", quantity: WAGO_INSERTS.length, note: "the kind used in Voron printers" },
        { name: "Socket head screw, M3 x 14 or M3 x 16 mm", quantity: WAGO_SCREWS.length },
      ],
      instructions: [
        "This step is optional. The holder gives WAGO connectors a place above the rack. Skip it if you do not need it.",
        "Melt two heat inserts into the two holes at the top of the frame, from the back, until they are flush with the plastic. Let them cool.",
        "Put the WAGO holder against the frame from the front, over the two holes.",
        "Screw it on from the front with two M3 x 14 or M3 x 16 mm screws and a 2.5 mm hex key. A 16 mm screw sticks out about 1 mm at the back.",
      ],
      warning: "The iron and the inserts are hot. Keep the iron away from the wires and boards, and do not touch the inserts until they have cooled.",
    },
    wiring({
      title: "Wire the mains to the power supplies",
      adds: [BACK, ...wiresOf(MAINS)],
      motion: drawWires(MAINS),
      diagram: MAINS_DIAGRAM,
      labels: SUPPLY_LABELS.slice(0, 3),
      parts: [
        { name: "Back", quantity: 1, note: "3D printed, the panel with two slots" },
        { name: "Mains cable with plug", quantity: 1, note: "3 wires: L, N and PE" },
        { name: "Set of mains wires, L, N and PE", quantity: 2, note: "T2 to T1, and T1 to T3" },
      ],
      instructions: [
        "Be sure that the 115/230 V switches of T1 and T2 were set to the voltage of your mains before they went in. If you are not, take them out and look.",
        "Find the terminals. T1 and T2, seen from the front: L, N and earth from the right. T3, seen from its terminals: L, N and earth from the left. Go by what is printed on yours.",
        "Take Back, the panel with the two slots. Do not fasten it yet: just stand it loose in front of the box. It is shown see-through from here on, so you can see what is behind it.",
        "Every cable from outside goes through its slots: the mains, the sensors and drive B's cables through the big one, and drive A's motor and encoder cables through the small one. Thread each cable through before you connect it, so you do not have to undo the wiring to get Back on later.",
        "Push the mains cable through the right end of the big slot, from the outside.",
        "Connect the mains cable to T2: L to L, N to N, and PE, the green and yellow wire, to the earth terminal.",
        "Go on from T2 to T1 with three more wires: L to L, N to N and earth to earth.",
        "Go on from T1 to T3 in the same way.",
        "The terminals of T2 and T1 hold two wires each. The first wires carry the current of all three supplies, so use the same thickness as the mains cable all the way.",
        "Pull on every wire to check that it is held.",
      ],
      warning: MAINS_WARNING,
    }),
    wiring({
      title: "Wire 60 V to the motor drives",
      adds: wiresOf(MOTOR_POWER),
      motion: drawWires(MOTOR_POWER),
      diagram: MOTOR_POWER_DIAGRAM,
      labels: [...SUPPLY_LABELS.slice(0, 2), ...DRIVE_LABELS],
      instructions: [
        "Find the terminals. T1 and T2, seen from the front: three for +V to the left, then three for −V. On a drive, the two AC terminals are the lowest.",
        "From T1: + to the upper AC terminal of drive A, and − to the lower AC terminal.",
        "From T2: + to the upper AC terminal of drive B, and − to the lower AC terminal.",
        "Use wire thick enough for the motor current, at least 1 mm².",
      ],
      warning: "Never connect or disconnect a motor or a drive while the power is on.",
    }),
    wiring({
      title: "Wire 24 V and 5 V",
      adds: wiresOf(LOW_VOLTAGE),
      motion: drawWires(LOW_VOLTAGE),
      diagram: LOW_VOLTAGE_DIAGRAM,
      labels: [...SUPPLY_LABELS.slice(2), { part: "elec-pi", text: "Raspberry Pi 5" }, { part: "elec-esp32", text: "ESP32" }, ...DRIVE_LABELS],
      instructions: [
        "Find the terminals. T3, seen from its terminals: the two for +V are furthest to the right, with −V next to them. T4, seen from its terminals: input + and −, then output − and +. The + of the output is last. Go by what is printed on yours.",
        "From T3 (24 V): + to the + input of T4, and − to the − input of T4.",
        "From T4 (5 V): + to pin 2 (5V) of the Pi's GPIO header, and − to a GND pin, such as pin 9.",
        "From T4: + and − to a USB-C cable for the ESP32, and plug it in.",
        "From T4: + to PU+, DR+ and MF+ of drive A, and to PU+, DR+ and MF+ of drive B. Short jumpers between the three terminals of a drive are fine.",
        "The 24 V for the sensors comes from T3 too; it is wired with the sensors.",
      ],
      warning: "Do not switch on the power yet. T4 is measured in a later step, before the Pi and the ESP32 get power from it: more than 5.25 V can destroy them.",
    }),
    wiring({
      title: "Connect the drives to the ESP32",
      adds: wiresOf(DRIVE_SIGNALS),
      motion: drawWires(DRIVE_SIGNALS),
      diagram: DRIVE_SIGNALS_DIAGRAM,
      labels: [...DRIVE_LABELS, { part: "elec-esp32", text: "ESP32" }],
      instructions: [
        "The terminals of a drive from the top: PU+, PU−, DR+, DR−, MF+, MF−, Pend+, Pend−, ALM+ and ALM−.",
        "The ESP32 lies with its underside up, so its pins are mirrored. Read the names on the board before you put a wire on.",
        "Drive A: PU− to D25, DR− to D26, MF− to D27, ALM+ to D18 and ALM− to GND of the ESP32.",
        "Drive B: PU− to D32, DR− to D33, MF− to D14, ALM+ to D19 and ALM− to GND of the ESP32.",
        "The ESP32 has two GND pins, and later steps need them too. Join ground wires that share a pin, for example in a WAGO connector.",
        "Leave Pend+ and Pend− empty. The encoder and motor terminals are wired in a later step.",
        "In the app, pick the closed-loop stepper profile for the motor controller.",
      ],
    }),
    wiring({
      title: "Connect the Pi to the ESP32",
      adds: wiresOf(UART_LINK),
      motion: drawWires(UART_LINK),
      diagram: UART_DIAGRAM,
      labels: [
        { part: "elec-pi", text: "Raspberry Pi 5" },
        { part: "elec-esp32", text: "ESP32" },
      ],
      instructions: [
        "Pi pin 8 (GPIO14, TXD) to D21 of the ESP32.",
        "Pi pin 10 (GPIO15, RXD) to D22 of the ESP32.",
        "Pi GND to GND of the ESP32, so that they share the same ground.",
        "The link runs over UART. When the agent is installed on the Pi, pick the UART link to the ESP32.",
      ],
    }),
    wiring({
      title: "Connect the sensors through the opto module",
      adds: wiresOf(SENSOR_WIRES),
      motion: drawWires(SENSOR_WIRES),
      diagram: SENSORS_DIAGRAM,
      labels: [{ part: "elec-opto", text: "Opto module" }, { part: "elec-esp32", text: "ESP32" }, SUPPLY_LABELS[2]],
      info: "Shelf sensor: not needed when using closed-loop steppers, only optional! Without it, leave out its three wires, and the wire from V1 to D4.",
      parts: [
        { name: "Home sensor, inductive, NPN, normally open", quantity: 1, note: "Heschen SN04-N" },
        { name: "Shelf sensor, the same kind", quantity: 1, note: "optional, not needed with closed-loop steppers" },
      ],
      pictures: [
        { after: 1, src: "/manual/cabinet/1-sensor-cable-top.webp", alt: "The home sensor above the chain, its cable going up through a hole in the top of the cabinet", width: 700, height: 934 },
        { after: 1, src: "/manual/cabinet/2-sensor-cable-top-wide.webp", alt: "The same, seen from further away, with the cabinet door open", width: 700, height: 936 },
      ],
      instructions: [
        "First thread the sensor cable through the hole in the top of the cabinet, from inside: the sensor stays inside the cabinet, above the chain, and the cable comes out on top.",
        "Then thread the sensor cables through the big slot of Back before you connect them, at its left end: the shelf sensor's beside drive B's cables, the home sensor's furthest to the left. Back is still loose.",
        "Both sensors: brown to + of T3 (24 V), blue to − of T3.",
        "Black of the shelf sensor to IN1 of the opto module, and black of the home sensor to IN2.",
        "Both G terminals on the input side of the opto module to − of T3.",
        "V1 of the opto module to D4 of the ESP32 (shelf), and V2 to D13 (home).",
        "Both G terminals on the output side to GND of the ESP32.",
        "The sensors themselves are mounted in the cabinet later; leave their cables long enough to reach.",
      ],
      warning: "The 24 V side and the ESP32 side of the opto module must never touch. 24 V on an ESP32 pin destroys it.",
    }),
    wiring({
      title: "Set the switches on the drives",
      diagram: SWITCHES_DIAGRAM,
      labels: DRIVE_LABELS,
      instructions: [
        "On both drives, set SW1 to OFF, for pulse and direction.",
        "Set SW3 to SW6 to the pulses per revolution you want, from the table printed on the drive. 1600 or 3200 is a good start.",
        "Set both drives the same, and enter the same number as Pulses per revolution in the app.",
        "SW2 sets the direction. The app can reverse a motor too, so leave it as it is.",
      ],
    }),
    wiring({
      title: "Connect the closed-loop motors and their encoders",
      adds: wiresOf(MOTOR_CABLES),
      motion: drawWires(MOTOR_CABLES),
      diagram: MOTORS_DIAGRAM,
      labels: DRIVE_LABELS,
      info: "The colours are those of StepperOnline's cables for the CL86Y. Go by the table that came with your motor if it says something else.",
      parts: [
        { name: "Motor cable, 4 wires", quantity: 2, note: "one for each motor" },
        { name: "Encoder cable, 6 wires", quantity: 2, note: "one for each motor" },
      ],
      instructions: [
        "Thread the cables through Back before you connect them; it is still loose. Those of drive A go through the small slot, the motor cable to the left of the encoder cable. Those of drive B go through the big slot, between the mains cable and the sensor cables. Mark them A and B at both ends.",
        "Motor cable, to the terminals above AC: black to A+, green to A−, red to B+ and blue to B−.",
        "Encoder cable, to the six terminals above those: yellow to EB+, green to EB−, black to EA+, blue to EA−, red to VCC and white to EGND.",
        "Do the same on the other drive. Both cables from motor A go to drive A, and both from motor B to drive B.",
        "Keep the encoder cables away from the motor cables and the mains where you can. The motor current can disturb them.",
        "Pull on every wire to check that it is held. They are plugged into the motors in the next step, before the power goes on.",
      ],
      warning: "Never connect or disconnect a motor or an encoder while the power is on. If the encoder of one motor goes to the other drive, the motors can jerk or run away.",
    }),
    {
      title: "Check everything once more and switch on the power",
      shows: LIGHTS,
      hides: others,
      glass: [BACK],
      motion: POWER_ON,
      ...LIGHT_VIEW,
      labels: [
        { part: "elec-light-drive-a", text: "Green", above: true },
        { part: "elec-light-drive-b", text: "Green", above: true },
        { part: "elec-light-pi", text: "Pi · green", above: true },
        { part: "elec-light-esp32", text: "ESP32 · red", above: true },
      ],
      info: "Go through every wire one extra time before you switch on. Take the wiring diagrams of the steps before, one by one, and follow each wire with your finger from end to end. It is worth the time: one wrong wire can destroy the boards.",
      instructions: [
        "Unplugged: check L, N and earth on T1, T2 and T3, that the 115/230 V switches are right, and that no bare wire sticks out of a terminal.",
        "Check + and − of the 60 V, the 24 V and the 5 V, that the 24 V goes to the input of T4 and not to its output, and that no 24 V goes to the ESP32.",
        "Check with the multimeter that + and − of each supply's output are not shorted, and that earth has contact from the plug to the metal of T1, T2 and T3.",
        "Plug the motor cables and the encoder cables into both motors now, while the power is off: never with the power on.",
        "Loosen all the wires from the + output of T4 and keep their ends apart from everything. Close the covers over the mains terminals, move tools and loose wires away, and plug in.",
        "Measure without touching anything else: about 60 V on T1 and T2, 24 V on T3 and 5 V, at most 5.25 V, on T4. Is something wrong, unplug at once and find out why.",
        "Unplug and wait until all the lights are out. Then put the wires back on the + output of T4.",
        "Plug in again and look at the lights. T1, T2 and T3: green. Both drives: green.",
        "Raspberry Pi: green. It can blink, also when it has no SD card with a system yet. Steady red means that it is shut down.",
        "ESP32: red, on the side of the board that faces down here. The blue light comes with the firmware: it blinks until the Pi has contact, and is then steady.",
        "A red light on a drive is an alarm. Unplug, wait, and check the motor and encoder wires. Never plug them in with the power on.",
        "No light, a smell, smoke or a hot part: unplug at once, and go through the wiring again.",
      ],
      warning: "230 V can kill, and the supplies keep their charge for a while after they are unplugged. Never touch the wiring while the power is on. Keep your fingers away from the motors: they can jerk when they get power. Let a qualified electrician check the mains wiring before you plug in.",
    },
    {
      title: "Test the home sensor with a piece of aluminium foil",
      shows: [...LIGHTS, ...SENSOR_BODY, FOIL, "elec-light-sensor", "elec-in2-dark"],
      hides: others,
      glass: [BACK],
      motion: SENSOR_TEST,
      ...SENSOR_TEST_VIEW,
      labels: [
        { part: SENSOR_BODY[1], text: "Home sensor" },
        { part: "elec-light-in2", text: "IN2 · lit, no metal", above: true },
        { part: "elec-in2-dark", text: "IN2 · out, metal", above: true },
      ],
      info: "The light on the opto module works the other way round from the one on the sensor: it is lit when there is no metal, and goes out when the sensor sees metal. The app is set up for that.",
      parts: [{ name: "Aluminium foil", quantity: 1, note: "a piece folded flat, about 4 x 4 cm" }],
      instructions: [
        "Unplug the box. Lay the home sensor on the table in front of it, away from everything made of metal, and plug in again.",
        "The sensor feels metal at its short end, the one opposite the cable. Hold the foil flat against that end, 1 to 2 mm away.",
        "The red light on the sensor comes on, or gets brighter.",
        "At the same time, the light of channel 2 (IN2) on the opto module goes out. Take the foil away, and it comes back on.",
        "Do it a few times. Both lights must react every time.",
        "If you use the optional shelf sensor, test it the same way. It has channel 1 (IN1).",
        "No light on the sensor: unplug, and check brown to + and blue to − of T3.",
        "The sensor reacts but the opto module does not: unplug, and check black to IN2 and both G to − of T3. If the light on the module never comes on at all, the sensor may be a version without a pull-up resistor inside, which does not work with this wiring.",
        "Unplug when you are done.",
      ],
      warning: "The power is on during this test. Foil conducts: use one small piece, keep it in front of the box, and never let it or your fingers get near the wiring. Always unplug before you change a wire.",
    },
    {
      title: "Set up the app for the carousel",
      shows: LIGHTS,
      hides: others,
      glass: [BACK],
      ...LIGHT_VIEW,
      labels: [{ part: "elec-light-pi", text: "Pi · green", above: true }],
      info: "This is done in the app, on a computer, tablet or phone on the same network as the Pi. The box has power, but nothing moves in this step.",
      links: [{ text: "Open the app at pax-master.local", href: "http://pax-master.local" }],
      instructions: [
        "Plug in the box and give the Pi a minute to start. Then open http://pax-master.local in a web browser, or the address the install printed.",
        "The first time, the app shows Set up your storage. Pick Filament and Carousel, and Horizontal carousel. Fill in the number of shelves and the slots per shelf. Under Motor drive, pick Closed-loop stepper or servo (PUL/DIR), and then Closed-loop stepper (CL86Y, CL57T). Click Build machine.",
        "The app asks Carousel needs homing. Click Not now: the carousel is not ready to move yet. If the setup was done before, check that the same choices are set under Settings, Storage units.",
        "Open Settings and then Storage units. Your carousel is there, marked Hardware.",
        "Under Motor controller, pick ESP32. Under Link to the Pi, pick UART (GPIO 14/15). Leave Serial device empty and Baud at 460,800.",
        "Pulses per revolution: the same number you set with the DIP switches on the drives, such as 1600. Both drives must have the same setting.",
        "Gear ratio: the ratio of the gearbox on the motors, 50 for a 1:50 gearbox.",
        "Pulse rate at 100 %: 10000 is a good start with 1600 pulses and a 1:50 gearbox. Look at the box At the sprocket, 100 %: it should show about 7.5 rpm. With other pulses or another gearbox, change the pulse rate until it does.",
        "Positioning: pick Shelf sensor if both the shelf sensor and the home sensor are installed. Pick Home only if only the home sensor is installed.",
        "Do not click Calibrate, and do not home the carousel yet.",
      ],
      pictures: [
        { after: 2, src: "/manual/app/1-setup.webp", alt: "Set up your storage: Carousel, shelves and slots, Closed-loop stepper CL86Y, and Build machine", width: 1000, height: 1830 },
        { after: 4, src: "/manual/app/2-storage-units.webp", alt: "Settings, Storage units: the carousel, marked Hardware", width: 942, height: 420 },
        { after: 5, src: "/manual/app/3-esp32-uart.webp", alt: "Motor controller ESP32, and the link UART (GPIO 14/15)", width: 942, height: 1005 },
        { after: 8, src: "/manual/app/4-pulses.webp", alt: "1600 pulses per revolution, 10000 pulses/s and a 1:50 gear: 7.5 rpm at the sprocket", width: 942, height: 561 },
        { after: 9, src: "/manual/app/5-positioning.webp", alt: "Positioning: Shelf sensor or Home only", width: 942, height: 285 },
      ],
      warning: "Wait with Calibrate and Home now. They make the carousel run on its own, and the motors are tested one at a time first.",
    },
    {
      title: "Test motor A: jog the left sprocket",
      // Back at the cabinet: the chains and the box are out of the picture, and so is the right side, to see the left sprocket from inside.
      hides: [...earlier.filter((name) => !cabinet.includes(name)), ...BOX, ...insideView(cabinet)],
      motion: sprocketTaps(["left"], [1.5, 3.2, 4.9, 6.6], [sprocketView("left", 0, 0)], 9.8),
      camera: [1, 0.3, 0.7],
      focus: ["top-wheel"],
      labels: [{ part: "top-wheel", text: "Motor A · left sprocket", above: true }],
      info: "One tap of 500 pulses turns the sprocket only about 2.3 degrees, so watch it closely. The animation shows it larger, to be seen.",
      instructions: [
        "Click Home, at the bottom left of the app. Pick the carousel's storage at the top if it is not already shown.",
        "Scroll down the panel on the left to Servo Micro-Jog. Click 500, or type 500 in the box for pulses if it is not already chosen.",
        "Click MOTOR A. The arrows below light up.",
        "Click the up arrow, once at a time. The left sprocket moves a little each time.",
        "Check the way it turns: the front of the sprocket goes up, and the top goes backwards, towards the back of the cabinet.",
        "If it turns the other way, switch off the power, wait until the lights are out, and flip the direction switch among the DIP switches of drive A (SW1 on the CL86Y; check the table printed on the drive). Switch on again and test once more.",
        "If it does not move at all: switch off the power and check the wiring of drive A. The motor cable and the encoder cable, at the drive and at the motor; PU−, DR− and MF− to the ESP32; and the 5 V to PU+, DR+ and MF+. A red light on the drive is an alarm, often a motor or encoder cable that is loose.",
        "To see if the Pi has contact with the ESP32 over UART, log in to the Pi with SSH, as when you installed it, and run:",
        "journalctl -u paternoster-agent -b --no-pager | grep -i esp32 | tail -n 10",
        "The last line should say ESP32 servo controller on /dev/serial0 (uart, 460800 baud, …): then they have contact. NOT connected yet, ESP32 link lost or ESP32 is not answering PING as the last line means no contact. Check the three UART wires (Pi GPIO14 to ESP32 D21, GPIO15 to D22, GND to GND), that the ESP32 has power, and that you picked UART in the install and in the app.",
        "When it turns the right way, click Deselect.",
      ],
      pictures: [
        { after: 1, src: "/manual/app/6-home.webp", alt: "Home: the Home button at the bottom left, and Servo Micro-Jog in the panel on the left", width: 1200, height: 938 },
        { after: 4, src: "/manual/app/7-micro-jog.webp", alt: "Servo Micro-Jog: 500 pulses, MOTOR A and the up arrow", width: 430, height: 630 },
      ],
      warning: "The motor gets full power when you click an arrow. Keep your hands, tools and cables away from the sprockets, and only change DIP switches with the power off.",
    },
    {
      title: "Test both motors together",
      // Both sprockets, each seen from inside: the side panels are drawn see-through.
      hides: [...earlier.filter((name) => !cabinet.includes(name)), ...BOX],
      glass: ["SideL", "SideR"],
      motion: sprocketTaps(
        ["left", "right"],
        [1.5, 3.1, 6.4, 8],
        [sprocketView("left", 0, 0), sprocketView("right", 5.6, 1.6)],
        11,
      ),
      camera: [1, 0.3, 0.7],
      focus: ["top-wheel"],
      labels: [
        { part: "top-wheel", text: "Motor A · left", above: true },
        { part: "right-top-wheel", text: "Motor B · right", above: true },
      ],
      info: "Motor A turns the right way since the step before. Now both run together, and motor B must turn the same way as motor A.",
      instructions: [
        "In Servo Micro-Jog, keep 500 pulses and click BOTH (A + B).",
        "Click the up arrow, once at a time. Both sprockets move a little each time.",
        "Check that both turn the same way: the front of each sprocket goes up, and the top goes backwards, towards the back of the cabinet. Look at one sprocket and then the other.",
        "If motor B turns the other way: open Settings, then Storage units, and click the switch Mirror motor B direction to flip it. It is on from the start, as the two motors face each other, so it is usually turned off here. Go back to Home and test again.",
        "If motor B does not move at all, check drive B and its cables the same way as for motor A in the step before.",
        "When both turn the same way, click Deselect.",
      ],
      pictures: [
        { after: 1, src: "/manual/app/8-micro-jog-both.webp", alt: "Servo Micro-Jog: 500 pulses, BOTH and the up arrow", width: 430, height: 630 },
        { after: 4, src: "/manual/app/9-mirror-motor-b.webp", alt: "Settings, Storage units: the switch Mirror motor B direction", width: 880, height: 190 },
      ],
      warning: "Both motors get full power when you click an arrow. Keep your hands, tools and cables away from both sprockets.",
    },
  ]
}

/** The right side and its motor unit, which are between the camera and the left sprocket when it is seen from inside. */
const insideView = (cabinet: string[]) => cabinet.filter((name) => name.startsWith("right-") || name === "SideR" || name === "hole-right")
