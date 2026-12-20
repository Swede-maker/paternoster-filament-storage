/** The steps where the holes for the top sprockets are marked and drilled: the tools, the mark and the holes. */
import { bounds } from "./glb.mjs"
import { box, sawCup, sawSlots, turned } from "./shapes.mjs"
import { readStl, stlPart } from "./stl.mjs"

const HOLE_RADIUS = 0.013
const DARK = [0.07, 0.08, 0.1]
const STEEL = [0.72, 0.74, 0.77]

/**
 * Flat dark rings (or discs, from radius 0) across the x axis, just outside a
 * panel: they show as a hole or a mark. Each is [x, facing, inner radius, outer radius].
 */
function marks(name, rings, y, z, color = DARK) {
  const position = []
  const normal = []
  const index = []
  const steps = 40
  for (const [x, n, inner, outer] of rings) {
    const first = position.length / 3
    for (let k = 0; k < steps; k++) {
      const a = (k / steps) * 2 * Math.PI
      for (const r of [inner, outer]) {
        position.push(x, y + Math.cos(a) * r, z + Math.sin(a) * r)
        normal.push(n, 0, 0)
      }
      const [p, q] = [first + k * 2, first + ((k + 1) % steps) * 2]
      index.push(...(n > 0 ? [p, p + 1, q + 1, p, q + 1, q] : [p, q + 1, p + 1, p, q, q + 1]))
    }
  }
  return { name, color, position: new Float32Array(position), normal: new Float32Array(normal), index: new Uint32Array(index) }
}

/**
 * Lays the tools on the inside of the left panel, the way they are used: one
 * Tool under the top, one flush with the front, the alignment tool in the corner.
 * @param cabinet the parts of the cabinet they are used in
 */
export function drillingParts(cabinet, toolFile, alignmentFile) {
  const size = (name) => bounds(cabinet.find((p) => p.name === name).position)
  const [left, right] = [size("SideL"), size("SideR")]
  const wall = left[1][0]
  const front = left[1][2]
  const ceiling = size("Top")[0][1]
  const tool = readStl(toolFile)
  const alignment = readStl(alignmentFile)
  const [short, long] = tool.size.map((v) => v / 1000)
  const [height, depth] = alignment.size.map((v) => v / 1000)
  // Lying on the print bed, x is the height here, y the depth, and z points into the cabinet.
  const lay = (y, z) => (p) => [wall + p[2] / 1000, y + p[0] / 1000, z + p[1] / 1000]
  const cornerY = ceiling - short - height
  const cornerZ = front - long - depth
  const [y, z] = [cornerY + height / 2, cornerZ + depth / 2]
  console.log(`  hole ${((ceiling - y) * 1000).toFixed(1)} mm below the top, ${((front - z) * 1000).toFixed(1)} mm from the front`)
  const skin = 0.0003
  const outside = left[0][0]
  // The hand tools are drawn touching the panel at the middle of the hole, pointing
  // out of the cabinet, and turn around that point.
  const hand = (name, color, ...solids) => ({
    ...stlPart(name, color, solids.flat(), (p) => p.map((v) => v / 1000)),
    origin: [wall, y, z],
  })
  return [
    stlPart("tool-top", [0.23, 0.51, 0.96], tool.triangles, lay(ceiling - short, z - long / 2)),
    stlPart("tool-front", [0.13, 0.7, 0.35], tool.triangles, lay(ceiling - short * 2, front - long)),
    stlPart("alignment-tool", [0.95, 0.72, 0.1], alignment.triangles, lay(cornerY, cornerZ)),
    marks("pencil-mark", [[wall + skin, 1, 0, 0.0013]], y, z),
    // Halfway: a round cut inside, and only the centre drill's hole outside.
    marks("cut-inside", [[wall + skin, 1, 0.0113, HOLE_RADIUS], [wall + skin, 1, 0, 0.003]], y, z),
    marks("cut-outside", [[outside - skin, -1, 0, 0.003]], y, z),
    marks("hole-left", [[outside - skin, -1, 0, HOLE_RADIUS], [wall + skin, 1, 0, HOLE_RADIUS]], y, z),
    marks("hole-right", [[right[0][0] - skin, -1, 0, HOLE_RADIUS], [right[1][0] + skin, 1, 0, HOLE_RADIUS]], y, z),
    // The gearbox shaft ends just inside the hole, so it is drawn on it, seen from inside the cabinet.
    marks("shaft-in-hole", [[wall + skin * 2, 1, 0, 0.009]], y, z, STEEL),
    marks("right-shaft-in-hole", [[right[0][0] - skin * 2, -1, 0, 0.009]], y, z, STEEL),
    hand("pencil", [0.8, 0.16, 0.14], turned([[17, 0], [17, 3.3], [150, 3.3], [150, 0]], 6)),
    hand("pencil-wood", [0.87, 0.7, 0.48], turned([[3, 0], [3, 0.7], [17, 3.1], [17, 0]])),
    hand("pencil-lead", [0.15, 0.15, 0.17], turned([[0, 0], [3, 0.7], [3, 0]])),
    hand(
      "hole-saw",
      [0.72, 0.74, 0.77],
      sawCup(13, 1.4, 36, 16),
      turned([[-22, 0], [-18, 3], [34, 3], [34, 0]], 12),
      turned([[35, 0], [35, 5.5], [52, 5.5], [52, 0]], 6),
    ),
    hand("hole-saw-slots", DARK, sawSlots(13.15, 10, 24, 3)),
    hand(
      "drill",
      [0.94, 0.45, 0.1],
      turned([[84, 0], [84, 21], [92, 27], [188, 27], [200, 20], [200, 0]]),
      box([132, -140, -15], [170, -15, 15], -6),
    ),
    hand(
      "drill-dark",
      [0.16, 0.17, 0.19],
      turned([[50, 0], [50, 10], [60, 18], [84, 18], [84, 0]]),
      box([112, -185, -32], [188, -138, 32]),
      box([120, -62, -6], [130, -30, 6]),
    ),
  ]
}
