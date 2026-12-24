/**
 * A shelf end lying on a table in front of the cabinet, with the parts that go into its bearing seat: the thin
 * printed Bearing-Washer, a 625-2RS bearing, and an M5 x 25 hex socket screw with a nut, which press the bearing in.
 * Then the same shelf end the other way up, with the three shelf tubes standing in it and a small wood screw in
 * each tube's cup: once 605 mm long, for the 75 cm cabinet, and once 855 mm, for the 100 cm one ("-wide").
 *
 *   node scripts/manual-models/shelf-end.mjs <Shelf frame outerL v2.stl> <Bearing-Washer.stl> <out.glb>
 *
 * The bearing seat is the 16 mm hole in the tab on the frame's straight side; it opens on the frame's thin side,
 * so the frame lies with that side up. Everything is drawn where it ends up: the bearing pressed in.
 */
import { writeGlb } from "./glb.mjs"
import { collar, turned } from "./shapes.mjs"
import { readStl, stlPart } from "./stl.mjs"

const [frameFile, washerFile, output] = process.argv.slice(2)
if (!output) {
  console.error("usage: node scripts/manual-models/shelf-end.mjs <Shelf frame outerL v2.stl> <Bearing-Washer.stl> <out.glb>")
  process.exit(2)
}

// In the frame's STL, millimetres from its lowest corner (readStl moves it there): the seat's middle, and
// faces along z. The frame is 30 mm thick; the tab with the seat is the 10 mm from its thin side.
const SEAT = [12.5, 88.3]
const FACE = 30 // the side that lies on the table
const SEAT_BOTTOM = 8.3
const TAB = 10
// In the model, millimetres: on a table in front of the cabinet, the seat's middle at x = 0.
const AT = [-110, -256, 850]

/** The frame turned over, its seat up: z down onto the table. A turn, not a mirror. */
const onTable = ([x, y, z]) => [AT[0] + x - SEAT[0], AT[1] + FACE - z, AT[2] + y - SEAT[1]]
/** Up the seat's axis from the table, `a` along it. */
const up = (a, b, c) => [AT[0] + b, AT[1] + a, AT[2] + c]
const seat = (a) => up(a, 0, 0)

const part = (name, color, triangles, origin) => ({ ...stlPart(name, color, triangles, (p) => p.map((v, k) => (v - origin[k]) / 1000)), origin: origin.map((v) => v / 1000) })
const alongSeat = (triangles) => triangles.map((t) => t.map(([a, b, c]) => up(a, b, c)))

const bottom = FACE - SEAT_BOTTOM // height of the seat's bottom over the table
const washerTop = bottom + 1
const bearingTop = washerTop + 5

const frame = readStl(frameFile).triangles.map((t) => t.map(onTable))
// The washer's own file is a flat ring lying on its side; it is drawn as the ring it is, in the seat.
const washerSize = readStl(washerFile).size
const washer = alongSeat(collar(bottom, washerTop, 4.5, washerSize[0] / 2, 48))

const steel = [0.72, 0.74, 0.77]
const black = [0.08, 0.08, 0.09]
const plastic = [0.85, 0.47, 0.2]

const parts = [
  part("shelf-end-frame", [0.2, 0.22, 0.25], frame, seat(bottom)),
  part("shelf-end-washer", plastic, washer, seat(washerTop)),
  part("shelf-end-bearing", steel, alongSeat([...collar(washerTop, bearingTop, 2.5, 4.6, 32), ...collar(washerTop, bearingTop, 6.6, 8, 48)]), seat(bearingTop)),
  part("shelf-end-bearing-seal", black, alongSeat(collar(bearingTop - 0.6, bearingTop - 0.3, 4.6, 6.6, 48)), seat(bearingTop)),
  // The screw from above, its head on the bearing; the nut under the tab.
  part(
    "shelf-end-screw",
    steel,
    alongSeat([...turned([[bearingTop, 0], [bearingTop, 4.25], [bearingTop + 5, 4.25], [bearingTop + 5, 0]], 32), ...turned([[bearingTop - 25, 0], [bearingTop - 25, 2.5], [bearingTop, 2.5], [bearingTop, 0]], 16)]),
    seat(bearingTop),
  ),
  part("shelf-end-screw-socket", black, alongSeat(collar(bearingTop + 5, bearingTop + 5.05, 0, 2.3, 6)), seat(bearingTop)),
  part("shelf-end-nut", steel, alongSeat(collar(FACE - TAB - 4, FACE - TAB, 2.5, 4.62, 6)), seat(FACE - TAB)),
]

