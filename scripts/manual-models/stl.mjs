/** Reads a binary STL into the part format of glb.mjs. */
import { readFileSync } from "node:fs"

/** Edges sharper than this stay sharp; the rest is drawn as a smooth surface. Cosine of 35 degrees. */
const SMOOTH = 0.82

const unit = (v) => {
  const l = Math.hypot(...v) || 1
  return v.map((c) => c / l)
}

/** The corners of every triangle, moved so that the smallest x, y and z are 0. Millimetres. */
export function readStl(file) {
  const data = readFileSync(file)
  const count = data.length < 84 ? 0 : data.readUInt32LE(80)
  if (count === 0 || data.length !== 84 + count * 50) throw new Error(`${file} is not a binary STL`)
  const corner = (i, j) => [0, 4, 8].map((k) => data.readFloatLE(84 + i * 50 + 12 + j * 12 + k))
  const triangles = Array.from({ length: count }, (_, i) => [0, 1, 2].map((j) => corner(i, j)))
  const min = [Infinity, Infinity, Infinity]
  const max = [-Infinity, -Infinity, -Infinity]
  for (const point of triangles.flat()) {
    point.forEach((v, k) => {
      min[k] = Math.min(min[k], v)
      max[k] = Math.max(max[k], v)
    })
  }
  return {
    size: max.map((v, k) => v - min[k]),
    triangles: triangles.map((t) => t.map((point) => point.map((v, k) => v - min[k]))),
  }
}

/** Places triangles in the model. `place` may turn and move them, but not mirror them. */
export function stlPart(name, color, triangles, place) {
  const placed = triangles.map((t) => t.map(place))
  // Not normalized: a big triangle counts for more in the smooth surface.
  const faces = placed.map(([a, b, c]) => {
    const u = b.map((v, k) => v - a[k])
    const w = c.map((v, k) => v - a[k])
    return [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]]
  })
  const key = (point) => point.map((v) => v.toFixed(6)).join()
  const touching = new Map()
  placed.forEach((t, i) =>
    t.forEach((point) => {
      const k = key(point)
      if (touching.has(k)) touching.get(k).push(i)
      else touching.set(k, [i])
    }),
  )
  const position = []
  const normal = []
  const index = []
  const known = new Map()
  placed.forEach((t, i) => {
    const own = unit(faces[i])
    for (const point of t) {
      const sum = [0, 0, 0]
      for (const j of touching.get(key(point))) {
        const other = unit(faces[j])
        if (own[0] * other[0] + own[1] * other[1] + own[2] * other[2] > SMOOTH) faces[j].forEach((v, k) => (sum[k] += v))
      }
      const n = unit(sum)
      const k = `${key(point)} ${key(n)}`
      if (!known.has(k)) {
        known.set(k, position.length / 3)
        position.push(...point)
        normal.push(...n)
      }
      index.push(known.get(k))
    }
  })
  return { name, color, position: new Float32Array(position), normal: new Float32Array(normal), index: new Uint32Array(index) }
}
