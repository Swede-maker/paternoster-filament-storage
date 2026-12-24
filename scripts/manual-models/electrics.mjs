/**
 * The electrics box, as it is put together on a table in front of the cabinet: the printed frame,
 * the power supplies, the two motor drives, and the rack with the ESP32, the Raspberry Pi and the
 * opto module for the sensors.
 *
 *   OCCT=<folder> node scripts/manual-models/electrics.mjs <Electric Rack.step> <opto module.step> <SN04-N sensor.step> <Back.step> <out.glb>
 *
 * The STEP file is the whole "Electric Rack" design exported from the CAD program, so every part
 * is in its place. The opto module is a mesh in the CAD file, which STEP leaves out, so it
 * comes from a STEP file of its own, and so does the back panel, with the slots the cables come in through. The heat inserts, screws and tools are drawn here too,
 * and the wires, which run as wires.mjs says.
 */
import { readFileSync } from "node:fs"
import { createRequire } from "node:module"
import path from "node:path"
import { writeGlb } from "./glb.mjs"
import { box, collar, turned, wire } from "./shapes.mjs"
import { stlPart } from "./stl.mjs"
import { HOUSINGS, WIRES } from "./wires.mjs"

const [input, optoInput, sensorInput, backInput, output, bodyInput, frontInput] = process.argv.slice(2)
if (!output) {
  console.error("usage: OCCT=<folder> node scripts/manual-models/electrics.mjs <Electric Rack.step> <opto module.step> <SN04-N sensor.step> <Back.step> <out.glb> [<Frame-Body.step> [<Front.step>]]")
  process.exit(2)
}

const occt = await createRequire(path.resolve(process.env.OCCT ?? ".", "x.js"))("occt-import-js")()
const readStep = (file, deflection = 1.2, angle = 1) => {
  const result = occt.ReadStepFile(new Uint8Array(readFileSync(file)), {
    linearUnit: "millimeter",
    linearDeflectionType: "absolute_value",
    linearDeflection: deflection,
    angularDeflection: angle,
  })
  if (!result.success) throw new Error(`could not read ${file}`)
  return result
}
const { root, meshes } = readStep(input)

/** CAD millimetres, Z up, to glTF metres, Y up: on the floor, in front of the cabinet. */
const FLOOR = -1.006
const BOTTOM = -18
const IN_FRONT = 0.8
const toModel = ([x, y, z]) => [x / 1000, FLOOR + (z - BOTTOM) / 1000, IN_FRONT - y / 1000]

const colors = {
  printed: [0.24, 0.26, 0.29],
  rack: [0.42, 0.45, 0.5],
  supply: [0.78, 0.79, 0.8],
  drive: [0.78, 0.16, 0.14],
  pi: [0.15, 0.5, 0.28],
  esp32: [0.12, 0.12, 0.14],
  wago: [0.9, 0.55, 0.15],
}

const allMeshes = (node) => [...node.meshes, ...node.children.flatMap(allMeshes)]
const centreX = (ids) => {
  let lo = Infinity
  let hi = -Infinity
  for (const i of ids) {
    const a = meshes[i].attributes.position.array
    for (let k = 0; k < a.length; k += 3) {
      lo = Math.min(lo, a[k])
      hi = Math.max(hi, a[k])
    }
  }
  return (lo + hi) / 2
}
const lowestZ = (i) => {
  const a = meshes[i].attributes.position.array
  let lo = Infinity
  for (let k = 2; k < a.length; k += 3) lo = Math.min(lo, a[k])
  return lo
}

/** The triangles of some meshes, in CAD millimetres, leaving out meshes smaller than `smallest` across. */
function trianglesOf(ids, smallest = 0, from = meshes) {
  const triangles = []
  for (const i of ids) {
    const p = from[i].attributes.position.array
    const at = (v) => [p[3 * v], p[3 * v + 1], p[3 * v + 2]]
    const lo = [Infinity, Infinity, Infinity]
    const hi = [-Infinity, -Infinity, -Infinity]
    for (let k = 0; k < p.length; k++) {
      lo[k % 3] = Math.min(lo[k % 3], p[k])
      hi[k % 3] = Math.max(hi[k % 3], p[k])
    }
    if (Math.hypot(...hi.map((v, k) => v - lo[k])) < smallest) continue
    const index = from[i].index.array
    for (let k = 0; k < index.length; k += 3) triangles.push([at(index[k]), at(index[k + 1]), at(index[k + 2])])
  }
  return triangles
}

/** Fewer triangles: corners closer than `cell` mm become one, and triangles that shrink away are dropped. */
function simplified(triangles, cell) {
  if (!cell) return triangles
  const snap = (q) => q.map((v) => Math.round(v / cell) * cell)
  const seen = new Set()
  const kept = []
  for (const t of triangles) {
    const s = t.map(snap)
    const keys = s.map((q) => q.join())
    if (keys[0] === keys[1] || keys[1] === keys[2] || keys[0] === keys[2]) continue
    const key = [...keys].sort().join("|")
    if (seen.has(key)) continue
    seen.add(key)
    kept.push(s)
  }
  return kept
}

