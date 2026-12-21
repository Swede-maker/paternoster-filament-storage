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
const BOARDS = ["elec-esp32", "elec-pi", "elec-opto", "elec-opto-terminals"]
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
const BOX = [FRAME, ...INSERTS, ...SCREWS, ...M3_SCREWS, ...M4_SCREWS, ...NUTS, ...SUPPLIES_60, SUPPLY_24, SUPPLY_5, ...DRIVES, RACK, ...RACK_INSERTS, ...HOLDERS, ...BOARDS, WAGO]

/** From the front, where the terminals of the drives and the supplies are, a little from the right and above. */
const FRONT: Direction = [0.55, 0.75, 1]
/** At the back of the rack, where its heat inserts are. */
const BEHIND: Direction = [0.8, 0.5, -1]

const PRESSES = 2
const pressed = (inserts: string[]) => 1 + inserts.length * PRESSES
/** Each insert is put on its hole, and the iron melts it in, one after the other. `out` points out of the holes. */
const melt = (inserts: string[], iron: string, at: Direction[], out: Direction, views: StepMotion["views"]): StepMotion => {
  const seconds = pressed(inserts) + 1.5
  const off = (distance: number, [x, y, z]: Direction = [0, 0, 0]): Direction => [x + out[0] * distance, y + out[1] * distance, z + out[2] * distance]
  return {
    seconds,
    views,
    tracks: [
      ...inserts.map((part, i) => {
        const start = 0.2 + i * PRESSES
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
          const start = 0.9 + i * PRESSES
          return [
            { at: start, offset: off(0.05, place) },
            { at: start + 0.5, offset: off(0.0035, place) },
            { at: start + 0.6, offset: off(0.0035, place) },
            { at: start + 1.4, offset: off(0, place) },
            { at: start + 1.7, offset: off(0.05, place) },
          ]
        }),
      },
    ],
    reveals: [],
  }
}

const MELT_INSERTS = melt(INSERTS, "elec-iron", INSERT_AT.map(([x, z]): Direction => [x, 0, z]), [0, 1, 0], [
  { at: 0, glide: 0, camera: [0.35, 0.8, 1], focus: INSERTS.slice(0, 4), span: 0.09 },
  { at: 1 + 4 * PRESSES, glide: 0.9, camera: [0.35, 0.8, 1], focus: INSERTS, span: 0.15 },
  { at: pressed(INSERTS) + 1.4, glide: 1.2, camera: FRONT, focus: [FRAME] },
])
const MELT_RACK_INSERTS = melt(RACK_INSERTS, "elec-rack-iron", RACK_INSERT_AT, [0, 0, -1], [
  { at: 0, glide: 0, camera: BEHIND, focus: [RACK] },
])

