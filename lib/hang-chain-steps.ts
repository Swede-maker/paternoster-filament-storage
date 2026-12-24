/**
 * The steps where the chains are hung on the sprockets, after the motors have been tested.
 * The left side first, then the right one, which is the same mirrored: the chain over the top sprocket, then the
 * idle sprocket that goes in the bottom of the loop. The model has the right side's parts as `right-<name>`.
 */
import type { Bend, Direction, ManualStep, MotionKey, StepMotion } from "./assembly-manuals"
import { chainOnSprockets, FOIL, shelfOnSection, foilUnderSensor, HANGER_PARTS, HANGER_SCREW, IDLE_STILL, IDLE_TURNING, firstUpperArm, idleOnSprocket, jointAtFront, LOOP_PARTS, shelfOnJoint, TOP, turnPerLink } from "./chain-loop"
import { sprocketTracks } from "./electrics-steps"

type Track = StepMotion["tracks"][number]

export const HANG_CHAIN_TOOLS = [
  "Allen key for the shaft collar's screws",
  "Vise, or a clamp with two flat pieces of wood, for the bearing",
  "Hex key, 4 mm, an 8 mm spanner and an M5 nut, to press the bearings into the shelf ends",
  "Saw for the shelf tubes, and a file for their ends",
]

/** Worked out for the 201 cm cabinet; the taller one has its sprockets higher. */
const RISE = { part: "top-wheel", y: TOP.y }
/** The parts are put in their places before anything is drawn. */
const PLACED = { from: -2, to: -1, rise: RISE }

/** Both chains, with their idle sprockets, jogged so that the foil is `links` links past the home sensor. */
const jogged = (links: number) => (shelves: number) => chainsAt((foilUnderSensor(shelves) + links + shelves * 10) % (shelves * 10))(shelves)

/** Both chains moved `forward` links on from where they were hung, the idle sprockets turned with them. */
const chainsAt = (forward: number) => (shelves: number) => {
  // The idle sprockets turn with it, a tooth for each link.
  const idle = (n: number) => idleOnSprocket(n).map((g) => (g.parts === IDLE_TURNING ? { ...g, turn: g.turn + forward * turnPerLink(n) } : g))
  const moved = (side: Side) => sideBends(side, (n) => [...chainOnSprockets(n, forward), ...idle(n)])(shelves)
  return [...moved("left"), ...moved("right")]
}

/** The chain guides on each side panel, three on top of each other in each run, and their screws. */
/** The taller cabinet has a second middle guide in each run; the lower one has none of those parts. */
const GUIDES = ["front", "back"].flatMap((run) => ["lower", "middle", "middle-2", "upper"].map((level) => `guide-${run}-${level}`))
const GUIDE_SCREWS = (guide: string) => [`${guide}-screws`, `${guide}-sockets`]
const GUIDE_SECONDS = 9

/** Calibration: the carousel goes round until the home sensor sees the foil, then a whole turn more, counting. */
const CALIBRATION = { from: 1.5, to: 17.5 }
const calibration = (shelves: number) => {
  const links = shelves * 10
  const home = foilUnderSensor(shelves)
  const total = home + links
  const { to } = CALIBRATION
  const timeAt = (link: number) => CALIBRATION.from + (link / total) * (to - CALIBRATION.from)
  return { home, total, to, timeAt, seconds: to + 2 }
}
/** The top sprockets during calibration, a tooth for each link, ending where they are drawn. */
const topSprocketsCalibrating = (shelves: number) => {
  const { total, to, seconds } = calibration(shelves)
  const turns = (total * turnPerLink(shelves)) / (2 * Math.PI)
  const times = [0, ...Array.from({ length: 201 }, (_, i) => CALIBRATION.from + (i / 200) * (to - CALIBRATION.from)), seconds]
  const turned = (time: number) => turns * (Math.min(1, Math.max(0, (time - CALIBRATION.from) / (to - CALIBRATION.from))) - 1)
  return sprocketTracks(["left", "right"], turned, times)
}

/** A shelf end on a table, with what goes into its bearing seat. The screw and the nut are only a tool. */
const SHELF_END = ["shelf-end-frame", "shelf-end-washer", "shelf-end-bearing", "shelf-end-bearing-seal"]
const PRESS_TOOL = ["shelf-end-screw", "shelf-end-screw-socket"]
/** How far the bearing stands up out of its seat before it is pressed in, in metres. */
const UNPRESSED = 0.0073
const PRESS_SECONDS = 14

/** The left shelf end, flat side down on the table, and the three tubes it holds. */
const SHELF_LEFT = ["shelf-left-frame", "shelf-left-washer", "shelf-left-bearing"]
const TUBES = ["a", "b", "c"] as const
/** Out of each cup, along its screw hole: in the model, x and z. */
const SCREW_OUT: Record<(typeof TUBES)[number], [number, number]> = { a: [0, -1], b: [0.5, -0.866], c: [0.643, 0.766] }
const TUBE_SECONDS = 15
/** The right shelf end on the table, and the left one with its tubes upside down on top of it. */
const SHELF_RIGHT = ["shelf-right-frame", "shelf-right-washer", "shelf-right-bearing"]
const SHELF_TOP = ["shelf-top-frame", "shelf-top-washer", "shelf-top-bearing", ...TUBES.flatMap((tube) => [`shelf-top-tube-${tube}`, `shelf-top-screw-${tube}`])]
/** The right shelf end's cups are the left one's mirrored. */
const RIGHT_SCREW_OUT: Record<(typeof TUBES)[number], [number, number]> = { a: [0, -1], b: [-0.5, -0.866], c: [-0.643, 0.766] }
/** How far from the wall the shelf is put together, before it is pushed against it. */
const OFF_THE_WALL = -0.04
const RIGHT_SECONDS = 16
/** A finished shelf, drawn hung on the first section's joint, and the screws it hangs by. */
const HUNG_SHELF = [
  ...["frame", "washer", "bearing"].flatMap((name) => [`hung-shelf-left-${name}`, `hung-shelf-right-${name}`]),
  ...TUBES.flatMap((tube) => [`hung-shelf-left-tube-${tube}`, `hung-shelf-left-screw-${tube}`, `hung-shelf-right-screw-${tube}`]),
]
const HUNG_BOLTS = ["hung-bolt", "hung-bolt-socket", "hung-bushing", "right-hung-bolt", "right-hung-bolt-socket", "right-hung-bushing"]
/** The chains moved `links` on from where the first shelf was hung, that shelf with them. */
const movedOn = (shelves: number, links: number) => {
  const forward = (jointAtFront(shelves) + links) % (shelves * 10)
  return [...chainsAt(forward)(shelves), shelfOnJoint([...HUNG_SHELF, ...HUNG_BOLTS, ...THREADLOCKER], shelves, forward)]
}
const MOVE = { from: 1, to: 6 }
/** Frame-Body's holes for heat inserts, in CAD millimetres (y, z) on each side wall: the same on both. */
const BODY_HOLES: [number, number][] = [[-144.6, 19.5], [-144.6, 69.5], [-144.6, 119.5], [81.4, 69.5], [81.4, 119.5]]
const BODY_INSERTS = Array.from({ length: 10 }, (_, i) => `elec-body-insert-${i + 1}`)
/** Seconds for one insert: put on its hole, and the iron melts it in. */
const BODY_EVERY = 2.6
const BODY_RIGHT = 14.2
const bodyStart = (i: number) => (i < 5 ? 0.6 + i * BODY_EVERY : BODY_RIGHT + 0.8 + (i - 5) * BODY_EVERY)
/** From the first hole of the wall to hole `i`, in the model's metres: CAD z is up, CAD y is towards the back. */
const fromFirstHole = (i: number): [number, number] => {
  const [y, z] = BODY_HOLES[i % 5]
  const [y0, z0] = BODY_HOLES[0]
  return [(z - z0) / 1000, -(y - y0) / 1000]
}
const bodyInsertTracks = (): Track[] =>
  BODY_INSERTS.map((part, i) => {
    const out = i < 5 ? -1 : 1
    const start = bodyStart(i)
    return {
      parts: [part],
      keys: [
        { at: start, offset: [out * 0.035, 0, 0] },
        { at: start + 0.6, offset: [out * 0.004, 0, 0] },
        { at: start + 1.1, offset: [out * 0.004, 0, 0] },
        { at: start + 2, offset: [0, 0, 0] },
      ],
    }
  })
/** The iron of each wall, from one insert to the next: drawn on the wall's first one. */
const bodyIronTracks = (): Track[] =>
  (["elec-body-iron", "elec-body-iron-right"] as const).map((part, w) => {
    const out = w === 0 ? -1 : 1
    const keys = Array.from({ length: 5 }, (_, j) => {
      const i = w * 5 + j
      const start = bodyStart(i)
      const [dy, dz] = fromFirstHole(i)
      return [
        { at: start + 0.6, offset: [out * 0.03, dy, dz] as Direction },
        { at: start + 1.0, offset: [out * 0.004, dy, dz] as Direction },
        { at: start + 1.1, offset: [out * 0.004, dy, dz] as Direction },
        { at: start + 2, offset: [0, dy, dz] as Direction },
        { at: start + 2.4, offset: [out * 0.03, dy, dz] as Direction },
      ]
    }).flat()
    return { parts: [part], keys: [{ at: 0, offset: keys[0].offset }, ...keys] }
  })

/** M4 screws through the holes at the bottom of Frame-Body's side walls into T1 and T2: two in each wall. */
const BODY_SCREWS = [1, 2, 3, 4].flatMap((i) => [`elec-body-screw-${i}`, `elec-body-screw-${i}-socket`])
/** Frame-Body comes on from the open front, CAD + y, which is - z in the model. */
const BODY_SLIDE = { from: 1, to: 4.5, out: 0.3 }
const bodyScrewStart = (i: number) => 6.5 + i * 2.2
const BODY_ON = "Slide Frame-Body over the electrics and screw it to T1 and T2"
const FRONT_ON = "Slide Front on, and screw Front and Back to Frame-Body"
/** M3 button head screws through the side flanges of Front (4) and Back (6) into Frame-Body's heat inserts. */
const FRONT_SCREWS = [1, 2, 3, 4].map((i) => `elec-front-screw-${i}`)
const BACK_SCREWS = [1, 2, 3, 4, 5, 6].map((i) => `elec-back-screw-${i}`)
const FRONT_PARTS = ["elec-front", "elec-front-inlay"]
/** In the order they go in: the left side, Front's and then Back's, then the right side. Front's 1 and 2 and Back's 1 to 3 are on the left. */
const M3_ORDER = [...FRONT_SCREWS.slice(0, 2), ...BACK_SCREWS.slice(0, 3), ...FRONT_SCREWS.slice(2), ...BACK_SCREWS.slice(3)]
const FINISHED = "The carousel is finished"
/** The electrics box, set in the hangChainSteps function below: everything of it that is left when it is closed. */
let boxParts: string[] = []
/**
 * The box from the floor in front of the cabinet up onto its top, turned half round so that Front faces the room.
 * On the floor its middle is at x 0.0085, z 0.8306 and its bottom at -1.006; the top of the 201 cm cabinet is
 * at 1.006, its middle at x 0, z 0.287.
 */
