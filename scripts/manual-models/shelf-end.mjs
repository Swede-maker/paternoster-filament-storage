/**
 * A shelf end lying on a table in front of the cabinet, with the parts that go into its bearing seat: the thin
 * printed Bearing-Washer, a 625-2RS bearing, and an M5 x 25 hex socket screw with a nut, which press the bearing in.
 * Then the same shelf end the other way up, with the three shelf tubes standing in it and a small wood screw in
 * each tube's cup: once 605 mm long, for the 75 cm cabinet, and once 855 mm, for the 100 cm one ("-wide").
 *
 * Last, the right shelf end flat on the table, the left one with its tubes upside down on top of it, and a wall
 * that both shelf ends are pushed against so that they are not twisted.
 *
 * And a filament spool lying on the hung shelf's two lower tubes, in the middle of the shelf.
 *
 *   OCCT=<folder> node scripts/manual-models/shelf-end.mjs <Shelf frame outerL v2.stl> <Bearing-Washer.stl> <out.glb> [<Shelf frame outerR v2.stl> [<Filament-Spool.step>]]
 *
 * The bearing seat is the 16 mm hole in the tab on the frame's straight side; it opens on the frame's thin side,
 * so the frame lies with that side up. Everything is drawn where it ends up: the bearing pressed in.
 */
import { readFileSync } from "node:fs"
import { createRequire } from "node:module"
import path from "node:path"
import { writeGlb } from "./glb.mjs"
import { box, collar, turned } from "./shapes.mjs"
import { readStl, stlPart } from "./stl.mjs"

