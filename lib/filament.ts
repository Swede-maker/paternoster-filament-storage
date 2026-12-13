import type { AmsModel, AmsUnit, BambuModel, FilamentMaterial, Printer, PulseDrive, Spool } from "./types"

export const MATERIALS: FilamentMaterial[] = [
  "PLA",
  "PETG",
  "ABS",
  "ASA",
  "TPU",
  "PC",
  "Nylon",
  "PVA",
  "HIPS",
  "PLA-CF",
  "PETG-CF",
  "Other",
]

export const COMMON_BRANDS = [
  "Generic",
  "Prusament",
  "Polymaker",
  "Overture",
  "Sunlu",
  "eSun",
  "Hatchbox",
  "ColorFabb",
  "Fillamentum",
  "MatterHackers",
]

/** A palette of common filament colors for quick selection. */
export const COLOR_PRESETS: { name: string; hex: string }[] = [
  { name: "Black", hex: "#1c1c1e" },
  { name: "White", hex: "#f4f4f5" },
  { name: "Silver", hex: "#b8bcc2" },
  { name: "Gray", hex: "#6b7280" },
  { name: "Red", hex: "#e02424" },
  { name: "Orange", hex: "#f97316" },
  { name: "Yellow", hex: "#facc15" },
  { name: "Green", hex: "#22c55e" },
  { name: "Teal", hex: "#14b8a6" },
  { name: "Blue", hex: "#2563eb" },
  { name: "Sky", hex: "#38bdf8" },
  { name: "Purple", hex: "#8b5cf6" },
  { name: "Magenta", hex: "#d946ef" },
  { name: "Pink", hex: "#ec4899" },
  { name: "Brown", hex: "#92400e" },
  { name: "Gold", hex: "#d4af37" },
]

export const MAX_PRINTERS = 10

/**
 * Typical hotend temperature (°C) by material, used to prefill the optional
 * nozzle-temp field when adding a spool. These are mid-range starting points;
 * the user can always override. Unknown materials fall back to 210.
 */
const NOZZLE_TEMP_PRESETS: Record<string, number> = {
  PLA: 210,
  PETG: 240,
  ABS: 245,
  ASA: 245,
  TPU: 225,
  PC: 270,
  Nylon: 260,
  PVA: 200,
  HIPS: 240,
  "PLA-CF": 220,
  "PETG-CF": 250,
}

/** User-saved per-material defaults, keyed by material name. */
export type MaterialDefaults = Record<string, { nozzleTemp?: number; density?: number }>

function overrideFor(material: string, overrides?: MaterialDefaults) {
  if (!material || !overrides) return undefined
  const hit = Object.keys(overrides).find((k) => k.toLowerCase() === material.toLowerCase())
  return hit ? overrides[hit] : undefined
}

/** True for materials that ship with the app (not user-added). */
export function isBuiltInMaterial(material: string): boolean {
  return MATERIALS.some((m) => m.toLowerCase() === material.trim().toLowerCase())
}

/** Suggested nozzle temperature for a material name (case-insensitive). */
export function nozzleTempFor(material: string, overrides?: MaterialDefaults): number {
  const saved = overrideFor(material, overrides)?.nozzleTemp
  if (saved != null) return saved
  if (!material) return 210
  const hit = Object.keys(NOZZLE_TEMP_PRESETS).find((k) => k.toLowerCase() === material.toLowerCase())
  return hit ? NOZZLE_TEMP_PRESETS[hit] : 210
}

/**
 * Typical solid density (g/cm³) by material, used to convert firmware-reported
 * filament length into consumed mass for live weight tracking. Mid-range
 * published values; the user can override per spool. Unknown → PLA (1.24).
 */
export const MATERIAL_DENSITY: Record<string, number> = {
  PLA: 1.24,
  PETG: 1.27,
  ABS: 1.04,
  ASA: 1.07,
  TPU: 1.21,
  PC: 1.2,
  Nylon: 1.14,
  PVA: 1.23,
  HIPS: 1.04,
  "PLA-CF": 1.29,
  "PETG-CF": 1.3,
}

/** Fallback density (g/cm³) when a material isn't in the table. */
export const DEFAULT_DENSITY = 1.24
/** Default filament diameter (mm). */
export const DEFAULT_DIAMETER = 1.75

