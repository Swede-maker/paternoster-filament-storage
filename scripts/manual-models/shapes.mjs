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
