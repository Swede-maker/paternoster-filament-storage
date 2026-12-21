/**
 * Simple solids for drawing hand tools, as triangles in millimetres. They are
 * built along the x axis, with the working end at x = 0.
 */

/** Turns a closed solid the right way out. */
function outward(triangles) {
  let volume = 0
  for (const [a, b, c] of triangles) {
    volume +=
      a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0])
  }
  return volume < 0 ? triangles.map(([a, b, c]) => [a, c, b]) : triangles
}

/** Goes round the x axis. The outline starts and ends on the axis: [x, radius] pairs. */
export function turned(outline, sides = 32) {
  const at = ([x, r], k) => {
    const a = ((k % sides) / sides) * 2 * Math.PI
    return [x, r * Math.cos(a), r * Math.sin(a)]
  }
  const triangles = []
  for (let i = 0; i + 1 < outline.length; i++) {
    const [p, q] = [outline[i], outline[i + 1]]
    for (let k = 0; k < sides; k++) {
      if (p[1] > 0) triangles.push([at(p, k), at(q, k), at(p, k + 1)])
      if (q[1] > 0) triangles.push([at(p, k + 1), at(q, k), at(q, k + 1)])
    }
  }
  return outward(triangles)
}

/** A box between two corners; `lean` moves the top along x, for a handle that is not straight. */
export function box([x0, y0, z0], [x1, y1, z1], lean = 0) {
  const p = (i) => [(i & 1 ? x1 : x0) + (i & 2 ? lean : 0), i & 2 ? y1 : y0, i & 4 ? z1 : z0]
  const faces = [[0, 2, 3, 1], [4, 5, 7, 6], [0, 1, 5, 4], [2, 6, 7, 3], [0, 4, 6, 2], [1, 3, 7, 5]]
  return outward(faces.flatMap(([a, b, c, d]) => [[p(a), p(b), p(c)], [p(a), p(c), p(d)]]))
}

/** A hole saw's cup: a thin wall with teeth at x = 0, closed at the back. */
export function sawCup(radius, wall, depth, teeth) {
  const steps = teeth * 2
  const at = (x, r, k) => {
    const a = ((k % steps) / steps) * 2 * Math.PI
    return [x, r * Math.cos(a), r * Math.sin(a)]
  }
  const tip = (k) => (k % 2 === 0 ? 0 : 2.5)
  const inner = radius - wall
  const triangles = []
  const quad = (a, b, c, d) => triangles.push([a, b, c], [a, c, d])
  for (let k = 0; k < steps; k++) {
    const [f, g] = [tip(k), tip(k + 1)]
    quad(at(f, radius, k), at(g, radius, k + 1), at(depth, radius, k + 1), at(depth, radius, k))
    quad(at(g, inner, k + 1), at(f, inner, k), at(depth - 3, inner, k), at(depth - 3, inner, k + 1))
    quad(at(g, radius, k + 1), at(f, radius, k), at(f, inner, k), at(g, inner, k + 1))
    triangles.push([[depth, 0, 0], at(depth, radius, k), at(depth, radius, k + 1)])
    triangles.push([[depth - 3, 0, 0], at(depth - 3, inner, k + 1), at(depth - 3, inner, k)])
  }
  return outward(triangles)
}

/** Dark patches on the outside of the cup: they make it visible that it turns. */
export function sawSlots(radius, from, to, count) {
  const triangles = []
  for (let i = 0; i < count; i++) {
    const at = (x, k) => {
      const a = (i / count) * 2 * Math.PI + (k / 4) * 0.7
      return [x, radius * Math.cos(a), radius * Math.sin(a)]
    }
    for (let k = 0; k < 4; k++) triangles.push([at(from, k), at(from, k + 1), at(to, k + 1)], [at(from, k), at(to, k + 1), at(to, k)])
  }
  // Not closed, so turned by hand: every patch faces away from the axis.
  return triangles.map(([a, b, c]) => {
    const u = b.map((v, k) => v - a[k])
    const w = c.map((v, k) => v - a[k])
    const out = (u[2] * w[0] - u[0] * w[2]) * a[1] + (u[0] * w[1] - u[1] * w[0]) * a[2]
    return out < 0 ? [a, c, b] : [a, b, c]
  })
}