/** Density (g/cm³) for a material name (case-insensitive), with fallback. */
export function densityFor(material: string, overrides?: MaterialDefaults): number {
  const saved = overrideFor(material, overrides)?.density
  if (saved != null) return saved
  if (!material) return DEFAULT_DENSITY
  const hit = Object.keys(MATERIAL_DENSITY).find((k) => k.toLowerCase() === material.toLowerCase())
  return hit ? MATERIAL_DENSITY[hit] : DEFAULT_DENSITY
}

/**
 * Convert a filament length (mm) into mass (g) for a solid cylinder of the given
 * diameter (mm) and density (g/cm³). Volume = π·r²·L; mm³→cm³ divides by 1000.
 */
export function lengthToGrams(mm: number, diameterMm = DEFAULT_DIAMETER, density = DEFAULT_DENSITY): number {
  const r = diameterMm / 2 / 10 // mm → cm
  const lengthCm = mm / 10
  const volumeCm3 = Math.PI * r * r * lengthCm
  return volumeCm3 * density
}

/** Effective density for a spool: its explicit value, else material default. */
export function spoolDensity(spool: Pick<Spool, "density" | "material">): number {
  return spool.density && spool.density > 0 ? spool.density : densityFor(spool.material)
}

/** Effective diameter for a spool: its explicit value, else the default. */
export function spoolDiameter(spool: Pick<Spool, "diameter">, fallback = DEFAULT_DIAMETER): number {
  return spool.diameter && spool.diameter > 0 ? spool.diameter : fallback
}

/**
 * Motor speed is expressed ONLY as a PWM duty cycle (0..1) — the unit the
 * BTS7960 driver actually understands.
 *
 * The old seconds-per-shelf model and its conversion curves are gone. They
 * described speed as a duration, which meant the app held two competing ideas of
 * how fast the carousel turns, and the curve clamped away the low duties (it
 * bottomed out at 25%) that a heavy carousel needs to stop coasting past the
 * sensor flag. Nothing derives position from elapsed time: the carousel knows
 * where it is from homing plus shelf-sensor pulses.
 */

/** Lowest duty the PWM slider can request. */
export const MIN_PWM_DUTY = 0.05
/** Duty used when the operator has not set one yet. */
export const DEFAULT_PWM_DUTY = 0.45

/** The duty a move runs at. */
export function moveDutyFor(node: { pwmDuty?: number }): number {
  const duty = typeof node.pwmDuty === "number" && node.pwmDuty > 0 ? node.pwmDuty : DEFAULT_PWM_DUTY
  return Math.round(Math.max(MIN_PWM_DUTY, Math.min(1, duty)) * 100) / 100
}

/** Homing duty as a fraction of the move duty, when not set explicitly. */
export const HOMING_DUTY_RATIO = 0.65

/**
 * The duty homing runs at.
 *
 * An explicit `homingDuty` wins. Otherwise it falls back to a fraction of the
 * move duty, so dialling the carousel down also slows homing — without that
 * coupling, homing would keep flying past the index flag at the old speed.
 *
 * The override exists because the ratio is only a guess at the relationship
 * between two different searches: a move counts shelf flags whose spacing is
 * known, while homing hunts a single index flag from an unknown start. On a
 * heavy carousel the fraction that suits moves is still too fast to catch the
 * index flag, and homing overshoot is the worst kind — every subsequent
 * position is measured from it.
 */
export function homingDutyFor(node: { pwmDuty?: number; homingDuty?: number }): number {
  const explicit = node.homingDuty
  const duty =
    typeof explicit === "number" && explicit > 0 ? explicit : moveDutyFor(node) * HOMING_DUTY_RATIO
  return Math.round(Math.max(MIN_PWM_DUTY, Math.min(1, duty)) * 100) / 100
}

/**
 * Default slow-approach duty for the final/target shelf.
 *
 * This is the speed the carousel crawls at as it arrives, so the target flag is
 * caught gently instead of overshot. 0.25 matches the agent's MIN_DUTY — the
 * slowest duty that still reliably turns the motor.
 */
export const DEFAULT_APPROACH_DUTY = 0.25

/**
 * The duty the final approach onto the target shelf runs at.
 *
 * An explicit `approachDuty` wins; otherwise it falls back to the default crawl.
 * It is capped at the move duty — approaching FASTER than the cruise would be
 * pointless and would defeat the gentle-arrival purpose — and floored at
 * MIN_PWM_DUTY so the slider can go as slow as the motor allows.
 */
export function approachDutyFor(node: { pwmDuty?: number; approachDuty?: number }): number {
  const explicit = node.approachDuty
  const duty = typeof explicit === "number" && explicit > 0 ? explicit : DEFAULT_APPROACH_DUTY
  const capped = Math.min(duty, moveDutyFor(node))
  return Math.round(Math.max(MIN_PWM_DUTY, Math.min(1, capped)) * 100) / 100
}

