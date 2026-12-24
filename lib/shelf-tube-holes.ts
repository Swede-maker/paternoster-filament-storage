/**
 * The shelf ends for shelf tubes of another thickness. Each shelf end has three cups that the tubes go
 * through; their holes are made for 20 mm tubes, 20.53 mm across. Here every hole is made wider or
 * narrower by the same amount as the tube, so the tube fits just as before.
 *
 * Only the points of the mesh are moved, out from or in towards the middle of each hole. The hole moves
 * by the whole difference, and the wall around it takes up the change smoothly, out to the outside of
 * the cup, which stays where it is. Nothing is added or removed, so the slicer gets a part that is
 * closed just like the original. The cup wall is 3.2 mm thick with a 20 mm tube, 2.2 mm with 22 mm.
 */

export const TUBE_SIZES = [18, 19, 20, 21, 22]
export const DEFAULT_TUBE = 20

/** The left shelf end as it is in the STL file: the holes' middles from the corner of its box, in mm. */
const CUPS_LEFT = [
  { x: 21.006, y: 202.058, r: 10.265 },
  { x: 200.497, y: 164.201, r: 10.272 },
  { x: 201.007, y: 13.511, r: 10.267 },
]
/** The right shelf end is the left one mirrored side to side. Its box is this wide. */
const WIDTH = 242.891
/** Out to here from the middle the wall gives way; the outside of the cup is at about 13.5 mm. */
const OUTSIDE = 13.3

/** The STL of a shelf end with its tube holes made for `tube` mm tubes. `side` is the file's L or R. */
export function shelfEndForTube(stl: ArrayBuffer, side: "L" | "R", tube: number): ArrayBuffer {
  const out = stl.slice(0)
  const delta = (tube - DEFAULT_TUBE) / 2
  if (delta === 0) return out
  const view = new DataView(out)
  const count = view.getUint32(80, true)
  const at = (t: number, k: number) => 84 + t * 50 + 12 + k * 4

  // The corner of the box round the part, which the holes are measured from.
  let minX = Infinity
  let minY = Infinity
  for (let t = 0; t < count; t++) {
    for (let p = 0; p < 3; p++) {
      minX = Math.min(minX, view.getFloat32(at(t, p * 3), true))
      minY = Math.min(minY, view.getFloat32(at(t, p * 3 + 1), true))
    }
  }
  const cups = CUPS_LEFT.map(({ x, y, r }) => ({ x: minX + (side === "R" ? WIDTH - x : x), y: minY + y, r }))

  for (let t = 0; t < count; t++) {
    for (let p = 0; p < 3; p++) {
      const x = view.getFloat32(at(t, p * 3), true)
      const y = view.getFloat32(at(t, p * 3 + 1), true)
      for (const cup of cups) {
        const dx = x - cup.x
        const dy = y - cup.y
        const d = Math.hypot(dx, dy)
        if (d >= OUTSIDE || d < 1e-6) continue
        // All of the difference at the hole, none at the outside, and smoothly in between.
        const u = Math.min(1, Math.max(0, (d - cup.r) / (OUTSIDE - cup.r)))
        const moved = d + delta * (1 - u * u * (3 - 2 * u))
        view.setFloat32(at(t, p * 3), cup.x + (dx * moved) / d, true)
        view.setFloat32(at(t, p * 3 + 1), cup.y + (dy * moved) / d, true)
        break
      }
    }
    // The facet's normal, for the points as they are now.
    const point = (p: number) => [0, 1, 2].map((k) => view.getFloat32(at(t, p * 3 + k), true))
    const [a, b, c] = [point(0), point(1), point(2)]
    const u = b.map((v, k) => v - a[k])
    const w = c.map((v, k) => v - a[k])
    const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]]
    const length = Math.hypot(...n) || 1
    n.forEach((v, k) => view.setFloat32(84 + t * 50 + k * 4, v / length, true))
  }
  return out
}
