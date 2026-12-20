/**
 * The Hole-Guide: a sleeve that goes on the gearbox shaft and keeps it in the
 * middle of the hole in the side panel while the motor mount is screwed on.
 * Only the outside depends on the hole saw, so it is made here, in any size.
 */

/** Common hole saws, in mm. The sprocket's hub needs 25 mm at the very least. */
export const HOLE_SAWS = [25, 26, 27, 28, 29, 30, 32, 35, 38, 40]
export const DEFAULT_HOLE_SAW = 26

type Point = [x: number, y: number, z: number]
export type Triangle = [Point, Point, Point]

/** A saw cuts a little wider than its size. */
const WIDER = 0.5
const BORE = 18.5
const LENGTH = 40
/** The end that goes into the hole first is chamfered. */
const CHAMFER = 0.5
/** The slot for the 6 mm key, open at the end that is pushed onto the shaft and a little wider there. */
const SLOT = { width: 6.8, from: 9.4, lead: 1 }

/** Millimetres, standing on the chamfered end, with the slot towards -y. */
export function holeGuide(saw: number): Triangle[] {
  const outside = (saw + WIDER) / 2
  const inside = BORE / 2
  const round = 96
  const across = 8
  const half = SLOT.width / 2

  /** Counterclockwise from one edge of the slot round to the other, and then back across the slot. */
  const ring = (z: number, r: number, gap: number): Point[] => {
    const edge = Math.asin(gap / r)
    const angles = [
      ...Array.from({ length: round + 1 }, (_, k) => edge + (k / round) * (2 * Math.PI - 2 * edge)),
      ...Array.from({ length: across - 1 }, (_, k) => -edge + ((k + 1) / across) * 2 * edge),
    ]
    return angles.map((a) => [r * Math.sin(a), -r * Math.cos(a), z])
  }
  const triangles: Triangle[] = []
  const quad = (a: Point, b: Point, c: Point, d: Point) => triangles.push([a, b, c], [a, c, d])
  /** The surface between two rows of points, from point `from` to point `to`. */
  const between = (low: Point[], high: Point[], from: number, to: number) => {
    for (let k = from; k < to; k++) {
      const next = (k + 1) % low.length
      quad(low[k], low[next], high[next], high[k])
    }
  }
  const levels = [
    { z: 0, r: outside - CHAMFER, gap: half },
    { z: CHAMFER, r: outside, gap: half },
    { z: SLOT.from, r: outside, gap: half },
    { z: LENGTH - SLOT.lead, r: outside, gap: half },
    { z: LENGTH, r: outside, gap: half + SLOT.lead },
  ].map(({ z, r, gap }) => ({ outer: ring(z, r, gap), inner: ring(z, inside, gap) }))
  const all = round + across
  const slotStarts = 2

  levels.slice(1).forEach((high, i) => {
    const low = levels[i]
    const closed = i < slotStarts
    between(low.outer, high.outer, 0, closed ? all : round)
    between(high.inner, low.inner, 0, closed ? all : round)
    if (!closed) {
      quad(low.inner[0], low.outer[0], high.outer[0], high.inner[0])
      quad(low.outer[round], low.inner[round], high.inner[round], high.outer[round])
    }
  })
  const [bottom, floor, top] = [levels[0], levels[slotStarts], levels[levels.length - 1]]
  between(bottom.inner, bottom.outer, 0, all)
  between(floor.outer, floor.inner, round, all)
  between(top.outer, top.inner, 0, round)
  return triangles
}

/** A binary STL, ready for the slicer. */
export function toStl(triangles: Triangle[]): ArrayBuffer {
  const buffer = new ArrayBuffer(84 + triangles.length * 50)
  const view = new DataView(buffer)
  view.setUint32(80, triangles.length, true)
  triangles.forEach(([a, b, c], i) => {
    const u = b.map((v, k) => v - a[k])
    const w = c.map((v, k) => v - a[k])
    const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]]
    const length = Math.hypot(...n) || 1
    ;[...n.map((v) => v / length), ...a, ...b, ...c].forEach((v, k) => view.setFloat32(84 + i * 50 + k * 4, v, true))
  })
  return buffer
}
