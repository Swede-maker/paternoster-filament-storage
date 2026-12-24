/**
 * Where the chain lies when it hangs round the top sprocket and the idle sprocket below it.
 * Both sprockets have 19 teeth and sit one above the other, so the loop is two half circles
 * joined by two straight runs. In the model's metres: y up, z to the front; the chain runs in a plane along x.
 */

/** Between two pins of the chain. */
export const PITCH = 0.034565
const TEETH = 19
/** Where the middle of a pin sits on a sprocket. */
export const PITCH_RADIUS = PITCH / (2 * Math.sin(Math.PI / TEETH))
/** The left top sprocket's middle, in the 201 cm cabinet. */
export const TOP = { y: 0.773636, z: 0.290207 }
/** The gaps between the top sprocket's teeth: the first at this angle from the front towards the top, then one for each tooth. */
const TOP_GAP = (9.47 * Math.PI) / 180
export const TOOTH = (2 * Math.PI) / TEETH
/** The chain built on the table stands straight up in the front run, its first pin here. */
export const FIRST_PIN = { y: 0.460345, z: TOP.z + PITCH_RADIUS }

export type Pin = { y: number; z: number }
/** The angle of a point round a sprocket's middle, from the front towards the top. */
export const angleOf = (p: Pin, centre: Pin) => Math.atan2(p.y - centre.y, p.z - centre.z)

/** The path of the pins' middles: up the front run from the bottom, over the top, down the back and round the bottom. */
function path(drop: number) {
  const R = PITCH_RADIUS
  const length = 2 * drop + 2 * Math.PI * R
  const at = (s: number): Pin => {
    let t = ((s % length) + length) % length
    if (t < drop) return { y: TOP.y - drop + t, z: TOP.z + R }
    t -= drop
    if (t < Math.PI * R) return { y: TOP.y + R * Math.sin(t / R), z: TOP.z + R * Math.cos(t / R) }
    t -= Math.PI * R
    if (t < drop) return { y: TOP.y - t, z: TOP.z - R }
    t -= drop
    const a = Math.PI + t / R
    return { y: TOP.y - drop + R * Math.sin(a), z: TOP.z + R * Math.cos(a) }
  }
  return { at, length }
}

/** Pin after pin, each one pitch from the one before it, the straight distance, as the links are. */
function walk(drop: number, start: number, count: number) {
  const { at, length } = path(drop)
  const s = [start]
  for (let i = 0; i < count; i++) {
    const from = at(s[i])
    let [low, high] = [s[i] + PITCH * 0.9, s[i] + PITCH * 1.1]
    for (let k = 0; k < 50; k++) {
      const mid = (low + high) / 2
      const p = at(mid)
      if (Math.hypot(p.y - from.y, p.z - from.z) < PITCH) low = mid
      else high = mid
    }
    s.push((low + high) / 2)
  }
  return { s, at, length }
}

export type Loop = {
  /** The pins in order along the chain, the first pin of the table chain first; one more than the links, the last the same as the first. */
  pins: Pin[]
  /** How far the idle sprocket's middle is below the top sprocket's. */
  drop: number
}

/**
 * The chain for this many shelves, 10 links each. The idle sprocket hangs as far down as it
 * takes to close the loop, and the chain is moved along it until the pins sit between the top sprocket's teeth.
 */
const loops = new Map<number, Loop>()
/** Worked out once for each number of shelves. */
export function chainLoop(shelves: number): Loop {
  if (!loops.has(shelves)) loops.set(shelves, solveLoop(shelves))
  return loops.get(shelves)!
}