/**
 * Weight compensation — keeps the carousel's real speed roughly constant as
 * spools are added or removed.
 *
 * The three duty sliders (move, homing, approach) are the operator's BASE
 * values, tuned for whatever load the carousel had at the time. Every kilogram
 * added afterwards makes the same duty turn a little slower. Two knobs define
 * the curve: every `loadCompKg` of load adds `loadCompPct` percent of duty. The
 * boost is applied to all three duties at the moment they are sent to the Pi,
 * and it tracks the live load so it falls again when the carousel gets lighter.
 */
export const MIN_LOAD_COMP_KG = 0.5
export const MAX_LOAD_COMP_KG = 10
export const MIN_LOAD_COMP_PCT = 1
export const MAX_LOAD_COMP_PCT = 10
/** Percent per step assumed for nodes saved before the step was adjustable. */
export const DEFAULT_LOAD_COMP_PCT = 1
/** Never let compensation push a duty past this (as a fraction). */
const MAX_BOOSTED_DUTY = 1

/**
 * Boost in whole percent for a carousel carrying `loadGrams`, or 0 when
 * compensation is off. Linear: (load / kgPerStep) * pctPerStep, rounded so the
 * value the operator reads on screen is exactly what is added to the duty.
 */
export function loadBoostPctFor(node: { loadCompKg?: number; loadCompPct?: number }, loadGrams: number): number {
  const kg = node.loadCompKg
  if (typeof kg !== "number" || kg <= 0 || !Number.isFinite(loadGrams) || loadGrams <= 0) return 0
  const kgPerStep = Math.max(MIN_LOAD_COMP_KG, Math.min(MAX_LOAD_COMP_KG, kg))
  const pctPerStep = Math.max(
    MIN_LOAD_COMP_PCT,
    Math.min(MAX_LOAD_COMP_PCT, node.loadCompPct ?? DEFAULT_LOAD_COMP_PCT),
  )
  return Math.round((loadGrams / 1000 / kgPerStep) * pctPerStep)
}

/** A base duty (0..1) with the load boost added, capped at 100%. */
export function boostDuty(baseDuty: number, boostPct: number): number {
  const boosted = baseDuty + boostPct / 100
  return Math.round(Math.max(MIN_PWM_DUTY, Math.min(MAX_BOOSTED_DUTY, boosted)) * 100) / 100
}

/** Default soft START ramp intensity (%) for a new carousel. */
export const DEFAULT_RAMP_PCT = 40

// ---- Servo drive (iSV57T on PUL/DIR) ---------------------------------------
// Mirrors the constants in pi-agent/paternoster_agent.py; the app sends these
// to the agent in `config`, so the two must agree on defaults.
/** Factory DIP setting on the iSV57T: 4000 command pulses per motor revolution. */
export const DEFAULT_SERVO_PULSES_PER_REV = 4000
/** Pulse rate at 100 % speed. 8 000 pps at 4000 ppr = 120 rpm at the shaft. */
export const DEFAULT_SERVO_MAX_PPS = 8000
export const MIN_SERVO_MAX_PPS = 500
/** The drive's hard limit (manual §2: pulse input 0–300 kHz). */
export const MAX_SERVO_MAX_PPS = 300_000
/** Micro-jog step: 40 pulses at 4000 ppr = 3.6° of motor shaft. */
export const DEFAULT_SERVO_JOG_PULSES = 40
export const MIN_SERVO_JOG_PULSES = 1
/** Mirrors SERVO_JOG_MAX_PULSES in the agent (25 s at its 800 pps jog rate). */
export const MAX_SERVO_JOG_PULSES = 20_000
/** Motor revolutions per sprocket revolution; 1 = motor on the sprocket shaft. */
export const DEFAULT_SERVO_GEAR_RATIO = 1
export const MIN_SERVO_GEAR_RATIO = 1
export const MAX_SERVO_GEAR_RATIO = 1000
/** Servo pair: most dual-chain builds mount the two servos facing each other. */
export const DEFAULT_SERVO_MIRROR_B = true
/**
 * Idle seconds before the agent cuts the servo supply (via the optional relay
 * on GPIO 17/25) so the carousel can be turned by hand. 0 = hold with full
 * torque always. The iSV57T has no enable input, so without the relay a
 * release does nothing — hence 0 is the default. Mirrors SERVO_HOLD_TIMEOUT_S
 * in the agent.
 */
