/**
 * The 2D wiring diagrams of the electrics steps. Pins are named as they are printed on the parts;
 * a name used twice on one part gets "#2", "#3" ..., which is not shown.
 * Coordinates are in the diagram's own units; it is scaled to the width it gets.
 */

export type WiringDevice = {
  id: string
  label: string
  sub?: string
  x: number
  y: number
  w: number
  fill?: string
  pins: { left?: string[]; right?: string[] }
  /** The pins on the right are the same terminals as those on the left: drawn joined, and named once. */
  through?: boolean
}

export type Wire = {
  from: [device: string, pin: string]
  to: [device: string, pin: string]
  color: string
  dashed?: boolean
  /** Where the wire runs up or down. Half way without it. */
  lane?: number
  label?: string
}

export type WiringDiagram = {
  caption: string
  width: number
  /** Empty space at the bottom, where the button to enlarge it would cover something. */
  below?: number
  devices: WiringDevice[]
  wires: Wire[]
  legend: { color: string; text: string }[]
  /** A row of DIP switches, drawn instead of devices. */
  switches?: { x: number; y: number; items: { name: string; state: "on" | "off" | "any"; note: string }[] }
}

const COLOR = {
  live: "#92400e",
  neutral: "#2563eb",
  earth: "#65a30d",
  plus: "#dc2626",
  minus: "#111827",
  pulse: "#7c3aed",
  direction: "#0891b2",
  free: "#db2777",
  alarm: "#16a34a",
  shelf: "#7c3aed",
  home: "#0891b2",
}

const SUPPLY = "#e2e8f0"
const DRIVE = "#fee2e2"
const BOARD = "#dcfce7"

/** From the mains to T2, on to T1 and on to T3. A supply is wired on from the same terminals as it is fed at. */
const MAINS_CHAIN = ["mains", "t2", "t1", "t3"]
export const MAINS_DIAGRAM: WiringDiagram = {
  caption: "Mains L, N and PE to T2, from T2 to T1 and from T1 to T3",
  width: 455,
  below: 36,
  devices: [
    { id: "mains", label: "Mains", sub: "230 V", x: 10, y: 10, w: 60, pins: { right: ["L#2", "N#2", "PE#2"] } },
    ...[
      ["t2", "T2", "LE-350-60 · 60 V"],
      ["t1", "T1", "LE-350-60 · 60 V"],
      ["t3", "T3", "LRS-100-24 · 24 V"],
    ].map(([id, label, sub], i, { length }): WiringDevice => {
      const last = i === length - 1
      return { id, label, sub, x: 100 + i * 125, y: 10, w: 95, fill: SUPPLY, through: !last, pins: { left: ["L", "N", "PE"], right: last ? [] : ["L#2", "N#2", "PE#2"] } }
    }),
  ],
  wires: MAINS_CHAIN.slice(1).flatMap((to, i): Wire[] => [
    { from: [MAINS_CHAIN[i], "L#2"], to: [to, "L"], color: COLOR.live },
    { from: [MAINS_CHAIN[i], "N#2"], to: [to, "N"], color: COLOR.neutral },
    { from: [MAINS_CHAIN[i], "PE#2"], to: [to, "PE"], color: COLOR.earth, dashed: true },
  ]),
  legend: [
    { color: COLOR.live, text: "L, live (brown)" },
    { color: COLOR.neutral, text: "N, neutral (blue)" },
    { color: COLOR.earth, text: "PE, earth (green and yellow)" },
  ],
}