function solveLoop(shelves: number): Loop {
  const links = shelves * 10
  const R = PITCH_RADIUS
  let start = 0
  let drop = (links * PITCH - 2 * Math.PI * R) / 2
  for (let round = 0; round < 4; round++) {
    // The drop that closes the loop, with the pins where they are.
    let [low, high] = [drop - 0.05, drop + 0.05]
    for (let k = 0; k < 60; k++) {
      const mid = (low + high) / 2
      const { s, length } = walk(mid, start, links)
      if (s[links] - start > length) low = mid
      else high = mid
    }
    drop = (low + high) / 2
    if (round === 0) start = FIRST_PIN.y - (TOP.y - drop)
    // Then along the chain, until a pin on the top sprocket is in a gap.
    const { s, at } = walk(drop, start, links)
    const top = s.find((v) => v > drop + 0.2 * R && v < drop + Math.PI * R)
    if (top === undefined) break
    const a = Math.PI / 2 - angleOf(at(top), TOP)
    const gap = Math.PI / 2 - TOP_GAP
    const off = ((((a - gap) % TOOTH) + TOOTH * 1.5) % TOOTH) - TOOTH / 2
    start -= off * R
  }
  const { s, at } = walk(drop, start, links)
  return { pins: s.map(at), drop }
}

/** Aluminium foil for the home sensor, on the outer plate of link 4 towards the panel; glued on after the chain is hung. */
export const FOIL = "chain-foil"
/** The chain parts round one pin, by the link they move with. */
const LINK_PARTS: Record<number, string[]> = Object.fromEntries(
  Array.from({ length: 10 }, (_, i) => {
    const link = i + 1
    const pins = link === 10 ? [10, 11] : [link]
    return [
      link,
      [
        `chain-plate-${link}-wall`,
        `chain-plate-${link}-shelf`,
        ...(link === 4 ? ["chain-arm-plate", FOIL] : []),
        ...pins.flatMap((pin) => [`chain-bushing-${pin}`, `chain-insert-${pin}`, `chain-screw-${pin}`, `chain-screw-${pin}-cross`]),
        ...(link === 4 || link === 5 ? [`chain-long-screw-${link}`, `chain-long-screw-${link}-cross`] : []),
      ],
    ]
  }),
)
/** Each arm turns round its screw, at pin 4 or 5 of its section; the two arms of a shelf meet where the shelf hangs. */
/** The screw that joins the two arms of a shelf, and the bushing on it; screwed in after the chain is hung. */
export const HANGER_SCREW = ["hanger-bushing", "hanger-screw", "hanger-screw-socket"]
/** Across the cabinet from the first section's joint, for lining up the chains; only the left chain has it. */
const LEVEL_LINE = "level-line"
const UPPER_ARM = ["shelf-arm-upper", "arm-insert-4", "arm-insert-shelf", ...HANGER_SCREW, LEVEL_LINE]
const LOWER_ARM = ["shelf-arm-lower", "arm-insert-5"]
/** Where the shelf hangs from the upper arm, from its screw: down and out from the chain. */
const HANGER = { y: -0.1556, z: 0.05 }
const inSection = (k: number, name: string) => (k === 1 ? name : `section-${k}-${name}`)

export type LoopBend = { parts: string[]; pivot: [number, number, number]; turn: number; move: [number, number, number] }

const ARM_LENGTH = Math.hypot(HANGER.y, HANGER.z)
/** Where the two arms meet, between the lower arm's pin A and the upper arm's pin B: where the shelf hangs. */
function joint(A: Pin, B: Pin): Pin {
  const chord = Math.hypot(B.y - A.y, B.z - A.z)
  const out = Math.sqrt(Math.max(0, ARM_LENGTH * ARM_LENGTH - (chord * chord) / 4))
  // Out of the loop: to the left of the way the chain runs, which is up at the front.
  const d = { y: (B.y - A.y) / chord, z: (B.z - A.z) / chord }
  return { y: (A.y + B.y) / 2 - d.z * out, z: (A.z + B.z) / 2 + d.y * out }
}

/** The joint of the first section's upper arm, where the first shelf is hung, with the chain moved `forward` links on. */
function firstJoint(shelves: number, forward: number): Pin {
  const loop = chainLoop(shelves).pins
  const links = shelves * 10
  const pin = (i: number) => loop[(i + forward) % links]
  return joint(pin((shelves - 1) * 10 + 4), pin(3))
}

