/**
 * Where the wires in the electrics box run, in CAD millimetres (Z up, the front towards -y).
 * lib/electrics-steps.ts draws them step by step, by these names.
 *
 * The places of the terminals are measured in the STEP files. Their order is what is printed on the parts:
 * - LE-350-60 (T1, T2), from the left: +V x 3, -V x 3, earth, N, L.
 * - LRS-100-24 (T3), from the back: L, N, earth, -V x 2, +V x 2.
 * - EA50-5V (T4), from the front: in +, in -, out -, out +.
 * - CL86Y, from the top: PU+ PU- DR+ DR- MF+ MF-, Pend+ Pend- ALM+ ALM-, six for the encoder, A+ A- B+ B- AC AC.
 */
const COLORS = {
  live: [0.42, 0.2, 0.07],
  neutral: [0.1, 0.35, 0.85],
  earth: [0.2, 0.55, 0.12],
  plus: [0.86, 0.12, 0.12],
  minus: [0.07, 0.08, 0.11],
  pulse: [0.45, 0.2, 0.9],
  direction: [0.03, 0.55, 0.7],
  free: [0.86, 0.15, 0.47],
  alarm: [0.09, 0.64, 0.29],
  cable: [0.1, 0.1, 0.11],
}

/** `stripe`: the earth wire is green with a yellow stripe, a part of its own called `<name>-stripe`. */
export const WIRES = []
const add = (name, color, radius, points, more) => WIRES.push({ name, color: COLORS[color], radius, points, ...more })
/** The black housings on the pins of the ESP32 and the Pi: the middle of the pin's top. */
export const HOUSINGS = []

// Everything from outside comes in through the two slots of the back panel (Back.step), 8 mm high: the big one on the left
// for the mains, the sensors and drive B, the small one on the right for drive A. Seen from the front, the cables lie in
// the same order in a slot as where they go, so none has to cross another.
const SLOT = { z: 22, outer: -156, inner: -149.5 }
// Mains, 230 V. T3's L, N and earth are its three terminals at the back.
const IN = -126.5
add("elec-mains-cable", "cable", 4, [[-72, -250, SLOT.z], [-72, -145, SLOT.z], [-20, -145, SLOT.z]])
const CORES = [
  { name: "l", color: "live", t2: -3.85, t1: 116.15, t3: -35.7 },
  { name: "n", color: "neutral", t2: -13.4, t1: 106.6, t3: -45.2 },
  { name: "pe", color: "earth", t2: -22.95, t1: 97.05, t3: -54.7 },
]
CORES.forEach(({ name, color, t2, t1, t3 }, i) => {
  // Two wires in each terminal of T2 and T1: the one that comes in to the left, the one that goes on to the right.
  const side = 1.7
  const lane = -139 - i * 3.4
  const above = -121 - i * 3.4
  const left = -22 + i * 4
  const stripe = { stripe: name === "pe" }
  add(`elec-mains-t2-${name}`, color, 1.4, [[-20, -145, SLOT.z], [-19 + i * 0.5, -144, SLOT.z], [t2 - side, -140, 18], [t2 - side, -140, 1], [t2 - side, IN, 1]], stripe)
  // Along the edge in front of the supplies, and up over the other two to its terminal.
  add(`elec-mains-t1-${name}`, color, 1.4, [[t2 + side, IN, 1], [t2 + side, lane, 1], [t2 + side, lane, -13.4], [t1 - side, lane, -13.4], [t1 - side, lane, 1], [t1 - side, IN, 1]], stripe)
  // Over the terminals of T1 and the sides of T1 and T2, in front of T3, and over the beams along its left side.
  add(`elec-mains-t3-${name}`, color, 1.4, [[t1 + side, IN, 1], [t1 + side, -137, 1], [t1 + side, -137, 17.5], [t1 + side, above, 17.5], [left, above, 17.5], [left, above, 30], [left, t3, 30], [left, t3, 40.5], [-3, t3, 40.5]], stripe)
})