export const MOTOR_POWER_DIAGRAM: WiringDiagram = {
  caption: "60 V from T1 to drive A and from T2 to drive B",
  width: 420,
  devices: [
    { id: "t1", label: "T1", sub: "LE-350-60 · 60 V", x: 10, y: 10, w: 130, fill: SUPPLY, pins: { right: ["+V", "−V"] } },
    { id: "a", label: "Drive A", sub: "CL86Y", x: 270, y: 10, w: 140, fill: DRIVE, pins: { left: ["AC (upper)", "AC (lower)"] } },
    { id: "t2", label: "T2", sub: "LE-350-60 · 60 V", x: 10, y: 110, w: 130, fill: SUPPLY, pins: { right: ["+V", "−V"] } },
    { id: "b", label: "Drive B", sub: "CL86Y", x: 270, y: 110, w: 140, fill: DRIVE, pins: { left: ["AC (upper)", "AC (lower)"] } },
  ],
  wires: [
    { from: ["t1", "+V"], to: ["a", "AC (upper)"], color: COLOR.plus },
    { from: ["t1", "−V"], to: ["a", "AC (lower)"], color: COLOR.minus },
    { from: ["t2", "+V"], to: ["b", "AC (upper)"], color: COLOR.plus },
    { from: ["t2", "−V"], to: ["b", "AC (lower)"], color: COLOR.minus },
  ],
  legend: [
    { color: COLOR.plus, text: "+ 60 V" },
    { color: COLOR.minus, text: "− 0 V" },
  ],
}

const COMMON_ANODE = ["PU+", "DR+", "MF+"]
export const LOW_VOLTAGE_DIAGRAM: WiringDiagram = {
  caption: "24 V from T3 to T4, and 5 V from T4 to the Pi, the ESP32 and the + inputs of both drives",
  width: 600,
  devices: [
    { id: "t3", label: "T3", sub: "LRS-100-24 · 24 V", x: 10, y: 40, w: 120, fill: SUPPLY, pins: { right: ["+V", "−V"] } },
    { id: "t4", label: "T4", sub: "EA50-5V · 5 V", x: 190, y: 40, w: 120, fill: SUPPLY, pins: { left: ["+in", "−in"], right: ["+5V", "−0V"] } },
    { id: "pi", label: "Raspberry Pi 5", sub: "GPIO header", x: 430, y: 10, w: 160, fill: BOARD, pins: { left: ["Pin 2 · 5V", "Pin 9 · GND"] } },
    { id: "esp", label: "ESP32", sub: "through a USB-C cable", x: 430, y: 105, w: 160, fill: BOARD, pins: { left: ["USB-C +5V", "USB-C GND"] } },
    { id: "a", label: "Drive A", sub: "CL86Y", x: 430, y: 200, w: 160, fill: DRIVE, pins: { left: COMMON_ANODE } },
    { id: "b", label: "Drive B", sub: "CL86Y", x: 430, y: 315, w: 160, fill: DRIVE, pins: { left: COMMON_ANODE } },
  ],
  wires: [
    { from: ["t3", "+V"], to: ["t4", "+in"], color: COLOR.plus },
    { from: ["t3", "−V"], to: ["t4", "−in"], color: COLOR.minus },
    { from: ["t4", "+5V"], to: ["pi", "Pin 2 · 5V"], color: COLOR.plus, lane: 360 },
    { from: ["t4", "+5V"], to: ["esp", "USB-C +5V"], color: COLOR.plus, lane: 360 },
    ...(["a", "b"] as const).flatMap((d) => COMMON_ANODE.map((pin): Wire => ({ from: ["t4", "+5V"], to: [d, pin], color: COLOR.plus, lane: 360 }))),
    { from: ["t4", "−0V"], to: ["pi", "Pin 9 · GND"], color: COLOR.minus, lane: 390 },
    { from: ["t4", "−0V"], to: ["esp", "USB-C GND"], color: COLOR.minus, lane: 390 },
  ],
  legend: [
    { color: COLOR.plus, text: "+ (24 V before T4, 5 V after)" },
    { color: COLOR.minus, text: "− 0 V" },
  ],
}

