/**
 * A shelf end lying on a table in front of the cabinet, with the parts that go into its bearing seat: the thin
 * printed Bearing-Washer, a 625-2RS bearing, and an M5 x 25 hex socket screw with a nut, which press the bearing in.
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
console.log(writeGlb(output, parts).bytes, "bytes")