// 60 V: from T1 over T3 to drive A, and from T2 over T4 to drive B. The two AC terminals are the lowest on a drive.
const AC = { x: 70.2, upper: 68.5, lower: 63.5 }
const B = -140 // Drive B is the same as drive A, this far to the left.
add("elec-60v-a-plus", "plus", 1.4, [[58.85, IN, 1], [58.85, -133, 1], [58.85, -133, 22.5], [58.85, -120, 22.5], [58.85, -120, 58.5], [58.85, -38, 58.5], [AC.x, -38, AC.upper], [AC.x, -15, AC.upper]])
add("elec-60v-a-minus", "minus", 1.4, [[68.4, IN, 1], [68.4, -133, 1], [68.4, -133, 22.5], [68.4, -120, 22.5], [68.4, -120, 58.5], [68.4, -33, 58.5], [AC.x, -33, AC.lower], [AC.x, -15, AC.lower]])
add("elec-60v-b-plus", "plus", 1.4, [[-70.7, IN, 1], [-70.7, -133, 1], [-70.7, -133, 19], [-70.7, -87, 19], [-70.7, -87, 50], [-70.7, -38, 50], [AC.x + B, -38, AC.upper], [AC.x + B, -15, AC.upper]])
add("elec-60v-b-minus", "minus", 1.4, [[-51.6, IN, 1], [-51.6, -133, 1], [-51.6, -133, 19], [-51.6, -100, 19], [-66.5, -100, 19], [-66.5, -87, 19], [-66.5, -87, 50], [-66.5, -33, 50], [AC.x + B, -33, AC.lower], [AC.x + B, -15, AC.lower]])

// 24 V from T3 to T4.
const T3 = { x: -3, z: 40.5 }
const T4 = { x: -58, z: 37 }
add("elec-24v-plus", "plus", 1.1, [[T3.x, -83.2, T3.z], [-30, -83.2, T3.z], [-41, -70.3, T4.z], [T4.x, -70.3, T4.z]])
add("elec-24v-minus", "minus", 1.1, [[T3.x, -73.7, T3.z], [-30, -73.7, T3.z], [-41, -62.1, T4.z], [T4.x, -62.1, T4.z]])

// The pins of the boards. The ESP32 lies with its pins up and its USB-C port to the back.
const THIN = 0.8
const LEFT = ["EN", "VP", "VN", "D34", "D35", "D32", "D33", "D25", "D26", "D27", "D14", "D12", "D13", "GND", "VIN"]
const RIGHT = ["D23", "D22", "TX0", "RX0", "D21", "D19", "D18", "D5", "TX2", "RX2", "D4", "D2", "D15", "GND", "3V3"]
const row = (i) => 12.1 + 2.543 * i
const espLeft = (pin) => [-4.1, row(LEFT.indexOf(pin))]
const espRight = (pin) => [21.3, row(RIGHT.indexOf(pin))]
const piPin = (n) => [n % 2 ? -14.7 : -17.2, 15.2 + 2.54 * Math.floor((n - 1) / 2)]
const ESP_TOP = 56.5
const PI_TOP = 93.6
const onPin = (top) => top + 5.5
const housing = (name, [x, y], top) => HOUSINGS.push({ name, at: [x, y, top] })
/** The terminals for signals on drive A, from the top: the inputs, then the outputs. */
const SIGNAL = { x: 75.5, "PU+": 154.6, "PU-": 150.8, "DR+": 147, "DR-": 143.2, "MF+": 139.4, "MF-": 135.6, "ALM+": 123, "ALM-": 119.2 }