const DRIVE_SIGNALS = ["PU−", "DR−", "MF−", "ALM+", "ALM−"]
const SIGNAL_COLORS = [COLOR.pulse, COLOR.direction, COLOR.free, COLOR.alarm, COLOR.minus]
const ESP_A = ["D25", "D26", "D27", "D18", "GND"]
const ESP_B = ["D32", "D33", "D14", "D19", "GND#2"]
export const DRIVE_SIGNALS_DIAGRAM: WiringDiagram = {
  caption: "The signal terminals of drive A and drive B to the ESP32",
  width: 620,
  devices: [
    { id: "b", label: "Drive B", sub: "CL86Y", x: 10, y: 10, w: 130, fill: DRIVE, pins: { right: DRIVE_SIGNALS } },
    { id: "esp", label: "ESP32", sub: "DevKit, 30 pins", x: 245, y: 10, w: 130, fill: BOARD, pins: { left: ESP_B, right: ESP_A } },
    { id: "a", label: "Drive A", sub: "CL86Y", x: 480, y: 10, w: 130, fill: DRIVE, pins: { left: DRIVE_SIGNALS } },
  ],
  wires: DRIVE_SIGNALS.flatMap((pin, i): Wire[] => [
    { from: ["a", pin], to: ["esp", ESP_A[i]], color: SIGNAL_COLORS[i] },
    { from: ["b", pin], to: ["esp", ESP_B[i]], color: SIGNAL_COLORS[i] },
  ]),
  legend: [
    { color: COLOR.pulse, text: "Pulse" },
    { color: COLOR.direction, text: "Direction" },
    { color: COLOR.free, text: "Motor free" },
    { color: COLOR.alarm, text: "Alarm" },
    { color: COLOR.minus, text: "Ground" },
  ],
}

export const UART_DIAGRAM: WiringDiagram = {
  caption: "The UART link between the Raspberry Pi and the ESP32",
  width: 460,
  devices: [
    { id: "pi", label: "Raspberry Pi 5", sub: "GPIO header", x: 10, y: 10, w: 170, fill: BOARD, pins: { right: ["Pin 8 · GPIO14 TXD", "Pin 10 · GPIO15 RXD", "Pin 6 · GND"] } },
    { id: "esp", label: "ESP32", sub: "DevKit, 30 pins", x: 290, y: 10, w: 160, fill: BOARD, pins: { left: ["D21 · RX", "D22 · TX", "GND"] } },
  ],
  wires: [
    { from: ["pi", "Pin 8 · GPIO14 TXD"], to: ["esp", "D21 · RX"], color: COLOR.pulse },
    { from: ["pi", "Pin 10 · GPIO15 RXD"], to: ["esp", "D22 · TX"], color: COLOR.direction },
    { from: ["pi", "Pin 6 · GND"], to: ["esp", "GND"], color: COLOR.minus },
  ],
  legend: [
    { color: COLOR.pulse, text: "Pi sends, ESP32 receives" },
    { color: COLOR.direction, text: "ESP32 sends, Pi receives" },
    { color: COLOR.minus, text: "Ground" },
  ],
}