/** One part from some meshes, measured from the middle of its bounding box. */
function part(name, color, ids, { cell = 0, smallest = 0 } = {}) {
  const p = stlPart(name, color, simplified(trianglesOf(ids, smallest), cell), toModel)
  const lo = [Infinity, Infinity, Infinity]
  const hi = [-Infinity, -Infinity, -Infinity]
  p.position.forEach((v, i) => {
    lo[i % 3] = Math.min(lo[i % 3], v)
    hi[i % 3] = Math.max(hi[i % 3], v)
  })
  const origin = lo.map((v, k) => (v + hi[k]) / 2)
  return { ...p, origin, position: p.position.map((v, i) => v - origin[i % 3]) }
}

/** The second of a pair is the same part, turned the same way, in another place. */
const copy = (name, of, ids) => ({ name, copyOf: of, origin: part(name, [0, 0, 0], ids).origin })

const rack = root.children.find((c) => c.name === "Electric Rack") ?? root
const byName = (start) => rack.children.filter((c) => c.name.startsWith(start))
const one = (start) => {
  const [node] = byName(start)
  if (!node) throw new Error(`no ${start} in ${input}`)
  return allMeshes(node)
}
/** Two of the same, the one at the smaller x, the left one from the front, first. */
const pair = (start) => {
  const nodes = byName(start).map(allMeshes)
  if (nodes.length !== 2) throw new Error(`expected two of ${start}, found ${nodes.length}`)
  return nodes.sort((a, b) => centreX(a) - centreX(b))
}

// The three small holders are bodies of the design itself, put together in one compound; told apart by height.
const holders = allMeshes(rack.children.find((c) => c.name === "COMPOUND")).sort((a, b) => lowestZ(a) - lowestZ(b))
if (holders.length !== 3) throw new Error(`expected the ESP32, Pi and opto holders, found ${holders.length} bodies`)
const [esp32Holder, piHolder, optoHolder] = holders

const [supplyB, supplyA] = pair("LE-350-60")
const [driveB, driveA] = pair("CL86Y")
// The ESP32 sits with its USB-C port to the back of the box, the other way round than in the CAD file.
// Its holes are the same distance from the middle on every side, so it is turned about that.
const ESP_MIDDLE = toModel([8.52, 31.16, 0])
const turnedRound = (p) => ({
  ...p,
  origin: [2 * ESP_MIDDLE[0] - p.origin[0], p.origin[1], 2 * ESP_MIDDLE[2] - p.origin[2]],
  position: p.position.map((v, i) => (i % 3 === 1 ? v : -v)),
})
// The USB-C port is the only body of about 8.9 x 6.8 x 4.1 mm.
const espUsb = one("esp32").find((i) => {
  const p = trianglesOf([i]).flat()
  const size = [0, 1, 2].map((k) => Math.max(...p.map((q) => q[k])) - Math.min(...p.map((q) => q[k])))
  return [8.9, 6.8, 4.1].every((v, k) => Math.abs(size[k] - v) < 0.5)
})
if (espUsb === undefined) throw new Error("no USB-C port on the ESP32")
const parts = [
  part("elec-frame", colors.printed, one("Frame-Electronic")),
  part("elec-supply-60-a", colors.supply, supplyA, { cell: 1 }),
  copy("elec-supply-60-b", "elec-supply-60-a", supplyB),
  part("elec-supply-24", colors.supply, one("PS MW LRS-100-24"), { cell: 1.2 }),
  part("elec-supply-5", colors.supply, one("EA50-5V"), { cell: 0.6 }),
  part("elec-drive-a", colors.drive, driveA, { cell: 1, smallest: 4 }),
  copy("elec-drive-b", "elec-drive-a", driveB),
  part("elec-pcb-rack", colors.rack, one("PCB-Rack")),
  part("elec-esp32-holder", colors.printed, [esp32Holder]),
  part("elec-pi-holder", colors.printed, [piHolder]),
  part("elec-opto-holder", colors.printed, [optoHolder]),
  turnedRound(part("elec-esp32", colors.esp32, one("esp32").filter((i) => i !== espUsb), { cell: 0.5, smallest: 6 })),
  turnedRound(part("elec-esp32-usb", [0.72, 0.73, 0.75], [espUsb], { cell: 0.3 })),
  part("elec-pi", colors.pi, one("Raspberry-Pi-5"), { cell: 0.8, smallest: 4 }),
  part("elec-wago", colors.wago, one("WAGO")),
]

/** Some triangles in CAD millimetres as a part, measured from the middle of its bounding box. */
const drawn = (name, color, triangles) => {
  const p = stlPart(name, color, triangles, toModel)
  const lo = [0, 1, 2].map((k) => Math.min(...Array.from(p.position).filter((_, i) => i % 3 === k)))
  const hi = [0, 1, 2].map((k) => Math.max(...Array.from(p.position).filter((_, i) => i % 3 === k)))
  const origin = lo.map((v, k) => (v + hi[k]) / 2)
  return { ...p, origin, position: p.position.map((v, i) => v - origin[i % 3]) }
}