export const DEFAULT_SERVO_HOLD_TIMEOUT_S = 0
export const MAX_SERVO_HOLD_TIMEOUT_S = 86_400

// Safe move time: sensors are ignored this long after a move/home starts.
// Mirrors SENSOR_ARM_MAX_S in the agent.
export const MAX_SENSOR_ARM_S = 10
export function sensorArmFor(node: { sensorArmS?: number }): number {
  return node.sensorArmS ?? 0
}

// Shelf timeout: how long a move may run without the shelf sensor counting a
// flag before the agent stops with "Jam? No shelf pulse". Mirrors the agent's
// PULSE_TIMEOUT (8 s) × SERVO_TIMEOUT_SCALE (2 on servo). The agent still adds
// the Motor speed scaling, the ramp and the Safe move time on top of this
// base, so Safe move time never shortens it.
export const DEFAULT_SHELF_TIMEOUT_DC_S = 8
export const DEFAULT_SHELF_TIMEOUT_SERVO_S = 16
export const MIN_SHELF_TIMEOUT_S = 2
export const MAX_SHELF_TIMEOUT_S = 300
export function defaultShelfTimeoutFor(node: { motorMode?: "dc" | "servo" }): number {
  return (node.motorMode ?? "dc") === "servo" ? DEFAULT_SHELF_TIMEOUT_SERVO_S : DEFAULT_SHELF_TIMEOUT_DC_S
}
export function shelfTimeoutFor(node: { motorMode?: "dc" | "servo"; shelfTimeoutS?: number }): number {
  const v = node.shelfTimeoutS
  if (typeof v === "number" && Number.isFinite(v) && v > 0) {
    return Math.max(MIN_SHELF_TIMEOUT_S, Math.min(MAX_SHELF_TIMEOUT_S, v))
  }
  return defaultShelfTimeoutFor(node)
}

// Homing time: how long a homing run may look for the index flag. Mirrors the
// agent's HOME_TIMEOUT (30 s) × SERVO_TIMEOUT_SCALE (2 on servo).
export const DEFAULT_HOME_TIMEOUT_DC_S = 30
export const DEFAULT_HOME_TIMEOUT_SERVO_S = 60
export const MIN_HOME_TIMEOUT_S = 5
export const MAX_HOME_TIMEOUT_S = 600
/** Drive default when the operator has not set a homing time. */
export function defaultHomeTimeoutFor(node: { motorMode?: "dc" | "servo" }): number {
  return (node.motorMode ?? "dc") === "servo" ? DEFAULT_HOME_TIMEOUT_SERVO_S : DEFAULT_HOME_TIMEOUT_DC_S
}
/** Effective homing time (seconds) the agent is told to use. */
export function homeTimeoutFor(node: { motorMode?: "dc" | "servo"; homeTimeoutS?: number }): number {
  const v = node.homeTimeoutS
  if (typeof v === "number" && Number.isFinite(v) && v > 0) {
    return Math.max(MIN_HOME_TIMEOUT_S, Math.min(MAX_HOME_TIMEOUT_S, v))
  }
  return defaultHomeTimeoutFor(node)
}

// ---- DC drive (two BTS7960 bridges) ----------------------------------------
// A DC bridge has no step unit, so its jog is a timed run: "motor A for N ms".
// Mirrors DC_JOG_MAX_MS in the agent.
export const DEFAULT_DC_JOG_MS = 150
export const MIN_DC_JOG_MS = 10
export const MAX_DC_JOG_MS = 5000

type ServoNode = {
  motorMode?: "dc" | "servo"
  servoPulsesPerRev?: number
  servoMaxPps?: number
  servoGearRatio?: number
  servoJogPulses?: number
  dcJogMs?: number
  servoMirrorB?: boolean
  servoIgnoreAlarm?: boolean
  servoHoldTimeoutS?: number
  servoSingleMotor?: boolean
  servoDriver?: "gpio" | "esp32"
  pulseDrive?: PulseDrive
  pulseEnableActiveLow?: boolean
  pulseAlarmActiveLow?: boolean
  esp32Link?: "usb" | "uart" | "wifi"
  esp32Port?: string
  esp32Baud?: number
  system?: "filament" | "hardware"
}