/** The first section's upper arm with the chain moved `forward` links on: the pin it turns round, and its joint. */
export function firstUpperArm(shelves: number, forward: number): { pin: Pin; joint: Pin } {
  const loop = chainLoop(shelves).pins
  return { pin: loop[(3 + forward) % (shelves * 10)], joint: firstJoint(shelves, forward) }
}

/** How the shelf drawn at the first section's joint, as the chain stands built on the table, moves with that joint. Shelves hang straight down. */
export function shelfOnJoint(parts: string[], shelves: number, forward: number): LoopBend {
  const home = { y: FIRST_PIN.y + 3 * PITCH + HANGER.y, z: FIRST_PIN.z + HANGER.z }
  const at = firstJoint(shelves, forward)
  return { parts, pivot: [0, home.y, home.z], turn: 0, move: [0, at.y - home.y, at.z - home.z] }
}

/** The same for the copy of that shelf drawn for section `section`, hung on that section's joint. */
export function shelfOnSection(parts: string[], shelves: number, forward: number, section: number): LoopBend {
  const loop = chainLoop(shelves).pins
  const links = shelves * 10
  const pin = (i: number) => loop[(((i + forward) % links) + links) % links]
  const previous = (section + shelves - 2) % shelves
  const at = joint(pin(previous * 10 + 4), pin((section - 1) * 10 + 3))
  const home = { y: FIRST_PIN.y + 3 * PITCH + HANGER.y, z: FIRST_PIN.z + HANGER.z }
  return { parts: parts.map((name) => (name.startsWith("right-") ? `right-${inSection(section, name.slice(6))}` : inSection(section, name))), pivot: [0, home.y, home.z], turn: 0, move: [0, at.y - home.y, at.z - home.z] }
}

/** How many links the chain must move for the first section's joint to be at the front, half way up: where a shelf is easy to hang. */
export function jointAtFront(shelves: number) {
  const links = shelves * 10
  const joints = Array.from({ length: links }, (_, forward) => firstJoint(shelves, forward))
  const front = Math.max(...joints.map((j) => j.z))
  const middle = (Math.max(...joints.map((j) => j.y)) + Math.min(...joints.map((j) => j.y))) / 2
  const atFront = joints.map((j, forward) => ({ j, forward })).filter(({ j }) => j.z > front - 0.003)
  return atFront.reduce((best, next) => (Math.abs(next.j.y - middle) < Math.abs(best.j.y - middle) ? next : best)).forward
}

/** How the chain built on the table, standing straight up, is turned and moved link by link to hang in the loop. */
export function chainOnSprockets(shelves: number, forward = 0): LoopBend[] {
  const loop = chainLoop(shelves).pins
  const links = shelves * 10
  /** Moved this many links along the loop, as the motors would move it. */
  const pins = Array.from({ length: links + 1 }, (_, i) => loop[(i + forward) % links])
  const home = (pin: number): Pin => ({ y: FIRST_PIN.y + pin * PITCH, z: FIRST_PIN.z })
  const bends: LoopBend[] = []
  const rigid = (parts: string[], from: Pin, to: Pin, turn: number) =>
    bends.push({ parts, pivot: [0, from.y, from.z], turn, move: [0, to.y - from.y, to.z - from.z] })
  for (let k = 1; k <= shelves; k++) {
    for (let link = 1; link <= 10; link++) {
      const i = (k - 1) * 10 + link - 1
      const [a, b] = [pins[i], pins[i + 1]]
      rigid(LINK_PARTS[link].map((name) => inSection(k, name)), home(i), a, Math.atan2(b.z - a.z, b.y - a.y))
    }
  }
  // The shelf between the lower arm of section k and the upper arm of the next one.
  const homeAngle = { upper: Math.atan2(HANGER.z, HANGER.y), lower: Math.atan2(HANGER.z, -HANGER.y) }
  for (let k = 1; k <= shelves; k++) {
    const next = (k % shelves) + 1
    const lowerPin = (k - 1) * 10 + 4
    const upperPin = (next - 1) * 10 + 3
    const [A, B] = [pins[lowerPin], pins[upperPin]]
    const H = joint(A, B)
    rigid(LOWER_ARM.map((name) => inSection(k, name)), home(lowerPin), A, Math.atan2(H.z - A.z, H.y - A.y) - homeAngle.lower)
    rigid(UPPER_ARM.map((name) => inSection(next, name)), home(upperPin), B, Math.atan2(H.z - B.z, H.y - B.y) - homeAngle.upper)
  }
  return bends
}