/**
 * A round bar along x with keyways along its +y side. `sections` are [x, radius],
 * `keyways` are { from, to, width, floor }: rounded ends, `floor` is the distance from the axis.
 */
export function keyedShaft(sections, keyways, sides = 40) {
  const half = (x) => {
    for (const { from, to, width } of keyways) {
      const r = width / 2
      if (x < from || x > to) continue
      const end = Math.max(from + r - x, x - (to - r), 0)
      return Math.sqrt(Math.max(0, r * r - end * end))
    }
    return 0
  }
  const radiusAt = (x) => {
    const i = sections.findIndex(([end]) => x < end)
    return sections[Math.max(0, i - 1)][1]
  }
  const floor = keyways[0].floor
  const rings = []
  const ring = (x, r, w) => {
    const edge = Math.asin(w / r)
    const points = []
    for (let k = 0; k <= sides; k++) {
      const a = edge + (k / sides) * (2 * Math.PI - 2 * edge)
      points.push([x, r * Math.cos(a), r * Math.sin(a)])
    }
    points.push([x, floor, -w], [x, floor, w])
    rings.push({ points, w })
  }
  sections.forEach(([x, r], i) => {
    if (i > 0) ring(x, sections[i - 1][1], 0)
    if (i < sections.length - 1) ring(x, r, 0)
  })
  for (const { from, to, width } of keyways) {
    const r = width / 2
    for (let k = 0; k <= 8; k++) {
      const d = r * (1 - Math.cos((k / 8) * (Math.PI / 2)))
      ring(from + d, radiusAt(from + d), half(from + d))
      ring(to - d, radiusAt(to - d), half(to - d))
    }
  }
  // Two rings at the same x, where the radius changes, keep their order.
  const sorted = rings.map((r, i) => ({ ...r, i })).sort((a, b) => a.points[0][0] - b.points[0][0] || a.i - b.i)
  const triangles = []
  for (let i = 0; i + 1 < sorted.length; i++) {
    const [p, q] = [sorted[i], sorted[i + 1]]
    const n = p.points.length
    // Without a keyway here, only the round part; its two edges meet.
    const last = p.w === 0 && q.w === 0 ? sides : n
    for (let k = 0; k < last; k++) {
      const [a, b, c, d] = [p.points[k], p.points[(k + 1) % n], q.points[(k + 1) % n], q.points[k]]
      triangles.push([a, b, c], [a, c, d])
    }
  }
  for (const [r, flip] of [[sorted[0], false], [sorted[sorted.length - 1], true]]) {
    const middle = [r.points[0][0], 0, 0]
    for (let k = 0; k < sides; k++) triangles.push(flip ? [middle, r.points[k], r.points[k + 1]] : [middle, r.points[k + 1], r.points[k]])
  }
  return outward(triangles)
}

/** A parallel key with round ends, lying along x, from `low` to `high` in y. */
export function parallelKey(length, width, low, high) {
  const r = width / 2
  const outline = []
  for (let k = 0; k <= 12; k++) {
    const a = -Math.PI / 2 + (k / 12) * Math.PI
    outline.push([length / 2 - r + r * Math.cos(a), r * Math.sin(a)])
  }
  for (let k = 0; k <= 12; k++) {
    const a = Math.PI / 2 + (k / 12) * Math.PI
    outline.push([-length / 2 + r + r * Math.cos(a), r * Math.sin(a)])
  }
  const triangles = []
  outline.forEach(([x, z], i) => {
    const [u, v] = outline[(i + 1) % outline.length]
    triangles.push([[x, low, z], [u, low, v], [u, high, v]], [[x, low, z], [u, high, v], [x, high, z]])
    triangles.push([[0, low, 0], [u, low, v], [x, low, z]], [[0, high, 0], [x, high, z], [u, high, v]])
  })
  return outward(triangles)
}