// The opto module: a 2-channel PC817 board with holes 32 x 23 mm apart, on the four posts of its holder at the end towards -y.
const opto = readStep(optoInput)
const optoNode = opto.root.children[0]
const optoAt = ([x, y, z]) => [x - 10.48, y - 18, z + 135]
const optoPart = (name, color, which) => {
  const ids = optoNode.children.filter((c) => which.test(c.name)).flatMap(allMeshes)
  if (!ids.length) throw new Error(`no ${which} in ${optoInput}`)
  return drawn(name, color, simplified(trianglesOf(ids, 0, opto.meshes), 0.3).map((t) => t.map(optoAt)))
}
parts.push(
  optoPart("elec-opto", [0.05, 0.3, 0.66], /^COMPOUND$/),
  optoPart("elec-opto-terminals", [0.2, 0.62, 0.36], /^J\d/),
  optoPart("elec-opto-chips", [0.9, 0.9, 0.9], /^U\d/),
  optoPart("elec-opto-small", [0.16, 0.17, 0.19], /^(H|R|LED)\d/),
)

/** Something drawn along x, stood on end at a point of the box, which it is measured from and turns around. */
const upright = (name, color, triangles, at) => {
  const origin = toModel(at)
  const p = stlPart(name, color, triangles.map((t) => t.map(([x, y, z]) => [at[0] + y, at[1] + z, at[2] + x])), toModel)
  return { ...p, origin, position: p.position.map((v, i) => v - origin[i % 3]) }
}
const again = (name, of, at) => ({ name, copyOf: of, origin: toModel(at) })

const IRON = turned([[0, 0], [0, 1.6], [9, 3], [45, 3], [45, 6.5], [62, 6.5], [62, 11], [190, 11], [196, 0]], 24)
// M3 x 5 x 4 mm heat inserts, flush with the top of the beams. lib/electrics-steps.ts has the same places for the iron.
const INSERTS = [[-84.5, -86.3], [-58.1, -79], [-58.1, -37], [-84.5, -29.6], [-3.9, -25.6], [118.6, -110.6]].map(([x, y]) => [x, y, 26])
parts.push(
  upright("elec-insert-1", [0.86, 0.66, 0.24], collar(-4, 0, 1.5, 2.5, 16), INSERTS[0]),
  ...INSERTS.slice(1).map((at, i) => again(`elec-insert-${i + 2}`, "elec-insert-1", at)),
  upright("elec-iron", [0.85, 0.2, 0.18], IRON, INSERTS[0]),
)

// The screws of the 60 V supplies go up through the bottom of the frame: 1 to 4 in T1, 5 to 8 in T2.
const SCREWS = [[43, 94], [-77, -26]].flatMap(([a, b]) => [[a, -102.1], [b, -102.1], [b, 47.7], [a, 47.7]]).map(([x, y]) => [x, y, BOTTOM])
const cross = [...box([-2.66, -2, -0.4], [-2.4, 2, 0.4]), ...box([-2.67, -0.4, -2], [-2.4, 0.4, 2])]
parts.push(
  upright("elec-screw-1", [0.85, 0.86, 0.88], [...turned([[-2.6, 0], [-2.6, 2.6], [-1.6, 3.8], [0, 3.8], [0, 0]], 24), ...turned([[-0.5, 0], [-0.5, 2], [7.5, 2], [8, 0]], 16)], SCREWS[0]),
  upright("elec-screw-1-cross", [0.05, 0.05, 0.06], cross, SCREWS[0]),
  ...SCREWS.slice(1).flatMap((at, i) => [again(`elec-screw-${i + 2}`, "elec-screw-1", at), again(`elec-screw-${i + 2}-cross`, "elec-screw-1-cross", at)]),
  upright("elec-screwdriver", [0.9, 0.45, 0.1], turned([[-2.5, 0], [-2.5, 1], [-6, 2.5], [-80, 2.5], [-80, 9], [-165, 9], [-170, 0]], 20), SCREWS[0]),
)

// M3 x 8 mm socket head screws, down into the inserts: 1 to 4 hold T4, 5 and 6 hold T3. Their heads sit on the feet of the supplies.
const FEET = [28, 27, 27, 28, 27, 27]
const M3 = INSERTS.map(([x, y], i) => [x, y, FEET[i]])
parts.push(
  upright("elec-m3-1", [0.2, 0.21, 0.23], [...turned([[0, 0], [0, 2.75], [3, 2.75], [3, 0]], 24), ...turned([[-8, 0], [-8, 1.5], [0.5, 1.5], [0.5, 0]], 16)], M3[0]),
  upright("elec-m3-1-socket", [0.03, 0.03, 0.04], turned([[2.5, 0], [2.5, 1.45], [3.05, 1.45], [3.05, 0]], 6), M3[0]),
  ...M3.slice(1).flatMap((at, i) => [again(`elec-m3-${i + 2}`, "elec-m3-1", at), again(`elec-m3-${i + 2}-socket`, "elec-m3-1-socket", at)]),
  upright("elec-hex-key", [0.94, 0.45, 0.1], [...turned([[1.2, 0], [1.2, 1.4], [70, 1.4], [70, 0]], 6), ...box([67.5, -1.25, -1.25], [70, 24, 1.25])], M3[0]),
)