// 5 V from T4. Its + feeds four places, its - two.
add("elec-5v-pi-plus", "plus", THIN, [[T4.x, -44.9, T4.z], [-42.5, -44.9, T4.z], [-42.5, -18, T4.z], [-42.5, -18, 108], [-17.2, -18, 108], [...piPin(2), 108], [...piPin(2), onPin(PI_TOP)]])
add("elec-5v-pi-minus", "minus", THIN, [[T4.x, -52.5, T4.z], [-37.5, -52.5, T4.z], [-37.5, -20.5, T4.z], [-37.5, -20.5, 111], [-14.7, -20.5, 111], [...piPin(9), 111], [...piPin(9), onPin(PI_TOP)]])
housing("elec-5v-pi-plus-pin", piPin(2), PI_TOP)
housing("elec-5v-pi-minus-pin", piPin(9), PI_TOP)
// The USB-C cable goes in over the ESP32 and round to the port at its back.
add("elec-5v-usb-plus", "plus", THIN, [[T4.x, -48.1, T4.z], [-49, -48.1, T4.z], [-46.5, -49, 33], [-43, -49, 33]])
add("elec-5v-usb-minus", "minus", THIN, [[T4.x, -55.3, T4.z], [-50, -55.3, T4.z], [-47, -50.7, 33], [-43, -50.7, 33]])
add("elec-5v-usb-cable", "cable", 1.9, [[-44.5, -49.8, 33], [-33, -49.8, 33], [-33, -17, 33], [-33, -17, 60], [8.5, -17, 60], [8.5, 75, 60], [8.5, 75, 45.8], [8.5, 68, 45.8]])
// To PU+ of each drive, and on to DR+ and MF+ with short jumpers.
const toPlus = (drive, x, away, before) => {
  add(`elec-5v-${drive}`, "plus", THIN, [...before, [x, -26, SIGNAL["PU+"]], [x, -15, SIGNAL["PU+"]]])
  const jump = ([from, to]) => [[x + away * 0.9, -15, from], [x + away * 1.4, -22.5, from], [x + away * 3, -26, from], [x + away * 3, -26, to], [x + away * 1.4, -22.5, to], [x + away * 0.9, -15, to]]
  add(`elec-5v-${drive}-jumper-1`, "plus", THIN, jump([SIGNAL["PU+"], SIGNAL["DR+"] + 0.9]))
  add(`elec-5v-${drive}-jumper-2`, "plus", THIN, jump([SIGNAL["DR+"] - 0.9, SIGNAL["MF+"]]))
}
toPlus("b", SIGNAL.x + B, -1, [[T4.x, -43.3, T4.z], [-47, -43.3, T4.z], [-47, -19.5, T4.z], [-47, -19.5, SIGNAL["PU+"]], [-47, -26, SIGNAL["PU+"]]])
toPlus("a", SIGNAL.x, 1, [[T4.x, -46.5, T4.z], [-40, -46.5, T4.z], [-40, -13, T4.z], [-40, -13, 56], [54, -13, 56], [54, -13, SIGNAL["PU+"]], [54, -26, SIGNAL["PU+"]]])

// The signals: from a pin out to a lane beside the ESP32, the pins further back in the outer lanes, forward to a
// depth of its own in front of the rack, and there across to the drive and up to its terminal.
const LANES = { D32: -7.2, D33: -9.3, D25: -11.4, D26: -13.5, D27: -15.6, D14: -17.7, left: -21.9, D19: 24.2, D18: 26.3, right: 30.5 }
const SIGNALS = [
  { terminal: "PU-", color: "pulse", a: "D25", b: "D32" },
  { terminal: "DR-", color: "direction", a: "D26", b: "D33" },
  { terminal: "MF-", color: "free", a: "D27", b: "D14" },
  { terminal: "ALM+", color: "alarm", a: "D18", b: "D19" },
  { terminal: "ALM-", color: "minus", a: "right", b: "left" },
]
SIGNALS.forEach(({ terminal, color, ...pins }, i) => {
  for (const drive of ["a", "b"]) {
    const name = `elec-signal-${drive}-${i + 1}`
    const lane = LANES[pins[drive]]
    const pin = pins[drive] === "left" ? espLeft("GND") : pins[drive] === "right" ? espRight("GND") : LEFT.includes(pins[drive]) ? espLeft(pins[drive]) : espRight(pins[drive])
    const depth = -23 - 1.9 * (2 * i + (drive === "a" ? 0 : 1))
    const [x, up] = drive === "a" ? [SIGNAL.x, 62] : [SIGNAL.x + B, -51]
    add(name, color, THIN, [[x, -15, SIGNAL[terminal]], [x, depth, SIGNAL[terminal]], [up, depth, SIGNAL[terminal]], [up, depth, 70], [lane, depth, 70], [lane, depth, 66], [lane, pin[1], 66], [...pin, 66], [...pin, onPin(ESP_TOP)]])
    housing(`${name}-pin`, pin, ESP_TOP)
  }
})