// The tubes' cups, from the frame's lowest corner like SEAT: their middles, and the way the small screw hole
// through each cup points (degrees, in the STL's x-y plane). The hole is 20 mm up from the flat side, in the
// cup's middle; the cups go 20 mm up from the 10 mm thick frame, and the tubes go right through.
const CUPS = [
  { name: "a", at: [20.9, 201.9], hole: 90 },
  { name: "b", at: [200.5, 164.2], hole: 60 },
  { name: "c", at: [200.9, 13.7], hole: -50 },
]
const TUBE = 10 // radius, mm
const CUP_OUTSIDE = 12.8
const HOLE_UP = 20
const SCREW = 10 // a 3 x 10 mm wood screw

/** The frame flat side down, the cups up: z is up. A turn, not a mirror. */
const flat = ([x, y, z]) => [AT[0] + x - SEAT[0], AT[1] + z, AT[2] - (y - SEAT[1])]
const flatSeat = (a) => flat([SEAT[0], SEAT[1], a])
const lyingFrame = readStl(frameFile).triangles.map((t) => t.map(flat))
const washerFlat = collar(SEAT_BOTTOM - 1, SEAT_BOTTOM, 4.5, washerSize[0] / 2, 48)
const bearingFlat = [...collar(SEAT_BOTTOM - 6, SEAT_BOTTOM - 1, 2.5, 4.6, 32), ...collar(SEAT_BOTTOM - 6, SEAT_BOTTOM - 1, 6.6, 8, 48)]
const alongFlatSeat = (triangles) => triangles.map((t) => t.map(([a, b, c]) => flat([SEAT[0] + b, SEAT[1] + c, a])))
parts.push(
  part("shelf-left-frame", [0.2, 0.22, 0.25], lyingFrame, flatSeat(0)),
  part("shelf-left-washer", plastic, alongFlatSeat(washerFlat), flatSeat(0)),
  part("shelf-left-bearing", steel, alongFlatSeat(bearingFlat), flatSeat(0)),
)
const aluminium = [0.8, 0.82, 0.85]
for (const { name, at, hole } of CUPS) {
  const [cx, cy] = at
  const centre = (a) => flat([cx, cy, a])
  for (const [length, end] of [[605, ""], [855, "-wide"]]) {
    // Up from the table, through the frame and the cup.
    const tube = collar(0, length, 0, TUBE, 48).map((t) => t.map(([a, b, c]) => flat([cx + b, cy + c, a])))
    parts.push(part(`shelf-tube-${name}${end}`, aluminium, tube, centre(0)))
  }
  // From outside the cup in towards the tube's middle: `a` out along the hole.
  const u = [Math.cos((hole * Math.PI) / 180), Math.sin((hole * Math.PI) / 180)]
  const radial = ([a, b, c]) => flat([cx + a * u[0] - b * u[1], cy + a * u[1] + b * u[0], HOLE_UP + c])
  const screw = [
    ...turned([[CUP_OUTSIDE, 0], [CUP_OUTSIDE, 3], [CUP_OUTSIDE + 2, 2.6], [CUP_OUTSIDE + 2.2, 0]], 24),
    ...turned([[CUP_OUTSIDE - SCREW, 0], [CUP_OUTSIDE - SCREW + 1.5, 1.5], [CUP_OUTSIDE, 1.5], [CUP_OUTSIDE, 0]], 12),
  ].map((t) => t.map(radial))
  parts.push(part(`shelf-tube-screw-${name}`, steel, screw, radial([CUP_OUTSIDE, 0, 0])))
}
console.log(writeGlb(output, parts).bytes, "bytes")
