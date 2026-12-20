/**
 * The steps where the electrics box is built and wired on a table: power supplies, motor drives,
 * the rack with the ESP32, the Raspberry Pi and the opto module, and every wire between them.
 * The pins follow the ESP32 firmware in pi-agent/esp32-servo (closed-loop stepper profile, link over UART).
 */
import type { Direction, ManualItem, ManualStep } from "./assembly-manuals"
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
const BOX = [FRAME, ...SUPPLIES_60, SUPPLY_24, SUPPLY_5, ...DRIVES, RACK, ...HOLDERS, ...BOARDS, WAGO]

/** From the front, where the terminals of the drives and the supplies are, a little from the right and above. */
const FRONT: Direction = [0.55, 0.75, 1]
const FROM_ABOVE: Direction = [0, 0.18, 0]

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
  { name: "Power supply, 60 V DC", quantity: 2, note: "Mean Well LE-350-60, T1 and T2, one for each motor drive" },
  { name: "Power supply, 24 V DC", quantity: 1, note: "Mean Well LRS-100-24, T3, for the sensors and T4" },
  { name: "DC-DC converter, 5 V", quantity: 1, note: "EA50-5V on a DIN rail, T4, 12/24 V in" },
  { name: "Closed-loop stepper drive", quantity: 2, note: "StepperOnline CL86Y" },
  { name: "Raspberry Pi 5", quantity: 1 },
  { name: "ESP32 DevKit, 30 pins, USB-C", quantity: 1 },
  { name: "Optocoupler module, PC817, 2 channels", quantity: 1, note: "for the two sensors" },
  { name: "WAGO connectors", quantity: 1, note: "on top of the PCB rack" },
  { name: "Inductive sensor, NPN, normally open", quantity: 2, note: "Heschen SN04-N, one for the shelves and one for home" },
  { name: "Frame-Electronic", quantity: 1, note: "3D printed" },
  { name: "PCB-Rack, ESP32-Frame, RPI-Frame and Opto-Frame", quantity: 1, note: "3D printed, one of each" },
]

export const ELECTRICS_TOOLS = ["Screwdriver for the terminals", "Wire stripper and crimping tool with ferrules", "Multimeter"]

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
      title: "Mount the 60 V power supplies",
      adds: [FRAME, ...SUPPLIES_60],
      from: FROM_ABOVE,
      hides: others,
      camera: FRONT,
      focus: [FRAME],
      labels: SUPPLY_LABELS.slice(0, 2),
      parts: [
        { name: "Frame-Electronic", quantity: 1, note: "3D printed" },
        { name: "Power supply, 60 V DC", quantity: 2, note: "Mean Well LE-350-60" },
      ],
      instructions: [
        "The chains are done, so the electrics come next. They are built in their own box on the table.",
        "Lay Frame-Electronic on the table.",
        "Put the two 60 V power supplies side by side in the bottom of the frame, with their terminals to the front, and screw them on.",
        "The one on the left is T1, for drive A; the one on the right is T2, for drive B.",
      ],
    },
    {
      title: "Mount the 24 V and 5 V power supplies",
      adds: [SUPPLY_24, SUPPLY_5],
      from: FROM_ABOVE,
      hides: others,
      camera: FRONT,
      focus: [FRAME, SUPPLY_24, SUPPLY_5],
      labels: SUPPLY_LABELS,
      parts: [
        { name: "Power supply, 24 V DC", quantity: 1, note: "Mean Well LRS-100-24" },
        { name: "DC-DC converter, 5 V", quantity: 1, note: "EA50-5V on its DIN rail" },
      ],
      instructions: [
        "Put the 24 V power supply (T3) above the 60 V supplies, with its terminals to the front, and screw it on.",
        "Put the 5 V converter (T4) on its DIN rail beside it, and screw the rail on.",
      ],
    },
    {
      title: "Mount the motor drives",
      adds: DRIVES,
      from: FROM_ABOVE,
      hides: others,
      camera: FRONT,
      focus: BOX.filter((name) => !BOARDS.includes(name)),
      labels: DRIVE_LABELS,
      parts: [{ name: "Closed-loop stepper drive", quantity: 2, note: "StepperOnline CL86Y" }],
      instructions: [
        "Stand a CL86Y drive up on each side of the frame, with its terminals to the front, and screw them on.",
        "The left one is drive A, for motor A, and the right one is drive B, for motor B.",
      ],
    },
    {
      title: "Put the ESP32, the Pi and the opto module in the rack",
      adds: [RACK, ...HOLDERS, ...BOARDS, WAGO],
      from: FROM_ABOVE,
      hides: others,
      camera: FRONT,
      focus: [RACK, ...HOLDERS, ...BOARDS, WAGO],
      labels: BOARD_LABELS,
      parts: [
        { name: "PCB-Rack, ESP32-Frame, RPI-Frame and Opto-Frame", quantity: 1, note: "3D printed, one of each" },
        { name: "ESP32 DevKit, 30 pins, USB-C", quantity: 1 },
        { name: "Raspberry Pi 5", quantity: 1 },
        { name: "Optocoupler module, PC817, 2 channels", quantity: 1 },
        { name: "WAGO connectors", quantity: 1 },
      ],
      instructions: [
        "Put the ESP32 in ESP32-Frame, the Raspberry Pi 5 on RPI-Frame and the opto module on Opto-Frame.",
        "Fasten the three holders in the PCB rack: the ESP32 at the bottom, the Pi in the middle and the opto module at the top.",
        "Put the WAGO connectors on top of the rack.",
        "Stand the rack in the middle of the frame, between the two drives, and screw it on.",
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