/** A washer or nut around the x axis, from x0 to x1, with a hole. Six sides make a nut. */
export function collar(x0, x1, inner, outer, sides = 32) {
  const around = 96
  const point = (x, r, k) => {
    const a = (k / around) * 2 * Math.PI
    // A hexagon's side is closer to the middle than its corners.
    const part = (2 * Math.PI) / sides
    const shrink = sides === 6 && r === outer ? Math.cos(part / 2) / Math.cos((((a % part) + part) % part) - part / 2) : 1
    return [x, r * shrink * Math.cos(a), r * shrink * Math.sin(a)]
  }
  const loop = [[x0, inner], [x1, inner], [x1, outer], [x0, outer]]
  const triangles = []
  loop.forEach(([x, r], i) => {
    const [u, s] = loop[(i + 1) % 4]
    for (let k = 0; k < around; k += 4) {
      const [a, b, c, d] = [point(x, r, k), point(x, r, k + 4), point(u, s, k + 4), point(u, s, k)]
      triangles.push([a, b, c], [a, c, d])
    }
  })
  return outward(triangles)
}

/**
 * A wire through some points, with its corners rounded to `bend`. Its triangles run from the first point
 * to the last, so that drawing only the first of them shows a part of the wire. `from` and `to` pick some
 * of its sides, for a stripe.
 */
export function wire(points, radius, { bend = 5, sides = 8, from = 0, to = sides } = {}) {
  const add = (a, b, k = 1) => a.map((v, i) => v + b[i] * k)
  const less = (a, b) => add(a, b, -1)
  const size = (a) => Math.hypot(...a)
  const unit = (a) => a.map((v) => v / (size(a) || 1))
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
  const line = [points[0]]
  for (let i = 1; i + 1 < points.length; i++) {
    const [p, q, r] = [points[i - 1], points[i], points[i + 1]]
    const reach = Math.min(bend, size(less(p, q)) / 2, size(less(r, q)) / 2)
    const a = add(q, unit(less(p, q)), reach)
    const b = add(q, unit(less(r, q)), reach)
    for (let k = 0; k <= 5; k++) {
      const t = k / 5
      line.push(q.map((v, j) => (1 - t) ** 2 * a[j] + 2 * t * (1 - t) * v + t ** 2 * b[j]))
    }
  }
  line.push(points.at(-1))
  // Long straight pieces are cut up, so that the wire grows evenly.
  const path = [line[0]]
  for (const next of line.slice(1)) {
    const last = path.at(-1)
    const length = size(less(next, last))
    if (length < 0.01) continue
    const pieces = Math.ceil(length / 12)
    for (let k = 1; k <= pieces; k++) path.push(last.map((v, j) => v + ((next[j] - v) * k) / pieces))
  }
  let side = null
  const rings = path.map((p, i) => {
    const along = unit(less(path[Math.min(i + 1, path.length - 1)], path[Math.max(i - 1, 0)]))
    // Carried on from the ring before, so that the wire does not twist.
    const start = side ?? (Math.abs(along[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0])
    side = unit(add(start, along, -dot(start, along)))
    const other = cross(along, side)
    return Array.from({ length: sides }, (_, k) => {
      const a = (k / sides) * 2 * Math.PI
      return add(add(p, side, radius * Math.cos(a)), other, radius * Math.sin(a))
    })
  })
  const triangles = []
  for (let i = 0; i + 1 < rings.length; i++) {
    for (let k = from; k < to; k++) {
      const [a, b, c, d] = [rings[i][k % sides], rings[i][(k + 1) % sides], rings[i + 1][(k + 1) % sides], rings[i + 1][k % sides]]
      triangles.push([a, b, c], [a, c, d])
    }
  }
  return triangles
}