// ---- PUL/DIR drive profiles -------------------------------------------------
// One motorMode ("servo") covers every pulse + direction drive; the profile
// says which one is wired so the controller gets the right enable/alarm
// polarity and the UI talks about the right thing (S-ON vs MF, 300 vs 200 kHz).
export interface PulseDriveProfile {
  id: PulseDrive
  label: string
  /** Short form for pills and the unit list. */
  short: string
  /** Example drives the profile was written for. */
  examples: string
  /** Default pulse source when this profile is picked. */
  defaultDriver: "gpio" | "esp32"
  /** Pulse ceiling the drive accepts (manual). */
  maxPps: number
  /** GPIO LOW on the enable line = engaged (opto common-anode hookups). */
  enableActiveLow: boolean
  /** The ALM output conducts (pin LOW) ON a fault rather than while healthy. */
  alarmActiveLow: boolean
  /** True when the drive has an enable / motor-free input the controller can use. */
  hasEnableInput: boolean
  /** Name of that input on the drive. */
  enableInputName: string
  /** Where the pulses-per-rev setting lives on the drive. */
  pprHint: string
  detail: string
}

export const PULSE_DRIVE_PROFILES: readonly PulseDriveProfile[] = [
  {
    id: "integrated-servo",
    label: "Integrated servo",
    short: "integrated servo",
    examples: "iSV57T",
    defaultDriver: "gpio",
    maxPps: 300_000,
    enableActiveLow: false,
    alarmActiveLow: false,
    hasEnableInput: false,
    enableInputName: "supply relay",
    pprHint: "DIP S1–S3 (all OFF = Pr0.08)",
    detail:
      "Motor and drive in one housing, PUL/DIR/ALM on a 6-pin lead. Has no enable input, so release needs the optional supply relay.",
  },
  {
    id: "ac-servo",
    label: "AC servo",
    short: "AC servo",
    examples: "A6-RS (DB44)",
    defaultDriver: "esp32",
    maxPps: 300_000,
    enableActiveLow: false,
    alarmActiveLow: false,
    hasEnableInput: true,
    enableInputName: "S-ON",
    pprHint: "Pr0.08 (command pulses per revolution)",
    detail:
      "Separate 230 V servo drive. S-ON enables the motor, ALM conducts while healthy. Needs the 24 V I/O rail; the ESP32 controller is the usual pulse source.",
  },
  {
    id: "closed-loop-stepper",
    label: "Closed-loop stepper",
    short: "closed-loop stepper",
    examples: "CL86Y, CL57T",
    defaultDriver: "esp32",
    maxPps: 200_000,
    enableActiveLow: false,
    alarmActiveLow: true,
    hasEnableInput: true,
    enableInputName: "MF",
    pprHint: "DIP SW3–SW6 (400–51 200 pulses/rev)",
    detail:
      "Stepper with an encoder and a separate drive. The MF input frees the coils, so Release after idle works without a relay. ALM conducts on a fault; max 200 kHz.",
  },
]

export function pulseDriveProfile(id: PulseDrive): PulseDriveProfile {
  return PULSE_DRIVE_PROFILES.find((p) => p.id === id) ?? PULSE_DRIVE_PROFILES[0]
}
/**
 * The PUL/DIR drive on this node. Older nodes have no field: the GPIO wiring
 * was written for the iSV57T and the ESP32 controller for the A6-RS.
 */
