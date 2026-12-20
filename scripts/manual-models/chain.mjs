/**
 * One shelf's length of the left chain, as it is put together: ten links, the fourth with the plate
 * for the shelf arms, and the first two links of the next length, 11 and 12, to join on; with the two arms and their heat inserts; and a plate with heat inserts lying on the table, where
 * a soldering iron melts them in from above; and a bottle of threadlocker, with a drop for each screw.
 *
 *   OCCT=<folder> node scripts/manual-models/chain.mjs <Chain folder> <Drive-Chain.step> <out.glb>
 *
 * The chain folder holds the printed parts: Cain-Link, Cain-Link-Chamfer, Cain-Link-Heatinsert and
 * Cain-Link-Heatinsert-Arm-Mount. Each joint is, from the side panel inwards: the head of an M5 screw,
 * an outer plate, an inner plate, a bushing, an inner plate and an outer plate with a heat insert.
 * At the plate for the arms, a longer screw goes on into a heat insert in the arm.
 */
import { readFileSync } from "node:fs"
import { createRequire } from "node:module"
import path from "node:path"
import { writeGlb } from "./glb.mjs"
import { collar, turned, box } from "./shapes.mjs"
import { readStl, stlPart } from "./stl.mjs"

const [folder, driveChain, output] = process.argv.slice(2)
if (!output) {
  console.error("usage: node scripts/manual-models/chain.mjs <Chain folder> <Drive-Chain.step> <out.glb>")
  process.exit(2)
}

// CAD millimetres. The chain's front run, where its pins are on a vertical line.
const PITCH = 34.565
const FRONT = -395.2
const pinZ = (p) => 564.04 + (p - 4) * PITCH
/** Across the chain, from the side panel inwards. */
const X = { head: -351.5, wallInner: -345.5, bushing: -339.5, shelfInner: -332.5, shelfOuter: -326.5, plateEnd: -320.5, armPlateEnd: -318.5, armEnd: -308.5 }

/** Parts are measured from a point of their own, which they turn around. glTF: metres, y up. */
const part = (name, color, triangles, origin) => ({
  ...stlPart(name, color, triangles, (p) => {
    const [x, y, z] = p.map((v, k) => (v - origin[k]) / 1000)
    return [x, z, -y]
  }),
  origin: [origin[0] / 1000, origin[2] / 1000, -origin[1] / 1000],
})

/** Changes the order of the corners where `place` mirrors, so that the surfaces still face out. */
function placed(triangles, place, mirrors) {
  return triangles.map((t) => (mirrors ? [t[0], t[2], t[1]] : t).map(place))
}

/** A plate printed lying flat, with its holes at h1 and h2. `at(a, b, t)` places it: a along it from h1, b across, t its thickness. */
function placedPlate(file, h1, h2, at) {
  const { triangles } = readStl(path.join(folder, file))
  const length = Math.hypot(h2[0] - h1[0], h2[1] - h1[1])
  const along = [(h2[0] - h1[0]) / length, (h2[1] - h1[1]) / length]
  const place = ([u, v, t]) => {
    const a = (u - h1[0]) * along[0] + (v - h1[1]) * along[1]
    const b = (v - h1[1]) * along[0] - (u - h1[0]) * along[1]
    return at(a, b, t)
  }
  const [o, u, v, w] = [[0, 0, 0], [1, 0, 0], [0, 1, 0], [0, 0, 1]].map(place)
  const [a, b, c] = [u, v, w].map((q) => q.map((e, k) => e - o[k]))
  const turnedOver = a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0]) < 0
  return placed(triangles, place, turnedOver)
}
/** Put between two pins. `x(t)` turns its thickness into CAD x. */
const plate = (file, h1, h2, low, x) => placedPlate(file, h1, h2, (a, b, t) => [x(t), FRONT + b, pinZ(low) + a])
const LINK = [[9.07, 21.82], [41.18, 9.03]]
const ARM_PLATE = [[9.08, 9], [43.64, 9]]