/** The same as upright, but drawn from the front of the box to its back. */
const toBack = (name, color, triangles, at) => {
  const origin = toModel(at)
  const p = stlPart(name, color, triangles.map((t) => t.map(([x, y, z]) => [at[0] + z, at[1] + x, at[2] + y])), toModel)
  return { ...p, origin, position: p.position.map((v, i) => v - origin[i % 3]) }
}
// M4 x 12 mm socket head screws and nuts for the drives: 1 and 2 below, left and right, then 3 and 4 on top.
// The slots of a drive are open at the ends, so it comes down over the lower screws, which stay 1 mm out.
const DRIVE_HOLES = [[-75.8, 41.2], [64.2, 41.2], [-75.8, 179.9], [64.2, 179.9]]
const M4 = DRIVE_HOLES.map(([x, z], i) => [x, i < 2 ? 78.4 : 79.4, z])
const NUTS = DRIVE_HOLES.map(([x, z]) => [x, 86.4, z])
parts.push(
  toBack("elec-m4-1", [0.2, 0.21, 0.23], [...turned([[-4, 0], [-4, 3.5], [0, 3.5], [0, 0]], 24), ...turned([[-0.5, 0], [-0.5, 2], [12, 2], [12, 0]], 16)], M4[0]),
  toBack("elec-m4-1-socket", [0.03, 0.03, 0.04], turned([[-4.05, 0], [-4.05, 1.73], [-3.5, 1.73], [-3.5, 0]], 6), M4[0]),
  ...M4.slice(1).flatMap((at, i) => [again(`elec-m4-${i + 2}`, "elec-m4-1", at), again(`elec-m4-${i + 2}-socket`, "elec-m4-1-socket", at)]),
  toBack("elec-nut-1", [0.86, 0.87, 0.89], collar(0, 3.2, 2, 4.04, 6), NUTS[0]),
  ...NUTS.slice(1).map((at, i) => again(`elec-nut-${i + 2}`, "elec-nut-1", at)),
  toBack("elec-hex-key-3", [0.94, 0.45, 0.1], [...turned([[-78, 0], [-78, 1.7], [-2, 1.7], [-2, 0]], 6), ...box([-78, 0, -1.5], [-75, 24, 1.5])], M4[0]),
)

// The same inserts in the back of the PCB rack, where the screws through the back of the frame go in.
const RACK_INSERTS = [[47.62, 22.71], [-30.58, 22.71], [-27.48, 126.74], [44.53, 110.23]].map(([x, z]) => [x, 82.9, z])
parts.push(
  toBack("elec-rack-insert-1", [0.86, 0.66, 0.24], collar(-4, 0, 1.5, 2.5, 16), RACK_INSERTS[0]),
  ...RACK_INSERTS.slice(1).map((at, i) => again(`elec-rack-insert-${i + 2}`, "elec-rack-insert-1", at)),
  toBack("elec-rack-iron", [0.85, 0.2, 0.18], IRON, RACK_INSERTS[0]),
)

// The holders of the three boards. Their holes, in the same order as in lib/electrics-steps.ts: round from the front left.
const corners = (x0, x1, y0, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]]
const ESP_HOLES = corners(-3.08, 20.12, 7.66, 54.66)
const PI_HOLES = corners(-15.98, 33.02, 10.39, 68.39)
const OPTO_HOLES = corners(-7.48, 24.52, -44, -21)
const on = (holes, z) => holes.map(([x, y]) => [x, y, z])
parts.push(
  // The ESP32's go in from underneath, up to the shoulder in the hole; the others are flush with the top.
  ...on(ESP_HOLES, 40.66).map((at, i) => again(`elec-esp-insert-${i + 1}`, "elec-insert-1", at)),
  ...on(PI_HOLES, 83.6).map((at, i) => again(`elec-pi-insert-${i + 1}`, "elec-insert-1", at)),
  ...on(OPTO_HOLES, 135).map((at, i) => again(`elec-opto-insert-${i + 1}`, "elec-insert-1", at)),
  upright("elec-esp-iron", [0.85, 0.2, 0.18], IRON.map((t) => t.map(([x, y, z]) => [-4 - x, -y, z])), on(ESP_HOLES, 40.66)[0]),
  again("elec-pi-iron", "elec-iron", on(PI_HOLES, 83.6)[0]),
  again("elec-opto-iron", "elec-iron", on(OPTO_HOLES, 135)[0]),
)
// The other places on the opto module's holder, marked with a frame that lies on top of their holes.
for (const i of [0, 1, 2]) {
  const [x0, x1, y0, y1] = [-13, 30, -17 + 31 * i, 14 + 31 * i]
  parts.push(drawn(`elec-opto-extra-${i + 1}`, [0.95, 0.65, 0.1], [
    ...box([x0, y0 + 0.8, 135.1], [x1, y0 + 2, 135.9]),
    ...box([x0, y1 - 2, 135.1], [x1, y1 - 0.8, 135.9]),
    ...box([x0, y0 + 2, 135.1], [x0 + 1.2, y1 - 2, 135.9]),
    ...box([x1 - 1.2, y0 + 2, 135.1], [x1, y1 - 2, 135.9]),
  ]))
}
// Screws on top of the boards: M3 x 12 mm for the ESP32, M3 x 6 mm button head for the Pi, M3 x 8 mm for the opto module.
const socket = (r, top) => turned([[top - 1.3, 0], [top - 1.3, r], [top + 0.05, r], [top + 0.05, 0]], 6)
const boardScrews = (name, triangles, hex, places) =>
  places.flatMap((at, i) =>
    i === 0
      ? [upright(`${name}-1`, [0.2, 0.21, 0.23], triangles, at), upright(`${name}-1-socket`, [0.03, 0.03, 0.04], hex, at)]
      : [again(`${name}-${i + 1}`, `${name}-1`, at), again(`${name}-${i + 1}-socket`, `${name}-1-socket`, at)],
  )
