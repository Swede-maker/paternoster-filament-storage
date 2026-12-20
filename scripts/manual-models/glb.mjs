/** Reads and writes the simple .glb files the Assembly Manual uses: one mesh per named part. */
import { createHash } from "node:crypto"
import { readFileSync, writeFileSync } from "node:fs"

/** @typedef {{ name: string, color: number[], position: Float32Array, normal: Float32Array, index: Uint32Array, origin?: number[] }} Part
 * @typedef {{ name: string, copyOf: string, origin: number[], mirror?: boolean }} Copy another part once more, or its mirror image in x
 * `origin` is the point a part turns around when it is animated; its positions are measured from there. */

/** @param {string} file @param {(Part | Copy)[]} all */
export function writeGlb(file, all) {
  const parts = all.filter((part) => !part.copyOf)
  const chunks = []
  let length = 0
  const gltf = {
    asset: { version: "2.0", generator: "pax-manual-models" },
    scene: 0,
    scenes: [{ nodes: all.map((_, i) => i) }],
    nodes: [],
    meshes: [],
    materials: [],
    accessors: [],
    bufferViews: [],
    buffers: [],
  }
  const accessor = (array, type, componentType, target, extra) => {
    const bytes = Buffer.from(array.buffer, array.byteOffset, array.byteLength)
    gltf.bufferViews.push({ buffer: 0, byteOffset: length, byteLength: bytes.length, target })
    chunks.push(bytes)
    length += bytes.length // every array holds 4-byte values, so this stays aligned
    const count = array.length / (type === "VEC3" ? 3 : 1)
    return gltf.accessors.push({ bufferView: gltf.bufferViews.length - 1, componentType, count, type, ...extra }) - 1
  }
  parts.forEach((part, i) => {
    const [min, max] = bounds(part.position)
    gltf.materials.push({ pbrMetallicRoughness: { baseColorFactor: [...part.color, 1], metallicFactor: 0, roughnessFactor: 0.7 } })
    gltf.meshes.push({
      name: part.name,
      primitives: [
        {
          attributes: {
            POSITION: accessor(part.position, "VEC3", 5126, 34962, { min, max }),
            NORMAL: accessor(part.normal, "VEC3", 5126, 34962),
          },
          indices: accessor(part.index, "SCALAR", 5125, 34963),
          material: i,
        },
      ],
    })
    // "extras" because three.js changes some characters in node names.
    gltf.nodes.push({ name: part.name, mesh: i, extras: { part: part.name }, ...(part.origin && { translation: part.origin }) })
  })
  for (const { name, copyOf, origin, mirror } of all.filter((part) => part.copyOf)) {
    const mesh = parts.findIndex((part) => part.name === copyOf)
    if (mesh === -1) throw new Error(`${name} is a copy of ${copyOf}, which is not there`)
    gltf.nodes.push({ name, mesh, extras: { part: name }, translation: origin, ...(mirror && { scale: [-1, 1, 1] }) })
  }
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
  writeFileSync(file, glb)
  return { bytes: glb.length, sha256: createHash("sha256").update(glb).digest("hex") }
}

/** Reads a file written by writeGlb. A part that shares the mesh of one before it comes back as a copy. @returns {(Part | Copy)[]} */
export function readGlb(file) {
  const glb = readFileSync(file)
  const jsonLength = glb.readUInt32LE(12)
  const gltf = JSON.parse(glb.subarray(20, 20 + jsonLength).toString())
  const view = (index, Type) => {
    const { byteOffset, byteLength } = gltf.bufferViews[gltf.accessors[index].bufferView]
    const start = glb.byteOffset + 28 + jsonLength + byteOffset
    return new Type(glb.buffer.slice(start, start + byteLength))
  }
  const firstWith = new Map()
  return gltf.nodes.map((node) => {
    if (firstWith.has(node.mesh)) {
      return { name: node.name, copyOf: firstWith.get(node.mesh), origin: node.translation, ...(node.scale && { mirror: true }) }
    }
    firstWith.set(node.mesh, node.name)
    const p = gltf.meshes[node.mesh].primitives[0]
    return {
      name: node.name,
      ...(node.translation && { origin: node.translation }),
      color: gltf.materials[p.material].pbrMetallicRoughness.baseColorFactor.slice(0, 3),
      position: view(p.attributes.POSITION, Float32Array),
      normal: view(p.attributes.NORMAL, Float32Array),
      index: view(p.indices, Uint32Array),
    }
  })
}

export function bounds(position) {
  const min = [Infinity, Infinity, Infinity]
  const max = [-Infinity, -Infinity, -Infinity]
  position.forEach((v, k) => {
    min[k % 3] = Math.min(min[k % 3], v)
    max[k % 3] = Math.max(max[k % 3], v)
  })
  return [min, max]
}