const colors = {
  outer: [0.3, 0.32, 0.35],
  inner: [0.5, 0.52, 0.56],
  insertPlate: [0.2, 0.45, 0.68],
  armPlate: [0.58, 0.36, 0.7],
  bushing: [0.78, 0.78, 0.8],
  brass: [0.86, 0.66, 0.24],
  steel: [0.85, 0.86, 0.88],
  arm: [0.16, 0.17, 0.19],
}
const upright = (triangles, at) => triangles.map((t) => t.map(([x, y, z]) => [at[0] + y, at[1] + z, at[2] + x]))
const centre = (low, x) => [x, FRONT, pinZ(low) + PITCH / 2]

const parts = []
// Inner links 1, 3, 5, 7 and 9, with the chamfer of each plate towards the bushings.
for (const link of [1, 3, 5, 7, 9, 11]) {
  parts.push(
    part(`chain-plate-${link}-wall`, colors.inner, plate("Cain-Link-Chamfer x180.stl", ...LINK, link, (t) => X.wallInner + t), centre(link, X.wallInner + 3)),
    part(`chain-plate-${link}-shelf`, colors.inner, plate("Cain-Link-Chamfer x180.stl", ...LINK, link, (t) => X.shelfOuter - t), centre(link, X.shelfOuter - 3)),
  )
}
// Outer links: a plain plate against the screw heads, and one with heat inserts, or at link 4 the plate for the arms.
const BLUE_LINKS = [2, 6, 8, 10, 12]
for (const link of [2, 4, 6, 8, 10, 12]) {
  parts.push(part(`chain-plate-${link}-wall`, colors.outer, plate("Cain-Link x90.stl", ...LINK, link, (t) => X.head + t), centre(link, X.head + 3)))
}
for (const link of BLUE_LINKS) {
  parts.push(part(`chain-plate-${link}-shelf`, colors.insertPlate, plate("Cain-Link-Heatinsert x72.stl", ...LINK, link, (t) => X.plateEnd - t), centre(link, X.plateEnd - 3)))
}
parts.push(
  part("chain-arm-plate", colors.armPlate, plate("Cain-Link-Heatinsert-Arm-Mount x18.stl", ...ARM_PLATE, 4, (t) => X.shelfOuter + t), centre(4, X.shelfOuter + 4)),
)
// A bushing in each end of the inner links. Pin 11, the top of link 10, is where the next length is joined on.
for (let p = 1; p <= 12; p++) {
  const at = [X.bushing, FRONT, pinZ(p)]
  parts.push(part(`chain-bushing-${p}`, colors.bushing, collar(0, 7, 2.75, 3.75).map((t) => t.map(([x, y, z]) => [x + at[0], y + at[1], z + at[2]])), at))
}
/** M5 DIN 7985 with its head against the side panel, pointing inwards. */
const screw = (name, p, length) => {
  const at = [X.head, FRONT, pinZ(p)]
  const move = (triangles) => triangles.map((t) => t.map(([x, y, z]) => [x + at[0], y + at[1], z + at[2]]))
  return [
    part(name, colors.steel, move([...turned([[-3.7, 0], [-3.7, 2.6], [-2.9, 4.2], [-1.6, 5], [0, 5], [0, 0]], 28), ...turned([[-0.5, 0], [-0.5, 2.5], [length - 0.5, 2.5], [length, 2], [length, 0]], 20)]), at),
    part(`${name}-cross`, [0.05, 0.05, 0.06], move([...box([-3.76, -2.4, -0.45], [-3.5, 2.4, 0.45]), ...box([-3.77, -0.45, -2.4], [-3.5, 0.45, 2.4])]), at),
  ]
}
const SCREW_PINS = [2, 3, 6, 7, 8, 9, 10]
// 11 joins the two lengths; 12 is in the next length already.
parts.push(...[...SCREW_PINS, 11, 12].flatMap((p) => screw(`chain-screw-${p}`, p, 30)), ...screw("chain-long-screw-4", 4, 40), ...screw("chain-long-screw-5", 5, 40))
/** M5 x 4 x 7, flush with the outer face it is pressed in from. */
const insert = (name, p, face) => {
  const at = [face, FRONT, pinZ(p)]
  return part(name, colors.brass, collar(-4, 0, 2.5, 3.5, 16).map((t) => t.map(([x, y, z]) => [x + at[0], y + at[1], z + at[2]])), at)
}
parts.push(...BLUE_LINKS.flatMap((link) => [link, link + 1]).map((p) => insert(`chain-insert-${p}`, p, X.plateEnd)), insert("arm-insert-4", 4, X.armEnd), insert("arm-insert-5", 5, X.armEnd))