const SENSOR_PINS = ["Brown +", "Blue −", "Black"]
export const SENSORS_DIAGRAM: WiringDiagram = {
  caption: "The two sensors through the opto module to the ESP32",
  width: 640,
  devices: [
    { id: "shelf", label: "Shelf sensor", sub: "SN04-N, optional", x: 10, y: 10, w: 120, pins: { right: SENSOR_PINS } },
    { id: "home", label: "Home sensor", sub: "SN04-N, NPN", x: 10, y: 130, w: 120, pins: { right: SENSOR_PINS } },
    { id: "t3", label: "T3", sub: "LRS-100-24 · 24 V", x: 10, y: 260, w: 120, fill: SUPPLY, pins: { right: ["+V", "−V"] } },
    { id: "opto", label: "Opto module", sub: "PC817, 2 channels", x: 260, y: 10, w: 130, fill: BOARD, pins: { left: ["IN1", "G", "IN2", "G#2"], right: ["V1", "G#3", "V2", "G#4"] } },
    { id: "esp", label: "ESP32", sub: "DevKit, 30 pins", x: 500, y: 10, w: 120, fill: BOARD, pins: { left: ["D4", "GND", "D13"] } },
  ],
  wires: [
    { from: ["shelf", "Brown +"], to: ["t3", "+V"], color: COLOR.plus, lane: 150 },
    { from: ["home", "Brown +"], to: ["t3", "+V"], color: COLOR.plus, lane: 150 },
    { from: ["shelf", "Blue −"], to: ["t3", "−V"], color: COLOR.minus, lane: 170 },
    { from: ["home", "Blue −"], to: ["t3", "−V"], color: COLOR.minus, lane: 170 },
    { from: ["shelf", "Black"], to: ["opto", "IN1"], color: COLOR.shelf, lane: 200 },
    { from: ["home", "Black"], to: ["opto", "IN2"], color: COLOR.home, lane: 215 },
    { from: ["opto", "G"], to: ["t3", "−V"], color: COLOR.minus, lane: 235 },
    { from: ["opto", "G#2"], to: ["t3", "−V"], color: COLOR.minus, lane: 235 },
    { from: ["opto", "V1"], to: ["esp", "D4"], color: COLOR.shelf },
    { from: ["opto", "G#3"], to: ["esp", "GND"], color: COLOR.minus },
    { from: ["opto", "V2"], to: ["esp", "D13"], color: COLOR.home },
    { from: ["opto", "G#4"], to: ["esp", "GND"], color: COLOR.minus, lane: 470 },
  ],
  legend: [
    { color: COLOR.plus, text: "+ 24 V" },
    { color: COLOR.minus, text: "− 0 V and ground" },
    { color: COLOR.shelf, text: "Shelf signal" },
    { color: COLOR.home, text: "Home signal" },
  ],
}

/** Terminal, and the colour of its wire in StepperOnline's cables. White is drawn grey, to be seen. */
const ENCODER_WIRES = [["EB+", "Yellow", "#eab308"], ["EB−", "Green", COLOR.alarm], ["EA+", "Black", COLOR.minus], ["EA−", "Blue", COLOR.neutral], ["VCC", "Red", COLOR.plus], ["EGND", "White", "#94a3b8"]]
const MOTOR_WIRES = [["A+", "Black", COLOR.minus], ["A−", "Green", COLOR.alarm], ["B+", "Red", COLOR.plus], ["B−", "Blue", COLOR.neutral]]
export const MOTORS_DIAGRAM: WiringDiagram = {
  caption: "The encoder cable and the motor cable to a drive; both drives are wired the same way",
  width: 420,
  below: 36,
  devices: [
    { id: "drive", label: "Drive A or B", sub: "CL86Y", x: 10, y: 10, w: 130, fill: DRIVE, pins: { right: [...ENCODER_WIRES, ...MOTOR_WIRES].map(([pin]) => pin) } },
    { id: "encoder", label: "Encoder cable", sub: "from the same motor", x: 280, y: 10, w: 130, pins: { left: ENCODER_WIRES.map(([, name]) => name) } },
    { id: "motor", label: "Motor cable", sub: "from the same motor", x: 280, y: 200, w: 130, pins: { left: MOTOR_WIRES.map(([, name]) => name) } },
  ],
  wires: [
    ...ENCODER_WIRES.map(([pin, name, color]): Wire => ({ from: ["drive", pin], to: ["encoder", name], color })),
    ...MOTOR_WIRES.map(([pin, name, color], i): Wire => ({ from: ["drive", pin], to: ["motor", name], color, lane: 255 - i * 25 })),
  ],
  legend: [{ color: "#94a3b8", text: "White, drawn grey here" }],
}

export const SWITCHES_DIAGRAM: WiringDiagram = {
  caption: "The DIP switches on top of each drive",
  width: 380,
  devices: [],
  wires: [],
  switches: {
    x: 40,
    y: 10,
    items: [
      { name: "SW1", state: "off", note: "OFF" },
      { name: "SW2", state: "any", note: "direction" },
      ...["SW3", "SW4", "SW5", "SW6"].map((name) => ({ name, state: "any" as const, note: "pulses/rev" })),
    ],
  },
  legend: [
    { color: "#1d4ed8", text: "Set as shown" },
    { color: "#94a3b8", text: "Your choice, see the table on the drive" },
  ],
}
