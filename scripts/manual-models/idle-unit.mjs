/**
 * The left idle sprocket at the bottom of the chain: its printed mount with an M12 x 25 bolt
 * pressed through, the sprocket with its 6001-2RS bearing, the shaft collar that holds it on, the wood screws
 * through the mount's slots and the printed Tool that puts the mount the right distance from the front.
 *
 *   node scripts/manual-models/idle-unit.mjs <Idle-Axle mountLower.stl> <Idle-sprocket.stl> <Tool.stl> <out.glb>
 *
 * Drawn where it is with 9 shelves in the 201 cm cabinet, straight below the top sprocket;
 * the manual moves it for other shelf counts. Model millimetres here: x to the right, y up, z to the front.
 */
import { IDLE_AT } from "../../lib/chain-loop.ts"
import { writeGlb } from "./glb.mjs"
import { box, collar, turned } from "./shapes.mjs"
import { readStl, stlPart } from "./stl.mjs"

const [mountFile, sprocketFile, toolFile, output] = process.argv.slice(2)
if (!output) {
  console.error("usage: node scripts/manual-models/idle-unit.mjs <Idle-Axle mountLower.stl> <Idle-sprocket.stl> <Tool.stl> <out.glb>")
  process.exit(2)
}

const Y = IDLE_AT.y * 1000
const Z = IDLE_AT.z * 1000
// Along x: the inside of the left side panel, the mount against it, its raised middle, and the sprocket in
// the middle of the chain's bushings, as the top sprocket is.
const PANEL = -356
const MOUNT_BACK = PANEL
const BOSS = PANEL + 16
const SPROCKET = [BOSS, BOSS + 8]
const COLLAR = [SPROCKET[1], SPROCKET[1] + 10]
// The bolt's hexagon head sits in the pocket in the back of the mount, 8.25 mm deep.
const HEAD = [MOUNT_BACK + 0.75, MOUNT_BACK + 8.25]
const BOLT_END = HEAD[1] + 25

/** Triangles in model millimetres, kept as metres from the part's own point. */
const part = (name, color, triangles, origin) => ({
  ...stlPart(name, color, triangles, (p) => p.map((v, k) => (v - origin[k]) / 1000)),
  origin: origin.map((v) => v / 1000),
})
const onAxis = (triangles) => triangles.map((t) => t.map(([x, y, z]) => [x, y + Y, z + Z]))
const axisAt = (x) => [x, Y, Z]

/** The middle of the round hole in a printed part: halfway between its sides. */
function holeCentre(triangles, near, radius) {
  const close = triangles.flat().filter(([u, v]) => Math.hypot(u - near[0], v - near[1]) < radius)
  const middle = (k) => (Math.min(...close.map((p) => p[k])) + Math.max(...close.map((p) => p[k]))) / 2
  return [middle(0), middle(1)]
}

// The mount lies flat in its file, the pocket for the bolt head underneath. Its slots run up and down.
const mount = readStl(mountFile)
const [mu, mv] = holeCentre(mount.triangles, [mount.size[0] / 2, mount.size[1] / 2], 8)
const mountPlaced = mount.triangles.map((t) => t.map(([u, v, w]) => [MOUNT_BACK + w, Y + u - mu, Z + v - mv]))

// The sprocket too; turned so that a gap between two teeth is straight at the front.
const sprocket = readStl(sprocketFile)
const [su, sv] = holeCentre(sprocket.triangles, [sprocket.size[0] / 2, sprocket.size[1] / 2], 16)
const sprocketPlaced = sprocket.triangles.map((t) => t.map(([u, v, w]) => [SPROCKET[1] - w, Y + u - su, Z - (v - sv)]))

// The Tool lies flat on the panel, flush with the front of the cabinet; the front edge of the mount touches its end.
const FRONT = 577
const tool = readStl(toolFile)
const toolPlaced = tool.triangles.map((t) => t.map(([u, v, w]) => [PANEL + w, Y - tool.size[0] / 2 + u, FRONT - tool.size[1] + v]))

