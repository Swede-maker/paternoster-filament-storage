/**
 * The Axle-Cover: a tube glued over the sprocket's hub. Its end reaches past the hub,
 * over the key on the gearbox shaft, and a flat inside it keeps the key from sliding out.
 * Only the outside depends on the hole saw, so it is made here, in any size.
 */
import type { Triangle } from "./hole-guide"

type Point = Triangle[number]

/** The tube is this much wider than the saw, which cuts about half a millimetre wider. */
const WIDER = 0.2
/** Over the hub, which is 24.2 mm. */
const INSIDE = 24.32
const LENGTH = 30
/** Just above the 6 mm key, which stands 11.5 mm from the middle of the shaft. */
const FLAT = { distance: 11.77, half: 3.05, length: 8.5 }

/** Millimetres, standing on the end with the flat inside, the flat towards -y. */
export function axleCover(saw: number): Triangle[] {
  const outside = (saw + WIDER) / 2
  const inside = INSIDE / 2
  const edge = Math.asin(FLAT.half / inside)
  const round = 96
  const across = 8
  // The same angles at every ring: round the tube from one end of the flat to the other, then across it.
  const angles = [
    ...Array.from({ length: round + 1 }, (_, k) => edge + (k / round) * (2 * Math.PI - 2 * edge)),
    ...Array.from({ length: across - 1 }, (_, k) => -edge + ((k + 1) / across) * 2 * edge),
  ]
  const circle = (r: number, z: number): Point[] => angles.map((a) => [r * Math.sin(a), -r * Math.cos(a), z])
  /** The inside where the flat is: its two ends and the points across it lie on the flat. */
  const flattened = (z: number): Point[] =>
    circle(inside, z).map(([x, y], k) => [x, k === 0 || k >= round ? -FLAT.distance : y, z])

  const triangles: Triangle[] = []
  const same = (a: Point, b: Point) => a.every((v, k) => Math.abs(v - b[k]) < 1e-9)
  const add = (a: Point, b: Point, c: Point) => {
    if (!same(a, b) && !same(b, c) && !same(a, c)) triangles.push([a, b, c])
  }
  /** The surface from one ring to another, facing to the right of the way it goes up. */
  const between = (low: Point[], high: Point[]) =>
    low.forEach((_, k) => {
      const next = (k + 1) % low.length
      add(low[k], low[next], high[next])
      add(low[k], high[next], high[k])
    })

  const outerLow = circle(outside, 0)
  const outerHigh = circle(outside, LENGTH)
  const flatLow = flattened(0)
  const flatHigh = flattened(FLAT.length)
  const roundLow = circle(inside, FLAT.length)
  const roundHigh = circle(inside, LENGTH)
  between(outerLow, outerHigh)
  between(flatHigh, flatLow)
  between(roundHigh, roundLow)
  // The step at the end of the flat, facing up, from the flat out to the round inside.
  between(roundLow, flatHigh)
  // The two ends.
  between(flatLow, outerLow)
  between(outerHigh, roundHigh)
  return triangles
}