export function pulseDriveFor(node: ServoNode): PulseDrive {
  const d = node.pulseDrive
  if (d === "integrated-servo" || d === "ac-servo" || d === "closed-loop-stepper") return d
  return node.servoDriver === "esp32" ? "ac-servo" : "integrated-servo"
}
export function pulseDriveProfileFor(node: ServoNode): PulseDriveProfile {
  return pulseDriveProfile(pulseDriveFor(node))
}
export function pulseEnableActiveLowFor(node: ServoNode): boolean {
  return node.pulseEnableActiveLow ?? pulseDriveProfileFor(node).enableActiveLow
}
export function pulseAlarmActiveLowFor(node: ServoNode): boolean {
  return node.pulseAlarmActiveLow ?? pulseDriveProfileFor(node).alarmActiveLow
}
/** Pulse-rate ceiling for the node's drive (the "Pulse rate at 100 %" input max). */
export function pulseDriveMaxPpsFor(node: ServoNode): number {
  const drive = Math.min(MAX_SERVO_MAX_PPS, pulseDriveProfileFor(node).maxPps)
  // The Pi header times PWM in software (lgpio) and tops out at 10 kHz; the
  // ESP32's hardware timer has no such limit. Mirrors SERVO_GPIO_MAX_PPS.
  return servoDriverFor(node) === "gpio" ? Math.min(drive, PI_GPIO_MAX_PPS) : drive
}
export const PI_GPIO_MAX_PPS = 10_000
/** One-servo drive: only for servo-driven HARDWARE carousels, never filament. */
export function servoSingleMotorFor(node: ServoNode): boolean {
  return node.system === "hardware" && node.motorMode === "servo" && node.servoSingleMotor === true
}
export function servoIgnoreAlarmFor(node: ServoNode): boolean {
  return node.servoIgnoreAlarm === true
}
/** Servo pulse source; "gpio" unless the operator picked the ESP32 controller. */
export function servoDriverFor(node: ServoNode): "gpio" | "esp32" {
  return node.servoDriver === "esp32" ? "esp32" : "gpio"
}
export function esp32LinkFor(node: ServoNode): "usb" | "uart" | "wifi" {
  return node.esp32Link === "uart" || node.esp32Link === "wifi" ? node.esp32Link : "usb"
}
/** Serial device for usb/uart, or host[:port] of a standalone Wi-Fi board. */
export function esp32PortFor(node: ServoNode): string {
  return (node.esp32Port ?? "").trim()
}
/** Default device the agent opens for each link type (what "auto" resolves to). */
export function esp32DefaultPortFor(node: ServoNode): string {
  const link = esp32LinkFor(node)
  if (link === "wifi") return "pax-esp32-xxxx.local:8766"
  return link === "uart" ? "/dev/serial0" : "/dev/ttyUSB0 (or /dev/serial/by-id/…)"
}
/** Accepts a hostname / IPv4 / mDNS name with an optional :port — what the agent dials for a Wi-Fi ESP32. */
export const ESP32_HOST_PATTERN = /^[A-Za-z0-9][A-Za-z0-9.\-]{0,120}(:\d{1,5})?$/
export const DEFAULT_ESP32_BAUD = 460800
export const ESP32_BAUD_CHOICES = [115200, 230400, 460800, 921600] as const
export function esp32BaudFor(node: ServoNode): number {
  const b = node.esp32Baud
  return typeof b === "number" && b >= 9600 && b <= 2_000_000 ? Math.round(b) : DEFAULT_ESP32_BAUD
}

export function isServoNode(node: ServoNode): boolean {
  return node.motorMode === "servo"
}
export function dcJogMsFor(node: ServoNode): number {
  return node.dcJogMs ?? DEFAULT_DC_JOG_MS
}
export function servoPulsesPerRevFor(node: ServoNode): number {
  return node.servoPulsesPerRev ?? DEFAULT_SERVO_PULSES_PER_REV
}
export function servoMaxPpsFor(node: ServoNode): number {
  return node.servoMaxPps ?? DEFAULT_SERVO_MAX_PPS
}
export function servoJogPulsesFor(node: ServoNode): number {
  return node.servoJogPulses ?? DEFAULT_SERVO_JOG_PULSES
}
export function servoMirrorBFor(node: ServoNode): boolean {
  return node.servoMirrorB ?? DEFAULT_SERVO_MIRROR_B
}
export function servoHoldTimeoutFor(node: ServoNode): number {
  return node.servoHoldTimeoutS ?? DEFAULT_SERVO_HOLD_TIMEOUT_S
}
/** Degrees of motor-shaft rotation for a pulse count at the node's resolution. */
export function servoPulsesToDegrees(node: ServoNode, pulses: number): number {
  return (pulses / servoPulsesPerRevFor(node)) * 360
}
/** Motor-shaft rpm for a 0..1 speed fraction at the node's max pulse rate. */
export function servoRpmFor(node: ServoNode, speed: number): number {
  return (servoMaxPpsFor(node) * speed * 60) / servoPulsesPerRevFor(node)
}
export function servoGearRatioFor(node: ServoNode): number {
  const r = node.servoGearRatio
  return r !== undefined && Number.isFinite(r) && r >= MIN_SERVO_GEAR_RATIO ? r : DEFAULT_SERVO_GEAR_RATIO
}
/** Chain-sprocket rpm after the gearbox for a 0..1 speed fraction. */
export function servoSprocketRpmFor(node: ServoNode, speed: number): number {
  return servoRpmFor(node, speed) / servoGearRatioFor(node)
}
/** Degrees the chain sprocket turns for a pulse count, after the gearbox. */
export function servoPulsesToSprocketDegrees(node: ServoNode, pulses: number): number {
  return servoPulsesToDegrees(node, pulses) / servoGearRatioFor(node)
}
/** Seconds for one full sprocket revolution at a 0..1 speed fraction. */
export function servoSecondsPerSprocketRev(node: ServoNode, speed: number): number {
  const rpm = servoSprocketRpmFor(node, speed)
  return rpm > 0 ? 60 / rpm : Number.POSITIVE_INFINITY
}
/** Format an rpm figure: whole numbers above 10, one decimal below. */
export function formatRpm(rpm: number): string {
  return rpm >= 10 ? String(Math.round(rpm)) : rpm.toFixed(1)
}
/** "4.2 s", "48 s" or "2 min 5 s" for a duration in seconds. */
export function formatSeconds(seconds: number): string {
  if (!Number.isFinite(seconds)) return "—"
  if (seconds < 10) return `${seconds.toFixed(1)} s`
  if (seconds < 90) return `${Math.round(seconds)} s`
  const m = Math.floor(seconds / 60)
  const s = Math.round(seconds - m * 60)
  return s ? `${m} min ${s} s` : `${m} min`
}
/** How much the ends of a move can be slowed at full ramp (2.5x base delay). */
const RAMP_MAX_STRENGTH = 1.5