// Wood screws through the middle of the four slots, from the front of the plate into the panel.
const PLATE = MOUNT_BACK + 12
const SLOTS = [[30, 37.6], [-30, 37.6], [30, -37.6], [-30, -37.6]]
/** Along the screw: 0 under its head, more into the panel. */
const intoPanel = (dy, dz) => (triangles) => triangles.map((t) => t.map(([a, b, c]) => [PLATE - a, Y + dy - b, Z + dz + c]))

const steel = [0.72, 0.74, 0.77]
const black = [0.08, 0.08, 0.09]
// Two screws from above through the two halves of the collar, one on each side of the bolt.
const collarScrews = [-9.5, 9.5].flatMap((z) =>
  [...turned([[8.4, 0], [8.4, 3.4], [12, 3.4], [12, 0]], 24), ...turned([[-9, 0], [-9, 2], [8.4, 2], [8.4, 0]], 12)].map((t) =>
    t.map(([x, y, w]) => [(COLLAR[0] + COLLAR[1]) / 2 - y, Y + x, Z + z + w]),
  ),
)
const split = [
  ...box([COLLAR[0] - 0.05, Y - 0.25, Z + 6.2], [COLLAR[1] + 0.05, Y + 0.25, Z + 15.05]),
  ...box([COLLAR[0] - 0.05, Y - 0.25, Z - 15.05], [COLLAR[1] + 0.05, Y + 0.25, Z - 6.2]),
]

const parts = [
  part("idle-mount", [0.3, 0.62, 0.45], mountPlaced, axisAt(MOUNT_BACK + 8)),
  part(
    "idle-bolt",
    [0.85, 0.86, 0.88],
    onAxis([
      // A hexagon head, 18 mm across its flats.
      ...collar(HEAD[0], HEAD[1], 0, 10.39, 6),
      ...turned([[HEAD[1] - 0.5, 0], [HEAD[1] - 0.5, 6], [BOLT_END - 0.8, 6], [BOLT_END, 5.2], [BOLT_END, 0]], 32),
    ]),
    axisAt(HEAD[1]),
  ),
  part("idle-sprocket", [0.95, 0.78, 0.2], sprocketPlaced, axisAt((SPROCKET[0] + SPROCKET[1]) / 2)),
  part("idle-bearing", steel, onAxis([...collar(SPROCKET[0], SPROCKET[1], 11.8, 14, 48), ...collar(SPROCKET[0], SPROCKET[1], 6, 8.2, 32)]), axisAt((SPROCKET[0] + SPROCKET[1]) / 2)),
  part("idle-bearing-seal", black, onAxis(collar(SPROCKET[0] + 0.4, SPROCKET[1] - 0.4, 8.2, 11.8, 48)), axisAt((SPROCKET[0] + SPROCKET[1]) / 2)),
  part("idle-collar", [0.86, 0.87, 0.9], onAxis(collar(COLLAR[0], COLLAR[1], 6, 15, 48)), axisAt((COLLAR[0] + COLLAR[1]) / 2)),
  part("idle-collar-split", [0.3, 0.3, 0.32], split, axisAt((COLLAR[0] + COLLAR[1]) / 2)),
  part("idle-collar-screws", black, collarScrews, axisAt((COLLAR[0] + COLLAR[1]) / 2)),
  part("idle-tool", [0.13, 0.7, 0.35], toolPlaced, [PANEL, Y, FRONT - tool.size[1] / 2]),
  ...SLOTS.flatMap(([dy, dz], i) => {
    const at = intoPanel(dy, dz)
    const origin = [PLATE, Y + dy, Z + dz]
    return [
      part(`idle-screw-${i + 1}`, [0.88, 0.8, 0.5], at([...turned([[-2.6, 0], [-2.6, 2.6], [-1.6, 4.4], [0, 4.4], [0, 0]], 24), ...turned([[-0.5, 0], [-0.5, 2], [20, 2], [25, 0]], 16)]), origin),
      part(`idle-screw-${i + 1}-socket`, black, at(turned([[-2.65, 0], [-2.65, 1.9], [-2.5, 1.9], [-2.5, 0]], 6)), origin),
    ]
  }),
]
console.log(writeGlb(output, parts).bytes, "bytes")