const shank = (length) => turned([[-length, 0], [-length, 1.5], [0.5, 1.5], [0.5, 0]], 16)
const onEsp = on(ESP_HOLES, 48.26)
const onPi = on(PI_HOLES, 85)
const onOpto = on(OPTO_HOLES, 136.6)
parts.push(
  ...boardScrews("elec-esp-screw", [...turned([[0, 0], [0, 2.75], [3, 2.75], [3, 0]], 24), ...shank(12)], socket(1.45, 3), onEsp),
  ...boardScrews("elec-pi-screw", [...turned([[0, 0], [0, 2.85], [0.5, 2.8], [1.2, 2.2], [1.65, 1.3], [1.65, 0]], 24), ...shank(6)], socket(1.15, 1.65), onPi),
  ...onOpto.flatMap((at, i) => [again(`elec-opto-screw-${i + 1}`, "elec-m3-1", at), again(`elec-opto-screw-${i + 1}-socket`, "elec-m3-1-socket", at)]),
  again("elec-esp-key", "elec-hex-key", onEsp[0]),
  again("elec-opto-key", "elec-hex-key", onOpto[0]),
  upright("elec-pi-key", [0.94, 0.45, 0.1], [...turned([[0.6, 0], [0.6, 1.15], [55, 1.15], [55, 0]], 6), ...box([53, -1, -1], [55, 18, 1])], onPi[0]),
  // A 3 mm drill bit in its chuck, with its point on the hole.
  upright("elec-drill-bit", [0.94, 0.45, 0.1], [...turned([[0, 0], [0.9, 1.5], [36, 1.5], [36, 0]], 12), ...turned([[36, 0], [36, 5], [44, 9], [66, 9], [66, 0]], 6)], onPi[0]),
)

// The WAGO holder: inserts melted into the back of the frame, and M3 x 14 mm screws from the front, their heads sunk into the holder.
const WAGO_HOLES = [[27.52, 170.52], [-10.48, 170.52]]
const WAGO_HEADS = WAGO_HOLES.map(([x, z]) => [x, 77.9, z])
parts.push(
  ...WAGO_HOLES.map(([x, z], i) => again(`elec-wago-insert-${i + 1}`, "elec-rack-insert-1", [x, 92.9, z])),
  again("elec-wago-iron", "elec-rack-iron", [WAGO_HOLES[0][0], 92.9, WAGO_HOLES[0][1]]),
  toBack("elec-wago-screw-1", [0.2, 0.21, 0.23], [...turned([[-3, 0], [-3, 2.75], [0, 2.75], [0, 0]], 24), ...turned([[-0.5, 0], [-0.5, 1.5], [14, 1.5], [14, 0]], 16)], WAGO_HEADS[0]),
  toBack("elec-wago-screw-1-socket", [0.03, 0.03, 0.04], turned([[-3.05, 0], [-3.05, 1.45], [-2.5, 1.45], [-2.5, 0]], 6), WAGO_HEADS[0]),
  again("elec-wago-screw-2", "elec-wago-screw-1", WAGO_HEADS[1]),
  again("elec-wago-screw-2-socket", "elec-wago-screw-1-socket", WAGO_HEADS[1]),
  toBack("elec-wago-key", [0.94, 0.45, 0.1], [...turned([[-70, 0], [-70, 1.4], [-1.2, 1.4], [-1.2, 0]], 6), ...box([-70, 0, -1.25], [-67.5, 24, 1.25])], WAGO_HEADS[0]),
)