// The two arms from the CAD file. At pin 4 Shelf-Chain-Link-Arm-Top, which reaches down to the shelf below;
// at pin 5 Shelf-Chain-Link-Arm-Bottom, which reaches up to the shelf above.
const occt = await createRequire(path.resolve(process.env.OCCT ?? ".", "x.js"))("occt-import-js")()
const read = occt.ReadStepFile(new Uint8Array(readFileSync(driveChain)), { linearUnit: "millimeter", linearDeflectionType: "absolute_value", linearDeflection: 0.5, angularDeflection: 0.8 })
if (!read.success) throw new Error(`could not read ${driveChain}`)
const arms = []
const walk = (node) => {
  if (node.name.startsWith("Shelf-Chain-Link-Arms")) arms.push(...node.meshes.map((i) => read.meshes[i]))
  node.children.forEach(walk)
}
walk(read.root)
const lowest = (mesh) => Math.min(...mesh.attributes.position.array.filter((_, k) => k % 3 === 2))
const leftmost = (mesh) => Math.max(...mesh.attributes.position.array.filter((_, k) => k % 3 === 0))
const trianglesOf = (mesh) => {
  const p = mesh.attributes.position.array
  const i = mesh.index.array
  return Array.from({ length: i.length / 3 }, (_, k) => [0, 1, 2].map((j) => [p[i[k * 3 + j] * 3], p[i[k * 3 + j] * 3 + 1], p[i[k * 3 + j] * 3 + 2]]))
}
const arm = (bottom) => {
  const found = arms.find((m) => leftmost(m) < 0 && Math.abs(lowest(m) - bottom) < 2)
  if (!found) throw new Error(`no arm starts at z ${bottom} in ${driveChain}`)
  return trianglesOf(found)
}
parts.push(
  part("shelf-arm-upper", colors.arm, arm(401.3), [X.armEnd - 5, FRONT, pinZ(4)]),
  part("shelf-arm-lower", colors.arm, arm(591.1), [X.armEnd - 5, FRONT, pinZ(5)]),
)
// The top arm holds its shelf with an insert at its far end, pressed in from the side panel's side.
const SHELF_HOLE = [-445.2, 408.4]
{
  const at = [X.armEnd - 10 + 4, SHELF_HOLE[0], SHELF_HOLE[1]]
  parts.push(part("arm-insert-shelf", colors.brass, collar(-4, 0, 2.5, 3.5, 16).map((t) => t.map(([x, y, z]) => [x + at[0], y + at[1], z + at[2]])), at))
}