const boxOnTop = (): Bend => ({ parts: boxParts, pivot: [0.0085, 0, 0.8306], axis: [0, 1, 0], turn: Math.PI, move: [-0.0085, 2.012, 0.287 - 0.8306] })
const ROUND = { from: 1.5, to: 21.5 }
/** The top sprockets turning with the chains once round, ending where they are drawn. */
const topSprocketsRound = (shelves: number) => {
  const turns = (shelves * 10 * turnPerLink(shelves)) / (2 * Math.PI)
  const times = [0, ...Array.from({ length: 201 }, (_, i) => ROUND.from + (i / 200) * (ROUND.to - ROUND.from)), ROUND.to + 3]
  const turned = (time: number) => turns * (Math.min(1, Math.max(0, (time - ROUND.from) / (ROUND.to - ROUND.from))) - 1)
  return sprocketTracks(["left", "right"], turned, times)
}
const m3Start = (i: number) => 6 + i * 1.6 + (i >= 5 ? 2 : 0)

/** A filament spool lying in the middle of the shelf, on its two lower tubes. */
const SPOOL = "hung-spool"
/** Every shelf on its section's joint, with its spool, the chains moved `forward` links on from where they were built. */
const allShelvesAt = (shelves: number, forward: number) => [
  ...chainsAt(forward)(shelves),
  shelfOnJoint([...HUNG_SHELF, ...HUNG_BOLTS, SPOOL], shelves, forward),
  ...Array.from({ length: shelves - 1 }, (_, i) => shelfOnSection([...HUNG_SHELF, ...HUNG_BOLTS, SPOOL], shelves, forward, i + 2)),
]
/** The spool of each section's shelf. */
const spoolOf = (section: number) => (section === 1 ? SPOOL : `section-${section}-${SPOOL}`)
const ALL_SPOOLS = Array.from({ length: 11 }, (_, i) => spoolOf(i + 1))
/** Seconds between one spool and the next going in. */
const SPOOL_EVERY = 1.2
const HOME_RUN = { from: 1.5, to: 13.5 }
/** Where the chains stand when the last shelf is hung, and how far homing moves them on, until the foil is under the sensor. */
const homing = (shelves: number) => {
  const links = shelves * 10
  const start = (jointAtFront(shelves) + (shelves - 1) * 10) % links
  const travel = (((foilUnderSensor(shelves) - start) % links) + links) % links
  return { start, travel, ...HOME_RUN }
}
/** All the shelves, in every section that is shown. */
const ALL_SHELVES = Array.from({ length: 10 }, (_, i) =>
  [...HUNG_SHELF, ...HUNG_BOLTS].map((name) => (name.startsWith("right-") ? `right-section-${i + 2}-${name.slice(6)}` : `section-${i + 2}-${name}`)),
).flat()
/** The top sprockets turning with the chains while homing, ending where they are drawn. */
const topSprocketsHoming = (shelves: number) => {
  const { travel, from, to } = homing(shelves)
  const turns = (travel * turnPerLink(shelves)) / (2 * Math.PI)
  const times = [0, ...Array.from({ length: 101 }, (_, i) => from + (i / 100) * (to - from)), to + 3]
  const turned = (time: number) => turns * (Math.min(1, Math.max(0, (time - from) / (to - from))) - 1)
  return sprocketTracks(["left", "right"], turned, times)
}
/** The top sprockets turning with the chains as they move one shelf on, ending where they are drawn. */
const topSpocketsMoving = (shelves: number) => {
  const turns = (10 * turnPerLink(shelves)) / (2 * Math.PI)
  const times = [0, ...Array.from({ length: 41 }, (_, i) => MOVE.from + (i / 40) * (MOVE.to - MOVE.from)), MOVE.to + 1.5]
  const turned = (time: number) => turns * (Math.min(1, Math.max(0, (time - MOVE.from) / (MOVE.to - MOVE.from))) - 1)
  return sprocketTracks(["left", "right"], turned, times)
}
/** Only there while a drop of threadlocker goes on each screw. */
const THREADLOCKER = ["threadlocker-bottle", "threadlocker-drop", "right-threadlocker-bottle", "right-threadlocker-drop"]
/** The screw that held the first section's arms together loosely, with its bushing. */
const LOOSE_SCREW = HANGER_SCREW
/** In front of the cabinet, where the shelf is held while its screw is put in. */
const SHELF_FRONT = 0.35
/** How far the screw sticks out of the bushing before it goes through the arms. */
const BOLT_OUT = 0.012
/** Where the shelf is held while its screws are put in, from where it hangs. */
const IN_FRONT: Direction = [0, 0, SHELF_FRONT]
/** How far the screw still sticks out once it is through the lower arm, before it is screwed in. */
const THROUGH_LOWER = 0.006
/** The bottle down over the screw's end, a drop falling onto the thread, and the bottle away again: from `at`, 2 s. */
const threadlocker = (side: Side, at: number): Track[] => [
  { parts: onSide(side, ["threadlocker-bottle"]), keys: [{ at, offset: [0, 0.05, 0] }, { at: at + 0.6, offset: [0, 0, 0] }, { at: at + 1.6, offset: [0, 0, 0] }, { at: at + 2.2, offset: [0, 0.05, 0] }] },
  { parts: onSide(side, ["threadlocker-drop"]), keys: [{ at: at + 0.8, offset: [0, 0, 0] }, { at: at + 1.4, offset: [0, -0.0045, 0] }] },
]
const threadlockerShown = (side: Side, at: number) => [
  { part: onSide(side, ["threadlocker-bottle"])[0], from: at, to: at + 2.2 },
  { part: onSide(side, ["threadlocker-drop"])[0], from: at + 0.8, to: at + 1.6 },
]
/** How far the loose screws come out of the arms, towards the middle of the cabinet. */
const OUT = 0.05
const HANG_SECONDS = 40
/** How far the upper arm is bent up, out of the way, while the shelf's screw is put in: turns round its pin. */
const ARM_LIFT = -40 / 360
const UPPER_ARM_TURNING = ["shelf-arm-upper", "arm-insert-4"]
/** The upper arm bent up between `up` and `down`, on one side. The heat insert at its joint goes round with it. */
const liftUpperArm = (side: Side, up: number, down: number): Track[] => {
  // On the front run the arms stand the same way whatever the number of shelves.
  const { pin, joint } = firstUpperArm(9, jointAtFront(9))
  const v = { y: joint.y - pin.y, z: joint.z - pin.z }
  // Where the joint goes as the arm turns by a part of the lift, from where it is.
  const moved = (part: number): Direction => {
    const a = part * ARM_LIFT * 2 * Math.PI
    return [0, v.y * Math.cos(a) - v.z * Math.sin(a) - v.y, v.y * Math.sin(a) + v.z * Math.cos(a) - v.z]
  }
  const steps = [0, 0.25, 0.5, 0.75, 1]
  return [
    // From the start: a moving part is not there before its first key.
    { parts: onSide(side, UPPER_ARM_TURNING), spinAxis: "x", keys: [{ at: 0, offset: [0, 0, 0], spin: 0 }, { at: up, offset: [0, 0, 0], spin: 0 }, { at: up + 1, offset: [0, 0, 0], spin: ARM_LIFT }, { at: down, offset: [0, 0, 0], spin: ARM_LIFT }, { at: down + 1, offset: [0, 0, 0], spin: 0 }] },
    {
      parts: onSide(side, ["arm-insert-shelf"]),
      spinAxis: "x",
      keys: [
        { at: 0, offset: [0, 0, 0], spin: 0 },
        ...steps.map((part) => ({ at: up + part, offset: moved(part), spin: part * ARM_LIFT })),
        ...steps.map((part) => ({ at: down + part, offset: moved(1 - part), spin: (1 - part) * ARM_LIFT })),
      ],
    },
  ]
}
/** Taken away while the shelf is put together on the table. */
const ON_THE_TABLE = [
  "Press the bearings into the shelf ends",
  "Cut the shelf tubes and push them into the left shelf end",
  "Push the right shelf end onto the tubes, lined up against a wall",
  "Melt the heat inserts into Frame-Body",
]

/** When the chains are jogged two links on between these times, the top sprockets turn two teeth with them, ending where they are drawn. */
const JOG = { from: 1.6, to: 4.4, links: 2 }
const topSprocketsJogged = (shelves: number) => {
  const turns = (JOG.links * turnPerLink(shelves)) / (2 * Math.PI)
  const times = [0, ...Array.from({ length: 21 }, (_, i) => JOG.from + (i / 20) * (JOG.to - JOG.from)), 7]
  const eased = (time: number) => {
    const t = Math.min(1, Math.max(0, (time - JOG.from) / (JOG.to - JOG.from)))
    return turns * (t * t * (3 - 2 * t) - 1)
  }
  return sprocketTracks(["left", "right"], eased, times)
}

type Side = "left" | "right"
const onSide = (side: Side, names: string[]) => (side === "left" ? names : names.map((name) => `right-${name}`))
/** Out from the side panel, into the cabinet. */
const inward = (side: Side, [x, y, z]: Direction): Direction => [side === "left" ? x : -x, y, z]
const sideBends = (side: Side, groups: (shelves: number) => Bend[]) => (shelves: number) =>
  groups(shelves).map((bend) => ({ ...bend, parts: onSide(side, bend.parts) }))

const BOLT = ["idle-bolt"]
const SPROCKET = ["idle-sprocket"]
const BEARING = ["idle-bearing", "idle-bearing-seal"]
const COLLAR = ["idle-collar", "idle-collar-split", "idle-collar-screws"]
const IDLE = [...IDLE_STILL, ...IDLE_TURNING]
const SCREWS = [1, 2, 3, 4].flatMap((i) => [`idle-screw-${i}`, `idle-screw-${i}-socket`])
const TOOL = ["idle-tool"]