// Between the Pi and the ESP32: out over the edge of the Pi, down in front of the rack and in over the ESP32.
const UART = [
  { name: "elec-uart-tx", color: "pulse", pi: 8, lane: -22, depth: -18.5, esp: espRight("D21"), over: 23.6 },
  { name: "elec-uart-rx", color: "direction", pi: 10, lane: -24, depth: -16.5, esp: espRight("D22"), over: 21.3 },
  // The pin for ground is shared with drive B, so its wire ends in the same housing.
  { name: "elec-uart-ground", color: "minus", pi: 6, lane: -20, depth: -14.5, esp: [-3.4, espLeft("GND")[1]], over: -3.4 },
]
for (const { name, color, pi, lane, depth, esp, over } of UART) {
  const [x, y] = piPin(pi)
  add(name, color, THIN, [[x, y, onPin(PI_TOP)], [x, y, 104], [lane, y, 104], [lane, depth, 104], [lane, depth, 72], [over, depth, 72], [over, esp[1], 72], ...(over === esp[0] ? [] : [[...esp, 72]]), [...esp, onPin(ESP_TOP)]])
  housing(`${name}-pin-pi`, [x, y], PI_TOP)
  if (pi !== 6) housing(`${name}-pin-esp`, esp, ESP_TOP)
}

// The sensors: their cables come in through the big slot, to the left of the mains cable, and over the edge of T2.
// The terminals of the opto module, from the back: IN1, G, IN2, G, and V1, G, V2, G.
const OPTO = { in: -5.5, out: 22.6, z: 139.5 }
const SENSORS = [
  // The shelf sensor's signal goes over the ground wire of the opto module, to the terminal furthest back.
  { name: "shelf", color: "pulse", x: -30, y: -26.3, top: 143, plus: -93.6, minus: -64.4, slot: -92, lane: -138, over: 30 },
  { name: "home", color: "direction", x: -38, y: -35.7, top: OPTO.z, plus: -91.8, minus: -62.6, slot: -98.5, lane: -133, over: 36 },
]
for (const { name, color, x, y, top, plus, minus, slot, lane, over } of SENSORS) {
  const [signal, brown, blue] = [x + 2.5, x, x - 2.5]
  // In through the slot, then over the mains cable, each at a height of its own, to the right.
  add(`elec-sensor-${name}-cable`, "cable", 2.2, [[slot, -250, SLOT.z], [slot, lane, SLOT.z], [slot, lane, over], [x, lane, over], [x, lane, 19.5], [x, -108, 19.5]])
  add(`elec-sensor-${name}-signal`, color, THIN, [[x + 0.9, -109, 19.5], [signal, -99, 19.5], [signal, -99, 50], [signal, -50, top], [signal, y, top], ...(top === OPTO.z ? [] : [[signal, y, OPTO.z]]), [OPTO.in, y, OPTO.z]])
  add(`elec-sensor-${name}-plus`, "plus", THIN, [[brown, -109, 19.5], [brown, plus, 19.5], [brown, plus, T3.z], [T3.x, plus, T3.z]])
  // Under the 24 V wires to T4.
  add(`elec-sensor-${name}-minus`, "minus", THIN, [[x - 0.9, -109, 19.5], [blue, -99, 19.5], [blue, -90, 33], [blue, minus, 33], [-27, minus, 33], [-27, minus, T3.z], [T3.x, minus, T3.z]])
}
const across = (x, out, from, to) => [[x, from, OPTO.z], [out, from, OPTO.z], [out, from, 143.5], [out, to, 143.5], [out, to, OPTO.z], [x, to, OPTO.z]]
add("elec-opto-ground-in", "minus", THIN, [[OPTO.in, -30.1, OPTO.z], [-15, -30.1, OPTO.z], [-19, -30.1, 136], [-33, -30.1, 136], [-33, -62, 58], [-33, -66.2, T3.z], [T3.x, -66.2, T3.z]])
add("elec-opto-ground-in-jumper", "minus", THIN, across(OPTO.in, -12.5, -39.5, -31))
add("elec-opto-v1", "pulse", THIN, [[OPTO.out, -25.8, OPTO.z], [37, -25.8, OPTO.z], [37, -17, OPTO.z], [37, -17, 69], [37, espRight("D4")[1], 69], [...espRight("D4"), 69], [...espRight("D4"), onPin(ESP_TOP)]])
add("elec-opto-v2", "direction", THIN, [[OPTO.out, -35.2, OPTO.z], [41, -35.2, OPTO.z], [41, -17, OPTO.z], [41, -17, 69], [41, espLeft("D13")[1], 69], [...espLeft("D13"), 69], [...espLeft("D13"), onPin(ESP_TOP)]])
add("elec-opto-ground-out", "minus", THIN, [[OPTO.out, -29.6, OPTO.z], [39, -29.6, OPTO.z], [39, -17, OPTO.z], [39, -17, 72], [39, espRight("GND")[1], 72], [20.6, espRight("GND")[1], 72], [20.6, espRight("GND")[1], onPin(ESP_TOP)]])
add("elec-opto-ground-out-jumper", "minus", THIN, across(OPTO.out, 29.5, -39, -30.5))
housing("elec-opto-v1-pin", espRight("D4"), ESP_TOP)
housing("elec-opto-v2-pin", espLeft("D13"), ESP_TOP)