// M3 x 10 mm screws through the back of the frame into the rack, their heads sunk into the frame.
const fromBehind = (triangles) => triangles.map((t) => t.map(([x, y, z]) => [-x, -y, z]))
const RACK_HEADS = RACK_INSERTS.map(([x, , z]) => [x, 88.4, z])
parts.push(
  toBack("elec-rack-screw-1", [0.2, 0.21, 0.23], fromBehind([...turned([[-3, 0], [-3, 2.75], [0, 2.75], [0, 0]], 24), ...turned([[-0.5, 0], [-0.5, 1.5], [10, 1.5], [10, 0]], 16)]), RACK_HEADS[0]),
  toBack("elec-rack-screw-1-socket", [0.03, 0.03, 0.04], fromBehind(turned([[-3.05, 0], [-3.05, 1.45], [-2.5, 1.45], [-2.5, 0]], 6)), RACK_HEADS[0]),
  ...RACK_HEADS.slice(1).flatMap((at, i) => [again(`elec-rack-screw-${i + 2}`, "elec-rack-screw-1", at), again(`elec-rack-screw-${i + 2}-socket`, "elec-rack-screw-1-socket", at)]),
  toBack("elec-rack-key", [0.94, 0.45, 0.1], fromBehind([...turned([[-70, 0], [-70, 1.4], [-1.2, 1.4], [-1.2, 0]], 6), ...box([-70, 0, -1.25], [-67.5, 24, 1.25])]), RACK_HEADS[0]),
)

// The wires, with housings on the pins of the boards and a plug on the USB-C cable.
for (const { name, color, radius, points, stripe } of WIRES) {
  const sides = radius < 1 ? 6 : 8
  parts.push(drawn(name, color, wire(points, radius, { sides, to: stripe ? 5 : sides })))
  if (stripe) parts.push(drawn(`${name}-stripe`, [0.95, 0.85, 0.1], wire(points, radius, { sides, from: 5 })))
}
const HOUSING = [0.09, 0.09, 0.1]
HOUSINGS.forEach(({ name, at }, i) =>
  parts.push(i === 0 ? upright(name, HOUSING, box([-7, -1.2, -1.2], [7, 1.2, 1.2]), at) : again(name, HOUSINGS[0].name, at)),
)
parts.push(drawn("elec-5v-usb-plug", HOUSING, box([2.6, 58.5, 42.7], [14.4, 70, 48.9])))

// The lights that come on with the power. Those of T1, T2 and the boards are not in the CAD file: put where photos show them,
// except the ESP32's, which is somewhere on its underside and drawn at the edge, to be seen.
const ball = (r) => turned(Array.from({ length: 9 }, (_, i) => [-r * Math.cos((i / 8) * Math.PI), i % 8 ? r * Math.sin((i / 8) * Math.PI) : 0]), 16)
const GREEN = [0.1, 1, 0.25]
parts.push(
  upright("elec-light-drive-a", GREEN, ball(2.4), [72.7, -10.8, 159.6]),
  again("elec-light-drive-b", "elec-light-drive-a", [-67.3, -10.8, 159.6]),
  again("elec-light-t1", "elec-light-drive-a", [17.5, -130, -2]),
  again("elec-light-t2", "elec-light-drive-a", [-102.5, -130, -2]),
  upright("elec-light-pi", GREEN, ball(2), [23.2, 7, 86]),
  upright("elec-light-esp32", [1, 0.12, 0.1], ball(2), [-4, 4.4, 46]),
)

// The home sensor on the table in front of the box, at the end of its cable, for trying it. It is one body in the CAD file,
// split here by the colours of its faces. Its cable leaves at -x, and it senses at the other end.
const sensorAt = ([x, y, z]) => [-38 - z, -281.6 - x, y - 13.75]
const sensorFaces = new Map()
for (const { attributes, index, brep_faces, color } of readStep(sensorInput, 0.2, 0.4).meshes) {
  const corner = (i) => Array.from(attributes.position.array.slice(3 * i, 3 * i + 3))
  for (const face of brep_faces) {
    const key = (face.color ?? color).map((c) => c.toFixed(2)).join()
    const { triangles } = sensorFaces.get(key) ?? sensorFaces.set(key, { color: face.color ?? color, triangles: [] }).get(key)
    for (let t = face.first; t <= face.last; t++) triangles.push([0, 1, 2].map((k) => corner(index.array[3 * t + k])))
  }
}
if (sensorFaces.size !== 5) throw new Error(`expected 5 colours in ${sensorInput}, found ${sensorFaces.size}`)
const sensorColours = [...sensorFaces.values()].sort((a, b) => b.triangles.length - a.triangles.length)
sensorColours.forEach(({ color, triangles }, i) => parts.push(drawn(`elec-sensor-body-${i + 1}`, color, triangles.map((t) => t.map(sensorAt)))))