const IDLE_SECONDS = 11
function putTogether(side: Side): StepMotion {
  /** Along x, out from the side panel; held until the end. */
  const slide = (parts: string[], ...keys: [number, number][]): Track => ({
    parts: onSide(side, parts),
    keys: [...keys.map(([at, x]): MotionKey => ({ at, offset: inward(side, [x, 0, 0]) })), { at: IDLE_SECONDS, offset: [0, 0, 0] }],
  })
  return {
    seconds: IDLE_SECONDS,
    views: [{ at: 0, glide: 0, camera: inward(side, [1, 0.3, 0.8]), focus: onSide(side, SPROCKET), span: 0.15 }],
    tracks: [
      // The bolt in from the back of the mount, then the bearing into the sprocket beside it, the two onto
      // the bolt, and the collar after them.
      slide(BOLT, [0.4, -0.045], [2, 0]),
      slide(SPROCKET, [2.3, 0.08], [5, 0.08], [6.8, 0]),
      slide(BEARING, [2.3, 0.13], [2.8, 0.13], [4.3, 0.08], [5, 0.08], [6.8, 0]),
      slide(COLLAR, [7.2, 0.045], [8.6, 0]),
    ],
    reveals: [],
  }
}

const FASTEN_SECONDS = 13
function fasten(side: Side): StepMotion {
  return {
    seconds: FASTEN_SECONDS,
    views: [
      { at: 0, glide: 0, camera: inward(side, [1, 0.25, 0.6]), focus: onSide(side, SPROCKET), span: 0.3 },
      { at: 5.2, glide: 1.2, camera: inward(side, [1, 0.25, 0.6]), focus: onSide(side, ["idle-mount", ...TOOL]), span: 0.16 },
    ],
    tracks: [
      // The Tool against the panel, the sprocket down into the chain and pushed down, and the four screws.
      { parts: onSide(side, TOOL), keys: [{ at: 0.3, offset: inward(side, [0.06, 0, 0]) }, { at: 1.4, offset: [0, 0, 0] }, { at: 12, offset: [0, 0, 0] }] },
      {
        parts: onSide(side, IDLE),
        keys: [
          { at: 1.6, offset: [0, 0.3, 0] },
          { at: 3.8, offset: [0, 0.03, 0] },
          { at: 4.4, offset: [0, 0.03, 0] },
          { at: 5, offset: [0, 0, 0] },
          { at: FASTEN_SECONDS, offset: [0, 0, 0] },
        ],
      },
      ...[1, 2, 3, 4].map((i): Track => {
        const at = 6 + (i - 1) * 1.3
        return {
          parts: onSide(side, [`idle-screw-${i}`, `idle-screw-${i}-socket`]),
          keys: [
            { at, offset: inward(side, [0.03, 0, 0]), spin: 0 },
            { at: at + 1.1, offset: [0, 0, 0], spin: 8 },
            { at: FASTEN_SECONDS, offset: [0, 0, 0], spin: 8 },
          ],
        }
      }),
    ],
    reveals: [],
  }
}

const SENSOR_SECONDS = 11
const HOME_SENSOR = [1, 2, 3, 4, 5].map((i) => `home-sensor-body-${i}`)
const SENSOR_SCREWS = [1, 2].flatMap((i) => [`home-sensor-screw-${i}`, `home-sensor-screw-${i}-cross`])

const ARMS_SECONDS = 10
const ARMS_VIEW: Direction = [1, 0.2, 0.7]
/** One of the shelves' joints, close enough to see its screw; there are at least four shelves. */
const ARMS_FOCUS = ["section-3-hanger-screw", "section-3-shelf-arm-upper"]
/** The bushing onto each joint, then the screw a few turns in after it, on one side. */
const armScrews = (side: Side, start: number): Track[] => {
  const [bushing, ...screw] = HANGER_SCREW
  const all = (name: string) => onSide(side, HANGER_PARTS.filter((part) => part.endsWith(name)))
  return [
    {
      parts: all(bushing),
      keys: [{ at: start, offset: inward(side, [0.05, 0, 0]) }, { at: start + 1.1, offset: [0, 0, 0] }, { at: ARMS_SECONDS, offset: [0, 0, 0] }],
    },
    {
      parts: screw.flatMap(all),
      keys: [
        { at: start + 1.2, offset: inward(side, [0.06, 0, 0]), spin: 0 },
        { at: start + 2, offset: inward(side, [0.008, 0, 0]), spin: 0 },
        { at: start + 3, offset: [0, 0, 0], spin: 4 },
        { at: ARMS_SECONDS, offset: [0, 0, 0], spin: 4 },
      ],
    },
  ]
}

/**
 * The three steps of one side.
 * @param away what is not to be seen while it hangs in the cabinet @param hung what already hangs there, and where
 */
function sideSteps(side: Side, away: string[], everything: string[], hung: (shelves: number) => Bend[]): ManualStep[] {
  const loop = onSide(side, LOOP_PARTS)
  const chain = sideBends(side, chainOnSprockets)
  const idle = sideBends(side, idleOnSprocket)
  const first = side === "left"
  const motor = first ? "motor A" : "motor B"
  return [
    {
      title: `Hang the ${side} chain on the top sprocket`,
      adds: first ? undefined : loop,
      hides: away,
      bend: { ...PLACED, groups: (shelves) => [...hung(shelves), ...chain(shelves)] },
      motion: {
        seconds: 9,
        views: [
          { at: 0, glide: 0, camera: inward(side, [1, 0.35, 0.5]), focus: onSide(side, ["top-wheel"]), span: 0.3 },
          { at: 4, glide: 2, camera: inward(side, [1, 0.15, 0.4]), focus: loop },
        ],
        // In from the middle of the cabinet, over the sprocket, and down onto its teeth.
        tracks: [
          {
            parts: loop,
            keys: [
              { at: 0, offset: inward(side, [0.25, 0.05, 0]) },
              { at: 0.8, offset: inward(side, [0.25, 0.05, 0]) },
              { at: 2.6, offset: [0, 0.05, 0] },
              { at: 3.4, offset: [0, 0, 0] },
              { at: 9, offset: [0, 0, 0] },
            ],
          },
        ],
        reveals: [],
      },
      camera: inward(side, [1, 0.15, 0.4]),
      focus: onSide(side, ["top-wheel", "idle-mount"]),
      warning: "The power stays on. Do not click anything in the app while your hands are near the sprockets.",
      instructions: [
        ...(first ? ["Leave the power on."] : ["Now the right side, the same way as the left. The power stays on."]),
        `Take the chain for the ${side} side. Hold it with the shelf arms on the outside of the loop, and the screw heads and dark plates towards the side panel.`,
        `Lift the top of the loop up and over the ${side} top sprocket, from inside the cabinet. The sprocket goes in between the plates, and its teeth in between the bushings.`,
        "Let the chain hang down on both sides of the sprocket: one run at the front and one at the back. The arms point to the front on the front run, and to the back on the back run.",
        "Check that no link is twisted, and that every joint still bends freely.",
        "The bottom of the loop hangs free for now. The idle sprocket goes in there, after the next step.",
      ],
    },
    {
      title: `Put the ${side} idle sprocket together`,
      adds: onSide(side, IDLE),
      hides: everything.filter((name) => !onSide(side, IDLE).includes(name)),
      bend: { ...PLACED, groups: idle },
      motion: putTogether(side),
      camera: inward(side, [1, 0.3, 0.8]),
      focus: onSide(side, SPROCKET),
      parts: [
        { name: "Idle-Axle mountLower", quantity: 1, note: "3D printed" },
        { name: "Hexagon bolt, M12 x 25 mm", quantity: 1 },
        { name: "Idle sprocket", quantity: 1, note: "3D printed, 19 teeth" },
        { name: "Bearing 6001-2RS", quantity: 1, note: "12 x 28 x 8 mm" },
        { name: "Shaft collar, 12 mm", quantity: 1, note: "30 mm across and 10 mm wide, with its two screws" },
      ],
      instructions: [
        ...(first ? [] : ["The right idle sprocket is put together the same way as the left one."]),
        "Take the printed Idle-Axle mountLower. It has a hexagon pocket in its flat back, and a raised round middle on the other side.",
        "Push the M12 x 25 mm bolt through from the back, until its head is all the way into the pocket. The pocket holds the head, so the bolt cannot turn. The thread sticks out of the raised middle.",
        "Press the 6001-2RS bearing into the hole in the middle of the idle sprocket, straight and evenly, until it is flush on both sides. Press on its outer ring only.",
        "Slide the sprocket with its bearing onto the bolt, until the bearing rests against the raised middle of the mount.",
        "Slide the shaft collar onto the end of the bolt, up against the bearing, and tighten its two screws with an Allen key.",
      ],
    },
    {
      title: `Hang the ${side} idle sprocket in the chain and screw it on`,
      adds: onSide(side, SCREWS),
      hides: away,
      bend: { ...PLACED, groups: (shelves) => [...hung(shelves), ...chain(shelves), ...idle(shelves)] },
      motion: fasten(side),
      camera: inward(side, [1, 0.25, 0.6]),
      focus: onSide(side, ["idle-mount", ...TOOL]),
      parts: [{ name: "Torx wood screw with a flat underside, 4 x 25 mm", quantity: 4, note: "the same as for the motor mounts" }],
      warning: "The power is on. Keep your hands away from the chain and the sprockets when you use Servo Micro-Jog.",
      instructions: [
        "Turn the idle sprocket by hand. It must turn freely, but not wobble. If it is stiff, the shaft collar is too tight: loosen its screws, let it just touch the bearing and tighten them again.",
        `Lay a Tool flat against the inside of the ${side} side panel, at about the height where the bottom of the chain hangs, with its end flush with the front edge of the cabinet. It is the same Tool as when the holes for the motors were marked.`,
        "Slide the idle sprocket with its mount down into the bottom of the chain from above, between the front and the back run, with the mount against the side panel and the teeth into the chain.",
        "Push the front edge of the mount against the end of the Tool. That puts the sprocket straight below the top sprocket.",
        `Check that the four slots in the mount can be seen between the spokes of the sprocket, so that a screw and a screwdriver can reach them. If not, turn the sprocket one tooth further round in the chain, or move the chain with Servo Micro-Jog in the app, ${motor}, until they show.`,
        "Push the whole idle sprocket down hard, so that the chain is tight, and keep pushing while you screw it on.",
        "Drive a wood screw into the middle of each slot. In the middle, there is room to move the mount up or down later.",
        "Take the Tool away.",
      ],
    },
  ]
}