/** The rack comes down into the frame with everything in it. */
const LOWER_RACK: StepMotion = {
  seconds: 2.4,
  views: [{ at: 0, glide: 0, camera: FRONT, focus: BOX }],
  tracks: [
    {
      parts: [RACK, ...RACK_INSERTS, ...HOLDERS, ...BOARDS, WAGO],
      keys: [
        { at: 0.4, offset: [0, 0.18, 0] },
        { at: 2, offset: [0, 0, 0] },
        { at: 2.4, offset: [0, 0, 0] },
      ],
    },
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
  { name: "WAGO connectors", quantity: 1, note: "on top of the PCB rack" },
  { name: "Inductive sensor, NPN, normally open", quantity: 2, note: "Heschen SN04-N, one for the shelves and one for home" },
  { name: "Frame-Electronic", quantity: 1, note: "3D printed" },
  { name: "Heat insert, M3 x 5 x 4 mm", quantity: INSERTS.length + RACK_INSERTS.length, note: "the kind used in Voron printers, six for Frame-Electronic and four for PCB-Rack" },
  { name: "Socket head screw, M3 x 8 or M3 x 10 mm", quantity: M3_SCREWS.length / 2, note: "for T3 and T4" },
  { name: "Socket head screw, M4 x 12 mm", quantity: 4, note: "for the motor drives" },
  { name: "Nut, M4", quantity: NUTS.length, note: "for the motor drives" },
  { name: "PCB-Rack, ESP32-Frame, RPI-Frame and Opto-Frame", quantity: 1, note: "3D printed, one of each" },
]

export const ELECTRICS_TOOLS = ["Hex keys, 2.5 and 3 mm", "Screwdriver for the terminals", "Wire stripper and crimping tool with ferrules", "Multimeter"]

const MAINS_WARNING =
  "230 V can kill. Keep the box unplugged while you work on it. Let a qualified electrician do or check the mains wiring, and earth every power supply."

export function electricsSteps(earlier: string[]): ManualStep[] {
  const others = earlier.filter((name) => !BOX.includes(name))
  const wiring = (step: Omit<ManualStep, "hides" | "camera" | "focus">): ManualStep => ({
    hides: others,
    camera: FRONT,
    focus: BOX,
    ...step,
  })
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
      title: "Melt the heat inserts into the PCB rack",
      adds: [RACK, ...RACK_INSERTS],
      // Only the rack: it is made ready beside the box.
      hides: [...others, ...BOX.filter((name) => name !== RACK && !RACK_INSERTS.includes(name))],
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
      title: "Put the ESP32, the Pi and the opto module in the rack",
      adds: [...HOLDERS, ...BOARDS, WAGO],
      motion: LOWER_RACK,
      hides: others,
      camera: FRONT,
      focus: [RACK, ...HOLDERS, ...BOARDS, WAGO],
      labels: BOARD_LABELS,
      parts: [
        { name: "ESP32-Frame, RPI-Frame and Opto-Frame", quantity: 1, note: "3D printed, one of each" },
        { name: "ESP32 DevKit, 30 pins, USB-C", quantity: 1 },
        { name: "Raspberry Pi 5", quantity: 1 },
        { name: "Optocoupler module, PC817, 2 channels", quantity: 1 },
        { name: "WAGO connectors", quantity: 1 },
      ],
      instructions: [
        "Put the ESP32 in ESP32-Frame, the Raspberry Pi 5 on RPI-Frame and the opto module on Opto-Frame.",
        "Fasten the three holders in the PCB rack: the ESP32 at the bottom, the Pi in the middle and the opto module at the top.",
        "Put the WAGO connectors on top of the rack.",
        "Stand the rack in the middle of the frame, between the two drives, and screw it on from the back of the frame with M3 screws into the four heat inserts.",
      ],
    },
    wiring({
      title: "Wire the mains to the power supplies",
      diagram: MAINS_DIAGRAM,
      labels: SUPPLY_LABELS.slice(0, 3),
      parts: [{ name: "Mains cable with plug", quantity: 1, note: "3 wires: L, N and PE" }],
      instructions: [
        "Connect L of the mains cable to the L terminal of T1, T2 and T3.",
        "Connect N to the N terminal of T1, T2 and T3.",
        "Connect PE, the green and yellow wire, to the earth terminal of T1, T2 and T3.",
        "Pull on every wire to check that it is held.",
      ],
      warning: MAINS_WARNING,
    }),
    wiring({
      title: "Wire 60 V to the motor drives",
      diagram: MOTOR_POWER_DIAGRAM,
      labels: [...SUPPLY_LABELS.slice(0, 2), ...DRIVE_LABELS],
      instructions: [
        "From T1: + to the upper AC terminal of drive A, and − to the lower AC terminal.",
        "From T2: + to the upper AC terminal of drive B, and − to the lower AC terminal.",
        "Use wire thick enough for the motor current, at least 1 mm².",
      ],
      warning: "Never connect or disconnect a motor or a drive while the power is on.",
    }),
    wiring({
      title: "Wire 24 V and 5 V",
      diagram: LOW_VOLTAGE_DIAGRAM,
      labels: [...SUPPLY_LABELS.slice(2), { part: "elec-pi", text: "Raspberry Pi 5" }, { part: "elec-esp32", text: "ESP32" }, ...DRIVE_LABELS],
      instructions: [
        "From T3 (24 V): + to the + input of T4, and − to the − input of T4.",
        "From T4 (5 V): + to pin 2 (5V) of the Pi's GPIO header, and − to a GND pin, such as pin 9.",
        "From T4: + and − to a USB-C cable for the ESP32, and plug it in.",
        "From T4: + to PU+, DR+ and MF+ of drive A, and to PU+, DR+ and MF+ of drive B. Short jumpers between the three terminals of a drive are fine.",
        "The 24 V for the sensors comes from T3 too; it is wired with the sensors.",
      ],
      warning: "Check with the multimeter that T4 gives 5 V before anything is connected to it. More than 5.25 V can destroy the Pi and the ESP32.",
    }),
    wiring({
      title: "Connect the drives to the ESP32",
      diagram: DRIVE_SIGNALS_DIAGRAM,
      labels: [...DRIVE_LABELS, { part: "elec-esp32", text: "ESP32" }],
      instructions: [
        "Drive A: PU− to D25, DR− to D26, MF− to D27, ALM+ to D18 and ALM− to GND of the ESP32.",
        "Drive B: PU− to D32, DR− to D33, MF− to D14, ALM+ to D19 and ALM− to GND of the ESP32.",
        "Leave Pend+, Pend− and the encoder terminals for now; the encoder cables come with the motors.",
        "In the app, pick the closed-loop stepper profile for the motor controller.",
      ],
    }),
    wiring({
      title: "Connect the Pi to the ESP32",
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
      diagram: SENSORS_DIAGRAM,
      labels: [{ part: "elec-opto", text: "Opto module" }, { part: "elec-esp32", text: "ESP32" }, SUPPLY_LABELS[2]],
      parts: [{ name: "Inductive sensor, NPN, normally open", quantity: 2, note: "Heschen SN04-N" }],
      instructions: [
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
  ]
}