// The same sensor as the home sensor in the cabinet, without a mount: flat against the inside of the left side panel
// (x -356 mm, 201 cm cabinet) with its flat side, straight above the left top sprocket, its cable up and its sensing
// end down, 2 mm above the highest the chain's plates come (114 mm above the sprocket's middle at 773.6 mm). Its slots
// are 13.4 mm deep, so 3 x 25 mm wood screws reach 11.6 mm into the 18 mm panel. Model metres; sizes moves it.
const HOME_SENSOR = { panel: -356, end: 773.6 + 114 + 2, z: 290.2, length: 17.2, slots: 13.36 }
const onWall = ([x, y, z]) => [(HOME_SENSOR.panel + y) / 1000, (HOME_SENSOR.end + HOME_SENSOR.length - x) / 1000, (HOME_SENSOR.z + z) / 1000]
const centred = (p) => {
  const lo = [0, 1, 2].map((k) => Math.min(...Array.from(p.position).filter((_, i) => i % 3 === k)))
  const hi = [0, 1, 2].map((k) => Math.max(...Array.from(p.position).filter((_, i) => i % 3 === k)))
  const origin = lo.map((v, k) => (v + hi[k]) / 2)
  return { ...p, origin, position: p.position.map((v, i) => v - origin[i % 3]) }
}
sensorColours.forEach(({ color, triangles }, i) => parts.push(centred(stlPart(`home-sensor-body-${i + 1}`, color, triangles, onWall))))
// Its light, on top of the bump on its flat side: on while it senses metal.
parts.push(centred(stlPart("home-sensor-light", [1, 0.12, 0.1], ball(2).map((t) => t.map(([x, y, z]) => [x - 2.6, y + 17.15, z])), onWall)))
// A pan head wood screw in the middle of each slot, from the sensor into the panel.
;[5.8, -5.8].forEach((z, i) => {
  const at = [-10.8, HOME_SENSOR.slots, z]
  const along = (triangles) => triangles.map((t) => t.map(([a, b, c]) => onWall([at[0] + b, at[1] - a, at[2] + c])))
  const origin = onWall(at)
  const place = (p) => ({ ...p, origin, position: p.position.map((v, k) => v - origin[k % 3]) })
  parts.push(
    place(stlPart(`home-sensor-screw-${i + 1}`, [0.88, 0.8, 0.5], along([...turned([[-2.4, 0], [-2.4, 2.9], [0, 2.9], [0, 0]], 24), ...turned([[-0.5, 0], [-0.5, 1.5], [21, 1.5], [25, 0]], 16)]), (p) => p)),
    place(stlPart(`home-sensor-screw-${i + 1}-cross`, [0.05, 0.05, 0.06], along([...box([-2.45, -1.8, -0.35], [-2.2, 1.8, 0.35]), ...box([-2.46, -0.35, -1.8], [-2.2, 0.35, 1.8])]), (p) => p)),
  )
})
// The light of IN2, lit without metal and dark with it.
const IN2_LIGHT = [8.6, -40.3, 137.6]
parts.push(
  drawn("elec-foil", [0.86, 0.87, 0.9], box([-56, -301.4, -17], [-20, -300.8, 14])),
  upright("elec-light-sensor", [1, 0.12, 0.1], ball(2), [-38, -279, 3.4]),
  upright("elec-light-in2", GREEN, ball(1.5), IN2_LIGHT),
  upright("elec-in2-dark", [0.2, 0.22, 0.25], ball(1.5), IN2_LIGHT),
)

// The back panel, in its place in front of the supplies: the cables from outside run through its two slots.
const back = readStep(backInput)
parts.push(drawn("elec-back", colors.printed, trianglesOf(back.meshes.map((_, i) => i), 0, back.meshes)))