/** @param earlier what the steps before have put in the model @param cabinet the cabinet and the motor units, which stay */
export function hangChainSteps(earlier: string[], cabinet: string[]): ManualStep[] {
  const loops = [...LOOP_PARTS, ...onSide("right", LOOP_PARTS)]
  const away = earlier.filter((name) => !cabinet.includes(name) && !loops.includes(name))
  const left = [...IDLE, ...SCREWS, ...TOOL]
  const everything = [...earlier, ...loops, ...left, ...onSide("right", left)]
  const leftHung = (shelves: number) => [...chainOnSprockets(shelves), ...idleOnSprocket(shelves)]
  const bothHung = (shelves: number) => [...leftHung(shelves), ...sideBends("right", leftHung)(shelves)]
  const steps: ManualStep[] = [
    ...sideSteps("left", away, everything, () => []),
    ...sideSteps("right", away, everything, leftHung),
    {
      title: "Screw the shelf arms together loosely",
      adds: [...HANGER_PARTS, ...onSide("right", HANGER_PARTS)],
      hides: away,
      bend: { ...PLACED, groups: bothHung },
      motion: {
        seconds: ARMS_SECONDS,
        views: [
          { at: 0, glide: 0, camera: inward("left", ARMS_VIEW), focus: ARMS_FOCUS, span: 0.12 },
          { at: 4.2, glide: 1.2, camera: inward("right", ARMS_VIEW), focus: onSide("right", ARMS_FOCUS), span: 0.12 },
        ],
        tracks: [...armScrews("left", 0.5), ...armScrews("right", 5.6)],
        reveals: [],
      },
      camera: inward("left", ARMS_VIEW),
      focus: ARMS_FOCUS,
      parts: (shelves) => [
        { name: "Hex socket screw, M5 x 25 mm, DIN 912", quantity: shelves * 2, note: "one for each shelf on each chain" },
        { name: "Bushing in front of the 625 bearing", quantity: shelves * 2, note: "the ones the shelves are hung with later" },
      ],
      warning: "The power is on. Keep your hands away from the chains and the sprockets when you use Servo Micro-Jog.",
      instructions: (shelves) => [
        "Where the upper arm of one section meets the lower arm of the next, the ends of the two arms lie over each other. That is where a shelf hangs later.",
        "Put a bushing on an M5 x 25 mm hex socket screw: the bushing that goes in front of the 625 bearing when the shelves are hung. It can sit on the screw already now.",
        "Hold the two arm ends together with their holes in line. Push the screw through both from the inside of the cabinet, and screw it a few turns into the heat insert in the upper arm.",
        "Leave it loose. It only holds the arms together until the shelves are hung.",
        `Do this at every pair of arms on both chains: ${shelves} on each side.`,
      ],
    },
    {
      title: "Glue on the foil and mount the home sensor",
      adds: onSide("right", [FOIL, ...HOME_SENSOR, ...SENSOR_SCREWS]),
      hides: away,
      bend: { ...PLACED, groups: bothHung },
      motion: {
        seconds: SENSOR_SECONDS,
        views: [
          // The foil is on the edge of the plate that faces away from the sprocket.
          { at: 0, glide: 0, camera: inward("right", [0.4, 0.15, 1]), focus: onSide("right", [FOIL]), span: 0.08 },
          { at: 2.6, glide: 1.6, camera: inward("right", [1, 0.25, 0.55]), focus: onSide("right", ["home-sensor-body-1", "top-wheel"]), span: 0.14 },
        ],
        tracks: [
          // The foil onto the plate, the sensor down to just above the chain, and its two screws.
          { parts: onSide("right", [FOIL]), keys: [{ at: 0.5, offset: [0, 0, 0.03] }, { at: 1.6, offset: [0, 0, 0] }, { at: SENSOR_SECONDS, offset: [0, 0, 0] }] },
          {
            parts: onSide("right", HOME_SENSOR),
            keys: [
              { at: 4.4, offset: inward("right", [0.06, 0.06, 0]) },
              { at: 5.6, offset: [0, 0.06, 0] },
              { at: 6.6, offset: [0, 0, 0] },
              { at: SENSOR_SECONDS, offset: [0, 0, 0] },
            ],
          },
          ...[1, 2].map((i): Track => {
            const at = 7 + (i - 1) * 1.4
            return {
              parts: onSide("right", [`home-sensor-screw-${i}`, `home-sensor-screw-${i}-cross`]),
              keys: [
                { at, offset: inward("right", [0.03, 0, 0]), spin: 0 },
                { at: at + 1.1, offset: [0, 0, 0], spin: 7 },
                { at: SENSOR_SECONDS, offset: [0, 0, 0], spin: 7 },
              ],
            }
          }),
        ],
        reveals: [],
      },
      camera: inward("right", [1, 0.25, 0.55]),
      focus: onSide("right", ["home-sensor-body-1", "top-wheel"]),
      labels: [{ part: "right-home-sensor-body-1", text: "Home sensor", above: true }],
      parts: [
        { name: "Aluminium foil", quantity: 1, note: "a small strip" },
        { name: "Home sensor, inductive, NPN, normally open", quantity: 1, note: "Heschen SN04-N, already wired" },
        { name: "Wood screw, 3 x 25 mm, pan head", quantity: 2, note: "longer ones can come out through the 18 mm side panel" },
      ],
      info: "With the optional shelf sensor, every section of the chain needs a piece of foil, one for each shelf, as that is how it counts the shelves. With closed-loop steppers, as here, only this one piece for the home sensor is needed.",
      warning: "The power is on. Keep your hands away from the chain and the sprockets when you use Servo Micro-Jog.",
      instructions: [
        "The home sensor goes on the right side. It would work on either side, but this is how the carousel was built.",
        "Glue a strip of aluminium foil onto one link of the right chain: along the edge of the dark outer plate of a link with the plate for the shelf arms, the edge that faces away from the sprocket. That edge passes right under the sensor.",
        "Hold the home sensor flat against the inside of the right side panel, straight above the top of the right sprocket, with its cable upwards and its end pointing down at the chain. It is screwed straight onto the panel, without a mount.",
        "Put it close to the links that pass under it, closer than you think: a millimetre or two, as long as nothing touches it. The slots in the sensor let you move it up or down.",
        "Screw it on with two 3 x 25 mm wood screws through the slots. The sensor is 13.4 mm thick there, so a 25 mm screw goes 11.6 mm into the panel without coming out on the other side.",
      ],
    },
    {
      title: "Put both chains in the same phase",
      hides: away,
      // Only while the chains are lined up.
      shows: ["level-line"],
      bend: { ...PLACED, groups: bothHung },
      motion: {
        seconds: 6,
        views: [
          { at: 0, glide: 0, camera: [0, 0.15, 1], focus: ["level-line"], span: 0.4 },
          { at: 1.5, glide: 2, camera: [0, 0.1, 1], focus: ["level-line", "hanger-screw", "right-hanger-screw"], span: 0.4 },
        ],
        tracks: [{ parts: ["level-line"], keys: [{ at: 1, offset: [0, 0.03, 0] }, { at: 2.4, offset: [0, 0, 0] }, { at: 6, offset: [0, 0, 0] }] }],
        reveals: [],
      },
      camera: [0, 0.1, 1],
      focus: ["level-line"],
      warning: "The motors get full power when you click an arrow. Keep your hands away from the chains and the sprockets.",
      instructions: [
        "The two chains must be in the same phase: every pair of arms on the left at the same height as the matching pair on the right, so that the shelves hang level.",
        "Use the arms as the reference. Look at the screws where a shelf will hang, on the left and on the right: they must be level with each other.",
        "If they are not, line them up: in Servo Micro-Jog, select only the motor of the side that is behind, MOTOR A for the left or MOTOR B for the right, and click the arrows until the arms are level.",
        "Check a few pairs of arms along the chains, not only one.",
        "Click Deselect when they are level.",
      ],
    },
    {
      title: "Check that the home sensor sees the foil",
      // Lit only in this step and while the carousel is calibrated.
      shows: ["right-home-sensor-light"],
      hides: away,
      // Both chains jogged on together, two links, until the foil is under the sensor.
      bend: {
        ...PLACED,
        from: JOG.from,
        to: JOG.to,
        groups: jogged(0),
        before: jogged(-JOG.links),
      },
      motion: (shelves) => ({
        seconds: 7,
        views: [
          { at: 0, glide: 0, camera: [-0.4, 0.15, 1], focus: ["right-home-sensor-body-1"], span: 0.05 },
        ],
        tracks: topSprocketsJogged(shelves),
        reveals: [{ part: "right-home-sensor-light", from: 4.3 }],
      }),
      camera: [-0.4, 0.15, 1],
      focus: ["right-home-sensor-body-1"],
      labels: [{ part: "right-home-sensor-body-1", text: "Light comes on at the foil", above: true }],
      warning: "The motors get full power when you click an arrow. Keep your hands away from the chains, the sprockets and the sensor.",
      instructions: [
        "In Servo Micro-Jog, click BOTH (A + B), so that the two chains stay in phase.",
        "Click the arrows until the foil is right under the home sensor.",
        "The light on the sensor comes on when it senses the foil.",
        "If it does not come on, loosen the two screws, move the sensor a little closer to the chain and tighten them again. Closer than you think, as long as nothing touches it. Then try again.",
        "Jog the foil past the sensor a few times. The light must come on every time the foil is under it, and go out when it has passed.",
        "Click Deselect when it works.",
      ],
    },
    {
      title: "Screw on the chain guides",
      adds: (["left", "right"] as Side[]).flatMap((side) => onSide(side, GUIDES.flatMap((g) => [g, ...GUIDE_SCREWS(g)]))),
      hides: away,
      bend: { ...PLACED, groups: bothHung },
      motion: {
        seconds: 2 * GUIDE_SECONDS,
        views: (["left", "right"] as Side[]).map((side, k) => ({
          at: k * GUIDE_SECONDS,
          glide: k ? 1.2 : 0,
          camera: inward(side, [1, 0.15, 0.35]),
          focus: onSide(side, GUIDES),
          span: 0.9,
        })),
        tracks: (["left", "right"] as Side[]).flatMap((side, k) =>
          GUIDES.flatMap((guide, i): Track[] => {
            // Each guide in against the panel, then its screws.
            const placed = k * GUIDE_SECONDS + 0.5 + i * 0.5
            const screwed = k * GUIDE_SECONDS + 4 + i * 0.7
            const end = 2 * GUIDE_SECONDS
            return [
              { parts: onSide(side, [guide]), keys: [{ at: placed, offset: inward(side, [0.05, 0, 0]) }, { at: placed + 0.6, offset: [0, 0, 0] }, { at: end, offset: [0, 0, 0] }] },
              {
                parts: onSide(side, GUIDE_SCREWS(guide)),
                keys: [{ at: screwed, offset: inward(side, [0.03, 0, 0]), spin: 0 }, { at: screwed + 0.6, offset: [0, 0, 0], spin: 4 }, { at: end, offset: [0, 0, 0], spin: 4 }],
              },
            ]
          }),
        ),
        reveals: [],
      },
      camera: [1, 0.15, 0.35],
      focus: GUIDES,
      parts: [
        { name: "Chain guide, 3D printed", quantity: 12, note: "an upper, a middle and a lower one for each run of the chain; 16 in the 236 cm cabinet, with two middle ones" },
        { name: "Double-sided tape", quantity: 1, note: "small pieces" },
        { name: "Torx wood screw with a flat underside, 4 x 20 mm", quantity: 68, note: "one in every hole: 17 for each run of the chain; 88 in the 236 cm cabinet" },
      ],
      instructions: [
        "The guides go on the side panels, inside each run of the chain: three on top of each other behind the front run, and three in front of the back run. In the 236 cm cabinet there are four: two middle guides between the lower and the upper one. The curved ends point in towards the sprockets, and the rib faces the chain.",
        "Put a few small pieces of double-sided tape on the back of each guide.",
        "Press each guide against the panel, pushed a little against the chain: the chain must slide on the rib, pressed slightly against it.",
        "Line the pieces up so that the rib runs straight from one guide to the next, with no edge where the chain could catch.",
        "Screw them on with a 4 x 20 mm wood screw with a flat underside in every hole. Not the 25 mm screws of the motor mounts: the guide is only 6 mm thick at the holes, so a 25 mm screw would go 19 mm into the 18 mm panel and come out on the outside. A 20 mm one goes 14 mm in.",
        "Do the same on the right side panel, mirrored.",
      ],
    },
    {
      title: "Calibrate the carousel",
      hides: away,
      shows: ["right-home-sensor-light"],
      // Round from where the chains hang until the foil is under the sensor, then a whole turn more.
      bend: {
        ...PLACED,
        from: CALIBRATION.from,
        to: CALIBRATION.to,
        groups: (shelves) => chainsAt(calibration(shelves).total)(shelves),
        frames: (shelves) => Array.from({ length: calibration(shelves).total + 1 }, (_, f) => chainsAt(f)(shelves)),
      },
      motion: (shelves) => {
        const { home, total, timeAt, seconds } = calibration(shelves)
        return {
          seconds,
          // From inside, at the right chain with the home sensor.
          views: [{ at: 0, glide: 0, camera: [-1, 0.15, 0.5], focus: ["right-top-wheel", "right-idle-sprocket"], span: 0.75 }],
          tracks: topSprocketsCalibrating(shelves),
          // The sensor's light: on while the foil passes it, the first time and at the end.
          reveals: [
            { part: "right-home-sensor-light", from: timeAt(home - 0.4), to: timeAt(home + 0.4) },
            { part: "right-home-sensor-light", from: timeAt(total - 0.4) },
          ],
        }
      },
      camera: [-1, 0.15, 0.5],
      focus: ["right-top-wheel", "right-idle-sprocket"],
      labels: [{ part: "right-home-sensor-body-1", text: "Home sensor", above: true }],
      info: "Skip this step if the carousel has the shelf sensor instead: it counts the shelves and needs no calibration.",
      warning: "The carousel turns on its own now, perhaps twice round. Keep your hands and everything else away from it, and be ready to stop it.",
      instructions: [
        "In the app, go to Settings, Storage units, and click Calibrate.",
        "The carousel turns until the home sensor sees the foil: that is its home.",
        "Then it goes a whole turn more and counts the motor's pulses for one turn.",
        "So it is normal that it goes round almost twice before it stops.",
        "Wait until it has stopped and the app says the calibration is done.",
      ],
    },
    {
      title: "Press the bearings into the shelf ends",
      // Everything else is hidden below, once all the steps are there: see ON_THE_TABLE.
      hides: [],
      // See-through, so that the washer and the bearing are seen down in the seat.
      glass: ["shelf-end-frame"],
      // Only on the table in this step; the screw and the nut come and go with the motion.
      shows: SHELF_END,
      bend: { ...PLACED, groups: (shelves) => chainsAt(calibration(shelves).total)(shelves) },
      motion: {
        seconds: PRESS_SECONDS,
        views: [
          // From above and from below, so that the cabinet is not behind it.
          { at: 0, glide: 0, camera: [0.2, 1, 0.5], focus: ["shelf-end-frame"], span: 0.3 },
          // Straight down into the seat while the washer goes in.
          { at: 0.3, glide: 1.2, camera: [0.08, 1, 0.25], focus: ["shelf-end-bearing"], span: 0.05 },
          { at: 2, glide: 1, camera: [0.3, 1, 0.6], focus: ["shelf-end-bearing"], span: 0.06 },
          { at: 5.3, glide: 1.2, camera: [0.3, -1, 0.5], focus: ["shelf-end-bearing", "shelf-end-nut"], span: 0.07 },
          { at: 7.3, glide: 1.2, camera: [0.4, 1, 0.9], focus: ["shelf-end-bearing", "shelf-end-nut"], span: 0.07 },
        ],
        tracks: [
          { parts: ["shelf-end-washer"], keys: [{ at: 0.6, offset: [0, 0.04, 0] }, { at: 1.7, offset: [0, 0, 0] }, { at: PRESS_SECONDS, offset: [0, 0, 0] }] },
          // The bearing onto the seat, where it stops: it is a press fit. Then pressed down by the screw.
          {
            parts: ["shelf-end-bearing", "shelf-end-bearing-seal"],
            keys: [
              { at: 2.2, offset: [0, 0.05, 0] },
              { at: 3.3, offset: [0, UNPRESSED, 0] },
              { at: 7.6, offset: [0, UNPRESSED, 0] },
              { at: 10.4, offset: [0, 0, 0] },
              { at: PRESS_SECONDS, offset: [0, 0, 0] },
            ],
          },
          // The screw down through it, tightened, and out again.
          {
            parts: PRESS_TOOL,
            spinAxis: "y",
            keys: [
              { at: 3.8, offset: [0, 0.07, 0], spin: 0 },
              { at: 5, offset: [0, UNPRESSED, 0], spin: 0 },
              { at: 7.6, offset: [0, UNPRESSED, 0], spin: 0 },
              { at: 10.4, offset: [0, 0, 0], spin: -6 },
              { at: 12.2, offset: [0, 0, 0], spin: -6 },
              { at: 13.4, offset: [0, 0.07, 0], spin: -6 },
            ],
          },
          // The nut on from below, and off again.
          {
            parts: ["shelf-end-nut"],
            spinAxis: "y",
            keys: [
              { at: 5.6, offset: [0, -0.035, 0], spin: 0 },
              { at: 7, offset: [0, UNPRESSED - 0.0073, 0], spin: 3 },
              { at: 7.6, offset: [0, UNPRESSED - 0.0073, 0], spin: 3 },
              { at: 11, offset: [0, 0, 0], spin: 3 },
              { at: 11.4, offset: [0, 0, 0], spin: 3 },
              { at: 12.2, offset: [0, -0.035, 0], spin: 0 },
            ],
          },
        ],
        reveals: [],
      },
      camera: [0.3, 1, 0.6],
      focus: ["shelf-end-bearing"],
      parts: (shelves) => [
        { name: "Shelf end, 3D printed", quantity: shelves * 2, note: "two for each shelf" },
        { name: "Bearing-Washer, 3D printed", quantity: shelves * 2, note: "the thin ring" },
        { name: "Bearing 625-2RS", quantity: shelves * 2, note: "16 x 5 x 5 mm" },
        { name: "Hex socket screw, M5 x 25 mm, and an M5 nut", quantity: 1, note: "only to press the bearings in: one of the screws for the shelf arms does" },
      ],
      instructions: (shelves) => [
        "Lay the shelf end on the table with the bearing seat up: the 16 mm hole in the tab on its straight side.",
        "Put the thin Bearing-Washer in, at the bottom of the seat.",
        "Put a 625 bearing on top of it. It is a press fit, so it does not go in by hand.",
        "Push an M5 x 25 hex socket screw down through the bearing and the hole, and screw an M5 nut onto it from below.",
        "Tighten the screw with the 4 mm hex key, holding the nut with the spanner. Its head presses the bearing down into the seat. Stop when the bearing sits on the washer.",
        "Take the nut and the screw off again, and check that the bearing turns freely.",
        `Do the same with all the other shelf ends: ${shelves * 2} of them, two for each shelf.`,
      ],
    },
    {
      title: "Cut the shelf tubes and push them into the left shelf end",
      hides: [],
      shows: [...SHELF_LEFT, ...TUBES.flatMap((tube) => [`shelf-tube-${tube}`, `shelf-tube-screw-${tube}`])],
      bend: { ...PLACED, groups: (shelves) => chainsAt(calibration(shelves).total)(shelves) },
      motion: {
        seconds: TUBE_SECONDS,
        views: [
          { at: 0, glide: 0, camera: [0.5, 0.5, 1], focus: ["shelf-left-frame", "shelf-tube-a", "shelf-tube-c"], span: 0.75 },
          { at: 6.4, glide: 1.2, camera: [0.6, 0.9, 1], focus: ["shelf-left-frame"], span: 0.3 },
          // Close to each cup while its screw goes in, from the side the screw comes from.
          ...TUBES.map((tube, i) => {
            const [x, z] = SCREW_OUT[tube]
            return { at: 7.8 + i * 2, glide: 0.8, camera: [x + 0.3, 0.6, z + 0.3] as [number, number, number], focus: [`shelf-tube-screw-${tube}`], span: 0.07 }
          }),
          { at: 13.6, glide: 1, camera: [0.6, 0.9, 1], focus: ["shelf-left-frame"], span: 0.3 },
        ],
        tracks: [
          // Down through the cups, one after the other, until they stand on the table.
          ...TUBES.map((tube, i) => ({
            parts: [`shelf-tube-${tube}`],
            keys: [
              { at: 0.6 + i * 2, offset: [0, 0.16, 0] as [number, number, number] },
              { at: 2.4 + i * 2, offset: [0, 0, 0] as [number, number, number] },
              { at: TUBE_SECONDS, offset: [0, 0, 0] as [number, number, number] },
            ],
          })),
          // Then a small screw into each cup, from outside.
          ...TUBES.map((tube, i) => {
            const [x, z] = SCREW_OUT[tube]
            const out: [number, number, number] = [x * 0.03, 0, z * 0.03]
            return {
              parts: [`shelf-tube-screw-${tube}`],
              keys: [
                { at: 8.4 + i * 2, offset: out },
                { at: 9.8 + i * 2, offset: [0, 0, 0] as [number, number, number] },
                { at: TUBE_SECONDS, offset: [0, 0, 0] as [number, number, number] },
              ],
            }
          }),
        ],
        reveals: [],
      },
      camera: [0.6, 0.9, 1],
      focus: ["shelf-left-frame"],
      parts: (shelves, size) => [
        { name: "Shelf tube", quantity: shelves * 3, note: `20 mm thick, cut to ${size.tubeLength} mm` },
        { name: "Shelf end with its bearing, left", quantity: shelves, note: "Shelf frame outerL" },
        { name: "Wood screw, 3 x 10 mm, pan head", quantity: shelves * 3, note: "one in each tube's cup" },
      ],
      instructions: (shelves, size) => [
        `Cut ${shelves * 3} shelf tubes, three for each shelf, to ${size.tubeLength} mm.`,
        "File the cut ends smooth, so that they go into the cups.",
        "Start with the left shelf ends. Lay one on a flat table, its flat side down and the three tube cups up.",
        "Push the three tubes down into the cups until they stand on the table. The table makes them all end at the same height.",
        "Screw a small 3 x 10 mm wood screw into the hole in each cup, so that it goes into the tube. It only has to hold the tube in place: do not tighten it hard.",
        "Then go on to the next step with this shelf.",
      ],
    },
    {
      title: "Push the right shelf end onto the tubes, lined up against a wall",
      hides: [],
      shows: [...SHELF_RIGHT, ...SHELF_TOP, ...TUBES.map((tube) => `shelf-right-screw-${tube}`), "shelf-wall"],
      bend: { ...PLACED, groups: (shelves) => chainsAt(calibration(shelves).total)(shelves) },
      motion: {
        seconds: RIGHT_SECONDS,
        views: [
          { at: 0, glide: 0, camera: [-0.7, 0.5, 1], focus: ["shelf-right-frame", "shelf-top-frame"], span: 0.9 },
          // Along the wall, to see both shelf ends against it.
          { at: 3.6, glide: 1, camera: [-0.5, 0.25, 1], focus: ["shelf-right-frame", "shelf-top-frame"], span: 0.8 },
          ...TUBES.map((tube, i) => {
            const [x, z] = RIGHT_SCREW_OUT[tube]
            return { at: 7.8 + i * 2, glide: 0.8, camera: [x - 0.3, 0.6, z + 0.3] as [number, number, number], focus: [`shelf-right-screw-${tube}`], span: 0.07 }
          }),
          { at: 14, glide: 1, camera: [-0.7, 0.5, 1], focus: ["shelf-right-frame", "shelf-top-frame"], span: 0.9 },
        ],
        tracks: [
          // The left shelf end with its tubes down onto the right one, a little off the wall.
          {
            parts: SHELF_TOP,
            keys: [
              { at: 0, offset: [OFF_THE_WALL, 0.14, 0] },
              { at: 0.6, offset: [OFF_THE_WALL, 0.14, 0] },
              { at: 3, offset: [OFF_THE_WALL, 0, 0] },
              { at: 4.4, offset: [OFF_THE_WALL, 0, 0] },
              { at: 6.2, offset: [0, 0, 0] },
              { at: RIGHT_SECONDS, offset: [0, 0, 0] },
            ],
          },
          // Then the whole shelf against the wall.
          {
            parts: SHELF_RIGHT,
            keys: [
              // From the start: a moving part is not there before its first key.
              { at: 0, offset: [OFF_THE_WALL, 0, 0] },
              { at: 4.4, offset: [OFF_THE_WALL, 0, 0] },
              { at: 6.2, offset: [0, 0, 0] },
              { at: RIGHT_SECONDS, offset: [0, 0, 0] },
            ],
          },
          // And only then the screws.
          ...TUBES.map((tube, i) => {
            const [x, z] = RIGHT_SCREW_OUT[tube]
            return {
              parts: [`shelf-right-screw-${tube}`],
              keys: [
                { at: 0, offset: [OFF_THE_WALL + x * 0.03, 0, z * 0.03] as [number, number, number] },
                { at: 4.4, offset: [OFF_THE_WALL + x * 0.03, 0, z * 0.03] as [number, number, number] },
                { at: 6.2, offset: [x * 0.03, 0, z * 0.03] as [number, number, number] },
                { at: 8.4 + i * 2, offset: [x * 0.03, 0, z * 0.03] as [number, number, number] },
                { at: 9.8 + i * 2, offset: [0, 0, 0] as [number, number, number] },
                { at: RIGHT_SECONDS, offset: [0, 0, 0] as [number, number, number] },
              ],
            }
          }),
        ],
        reveals: [],
      },
      camera: [-0.7, 0.5, 1],
      focus: ["shelf-right-frame", "shelf-top-frame"],
      warning: "Line the two shelf ends up against a wall before the screws go in. A twisted shelf does not hang straight.",
      parts: (shelves) => [
        { name: "Shelf end with its bearing, right", quantity: shelves, note: "Shelf frame outerR" },
        { name: "Wood screw, 3 x 10 mm, pan head", quantity: shelves * 3, note: "one in each tube's cup" },
      ],
      instructions: (shelves) => [
        "Lay a right shelf end on a flat table, its flat side down and the three tube cups up.",
        "Turn a left shelf end with its tubes upside down, and push the tubes' other ends down into the right shelf end's cups until they stand on the table.",
        "Now make sure the two shelf ends are straight across from each other, so that the shelf is not twisted: push the straight sides of both shelf ends against a wall, or anything else straight and upright, so that they line up as well as they can.",
        "Only then, with both still against the wall, screw a 3 x 10 mm wood screw into the hole in each of the right shelf end's cups. Not hard: it only holds the tube.",
        `Repeat this step and the one before it until all ${shelves} shelves are done.`,
      ],
    },
    {
      title: "Hang the shelves on the arms",
      adds: [...HUNG_SHELF, ...HUNG_BOLTS],
      shows: THREADLOCKER,
      // The loose screw is gone once the shelf hangs by its own, and the threadlocker is put away; the motion
      // shows them while they are there.
      hides: [...away, ...LOOSE_SCREW, ...onSide("right", LOOSE_SCREW), ...THREADLOCKER],
      bend: {
        ...PLACED,
        groups: (shelves) => {
          const forward = jointAtFront(shelves)
          return [...chainsAt(forward)(shelves), shelfOnJoint([...HUNG_SHELF, ...HUNG_BOLTS, ...THREADLOCKER], shelves, forward)]
        },
      },
      motion: {
        seconds: HANG_SECONDS,
        views: [
          // The left screw out and the left upper arm up; then the same on the right.
          { at: 0, glide: 0, camera: inward("left", ARMS_VIEW), focus: ["hanger-screw"], span: 0.09 },
          { at: 4.4, glide: 1, camera: inward("right", ARMS_VIEW), focus: ["right-hanger-screw"], span: 0.09 },
          // Out, to the shelf held in front of the cabinet.
          { at: 9, glide: 1.2, camera: [0.6, 0.3, 1], focus: ["hung-shelf-left-frame", "hung-shelf-right-frame"], span: 0.6, shift: IN_FRONT },
          // Each screw through its shelf end from the inside, then round to see the bushing go onto its end.
          { at: 10.4, glide: 1, camera: [1, 0.3, 0.5], focus: ["hung-shelf-left-bearing"], span: 0.1, shift: IN_FRONT },
          { at: 12.4, glide: 1, camera: [-0.8, 0.3, 0.6], focus: ["hung-shelf-left-bearing"], span: 0.1, shift: IN_FRONT },
          { at: 14.6, glide: 1.2, camera: [-1, 0.3, 0.5], focus: ["hung-shelf-right-bearing"], span: 0.1, shift: IN_FRONT },
          { at: 16.6, glide: 1, camera: [0.8, 0.3, 0.6], focus: ["hung-shelf-right-bearing"], span: 0.1, shift: IN_FRONT },
          // Out again while the shelf is hung.
          { at: 19.2, glide: 1, camera: [0.6, 0.3, 1], focus: ["hung-shelf-left-frame", "hung-shelf-right-frame"], span: 0.6, shift: [0, 0, SHELF_FRONT / 2] },
          // Left: the screw through the lower arm, from above to see the drop land on it, and screwed in.
          { at: 22, glide: 1, camera: [0.7, -0.35, 0.7], focus: ["hung-bolt"], span: 0.08 },
          { at: 23.8, glide: 0.8, camera: [0.35, 0.8, 0.6], focus: ["hung-bolt", "threadlocker-drop"], span: 0.06 },
          { at: 26.6, glide: 0.8, camera: [0.7, -0.35, 0.7], focus: ["hung-bolt"], span: 0.08 },
          // Right: the same.
          { at: 30.2, glide: 1.2, camera: [-0.7, -0.35, 0.7], focus: ["right-hung-bolt"], span: 0.08 },
          { at: 31.8, glide: 0.8, camera: [-0.35, 0.8, 0.6], focus: ["right-hung-bolt", "right-threadlocker-drop"], span: 0.06 },
          { at: 34.6, glide: 0.8, camera: [-0.7, -0.35, 0.7], focus: ["right-hung-bolt"], span: 0.08 },
          { at: 39, glide: 1.2, camera: [0.3, 0.3, 1], focus: ["hung-shelf-left-frame", "hung-shelf-right-frame"], span: 0.8 },
        ],
        tracks: [
          // Each loose screw out with its bushing, taken away, and the upper arm bent up.
          { parts: LOOSE_SCREW, spinAxis: "x", keys: [{ at: 0, offset: [0, 0, 0], spin: 0 }, { at: 0.6, offset: [0, 0, 0], spin: 0 }, { at: 2, offset: [OUT, 0, 0], spin: -6 }] },
          ...liftUpperArm("left", 2.6, 26.4),
          { parts: onSide("right", LOOSE_SCREW), spinAxis: "x", keys: [{ at: 0, offset: [0, 0, 0], spin: 0 }, { at: 4.8, offset: [0, 0, 0], spin: 0 }, { at: 6.2, offset: [-OUT, 0, 0], spin: 6 }] },
          ...liftUpperArm("right", 6.8, 34.4),
          // The shelf, held in front of the cabinet, then hung.
          { parts: HUNG_SHELF, keys: [{ at: 8, offset: [0, 0, SHELF_FRONT] }, { at: 19.2, offset: [0, 0, SHELF_FRONT] }, { at: 21, offset: [0, 0, 0] }, { at: HANG_SECONDS, offset: [0, 0, 0] }] },
          // Both screws through their shelf ends from the inside and the bushings onto their ends, the shelf still
          // in front; once it hangs, each through its lower arm, a drop of threadlocker, the arm down, screwed in.
          ...(["left", "right"] as const).map((side) => {
            const k = side === "left" ? 1 : -1
            const [push, down] = side === "left" ? [10, 22.4] : [14.8, 30.6]
            const screwIn = side === "left" ? 27.6 : 35.8
            return {
              parts: onSide(side, ["hung-bolt", "hung-bolt-socket"]),
              spinAxis: "x" as const,
              keys: [
                { at: push, offset: [k * 0.05, 0, SHELF_FRONT] as Direction, spin: 0 },
                { at: push + 1.2, offset: [k * BOLT_OUT, 0, SHELF_FRONT] as Direction, spin: 0 },
                { at: 19.2, offset: [k * BOLT_OUT, 0, SHELF_FRONT] as Direction, spin: 0 },
                { at: 21, offset: [k * BOLT_OUT, 0, 0] as Direction, spin: 0 },
                { at: down, offset: [k * BOLT_OUT, 0, 0] as Direction, spin: 0 },
                { at: down + 0.8, offset: [k * THROUGH_LOWER, 0, 0] as Direction, spin: 0 },
                { at: screwIn, offset: [k * THROUGH_LOWER, 0, 0] as Direction, spin: 0 },
                { at: screwIn + 1.8, offset: [0, 0, 0] as Direction, spin: k * 5 },
              ],
            }
          }),
          ...(["left", "right"] as const).map((side) => {
            const k = side === "left" ? 1 : -1
            const on = side === "left" ? 12.6 : 16.8
            return {
              parts: onSide(side, ["hung-bushing"]),
              keys: [
                { at: on, offset: [-k * 0.04, 0, SHELF_FRONT] as Direction },
                { at: on + 1.2, offset: [0, 0, SHELF_FRONT] as Direction },
                { at: 19.2, offset: [0, 0, SHELF_FRONT] as Direction },
                { at: 21, offset: [0, 0, 0] as Direction },
              ],
            }
          }),
          ...threadlocker("left", 24),
          ...threadlocker("right", 32.2),
        ],
        reveals: [
          ...LOOSE_SCREW.map((part) => ({ part, from: 0, to: 2.1 })),
          ...onSide("right", LOOSE_SCREW).map((part) => ({ part, from: 0, to: 6.3 })),
          ...HUNG_SHELF.map((part) => ({ part, from: 8 })),
          ...["hung-bolt", "hung-bolt-socket"].map((part) => ({ part, from: 10 })),
          { part: "hung-bushing", from: 12.6 },
          ...["right-hung-bolt", "right-hung-bolt-socket"].map((part) => ({ part, from: 14.8 })),
          { part: "right-hung-bushing", from: 16.8 },
          ...threadlockerShown("left", 24),
          ...threadlockerShown("right", 32.2),
        ],
      },
      camera: [0.3, 0.3, 1],
      focus: ["hung-shelf-left-frame", "hung-shelf-right-frame"],
      parts: (shelves) => [
        { name: "Shelf, put together", quantity: shelves },
        { name: "Threadlocker, medium strength", quantity: 1, note: "a drop on each screw" },
      ],
      instructions: [
        "Hang one shelf at a time, at the pair of arms at the front of the cabinet.",
        "On the left chain, screw out the M5 screw that holds the two arms together loosely. Keep it with the small bushing that sits on it: the same screw hangs the shelf. Then bend the upper arm up, out of the way.",
        "Do the same on the right chain: screw out its screw, keep it with its bushing, and bend the upper arm up.",
        "Take a shelf. Push the left screw through the left shelf end's bearing from the inside of the shelf, so that its end sticks out on the outside, and thread its bushing onto that end.",
        "Do the same with the right screw and its bushing in the right shelf end.",
        "Hang the shelf in, and push the left screw through the hole in the left lower arm.",
        "Put a drop of threadlocker on the screw's thread. Bend the left upper arm down into place, and screw the screw into it.",
        "Repeat on the right side: the screw through the lower arm, a drop of threadlocker, the upper arm down, and the screw in.",
        "Check that the shelf swings freely, without resistance. If it does not, or it moves stiffly, loosen the screws a little at a time until it swings freely.",
      ],
    },
    {
      title: "Move the carousel one shelf up, and hang the next shelf",
      hides: away,
      // One shelf on: ten links, the shelf that was just hung going up with its joint.
      bend: {
        ...PLACED,
        from: MOVE.from,
        to: MOVE.to,
        groups: (shelves) => movedOn(shelves, 10),
        before: (shelves) => movedOn(shelves, 0),
        frames: (shelves) => Array.from({ length: 11 }, (_, link) => movedOn(shelves, link)),
      },
      motion: (shelves) => ({
        seconds: MOVE.to + 1.5,
        views: [{ at: 0, glide: 0, camera: [0.35, 0.25, 1], focus: ["hung-shelf-left-frame", "hung-shelf-right-frame"], span: 0.9, shift: [0, -0.17, 0] }],
        tracks: topSpocketsMoving(shelves),
        reveals: [],
      }),
      camera: [0.35, 0.25, 1],
      focus: ["hung-shelf-left-frame", "hung-shelf-right-frame"],
      warning: "The carousel moves. Keep your hands away from the chains and the sprockets while it does.",
      pictures: [
        { after: 1, src: "/manual/app/10-move-up.webp", alt: "Home, Manual control: Move Up", width: 476, height: 470 },
        { after: 1, src: "/manual/app/11-shelf-up-arrow.webp", alt: "The up arrow above the shelf in the carousel's window", width: 488, height: 386 },
      ],
      instructions: (shelves) => [
        "In the web app, on Home, press Move Up under Manual control once: the carousel moves one shelf up, and the next pair of arms comes to the front. The up arrow above the carousel does the same.",
        "Hang the next shelf on those arms, as in the step before.",
        `Repeat until all ${shelves} shelves hang on the arms.`,
      ],
    },
    {
      title: "Put a spool on each shelf",
      hides: away,
      adds: [...ALL_SHELVES, ...ALL_SPOOLS],
      // Where the chains stand when the last shelf is hung.
      bend: { ...PLACED, groups: (shelves) => allShelvesAt(shelves, homing(shelves).start) },
      motion: (shelves) => ({
        seconds: 1 + shelves * SPOOL_EVERY + 1.5,
        views: [{ at: 0, glide: 0, camera: [0.35, 0.2, 1], focus: ["top-wheel", "right-top-wheel", "idle-sprocket", "right-idle-sprocket"], span: 1.1 }],
        // One spool after the other, in from the front onto its shelf.
        tracks: Array.from({ length: shelves }, (_, i) => {
          const at = 1 + i * SPOOL_EVERY
          return { parts: [spoolOf(i + 1)], keys: [{ at, offset: [0, 0, 0.4] as Direction }, { at: at + 0.9, offset: [0, 0, 0] as Direction }] }
        }),
        reveals: Array.from({ length: shelves }, (_, i) => ({ part: spoolOf(i + 1), from: 1 + i * SPOOL_EVERY })),
      }),
      camera: [0.35, 0.2, 1],
      focus: ["top-wheel", "right-top-wheel", "idle-sprocket", "right-idle-sprocket"],
      info: "Tip: mark each shelf with the number the web app gives it, for example with a sticker on the shelf end. Then it is easy to see later that the right shelf comes to the front.",
      warning:
        "Put at least one spool on every shelf before the carousel runs a long way. An empty shelf swings out and catches in the turn at the top or the bottom.",
      pictures: [
        { after: 1, src: "/manual/app/14-tap-middle-slot.webp", alt: "Home: the shelf at the front, Shelf 1, and slot 5 in the middle of it", width: 500, height: 730 },
        { after: 2, src: "/manual/app/15-fill-this-slot.webp", alt: "Fill this slot: Shelf 1, Slot 5", width: 500, height: 340 },
        { after: 2, src: "/manual/app/16-spool-details.webp", alt: "Material, brand, color, spool weight and nozzle temperature", width: 500, height: 630 },
        { after: 2, src: "/manual/app/17-density-place-here.webp", alt: "Density, and Place here", width: 500, height: 220 },
        { after: 3, src: "/manual/app/18-spool-in-slot.webp", alt: "The new spool in slot 5 of Shelf 1", width: 500, height: 390 },
        { after: 6, src: "/manual/app/19-plus-button.webp", alt: "Home: the + button that adds a new spool", width: 500, height: 350 },
        { after: 6, src: "/manual/app/20-quantity-find-best-slot.webp", alt: "Quantity, and Find best slot", width: 500, height: 330 },
      ],
      instructions: (shelves) => [
        "In the web app, on Home, Current position shows which shelf is at the front. Tap a slot in the middle of that shelf, for example slot 5.",
        "Make the spool in the app: the material, for example PLA, then the brand, the color, the spool's weight, the print temperature and the density. Press Place here.",
        "Put the real spool in the middle of that shelf.",
        "Press Move Up once, and do the same with the next shelf.",
        `Go on until all ${shelves} shelves have a spool.`,
        "Later, to put in more spools: press + on Home, fill in the spool the same way and how many of them, and press Find best slot. The app then picks the slot that keeps the carousel balanced.",
      ],
    },
    {
      title: "Home the carousel with all the shelves in",
      hides: away,
      shows: ["right-home-sensor-light"],
      // Round from where the last shelf was hung until the foil is under the home sensor.
      bend: {
        ...PLACED,
        ...HOME_RUN,
        groups: (shelves) => allShelvesAt(shelves, foilUnderSensor(shelves)),
        before: (shelves) => allShelvesAt(shelves, homing(shelves).start),
        frames: (shelves) => {
          const { start, travel } = homing(shelves)
          return Array.from({ length: travel + 1 }, (_, link) => allShelvesAt(shelves, (start + link) % (shelves * 10)))
        },
      },
      motion: (shelves) => {
        const { to } = homing(shelves)
        return {
          seconds: to + 3,
          views: [
            { at: 0, glide: 0, camera: [0.35, 0.2, 1], focus: ["top-wheel", "right-top-wheel", "idle-sprocket", "right-idle-sprocket"], span: 1.1 },
            // The foil comes under the sensor, and its light comes on.
            { at: to - 1.5, glide: 1.5, camera: [-1, 0.35, 0.6], focus: ["right-home-sensor-body-1"], span: 0.18 },
          ],
          tracks: topSprocketsHoming(shelves),
          reveals: [{ part: "right-home-sensor-light", from: to }],
        }
      },
      camera: [-1, 0.35, 0.6],
      focus: ["right-home-sensor-body-1"],
      labels: [{ part: "right-home-sensor-body-1", text: "Home sensor", above: true }],
      warning:
        "This is the first time the carousel runs a long way with all the shelves in. Keep a finger over EMERGENCY STOP the whole time, and press it at once if anything catches, scrapes or sounds wrong.",
      pictures: [
        { after: 1, src: "/manual/app/12-emergency-stop.webp", alt: "Home, Manual control: EMERGENCY STOP", width: 476, height: 470 },
        { after: 2, src: "/manual/app/13-home-carousel.webp", alt: "Home, Manual control: Home Carousel", width: 476, height: 470 },
      ],
      instructions: [
        "All the shelves hang on the arms now, each with a spool. Check that no tool or anything loose is left in the cabinet, on the chains or on the shelves.",
        "Keep a finger over EMERGENCY STOP in the web app, on Home under Manual control.",
        "Press Home Carousel. The carousel turns until the foil on the chain is under the home sensor, then stops: that is its home position.",
        "Watch the shelves as they go round: they should hang straight and pass each other and the cabinet without touching anything.",
      ],
    },
    {
      title: "Melt the heat inserts into Frame-Body",
      // Everything else is hidden below, once all the steps are there: see ON_THE_TABLE. The irons only while they are used.
      hides: ["elec-body-iron", "elec-body-iron-right"],
      adds: ["elec-body", ...BODY_INSERTS],
      shows: ["elec-body-iron", "elec-body-iron-right"],
      bend: { ...PLACED, groups: (shelves) => allShelvesAt(shelves, foilUnderSensor(shelves)) },
      motion: {
        seconds: bodyStart(9) + BODY_EVERY + 1,
        views: [
          { at: 0, glide: 0, camera: [-1, 0.35, 0.35], focus: ["elec-body"], span: 0.3 },
          { at: BODY_RIGHT, glide: 1.2, camera: [1, 0.35, 0.35], focus: ["elec-body"], span: 0.3 },
        ],
        tracks: [...bodyInsertTracks(), ...bodyIronTracks()],
        reveals: [
          ...BODY_INSERTS.map((part, i) => ({ part, from: bodyStart(i) })),
          { part: "elec-body-iron", from: 0, to: BODY_RIGHT },
          { part: "elec-body-iron-right", from: BODY_RIGHT },
        ],
      },
      camera: [-1, 0.35, 0.35],
      focus: ["elec-body"],
      warning: "The iron and the inserts are hot. Do not touch them until they have cooled.",
      parts: [
        { name: "Frame-Body, 3D printed", quantity: 1 },
        { name: "Heat insert, M3 x 5 x 4 mm", quantity: 10, note: "the kind used in Voron printers, five in each side wall" },
      ],
      instructions: [
        "Heat the soldering iron with its tip for heat inserts, to the temperature the inserts are made for.",
        "Frame-Body has five holes for heat inserts in each side wall. The four holes down by the bottom edge get no inserts.",
        "Put an insert on a hole from outside and melt it in with the iron, straight in, until it is flush with the wall. Pull the iron straight out.",
        "Do the same with the other holes in that wall, then with the five in the other side wall.",
      ],
    },
    {
      title: BODY_ON,
      // Everything but the electrics box is hidden below, once all the steps are there.
      hides: [],
      adds: BODY_SCREWS,
      motion: {
        seconds: bodyScrewStart(3) + 3,
        views: [
          { at: 0, glide: 0, camera: [0.6, 0.45, -1], focus: ["elec-body"], span: 0.55 },
          // Low, at the left wall's screws, then the right wall's.
          { at: 5, glide: 1.2, camera: [-1, 0.15, -0.2], focus: ["elec-body-screw-1", "elec-body-screw-2"], span: 0.1 },
          { at: bodyScrewStart(2) - 1.2, glide: 1.2, camera: [1, 0.15, -0.2], focus: ["elec-body-screw-3", "elec-body-screw-4"], span: 0.1 },
          { at: bodyScrewStart(3) + 2.2, glide: 1, camera: [0.6, 0.45, -1], focus: ["elec-body"], span: 0.55 },
        ],
        tracks: [
          { parts: ["elec-body", ...BODY_INSERTS], keys: [{ at: BODY_SLIDE.from, offset: [0, 0, -BODY_SLIDE.out] }, { at: BODY_SLIDE.to, offset: [0, 0, 0] }] },
          ...[1, 2, 3, 4].map((n, i) => {
            const out = i < 2 ? -1 : 1
            const start = bodyScrewStart(i)
            return {
              parts: [`elec-body-screw-${n}`, `elec-body-screw-${n}-socket`],
              spinAxis: "x" as const,
              keys: [
                { at: start, offset: [out * 0.04, 0, 0] as Direction, spin: 0 },
                { at: start + 0.6, offset: [out * 0.01, 0, 0] as Direction, spin: 0 },
                { at: start + 1.8, offset: [0, 0, 0] as Direction, spin: -out * 5 },
              ],
            }
          }),
        ],
        reveals: [1, 2, 3, 4].flatMap((n, i) => [`elec-body-screw-${n}`, `elec-body-screw-${n}-socket`].map((part) => ({ part, from: bodyScrewStart(i) }))),
      },
      camera: [-1, 0.15, -0.2],
      focus: ["elec-body"],
      info: "T1 and T2 have M4 threads in their sides: the holes at the bottom of Frame-Body's side walls are made to line up with them.",
      warning: "Use screws no longer than 10 mm. A longer screw reaches into the power supply.",
      parts: [{ name: "Socket head screw, M4 x 10 mm", quantity: 4, note: "two in each side wall" }],
      instructions: [
        "Slide Frame-Body over the electrics from the open front, all the way back to Back. Its side walls go outside T1 and T2.",
        "Line up the two holes at the bottom of each side wall with the threaded holes in the side of the supply behind it.",
        "Screw an M4 x 10 mm socket head screw into each hole with the 3 mm hex key, four in all.",
        "Tighten them gently: there is a gap of about 3.6 mm between each wall and its supply, so screwing hard pulls the wall in.",
      ],
    },
    {
      title: FRONT_ON,
      // Everything but the electrics box is hidden below, once all the steps are there.
      hides: [],
      adds: [...FRONT_PARTS, ...[...FRONT_SCREWS, ...BACK_SCREWS].flatMap((name) => [name, `${name}-socket`])],
      motion: {
        seconds: m3Start(9) + 3.5,
        views: [
          { at: 0, glide: 0, camera: [0.6, 0.45, -1], focus: ["elec-body"], span: 0.55 },
          // Close to each screw as it goes in: the left side, Front's and then Back's, then the right side.
          ...M3_ORDER.map((name, i) => ({
            at: m3Start(i) - (i === 5 ? 1.6 : 0.6),
            glide: i === 0 || i === 5 ? 1.2 : 0.6,
            camera: [i < 5 ? -1 : 1, 0.2, 0.15] as Direction,
            focus: [name],
            span: 0.1,
          })),
          { at: m3Start(9) + 2, glide: 1.2, camera: [0.6, 0.45, -1], focus: ["elec-body"], span: 0.55 },
        ],
        tracks: [
          // On from the open front, CAD + y, which is - z in the model, until its flanges are over the wall.
          { parts: FRONT_PARTS, keys: [{ at: 1, offset: [0, 0, -0.25] }, { at: 4.5, offset: [0, 0, 0] }] },
          ...M3_ORDER.map((name, i) => {
            const out = i < 5 ? -1 : 1
            const start = m3Start(i)
            return {
              parts: [name, `${name}-socket`],
              spinAxis: "x" as const,
              keys: [
                { at: start, offset: [out * 0.03, 0, 0] as Direction, spin: 0 },
                { at: start + 0.5, offset: [out * 0.008, 0, 0] as Direction, spin: 0 },
                { at: start + 1.4, offset: [0, 0, 0] as Direction, spin: -out * 4 },
              ],
            }
          }),
        ],
        reveals: M3_ORDER.flatMap((name, i) => [name, `${name}-socket`].map((part) => ({ part, from: m3Start(i) }))),
      },
      camera: [0.6, 0.45, -1],
      focus: ["elec-body"],
      parts: [
        { name: "Front, 3D printed", quantity: 1 },
        { name: "Button head screw, M3 x 8 mm", quantity: 10, note: "ISO 7380: four for Front, six for Back" },
      ],
      instructions: [
        "Slide Front onto the open front of Frame-Body, until its side flanges lie over the walls and their holes are over the heat inserts.",
        "Screw Front on with four M3 x 8 mm button head screws, two on each side, with the 2 mm hex key.",
        "Screw Back on in the same way, with six of them, three on each side.",
        "Tighten them by hand until they stop: the inserts are in plastic.",
      ],
    },
    {
      title: FINISHED,
      // Set below, once all the steps are there: the cabinet with its shelves, and the box on top.
      hides: [],
      bend: {
        ...PLACED,
        ...ROUND,
        groups: (shelves) => [...allShelvesAt(shelves, foilUnderSensor(shelves)), boxOnTop()],
        frames: (shelves) =>
          Array.from({ length: shelves * 10 + 1 }, (_, link) => [...allShelvesAt(shelves, (foilUnderSensor(shelves) + link) % (shelves * 10)), boxOnTop()]),
      },
      motion: (shelves) => ({
        seconds: ROUND.to + 3,
        views: [
          { at: 0, glide: 0, camera: [0.55, 0.3, 1], focus: ["Top", "SideL", "SideR", "idle-sprocket", "elec-body"], span: 1.4 },
          { at: 11, glide: 4, camera: [-0.45, 0.35, 1], focus: ["Top", "SideL", "SideR", "idle-sprocket", "elec-body"], span: 1.4 },
        ],
        tracks: topSprocketsRound(shelves),
        reveals: [],
      }),
      camera: [0.55, 0.3, 1],
      focus: ["Top", "SideL", "SideR", "idle-sprocket", "elec-body"],
      instructions: (shelves) => [
        "Put the electrics box on top of the cabinet, with Front facing the room, and lead the cables from the cabinet to it.",
        `The carousel is finished: ${shelves} shelves, each with a spool, going round on the two chains.`,
        "Close the doors, and fill it from the web app.",
      ],
    },
  ]
  // On the table, alone: the cabinet and everything in it are away while the shelves are put together.
  for (const step of steps.filter((step) => ON_THE_TABLE.includes(step.title))) {
    const before = steps.slice(0, steps.indexOf(step)).flatMap((earlier) => [...(earlier.adds ?? []), ...(earlier.shows ?? [])])
    step.hides = [...new Set([...(step.hides ?? []), ...everything, ...cabinet, ...before, ...onSide("right", before)])]
  }
  // Around the electrics box: everything else is away, and so are the tools used on the box.
  const tool = /iron|key|drill|screwdriver|foil/
  for (const box of steps.filter((step) => step.title === BODY_ON || step.title === FRONT_ON)) {
    const shownBefore = steps.slice(0, steps.indexOf(box)).flatMap((earlier) => [...(earlier.adds ?? []), ...(earlier.shows ?? [])])
    box.hides = [...new Set([...everything, ...cabinet, ...shownBefore, ...onSide("right", shownBefore)])].filter((name) => !name.startsWith("elec-") || tool.test(name))
  }
  // Finished: as when the carousel was homed, and the closed electrics box on top.
  const closed = steps.find((step) => step.title === FRONT_ON)!
  const finished = steps.find((step) => step.title === FINISHED)!
  const homed = steps.find((step) => step.title === "Home the carousel with all the shelves in")!
  boxParts = [...new Set([...everything, ...steps.slice(0, steps.indexOf(closed) + 1).flatMap((earlier) => [...(earlier.adds ?? []), ...(earlier.shows ?? [])])])].filter(
    (name) => name.startsWith("elec-") && !tool.test(name) && !(closed.hides ?? []).includes(name),
  )
  finished.hides = [...new Set([...(homed.hides ?? []), "elec-body-iron", "elec-body-iron-right"])].filter((name) => !boxParts.includes(name))
  return steps
}
