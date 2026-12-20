/**
 * Turns a STEP file into the .glb the Assembly Manual shows.
 *
 *   node scripts/step-to-manual-model.mjs <in.step> <out.glb>
 *
 * Every solid becomes a part under its name in the CAD file, which is what
 * lib/assembly-manuals.ts refers to. Axes change from CAD (millimetres, Z up,
 * front towards -Y) to glTF (metres, Y up, front towards +Z).
 *
 * The converter is not one of the app's dependencies. Install it somewhere
 * else and point OCCT at that folder:
 *   npm install --prefix <folder> occt-import-js@0.0.23
 *   OCCT=<folder> node scripts/step-to-manual-model.mjs ...
 */
import { readFileSync, writeFileSync } from "node:fs"
import { createRequire } from "node:module"
import path from "node:path"

const [input, output] = process.argv.slice(2)
if (!input || !output) {
  console.error("usage: node scripts/step-to-manual-model.mjs <in.step> <out.glb>")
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

const chunks = []
let length = 0
const gltf = {
  asset: { version: "2.0", generator: "step-to-manual-model" },
  scene: 0,
  scenes: [{ nodes: meshes.map((_, i) => i) }],
  nodes: [],
  meshes: [],
  materials: [],
  accessors: [],
  bufferViews: [],
  buffers: [],
}
function accessor(array, type, componentType, target, extra) {
  const bytes = Buffer.from(array.buffer, array.byteOffset, array.byteLength)
  gltf.bufferViews.push({ buffer: 0, byteOffset: length, byteLength: bytes.length, target })
  chunks.push(bytes)
  length += bytes.length // every array holds 4-byte values, so this stays aligned
  const size = type === "VEC3" ? 3 : 1
  return gltf.accessors.push({ bufferView: gltf.bufferViews.length - 1, componentType, count: array.length / size, type, ...extra }) - 1
}

meshes.forEach((mesh, i) => {
  const turn = (from, scale) => {
    const to = new Float32Array(from.length)
    for (let k = 0; k < from.length; k += 3) {
      to[k] = from[k] * scale
      to[k + 1] = from[k + 2] * scale
      to[k + 2] = -from[k + 1] * scale
    }
    return to
  }
  const position = turn(mesh.attributes.position.array, 0.001)
  const min = [Infinity, Infinity, Infinity]
  const max = [-Infinity, -Infinity, -Infinity]
  position.forEach((v, k) => {
    min[k % 3] = Math.min(min[k % 3], v)
    max[k % 3] = Math.max(max[k % 3], v)
  })
  const color = mesh.color ?? [0.8, 0.8, 0.8]
  gltf.materials.push({ pbrMetallicRoughness: { baseColorFactor: [...color, 1], metallicFactor: 0, roughnessFactor: 0.7 } })
  gltf.meshes.push({
    name: unique[i],
    primitives: [
      {
        attributes: {
          POSITION: accessor(position, "VEC3", 5126, 34962, { min, max }),
          NORMAL: accessor(turn(mesh.attributes.normal.array, 1), "VEC3", 5126, 34962),
        },
        indices: accessor(new Uint32Array(mesh.index.array), "SCALAR", 5125, 34963),
        material: i,
      },
    ],
  })
  // "extras" because three.js changes some characters in node names.
  gltf.nodes.push({ name: unique[i], mesh: i, extras: { part: unique[i] } })
  const size = max.map((v, k) => Math.round((v - min[k]) * 10000) / 10)
  console.log(`${unique[i].padEnd(28)} ${size.join(" x ")} mm, ${mesh.index.array.length / 3} triangles`)
})

gltf.buffers.push({ byteLength: length })
const json = Buffer.from(JSON.stringify(gltf))
const jsonPadded = Buffer.concat([json, Buffer.alloc((4 - (json.length % 4)) % 4, " ")])
const header = Buffer.alloc(20)
header.write("glTF", 0)
header.writeUInt32LE(2, 4)
header.writeUInt32LE(28 + jsonPadded.length + length, 8)
header.writeUInt32LE(jsonPadded.length, 12)
header.write("JSON", 16)
const binHeader = Buffer.alloc(8)
binHeader.writeUInt32LE(length, 0)
binHeader.write("BIN\0", 4)
const glb = Buffer.concat([header, jsonPadded, binHeader, ...chunks])
writeFileSync(output, glb)
console.log(`${output}: ${meshes.length} parts, ${Math.round(glb.length / 1024)} kB`)
