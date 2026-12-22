/**
 * The steps where the chains are hung on the sprockets, after the motors have been tested.
 * The left side first: the chain over the top sprocket, then the idle sprocket that goes in the bottom of the loop.
 */
import type { ManualStep, MotionKey, StepMotion } from "./assembly-manuals"
import { chainOnSprockets, IDLE_STILL, IDLE_TURNING, idleOnSprocket, LOOP_PARTS, TOP } from "./chain-loop"

type Track = StepMotion["tracks"][number]

export const HANG_CHAIN_TOOLS = ["Allen key for the shaft collar's screws", "Vise, or a clamp with two flat pieces of wood, for the bearing"]

/** Worked out for the 201 cm cabinet; the taller one has its sprockets higher. */
const RISE = { part: "top-wheel", y: TOP.y }
/** The parts are put in their places before anything is drawn. */
const PLACED = { from: -2, to: -1, rise: RISE }

const BOLT = ["idle-bolt"]
const SPROCKET = ["idle-sprocket"]
const BEARING = ["idle-bearing", "idle-bearing-seal"]
const COLLAR = ["idle-collar", "idle-collar-split", "idle-collar-screws"]

/** Along x, out from the side panel; held until the end. */
const slide = (parts: string[], end: number, ...keys: [number, number][]): Track => ({
  parts,
  keys: [...keys.map(([at, x]): MotionKey => ({ at, offset: [x, 0, 0] })), { at: end, offset: [0, 0, 0] }],
})

const IDLE_SECONDS = 11
const PUT_TOGETHER: StepMotion = {
  seconds: IDLE_SECONDS,
  views: [{ at: 0, glide: 0, camera: [1, 0.3, 0.8], focus: SPROCKET, span: 0.15 }],
  tracks: [
    // The bolt in from the back of the mount, then the bearing into the sprocket beside it, the two onto
    // the bolt, and the collar after them.
    slide(BOLT, IDLE_SECONDS, [0.4, -0.045], [2, 0]),
    slide(SPROCKET, IDLE_SECONDS, [2.3, 0.08], [5, 0.08], [6.8, 0]),
    slide(BEARING, IDLE_SECONDS, [2.3, 0.13], [2.8, 0.13], [4.3, 0.08], [5, 0.08], [6.8, 0]),
    slide(COLLAR, IDLE_SECONDS, [7.2, 0.045], [8.6, 0]),
  ],
  reveals: [],
}

const SCREWS = [1, 2, 3, 4].map((i) => `idle-screw-${i}`)
const IDLE = [...IDLE_STILL, ...IDLE_TURNING]
const FASTEN_SECONDS = 13
const FASTEN: StepMotion = {
  seconds: FASTEN_SECONDS,
  views: [
    { at: 0, glide: 0, camera: [1, 0.25, 0.6], focus: ["idle-sprocket"], span: 0.3 },
    { at: 5.2, glide: 1.2, camera: [1, 0.25, 0.6], focus: ["idle-mount", "idle-tool"], span: 0.16 },
  ],
  tracks: [
    // The Tool against the panel, the sprocket down into the chain and pushed down, and the four screws.
    { parts: ["idle-tool"], keys: [{ at: 0.3, offset: [0.06, 0, 0] }, { at: 1.4, offset: [0, 0, 0] }, { at: 12, offset: [0, 0, 0] }] },
    {
      parts: IDLE,
      keys: [
        { at: 1.6, offset: [0, 0.3, 0] },
        { at: 3.8, offset: [0, 0.03, 0] },
        { at: 4.4, offset: [0, 0.03, 0] },
        { at: 5, offset: [0, 0, 0] },
        { at: FASTEN_SECONDS, offset: [0, 0, 0] },
      ],
    },
    ...SCREWS.map((screw, i): Track => {
      const at = 6 + i * 1.3
      return {
        parts: [screw, `${screw}-socket`],
        keys: [
          { at, offset: [0.03, 0, 0], spin: 0 },
          { at: at + 1.1, offset: [0, 0, 0], spin: 8 },
          { at: FASTEN_SECONDS, offset: [0, 0, 0], spin: 8 },
        ],
      }
    }),
  ],
  reveals: [],
}

