/**
 * The chain guides on the left side panel: three printed pieces on top of each other inside each run of the
 * chain, front and back, that the chain slides on. Each is L-shaped: a 6 mm base against the panel with the
 * screw holes, and a rib that the chain runs along. With a 4 x 20 mm wood screw in every hole.
 *
 *   OCCT=<folder> node scripts/manual-models/guides.mjs <Guids.step> <out.glb>
 *
 * The STEP file has them in place, in the cabinet's CAD millimetres, Z up, with their back 1.5 mm into the
 * panel; here they stand on the panel's inner face.
 */
import { readFileSync } from "node:fs"
import { createRequire } from "node:module"
import path from "node:path"
import { writeGlb } from "./glb.mjs"
import { turned } from "./shapes.mjs"
import { stlPart } from "./stl.mjs"

const [input, output] = process.argv.slice(2)
if (!output) {
  console.error("usage: node scripts/manual-models/guides.mjs <Guids.step> <out.glb>")
  process.exit(2)
}

const PANEL = -356
const INTO_PANEL = 1.5
const BASE = 6
const SCREW = 20

const occt = await createRequire(path.resolve(process.env.OCCT ?? ".", "x.js"))("occt-import-js")()
const read = occt.ReadStepFile(new Uint8Array(readFileSync(input)), { linearUnit: "millimeter", linearDeflectionType: "absolute_value", linearDeflection: 0.1, angularDeflection: 0.3 })
if (!read.success) throw new Error(`could not read ${input}`)

/** CAD millimetres, Z up, to the model's: y up, z to the front. */
const toModel = ([x, y, z]) => [x + INTO_PANEL, z, -y]
const trianglesOf = (mesh) => {
  const a = mesh.attributes.position.array
  const ix = mesh.index.array
  const out = []
  for (let i = 0; i < ix.length; i += 3) out.push([0, 1, 2].map((k) => toModel([a[ix[i + k] * 3], a[ix[i + k] * 3 + 1], a[ix[i + k] * 3 + 2]])))
  return out
}

/** Parts are measured from a point of their own. glTF: metres. */
const part = (name, color, triangles, origin) => ({ ...stlPart(name, color, triangles, (p) => p.map((v, k) => (v - origin[k]) / 1000)), origin: origin.map((v) => v / 1000) })

const pieces = read.meshes.map((mesh) => {
  const triangles = trianglesOf(mesh)
  const lo = [0, 1, 2].map((k) => Math.min(...triangles.flat().map((p) => p[k])))
  const hi = [0, 1, 2].map((k) => Math.max(...triangles.flat().map((p) => p[k])))
  return { triangles, lo, hi, middle: lo.map((v, k) => (v + hi[k]) / 2) }
})
if (pieces.length !== 6) throw new Error(`expected 6 guides in ${input}, found ${pieces.length}`)

// The screw holes: 4.4 mm rings in the base, on the face against the panel.
function holesIn(triangles) {
  const ring = triangles.flat().filter((p) => Math.abs(p[0] - (PANEL + 0.5)) < 0.05)
  const found = []
  for (const p of ring) {
    let c = found.find((c) => Math.hypot(c.y - p[1], c.z - p[2]) < 3)
    if (!c) found.push((c = { y: p[1], z: p[2], ps: [] }))
    c.ps.push(p)
  }
  return found
    .map(({ ps }) => {
      const span = (k) => [Math.min(...ps.map((p) => p[k])), Math.max(...ps.map((p) => p[k]))]
      const [y, z] = [span(1), span(2)]
      return { y: (y[0] + y[1]) / 2, z: (z[0] + z[1]) / 2, d: Math.max(y[1] - y[0], z[1] - z[0]) }
    })
    .filter(({ d }) => Math.abs(d - 4.4) < 0.3)
}

const parts = []
const plastic = [0.2, 0.22, 0.25]
const steel = [0.88, 0.8, 0.5]
const black = [0.08, 0.08, 0.09]
for (const piece of pieces) {
  const run = piece.middle[2] > 290 ? "front" : "back"
  const level = piece.middle[1] > 450 ? "upper" : piece.middle[1] > 100 ? "middle" : "lower"
  const name = `guide-${run}-${level}`
  parts.push(part(name, plastic, piece.triangles, piece.middle))
  // A flat-headed screw in every hole, its head on the base, into the panel.
  const top = PANEL + BASE
  const screws = holesIn(piece.triangles).flatMap(({ y, z }) => {
    const along = (triangles) => triangles.map((t) => t.map(([a, b, c]) => [top - a, y + b, z + c]))
    return along([...turned([[-2.6, 0], [-2.6, 2.6], [-1.6, 4.0], [0, 4.0], [0, 0]], 24), ...turned([[-0.5, 0], [-0.5, 2], [SCREW - 4, 2], [SCREW, 0]], 16)])
  })
  const sockets = holesIn(piece.triangles).flatMap(({ y, z }) =>
    turned([[-2.65, 0], [-2.65, 1.9], [-2.5, 1.9], [-2.5, 0]], 6).map((t) => t.map(([a, b, c]) => [top - a, y + b, z + c])),
  )
  const origin = [top, piece.middle[1], piece.middle[2]]
  parts.push(part(`${name}-screws`, steel, screws, origin), part(`${name}-sockets`, black, sockets, origin))
  console.error(name, holesIn(piece.triangles).length, "holes")
}
console.log(writeGlb(output, parts).bytes, "bytes")
