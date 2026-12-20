/**
 * Turns a STEP file into the .glb the Assembly Manual shows.
 *
 *   node scripts/manual-models/step-to-glb.mjs <in.step> <out.glb>
 *
 * Every solid becomes a part under its name in the CAD file, which is what
 * lib/assembly-manuals.ts refers to. Axes change from CAD (millimetres, Z up,
 * front towards -Y) to glTF (metres, Y up, front towards +Z).
 *
 * The converter is not one of the app's dependencies. Install it somewhere
 * else and point OCCT at that folder:
 *   npm install --prefix <folder> occt-import-js@0.0.23
 *   OCCT=<folder> node scripts/manual-models/step-to-glb.mjs ...
 */
import { readFileSync } from "node:fs"
import { createRequire } from "node:module"
import path from "node:path"
import { bounds, writeGlb } from "./glb.mjs"

const [input, output] = process.argv.slice(2)
if (!input || !output) {
  console.error("usage: node scripts/manual-models/step-to-glb.mjs <in.step> <out.glb>")
  process.exit(2)
}
const require = createRequire(path.resolve(process.env.OCCT ?? ".", "x.js"))
const occt = await require("occt-import-js")()
const source = readFileSync(input)
// A coarse mesh: small round holes get about eight sides, which looks round at
// this size and keeps the model light enough for a phone.
const { success, meshes } = occt.ReadStepFile(new Uint8Array(source), {
  linearUnit: "millimeter",
  linearDeflectionType: "absolute_value",
  linearDeflection: 0.5,
  angularDeflection: 0.8,
})
if (!success || meshes.length === 0) throw new Error(`no solids found in ${input}`)

// The converter drops the names of solids in a single-part file. They are in
// the same order in the STEP text, so take them from there.
const solids = [...source.toString("latin1").matchAll(/=\s*(?:MANIFOLD_SOLID_BREP|BREP_WITH_VOIDS)\s*\(\s*'((?:[^']|'')*)'/g)]
const names = meshes.map((m, i) => m.name || (solids.length === meshes.length ? solids[i][1] : ""))
if (names.some((n) => !n)) throw new Error("some solids have no name; name them in the CAD program first")
const seen = new Map()
const unique = names.map((n) => {
  const count = (seen.get(n) ?? 0) + 1
  seen.set(n, count)
  return count === 1 ? n : `${n}#${count}`
})

const turn = (from, scale) => {
  const to = new Float32Array(from.length)
  for (let k = 0; k < from.length; k += 3) {
    to[k] = from[k] * scale
    to[k + 1] = from[k + 2] * scale
    to[k + 2] = -from[k + 1] * scale
  }
  return to
}
const parts = meshes.map((mesh, i) => ({
  name: unique[i],
  color: mesh.color ?? [0.8, 0.8, 0.8],
  position: turn(mesh.attributes.position.array, 0.001),
  normal: turn(mesh.attributes.normal.array, 1),
  index: new Uint32Array(mesh.index.array),
}))
for (const part of parts) {
  const [min, max] = bounds(part.position)
  const size = max.map((v, k) => Math.round((v - min[k]) * 10000) / 10)
  console.log(`${part.name.padEnd(28)} ${size.join(" x ")} mm, ${part.index.length / 3} triangles`)
}
const { bytes } = writeGlb(output, parts)
console.log(`${output}: ${parts.length} parts, ${Math.round(bytes / 1024)} kB`)