const [frameFile, washerFile, output, rightFile, spoolFile] = process.argv.slice(2)
if (!output) {
  console.error("usage: node scripts/manual-models/shelf-end.mjs <Shelf frame outerL v2.stl> <Bearing-Washer.stl> <out.glb> [<Shelf frame outerR v2.stl>]")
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

/** The frame flat side down, the cups up: z is up. A turn, not a mirror. `seat` is where it is put. */
const flatAt = (seat) => ([x, y, z]) => [AT[0] + x - seat[0], AT[1] + z, AT[2] - (y - seat[1])]
const flat = flatAt(SEAT)
const washerFlat = collar(SEAT_BOTTOM - 1, SEAT_BOTTOM, 4.5, washerSize[0] / 2, 48)
const bearingFlat = [...collar(SEAT_BOTTOM - 6, SEAT_BOTTOM - 1, 2.5, 4.6, 32), ...collar(SEAT_BOTTOM - 6, SEAT_BOTTOM - 1, 6.6, 8, 48)]
const aluminium = [0.8, 0.82, 0.85]
const TUBE_LENGTHS = [[605, ""], [855, "-wide"]]

/** A shelf end flat on the table with its bearing, the tubes in its cups and a screw in each cup. */
function lyingShelfEnd(prefix, triangles, seat, cups, { tubes = true, screws = true, move = (p) => p, end = "", place = flatAt(seat) } = {}) {
  const at = (p) => move(place(p))
  const along = (list) => list.map((t) => t.map(([a, b, c]) => at([seat[0] + b, seat[1] + c, a])))
  const out = [
    part(`${prefix}-frame${end}`, [0.2, 0.22, 0.25], triangles.map((t) => t.map(at)), at([seat[0], seat[1], 0])),
    part(`${prefix}-washer${end}`, plastic, along(washerFlat), at([seat[0], seat[1], 0])),
    part(`${prefix}-bearing${end}`, steel, along(bearingFlat), at([seat[0], seat[1], 0])),
  ]
  for (const { name, at: [cx, cy], hole } of cups) {
    if (tubes) {
      for (const [length, wide] of tubes === true ? TUBE_LENGTHS : [tubes]) {
        const tube = collar(0, length, 0, TUBE, 48).map((t) => t.map(([a, b, c]) => at([cx + b, cy + c, a])))
        out.push(part(`${prefix}-tube-${name}${wide || end}`, aluminium, tube, at([cx, cy, 0])))
      }
    }
    if (!screws) continue
    // From outside the cup in towards the tube's middle: `a` out along the hole.
    const u = [Math.cos((hole * Math.PI) / 180), Math.sin((hole * Math.PI) / 180)]
    const radial = ([a, b, c]) => at([cx + a * u[0] - b * u[1], cy + a * u[1] + b * u[0], HOLE_UP + c])
    const screw = [
      ...turned([[CUP_OUTSIDE, 0], [CUP_OUTSIDE, 3], [CUP_OUTSIDE + 2, 2.6], [CUP_OUTSIDE + 2.2, 0]], 24),
      ...turned([[CUP_OUTSIDE - SCREW, 0], [CUP_OUTSIDE - SCREW + 1.5, 1.5], [CUP_OUTSIDE, 1.5], [CUP_OUTSIDE, 0]], 12),
    ].map((t) => t.map(radial))
    out.push(part(`${prefix}-screw-${name}${end}`, steel, screw, radial([CUP_OUTSIDE, 0, 0])))
  }
  return out
}

const left = readStl(frameFile)
parts.push(
  ...lyingShelfEnd("shelf-left", left.triangles, SEAT, CUPS).map((p) =>
    // Named as the step before this script had them.
    ({ ...p, name: p.name.replace("shelf-left-tube-", "shelf-tube-").replace("shelf-left-screw-", "shelf-tube-screw-") }),
  ),
)

if (rightFile) {
  // The right shelf end is the left one mirrored side to side: its cups and holes are mirrored too.
  const right = readStl(rightFile)
  const width = right.size[0]
  const mirrored = (cups) => cups.map(({ name, at: [x, y], hole }) => ({ name, at: [width - x, y], hole: 180 - hole }))
  const rightSeat = [width - SEAT[0], SEAT[1]]
  parts.push(...lyingShelfEnd("shelf-right", right.triangles, rightSeat, mirrored(CUPS), { tubes: false }))
  // The left shelf end with its tubes, turned over about the front-to-back axis onto the right one: its cups
  // then come over the right one's, and the tubes' other ends stand in them.
  for (const [length, end] of TUBE_LENGTHS) {
    const over = ([x, y, z]) => [2 * AT[0] - x, 2 * AT[1] + length - y, z]
    parts.push(...lyingShelfEnd("shelf-top", left.triangles, SEAT, CUPS, { tubes: [length, ""], move: over, end }))
  }
  // A wall, or anything straight and upright, against the straight sides of both shelf ends.
  const straight = AT[0] + width - rightSeat[0]
  parts.push(part("shelf-wall", [0.93, 0.92, 0.88], box([straight, AT[1], AT[2] - 220], [straight + 18, AT[1] + 1000, AT[2] + 160]), [straight, AT[1], AT[2]]))

  // The finished shelf hung on the first section's arms, as the chain stands built on the table; the manual
  // moves it with that joint. The bearings are on the hanger screws' axis: from the joint, millimetres in
  // towards the middle of the cabinet, the bushing 0 to 8, the bearing 8 to 13, and the screw's head against
  // the inside of the shelf end, 15.7 to 20.7.
  // The shelf ends' straight sides are up, their open sides to the front.
  const HANGER = { y: 408.4, z: 445.2, arms: -308.5 }
  const BEARING_OUT = 2.3 // the bearing's outer face is this far into the seat
  for (const [shift, end, length] of [[0, "", 605], [125, "-wide", 855]]) {
    const x = HANGER.arms - shift
    const leftAt = ([px, py, pz]) => [x + 8 - BEARING_OUT + pz, HANGER.y - (px - SEAT[0]), HANGER.z - (py - SEAT[1])]
    const rightAt = ([px, py, pz]) => [-(x + 8 - BEARING_OUT + pz), HANGER.y - (width - px - SEAT[0]), HANGER.z - (py - SEAT[1])]
    parts.push(...lyingShelfEnd("hung-shelf-left", left.triangles, SEAT, CUPS, { tubes: [length, ""], end, place: leftAt }))
    parts.push(...lyingShelfEnd("hung-shelf-right", right.triangles, rightSeat, mirrored(CUPS), { tubes: false, end, place: rightAt }))
    for (const [side, sign] of [["", 1], ["right-", -1]]) {
      const along = (list) => list.map((t) => t.map(([a, b, c]) => [sign * (x + a), HANGER.y + b, HANGER.z + c]))
      const origin = [sign * x, HANGER.y, HANGER.z]
      // Its head against the inside of the shelf end, which is 10 mm thick round the seat.
      const face = 8 - BEARING_OUT + 10
      const bolt = [...turned([[face - 25, 0], [face - 25, 2.5], [face, 2.5], [face, 0]], 16), ...turned([[face, 0], [face, 4.25], [face + 4.6, 4.25], [face + 5, 3.85], [face + 5, 0]], 32)]
      parts.push(
        part(`${side}hung-bushing${end}`, [0.86, 0.86, 0.88], along(collar(0, 8, 2.6, 4.5, 32)), origin),
        part(`${side}hung-bolt${end}`, [0.12, 0.12, 0.13], along(bolt), origin),
        part(`${side}hung-bolt-socket${end}`, [0.03, 0.03, 0.03], along(collar(face + 4.95, face + 5.02, 0, 2.3, 6)), origin),
      )
      // A bottle of threadlocker over the screw's end, nozzle down, and the drop that falls from it onto the thread.
      const tip = -8 // where on the screw the drop lands, mm along it from the joint
      const upright = (list) => list.map((t) => t.map(([a, b, c]) => [sign * (x + tip + b), HANGER.y + a, HANGER.z + c]))
      const drop = [sign * (x + tip), HANGER.y + 7, HANGER.z]
      parts.push(
        part(`${side}threadlocker-bottle${end}`, [0.8, 0.12, 0.1], upright([...turned([[9, 0], [9, 1.2], [16, 4], [16, 0]], 16), ...collar(16, 50, 0, 9, 32)]), [sign * (x + tip), HANGER.y + 9, HANGER.z]),
        part(`${side}threadlocker-drop${end}`, [0.2, 0.35, 0.9], upright(turned([[5.5, 0], [6.5, 1.2], [8.5, 0.8], [9, 0]], 12)), drop),
      )
    }
  }
}
if (rightFile && spoolFile) {
  // The spool's axis is along x, across the cabinet. It lies on tubes b and c of the hung shelf, which are
  // below the bearing, 2 x 75 mm apart: its middle is where its rim, 100 mm out, meets their tops.
  const occt = await createRequire(path.resolve(process.env.OCCT ?? ".", "x.js"))("occt-import-js")()
  const read = occt.ReadStepFile(new Uint8Array(readFileSync(spoolFile)), { linearUnit: "millimeter", linearDeflectionType: "absolute_value", linearDeflection: 0.5, angularDeflection: 0.5 })
  const HANGER = { y: 408.4, z: 445.2 }
  const hungAt = ([px, py]) => [HANGER.y - (px - SEAT[0]), HANGER.z - (py - SEAT[1])]
  const [b, c] = [hungAt(CUPS[1].at), hungAt(CUPS[2].at)]
  const half = Math.hypot(c[0] - b[0], c[1] - b[1]) / 2
  const reach = 100 + TUBE
  const middle = [(b[0] + c[0]) / 2 + Math.sqrt(reach * reach - half * half), (b[1] + c[1]) / 2]
  for (const mesh of read.meshes) {
    const p = mesh.attributes.position.array
    const lo = [Infinity, Infinity, Infinity]
    const hi = [-Infinity, -Infinity, -Infinity]
    for (let i = 0; i < p.length; i++) {
      lo[i % 3] = Math.min(lo[i % 3], p[i])
      hi[i % 3] = Math.max(hi[i % 3], p[i])
    }
    const centre = lo.map((v, k) => (v + hi[k]) / 2)
    const index = mesh.index.array
    const triangles = []
    for (let i = 0; i < index.length; i += 3) {
      triangles.push([0, 1, 2].map((j) => {
        const v = index[i + j] * 3
        return [p[v] - centre[0], middle[0] + p[v + 1] - centre[1], middle[1] + p[v + 2] - centre[2]]
      }))
    }
    parts.push(part("hung-spool", [0.95, 0.55, 0.12], triangles, [0, middle[0], middle[1]]))
  }
}
console.log(writeGlb(output, parts).bytes, "bytes")