// The motors and their encoders. The cables of drive B come in through the big slot, between the mains and the sensors,
// and those of drive A through the small slot. They go over T4 and T3 to the outer side of the drive.
const MOTOR = [
  { pin: "A+", z: 88.5, color: "black" },
  { pin: "A-", z: 83.5, color: "green" },
  { pin: "B+", z: 78.5, color: "red" },
  { pin: "B-", z: 73.5, color: "blue" },
]
const ENCODER = [
  { pin: "EB+", z: 114.2, color: "yellow" },
  { pin: "EB-", z: 110.3, color: "green" },
  { pin: "EA+", z: 106.5, color: "black" },
  { pin: "EA-", z: 102.7, color: "blue" },
  { pin: "VCC", z: 98.9, color: "red" },
  { pin: "EGND", z: 95.1, color: "white" },
]
Object.assign(COLORS, { black: COLORS.minus, green: COLORS.alarm, red: COLORS.plus, blue: COLORS.neutral, yellow: [0.95, 0.8, 0.1], white: [0.93, 0.93, 0.93] })
const DRIVES = [
  { drive: "a", motor: { slot: 60, lane: -139, up: 82 }, encoder: { slot: 70, lane: -145, up: 90 }, edge: 23, over: 60.5, shift: 0 },
  { drive: "b", motor: { slot: -79.5, lane: -140, up: -79.5 }, encoder: { slot: -86, lane: -140, up: -86 }, edge: 18.8, over: 50, shift: B },
]
for (const { drive, motor, encoder, edge, over, shift } of DRIVES) {
  // In front of T3 for drive A, in front of T4 for drive B.
  const rise = drive === "a" ? -121 : -97
  // Drive A's go to the right on the inside, the encoder's nearer the panel so that the motor's can pass behind it.
  const bring = (name, radius, { slot, lane, up }, top) =>
    add(name, "cable", radius, [[slot, -250, SLOT.z], [slot, lane, SLOT.z], ...(slot === up ? [] : [[up, lane, SLOT.z]]), [up, lane + 10, edge], [up, rise, edge], [up, rise, over], [up, -45, over], [up, -45, top]])
  const spread = (cores, name, radius, up, x, top, depth, step) =>
    cores.forEach(({ z, color }, i) => {
      const y = depth + i * step
      add(`${name}-${i + 1}`, color, radius, [[up, -45, top - 1], [up, y, top + 4], [up, y, z], [x, y, z], [x, -15, z]])
    })
  bring(`elec-motor-${drive}-cable`, 3, motor, over + 7)
  spread(MOTOR, `elec-motor-${drive}`, 1.2, motor.up, AC.x + shift, over + 7, -49, 2.6)
  bring(`elec-encoder-${drive}-cable`, 2.4, encoder, 84)
  spread(ENCODER, `elec-encoder-${drive}`, THIN, encoder.up, SIGNAL.x + shift, 84, -49.5, 1.8)
}