/** @param earlier what the steps before have put in the model @param cabinet the cabinet and the motor units, which stay */
export function hangChainSteps(earlier: string[], cabinet: string[]): ManualStep[] {
  const away = earlier.filter((name) => !cabinet.includes(name) && !LOOP_PARTS.includes(name))
  return [
    {
      title: "Hang the left chain on the top sprocket",
      hides: away,
      bend: { ...PLACED, groups: chainOnSprockets },
      motion: {
        seconds: 9,
        views: [
          { at: 0, glide: 0, camera: [1, 0.35, 0.5], focus: ["top-wheel"], span: 0.3 },
          { at: 4, glide: 2, camera: [1, 0.15, 0.4], focus: LOOP_PARTS },
        ],
        // In from the middle of the cabinet, over the sprocket, and down onto its teeth.
        tracks: [
          {
            parts: LOOP_PARTS,
            keys: [
              { at: 0, offset: [0.25, 0.05, 0] },
              { at: 0.8, offset: [0.25, 0.05, 0] },
              { at: 2.6, offset: [0, 0.05, 0] },
              { at: 3.4, offset: [0, 0, 0] },
              { at: 9, offset: [0, 0, 0] },
            ],
          },
        ],
        reveals: [],
      },
      camera: [1, 0.15, 0.4],
      focus: ["top-wheel", "idle-mount"],
      warning: "The power stays on. Do not click anything in the app while your hands are near the sprockets.",
      instructions: [
        "Leave the power on.",
        "Take the chain for the left side. Hold it with the shelf arms on the outside of the loop, and the screw heads and dark plates towards the side panel.",
        "Lift the top of the loop up and over the left top sprocket, from inside the cabinet. The sprocket goes in between the plates, and its teeth in between the bushings.",
        "Let the chain hang down on both sides of the sprocket: one run at the front and one at the back. The arms point to the front on the front run, and to the back on the back run.",
        "Check that no link is twisted, and that every joint still bends freely.",
        "The bottom of the loop hangs free for now. The idle sprocket goes in there, after the next step.",
      ],
    },
    {
      title: "Put the left idle sprocket together",
      adds: [...IDLE_STILL, ...IDLE_TURNING],
      hides: [...earlier, ...LOOP_PARTS],
      bend: { ...PLACED, groups: idleOnSprocket },
      motion: PUT_TOGETHER,
      camera: [1, 0.3, 0.8],
      focus: SPROCKET,
      parts: [
        { name: "Idle-Axle mountLower", quantity: 1, note: "3D printed" },
        { name: "Hexagon bolt, M12 x 25 mm", quantity: 1 },
        { name: "Idle sprocket", quantity: 1, note: "3D printed, 19 teeth" },
        { name: "Bearing 6001-2RS", quantity: 1, note: "12 x 28 x 8 mm" },
        { name: "Shaft collar, 12 mm", quantity: 1, note: "30 mm across and 10 mm wide, with its two screws" },
      ],
      instructions: [
        "Take the printed Idle-Axle mountLower. It has a hexagon pocket in its flat back, and a raised round middle on the other side.",
        "Push the M12 x 25 mm bolt through from the back, until its head is all the way into the pocket. The pocket holds the head, so the bolt cannot turn. The thread sticks out of the raised middle.",
        "Press the 6001-2RS bearing into the hole in the middle of the idle sprocket, straight and evenly, until it is flush on both sides. Press on its outer ring only.",
        "Slide the sprocket with its bearing onto the bolt, until the bearing rests against the raised middle of the mount.",
        "Slide the shaft collar onto the end of the bolt, up against the bearing, and tighten its two screws with an Allen key.",
      ],
    },
    {
      title: "Hang the left idle sprocket in the chain and screw it on",
      adds: SCREWS.flatMap((screw) => [screw, `${screw}-socket`]),
      hides: away,
      bend: { ...PLACED, groups: (shelves) => [...chainOnSprockets(shelves), ...idleOnSprocket(shelves)] },
      motion: FASTEN,
      camera: [1, 0.25, 0.6],
      focus: ["idle-mount", "idle-tool"],
      parts: [{ name: "Torx wood screw with a flat underside, 4 x 25 mm", quantity: 4, note: "the same as for the motor mounts" }],
      warning: "The power is on. Keep your hands away from the chain and the sprockets when you use Servo Micro-Jog.",
      instructions: [
        "Turn the idle sprocket by hand. It must turn freely, but not wobble. If it is stiff, the shaft collar is too tight: loosen its screws, let it just touch the bearing and tighten them again.",
        "Lay a Tool flat against the inside of the left side panel, at about the height where the bottom of the chain hangs, with its end flush with the front edge of the cabinet. It is the same Tool as when the holes for the motors were marked.",
        "Slide the idle sprocket with its mount down into the bottom of the chain from above, between the front and the back run, with the mount against the side panel and the teeth into the chain.",
        "Push the front edge of the mount against the end of the Tool. That puts the sprocket straight below the top sprocket.",
        "Check that the four slots in the mount can be seen between the spokes of the sprocket, so that a screw and a screwdriver can reach them. If not, turn the sprocket one tooth further round in the chain, or move the chain with Servo Micro-Jog in the app until they show.",
        "Push the whole idle sprocket down hard, so that the chain is tight, and keep pushing while you screw it on.",
        "Drive a wood screw into the middle of each slot. In the middle, there is room to move the mount up or down later.",
        "Take the Tool away.",
      ],
    },
  ]
}