/** How far the sprockets turn, in radians round x, when the chain moves one link on: one tooth, the way the chain runs. */
export function turnPerLink(shelves: number) {
  const { pins } = chainLoop(shelves)
  const top = pins.slice(0, -1).reduce((best, pin, i) => (pin.y > pins[best].y ? i : best), 0)
  const d = angleOf(pins[top + 1], TOP) - angleOf(pins[top], TOP)
  // angleOf goes from z towards y; a turn round x goes from y towards z.
  return -Math.sign(Math.atan2(Math.sin(d), Math.cos(d))) * TOOTH
}

/** How many links the chain must move for the foil, on link 4 of the first section, to be right under the home sensor above the sprocket. */
export function foilUnderSensor(shelves: number) {
  const { pins } = chainLoop(shelves)
  const links = shelves * 10
  let best = 0
  for (let forward = 0; forward < links; forward++) {
    const [a, b] = [pins[(3 + forward) % links], pins[(4 + forward) % links]]
    const mid = { y: (a.y + b.y) / 2, z: (a.z + b.z) / 2 }
    const [c, d] = [pins[(3 + best) % links], pins[(4 + best) % links]]
    const was = { y: (c.y + d.y) / 2, z: (c.z + d.z) / 2 }
    if (mid.y - Math.abs(mid.z - TOP.z) > was.y - Math.abs(was.z - TOP.z)) best = forward
  }
  return best
}

/** The idle sprocket and its mount are drawn for 9 shelves; for other counts they are moved. */
const DRAWN_FOR = 9
export const IDLE_AT = { y: TOP.y - chainLoop(DRAWN_FOR).drop, z: TOP.z }
export const IDLE_STILL = ["idle-mount", "idle-bolt", "idle-collar", "idle-collar-split", "idle-collar-screws"]
export const IDLE_TURNING = ["idle-sprocket", "idle-bearing", "idle-bearing-seal"]

/** Down to where the bottom of the loop is, the idle sprocket turned so that its gaps, drawn with one straight at the front, meet the pins. */
export function idleOnSprocket(shelves: number): LoopBend[] {
  const { pins, drop } = chainLoop(shelves)
  const centre = { y: TOP.y - drop, z: TOP.z }
  const move: [number, number, number] = [0, centre.y - IDLE_AT.y, 0]
  const pivot: [number, number, number] = [0, IDLE_AT.y, IDLE_AT.z]
  const below = pins.find((p) => p.y < centre.y - PITCH_RADIUS / 2) ?? pins[0]
  const a = angleOf(below, centre)
  const turn = a - Math.round(a / TOOTH) * TOOTH
  return [
    { parts: IDLE_STILL, pivot, turn: 0, move },
    { parts: IDLE_TURNING, pivot, turn, move },
  ]
}

/** Every part of the chain as it is hung, in as many sections as the tallest cabinet takes. */
export const LOOP_PARTS = Array.from({ length: 11 }, (_, i) =>
  [...Object.values(LINK_PARTS).flat(), ...UPPER_ARM, ...LOWER_ARM].filter((name) => !HANGER_SCREW.includes(name) && name !== FOIL && name !== LEVEL_LINE).map((name) => inSection(i + 1, name)),
).flat()
/** The screws and bushings that join the arms, in every section. */
export const HANGER_PARTS = Array.from({ length: 11 }, (_, i) => HANGER_SCREW.map((name) => inSection(i + 1, name))).flat()
