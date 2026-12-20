/** The step where the holes for the top sprockets are marked and drilled: the printed tools and the holes. */
import { bounds } from "./glb.mjs"
import { readStl, stlPart } from "./stl.mjs"

const HOLE_RADIUS = 0.013

/** A short dark plug that shows as a hole on both faces of a side panel. */
function hole(name, x0, x1, y, z) {
  const position = []
  const normal = []
  const index = []
  const steps = 40
  for (const [x, n] of [[x0, -1], [x1, 1]]) {
    const middle = position.length / 3
    position.push(x, y, z)
    normal.push(n, 0, 0)
    for (let k = 0; k < steps; k++) {
      const a = (k / steps) * 2 * Math.PI
      position.push(x, y + Math.cos(a) * HOLE_RADIUS, z + Math.sin(a) * HOLE_RADIUS)
      normal.push(n, 0, 0)
      const [p, q] = [middle + 1 + k, middle + 1 + ((k + 1) % steps)]
      index.push(...(n > 0 ? [middle, p, q] : [middle, q, p]))
    }
  }
  return { name, color: [0.07, 0.08, 0.1], position: new Float32Array(position), normal: new Float32Array(normal), index: new Uint32Array(index) }
}

/**
 * Lays the tools on the inside of the left panel, the way they are used: one
 * Tool under the top, one flush with the front, the alignment tool in the corner.
 * @param cabinet the parts of the cabinet they are used in
 */
export function drillingParts(cabinet, toolFile, alignmentFile) {
  const box = (name) => bounds(cabinet.find((p) => p.name === name).position)
  const [left, right] = [box("SideL"), box("SideR")]
  const wall = left[1][0]
  const front = left[1][2]
  const ceiling = box("Top")[0][1]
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
  return [
    stlPart("tool-top", [0.23, 0.51, 0.96], tool.triangles, lay(ceiling - short, z - long / 2)),
    stlPart("tool-front", [0.13, 0.7, 0.35], tool.triangles, lay(ceiling - short * 2, front - long)),
    stlPart("alignment-tool", [0.95, 0.72, 0.1], alignment.triangles, lay(cornerY, cornerZ)),
    hole("hole-left", left[0][0] - skin, left[1][0] + skin, y, z),
    hole("hole-right", right[0][0] - skin, right[1][0] + skin, y, z),
  ]
}