// The arms on the table, with the side that faces the middle of the cabinet up: the bottom arm at A,
// the top arm 80 mm further along y at B. The top arm is turned over round its long axis for its third insert, at C.
const ARMS_AT = [-330, FRONT, 470]
const TABLE_ARM_HOLE = { bottom: pinZ(5), top: pinZ(4) }
const lane = (which) => (which === "top" ? -80 : 0)
const onTable = (which) => ([x, y, z]) => [ARMS_AT[0] + z - TABLE_ARM_HOLE[which], ARMS_AT[1] + lane(which) + y - FRONT, ARMS_AT[2] + x - X.shelfOuter - 8]
const armHole = (which, along = 0, across = 0) => [ARMS_AT[0] + along, ARMS_AT[1] + lane(which) + across, ARMS_AT[2] + 10]
/** The top arm turns round this line. It is drawn turned over, as it ends up; the manual turns it back to begin with. */
const topAxis = [ARMS_AT[0], ARMS_AT[1] - 80, ARMS_AT[2] + 5]
const turnedOver = ([x, y, z]) => [x, 2 * topAxis[1] - y, 2 * topAxis[2] - z]
parts.push(
  part("table-arm-bottom", colors.arm, placed(arm(591.1), onTable("bottom"), true), armHole("bottom")),
  part("table-arm-top", colors.arm, placed(arm(401.3), (p) => turnedOver(onTable("top")(p)), true), topAxis),
  part("table-insert-a", colors.brass, upright(collar(-4, 0, 2.5, 3.5, 16), armHole("bottom")), armHole("bottom")),
  part("table-insert-b", colors.brass, upright(collar(-4, 0, 2.5, 3.5, 16), armHole("top")).map((t) => t.map(turnedOver)), topAxis),
)
// After the turn the shelf hole is mirrored across the axis.
const turnedShelfHole = armHole("top", SHELF_HOLE[1] - pinZ(4), -(SHELF_HOLE[0] - FRONT))
parts.push(
  part("table-insert-c", colors.brass, upright(collar(-4, 0, 2.5, 3.5, 16), turnedShelfHole), turnedShelfHole),
  part("arm-iron", [0.85, 0.2, 0.18], upright(turned([[0, 0], [0, 2.2], [9, 3.6], [45, 3.6], [45, 6.5], [62, 6.5], [62, 11], [190, 11], [196, 0]], 24), armHole("bottom")), armHole("bottom")),
)
console.log("C from A", turnedShelfHole.map((v, k) => (v - armHole("bottom")[k]).toFixed(1)).join(" "))

// On the table: a plate with its outer face up, its holes along x. Inserts and the iron stand on end.
const BENCH = [-330, FRONT, 480]
const benchHole = (k) => [BENCH[0] + k * PITCH, BENCH[1], BENCH[2] + 6]
parts.push(
  part("bench-plate", colors.insertPlate, placedPlate("Cain-Link-Heatinsert x72.stl", ...LINK, (a, b, t) => [BENCH[0] + a, BENCH[1] + b, BENCH[2] + 6 - t]), [BENCH[0] + PITCH / 2, BENCH[1], BENCH[2] + 3]),
  ...[0, 1].map((k) => part(`bench-insert-${k + 1}`, colors.brass, upright(collar(-4, 0, 2.5, 3.5, 16), benchHole(k)), benchHole(k))),
  // A soldering iron with its tip on the first insert.
  part("insert-iron", [0.85, 0.2, 0.18], upright(turned([[0, 0], [0, 2.2], [9, 3.6], [45, 3.6], [45, 6.5], [62, 6.5], [62, 11], [190, 11], [196, 0]], 24), benchHole(0)), benchHole(0)),
)

// Threadlocker: a drop on the end of each M5 x 30 mm screw, and the bottle, its nozzle 6 mm off the first one.
const TIP = X.head + 30
const move = (triangles, at) => triangles.map((t) => t.map(([x, y, z]) => [x + at[0], y + at[1], z + at[2]]))
for (const p of [...SCREW_PINS, 11]) {
  const at = [TIP, FRONT, pinZ(p)]
  parts.push(part(`threadlock-drop-${p}`, [0.12, 0.32, 0.86], move(turned([[0, 0], [0, 2.1], [0.9, 1.9], [1.6, 1.2], [2, 0]], 16), at), at))
}
for (const p of [4, 5]) {
  const at = [TIP + 10, FRONT, pinZ(p)]
  parts.push(part(`threadlock-drop-long-${p}`, [0.12, 0.32, 0.86], move(turned([[0, 0], [0, 2.1], [0.9, 1.9], [1.6, 1.2], [2, 0]], 16), at), at))
}
const nozzle = [TIP + 6, FRONT, pinZ(2)]
parts.push(part("threadlock-bottle", [0.78, 0.14, 0.14], move(turned([[0, 0], [0, 0.7], [7, 1.3], [10, 3.2], [13, 5.5], [16, 5.5], [17, 9], [52, 9], [52, 0]], 24), nozzle), nozzle))

for (const p of parts) console.log(p.name.padEnd(22), `${p.index.length / 3} triangles`)
console.log(writeGlb(output, parts).bytes, "bytes")