/**
 * Per-step animation delay (ms) for a soft start/stop ramp. Given the base
 * per-shelf time and where we are within a multi-shelf move (`stepIndex` of
 * `totalSteps`), slow the first and last steps and run full speed through the
 * middle — an ease-in/ease-out velocity profile. `rampPct` (0–100) sets how
 * pronounced the easing is; 0 (or a single-shelf move) returns the base time.
 */
export function rampStepMs(baseMs: number, stepIndex: number, totalSteps: number, rampPct: number): number {
  if (totalSteps <= 1 || rampPct <= 0) return baseMs
  const p = (stepIndex + 0.5) / totalSteps // 0..1 position across the move
  const strength = Math.max(0, Math.min(1, rampPct / 100)) * RAMP_MAX_STRENGTH
  // sin(pi*p) is 0 at the ends and 1 in the middle, so (1 - sin) slows the ends.
  const shape = 1 - Math.sin(Math.PI * p)
  return Math.round(baseMs * (1 + strength * shape))
}

/** Trays per unit for each AMS generation. */
export const AMS_MODEL_SLOTS: Record<AmsModel, number> = { ams: 4, ams3: 9, ams3p: 7, amsht: 1 }

/** H3C / P3C: every AMS slot is its own tool, so external spools map onto slots. */
export function isToolFedAms(p: Pick<Printer, "ams" | "amsUnits" | "slotsPerAms">): boolean {
  return printerAmsUnits(p).some((u) => u.model === "ams3" || u.model === "ams3p" || u.slots === 9 || u.slots === 7)
}

/**
 * Normalised AMS units for a printer. When the printer carries the richer
 * `ams` array (mixed, named units) that is the source of truth; otherwise we
 * synthesise a uniform layout from the legacy `amsUnits`/`slotsPerAms` fields so
 * every consumer can treat AMS printers the same way.
 */
export function printerAmsUnits(
  p: Pick<Printer, "ams" | "amsUnits" | "slotsPerAms">,
): AmsUnit[] {
  if (p.ams && p.ams.length > 0) {
    return p.ams.map((u, i) => ({
      id: u.id || `ams-${i + 1}`,
      name: u.name?.trim() || `AMS ${i + 1}`,
      ...(u.model && !u.external ? { model: u.model } : {}),
      slots: u.external ? 1 : u.model ? AMS_MODEL_SLOTS[u.model] : Math.max(1, Math.floor(u.slots)),
      ...(u.external ? { external: u.external } : {}),
      ...(u.hidden ? { hidden: true } : {}),
      ...(u.collapsed ? { collapsed: true } : {}),
    }))
  }
  const count = Math.max(1, p.amsUnits)
  const per = Math.max(1, p.slotsPerAms)
  return Array.from({ length: count }, (_, i) => ({
    id: `ams-${i + 1}`,
    name: `AMS ${i + 1}`,
    slots: per,
  }))
}

/** Dual-nozzle Bambu models: one external spool holder per nozzle. */
export const DUAL_NOZZLE_BAMBU_MODELS: { value: BambuModel; label: string }[] = [
  { value: "h2d", label: "H2D" },
  { value: "h2c", label: "H2C" },
  { value: "x2d", label: "X2D" },
]

/** Stable ids, so an external holder keeps its spool across edits. */
export const EXTERNAL_UNIT_IDS = { left: "ext-left", right: "ext-right" } as const