for (const p of parts) if (!p.copyOf) console.log(`${p.name.padEnd(22)} ${p.index.length / 3} triangles`)
if (bodyInput) {
  // The printed body that goes over the frame, on the table alone, with M3 x 5 x 4 mm heat inserts melted into
  // its side walls from outside, flush with them: all its holes but the four down by the bottom edge.
  const body = readStep(bodyInput, 0.3, 0.5)
  const triangles = []
  for (const mesh of body.meshes) {
    const p = mesh.attributes.position.array
    const index = mesh.index.array
    for (let i = 0; i < index.length; i += 3) triangles.push([0, 1, 2].map((j) => [p[index[i + j] * 3], p[index[i + j] * 3 + 1], p[index[i + j] * 3 + 2]]))
  }
  parts.push(drawn("elec-body", [0.3, 0.32, 0.36], triangles))
  /** Drawn along x, out of the wall, at a point of the wall's outer face: `side` is -1 on the left wall, +1 on the right. */
  const outOf = (name, color, triangles, at, side) => {
    const origin = toModel(at)
    const p = stlPart(name, color, triangles.map((t) => t.map(([x, y, z]) => [at[0] + side * x, at[1] + y, at[2] + z])), toModel)
    return { ...p, origin, position: p.position.map((v, i) => v - origin[i % 3]) }
  }
  const HOLES = [[-144.6, 19.5], [-144.6, 69.5], [-144.6, 119.5], [81.4, 69.5], [81.4, 119.5]]
  const BODY_INSERTS = [-115.6, 132.6].flatMap((x) => HOLES.map(([y, z]) => [x, y, z]))
  parts.push(
    outOf("elec-body-insert-1", [0.86, 0.66, 0.24], collar(-4, 0, 1.5, 2.5, 16), BODY_INSERTS[0], -1),
    ...BODY_INSERTS.slice(1, 5).map((at, i) => again(`elec-body-insert-${i + 2}`, "elec-body-insert-1", at)),
    // On the right wall they point the other way.
    outOf("elec-body-insert-6", [0.86, 0.66, 0.24], collar(-4, 0, 1.5, 2.5, 16), BODY_INSERTS[5], 1),
    ...BODY_INSERTS.slice(6).map((at, i) => again(`elec-body-insert-${i + 7}`, "elec-body-insert-6", at)),
    // The iron on the first insert of each wall.
    outOf("elec-body-iron", [0.85, 0.2, 0.18], IRON, BODY_INSERTS[0], -1),
    outOf("elec-body-iron-right", [0.85, 0.2, 0.18], IRON, BODY_INSERTS[5], 1),
  )
  // The holes down by the bottom edge line up with the M4 threads in the sides of T1 and T2: M4 x 10 mm socket
  // head screws, their heads against the wall. From under the head, 3 mm of wall, 3.6 mm of air and the 1.8 mm
  // side of the supply: the tip is 1.6 mm inside it.
  const BODY_SCREWS = [-115.6, 132.6].flatMap((x) => [-101.6, 48.4].map((y) => [x, y, -2]))
  const screw = [...turned([[-10, 0], [-10, 2], [0, 2], [0, 0]], 16), ...turned([[0, 0], [0, 3.5], [3.6, 3.5], [4, 3.1], [4, 0]], 24)]
  const socket = collar(3.95, 4.02, 0, 1.5, 6)
  const steel = [0.12, 0.12, 0.13]
  parts.push(
    outOf("elec-body-screw-1", steel, screw, BODY_SCREWS[0], -1),
    outOf("elec-body-screw-1-socket", [0.03, 0.03, 0.03], socket, BODY_SCREWS[0], -1),
    again("elec-body-screw-2", "elec-body-screw-1", BODY_SCREWS[1]),
    again("elec-body-screw-2-socket", "elec-body-screw-1-socket", BODY_SCREWS[1]),
    outOf("elec-body-screw-3", steel, screw, BODY_SCREWS[2], 1),
    outOf("elec-body-screw-3-socket", [0.03, 0.03, 0.03], socket, BODY_SCREWS[2], 1),
    again("elec-body-screw-4", "elec-body-screw-3", BODY_SCREWS[3]),
    again("elec-body-screw-4-socket", "elec-body-screw-3-socket", BODY_SCREWS[3]),
  )

  if (frontInput) {
    // Front, which slides on from the open front, and its thin inlays. Front and Back are screwed to the heat
    // inserts in Frame-Body's side walls through their side flanges, 1.8 mm thick and 0.2 mm off the wall:
    // M3 x 8 mm button head screws, which reach 2 mm past the 4 mm insert.
    const front = readStep(frontInput, 0.3, 0.5)
    const trianglesOf = (mesh) => {
      const p = mesh.attributes.position.array
      const index = mesh.index.array
      const out = []
      for (let i = 0; i < index.length; i += 3) out.push([0, 1, 2].map((j) => [p[index[i + j] * 3], p[index[i + j] * 3 + 1], p[index[i + j] * 3 + 2]]))
      return out
    }
    const [plate, ...inlays] = [...front.meshes].sort((a, b) => b.index.array.length - a.index.array.length)
    parts.push(drawn("elec-front", [0.3, 0.32, 0.36], trianglesOf(plate)))
    if (inlays.length) parts.push(drawn("elec-front-inlay", [0.85, 0.86, 0.88], inlays.flatMap(trianglesOf)))
    const button = [...turned([[-8, 0], [-8, 1.5], [0, 1.5], [0, 0]], 16), ...turned([[0, 0], [0, 2.85], [0.4, 2.85], [1.65, 1.6], [1.65, 0]], 24)]
    const hex = collar(1.6, 1.67, 0, 1.15, 6)
    const sides = [[-117.6, -1], [134.6, 1]]
    const FRONT_SCREWS = sides.flatMap(([x, side]) => [69.5, 119.5].map((z) => [[x, 81.4, z], side]))
    const BACK_SCREWS = sides.flatMap(([x, side]) => [19.5, 69.5, 119.5].map((z) => [[x, -144.6, z], side]))
    for (const [prefix, list] of [["elec-front-screw", FRONT_SCREWS], ["elec-back-screw", BACK_SCREWS]]) {
      list.forEach(([at, side], i) => {
        // The first screw on each side is drawn; the others on that side are copies of it.
        const first = list.findIndex(([, s]) => s === side)
        const name = `${prefix}-${i + 1}`
        if (i === first) parts.push(outOf(name, steel, button, at, side), outOf(`${name}-socket`, [0.03, 0.03, 0.03], hex, at, side))
        else parts.push(again(name, `${prefix}-${first + 1}`, at), again(`${name}-socket`, `${prefix}-${first + 1}-socket`, at))
      })
    }
  }
}

const { bytes } = writeGlb(output, parts)
console.log(`${output}: ${parts.length} parts, ${Math.round(bytes / 1024)} kB`)