/** The two external holder "units" of a dual-nozzle Bambu printer. */
export function externalHolderUnits(
  hidden: { left: boolean; right: boolean },
  existing: AmsUnit[] = [],
): AmsUnit[] {
  return (["left", "right"] as const).map((side) => ({
    id: EXTERNAL_UNIT_IDS[side],
    name: side === "left" ? "External (Left)" : "External (Right)",
    slots: 1,
    external: side,
    ...(hidden[side] ? { hidden: true } : {}),
    // Keep a holder folded up in the panel across edits.
    ...(existing.find((u) => u.external === side)?.collapsed ? { collapsed: true } : {}),
  }))
}

/**
 * Slot indices a user can see and load: everything except the slots of
 * hidden units (e.g. an unused external holder).
 */
export function visiblePrinterSlots(
  p: Pick<Printer, "kind" | "ams" | "amsUnits" | "slotsPerAms" | "toolheads">,
): number[] {
  const count = printerSlotCount(p)
  if (p.kind !== "ams") return Array.from({ length: count }, (_, i) => i)
  const out: number[] = []
  let offset = 0
  for (const u of printerAmsUnits(p)) {
    if (!u.hidden) for (let s = 0; s < u.slots; s++) out.push(offset + s)
    offset += u.slots
  }
  return out
}

/** Total number of loadable slots for a printer based on its kind. */
export function printerSlotCount(
  p: Pick<Printer, "kind" | "ams" | "amsUnits" | "slotsPerAms" | "toolheads">,
): number {
  switch (p.kind) {
    case "single":
      return 1
    case "ams":
      return printerAmsUnits(p).reduce((sum, u) => sum + u.slots, 0)
    case "toolchanger":
      return Math.max(1, p.toolheads)
    default:
      return 1
  }
}

/** Returns true when a color is light enough that it needs dark text on top. */
export function isLightColor(hex: string): boolean {
  const c = hex.replace("#", "")
  if (c.length < 6) return false
  const r = Number.parseInt(c.slice(0, 2), 16)
  const g = Number.parseInt(c.slice(2, 4), 16)
  const b = Number.parseInt(c.slice(4, 6), 16)
  // Perceived luminance
  const l = (0.299 * r + 0.587 * g + 0.114 * b) / 255
  return l > 0.7
}

export function newId(prefix = "id"): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 9)}${Date.now().toString(36).slice(-4)}`
}

export function formatGrams(g: number): string {
  if (g >= 1000) return `${(g / 1000).toFixed(2)} kg`
  return `${Math.round(g)} g`
}

/** De-duplicated union of the built-in list and the user's saved custom names. */
function mergeUnique(builtin: string[], custom: string[] = []): string[] {
  const seen = new Set(builtin.map((b) => b.toLowerCase()))
  const extra = custom.filter((c) => c && !seen.has(c.toLowerCase()))
  return [...builtin, ...extra]
}

export function allMaterials(custom: string[] = []): string[] {
  return mergeUnique(MATERIALS, custom)
}

export function allBrands(custom: string[] = []): string[] {
  return mergeUnique(COMMON_BRANDS, custom)
}

/** Fraction of filament remaining (0–1) relative to the spool's full weight. */
export function spoolFill(spool: Pick<Spool, "grams" | "capacity">): number {
  const cap = spool.capacity && spool.capacity > 0 ? spool.capacity : spool.grams
  if (!cap || cap <= 0) return 1
  return Math.max(0, Math.min(1, spool.grams / cap))
}

/** "220 / 500 g" when a full-spool weight is known, else just the remaining. */
export function formatRemaining(spool: Pick<Spool, "grams" | "capacity">): string {
  if (spool.capacity && spool.capacity > 0 && Math.round(spool.capacity) !== Math.round(spool.grams)) {
    return `${Math.round(spool.grams)} / ${Math.round(spool.capacity)} g`
  }
  return formatGrams(spool.grams)
}

/**
 * Grams left on an AMS spool. The AMS doesn't weigh spools: its `remain` % is
 * always measured against a 1 kg spool, so a full 500 g spool reads ~50%.
 * Bambu Studio shows the same number (49% on a 500 g spool = 490 g left).
 * Spools of 1 kg or more use their own size; nothing exceeds its capacity.
 */
export function amsRemainGrams(remainPct: number, capacity: number): number {
  const basis = Math.max(1000, capacity)
  return Math.min(capacity, Math.round((remainPct / 100) * basis))
}
