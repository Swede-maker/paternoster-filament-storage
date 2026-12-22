/**
 * The left motor unit: motor, worm gearbox, shaft, keys, washer, circlip and bolts,
 * and the top sprocket that goes on its shaft.
 *
 *   OCCT=<folder> node scripts/manual-models/motor-unit.mjs <NEMA34-Wormgear-Assembly.step> <Motor-Backplate-Cover.stl> <Motor-MountL.stl> <Sprocket-Motor-Side.step> <out.glb>
 *
 * OCCT is explained in step-to-glb.mjs. In the CAD file the left gearbox lies
 * beside the rest, so its place is taken from the mirrored, right unit. The keys
 * are one piece with the shaft there; here they are made loose, with keyways.
 */
import { readFileSync } from "node:fs"
import { createRequire } from "node:module"
import path from "node:path"
import { bounds, writeGlb } from "./glb.mjs"
import { holeGuide } from "../../lib/hole-guide.ts"
import { axleCover } from "../../lib/axle-cover.ts"
import { box, collar, keyedShaft, parallelKey, turned } from "./shapes.mjs"
import { readStl, stlPart } from "./stl.mjs"

const [input, coverFile, mountFile, sprocketFile, output] = process.argv.slice(2)
if (!output) {
  console.error("usage: node scripts/manual-models/motor-unit.mjs <NEMA34-Wormgear-Assembly.step> <Motor-Backplate-Cover.stl> <Motor-MountL.stl> <Sprocket-Motor-Side.step> <out.glb>")
  process.exit(2)
}
const occt = await createRequire(path.resolve(process.env.OCCT ?? ".", "x.js"))("occt-import-js")()
const readStep = (file) => {
  const read = occt.ReadStepFile(new Uint8Array(readFileSync(file)), {
    linearUnit: "millimeter",
    linearDeflectionType: "absolute_value",
    linearDeflection: 0.8,
    angularDeflection: 0.9,
  })
  if (!read.success) throw new Error(`could not read ${file}`)
  return read
}
const result = readStep(input)
const groups = new Map()
const walk = (node) => {
  if (node.meshes.length > 0) groups.set(node.name, node.meshes.map((i) => result.meshes[i]))
  node.children.forEach(walk)
}
walk(result.root)
const size = (mesh) => {
  const [a, b] = bounds(mesh.attributes.position.array)
  return b.map((v, k) => v - a[k])
}
const biggest = (name) => {
  const meshes = groups.get(name)
  if (!meshes) throw new Error(`${name} is not in the file`)
  return [...meshes].sort((a, b) => Math.hypot(...size(b)) - Math.hypot(...size(a)))[0]
}
const shaft = bounds(biggest("RV40-AS v1").attributes.position.array)
const mirrored = bounds(biggest("RV40-AS v1(Mirror)").attributes.position.array)
const toLeft = ([x, y, z]) => [shaft[0][0] + mirrored[1][0] - x, y + shaft[0][1] - mirrored[0][1], z + shaft[0][2] - mirrored[0][2]]

const steel = [0.72, 0.74, 0.77]
/** Parts are measured from a point of their own (CAD millimetres), which they turn around. */
const part = (name, color, triangles, origin) => ({
  ...stlPart(name, color, triangles, (p) => {
    const [x, y, z] = p.map((v, k) => (v - origin[k]) / 1000)
    return [x, z, -y]
  }),
  origin: [origin[0] / 1000, origin[2] / 1000, -origin[1] / 1000],
})
const fromCad = (name, color, mesh, origin, place = (p) => p, flip = false) => {
  const p = mesh.attributes.position.array
  const i = mesh.index.array
  const triangles = []
  for (let k = 0; k < i.length; k += 3) {
    const t = [0, 1, 2].map((j) => place([0, 1, 2].map((c) => p[i[k + j] * 3 + c])))
    triangles.push(flip ? [t[0], t[2], t[1]] : t)
  }
  return part(name, color, triangles, origin)
}

// The axis of the shaft, and of the motor.
const AXIS = [0, -290.207, 773.636]
const MOTOR = [-440.4, -250.1, 701.64]
const on = (axis) => (triangles) => triangles.map((t) => t.map(([x, y, z]) => [x + axis[0], y + axis[1], z + axis[2]]))
const onShaft = on(AXIS)
// The gearbox's keyway is at the back (+y), so the shaft's are too.
const KEYWAYS = [
  { name: "key-outer", from: -474.5, to: -454.5 },
  { name: "key-inner", from: -427.5, to: -407.5 },
  { name: "key-hub", from: -394, to: -364 },
].map((k) => ({ ...k, width: 6, floor: 5.5 }))

// Bolts stand up along z: the head under the motor's flange, washer and nut on the gearbox's.
const upright = (triangles, z) => triangles.map((t) => t.map(([x, y, w]) => [y, w, x + z]))
const FLANGE = { motor: 691.64, gearbox: 712.64 }
const bolt = MOTOR.slice(0, 2).map((v) => v - 34.75)
const boltAt = [bolt[0], bolt[1], FLANGE.motor]
const atBolt = (triangles) => triangles.map((t) => t.map(([x, y, z]) => [x + bolt[0], y + bolt[1], z]))

// The cover's open side is against the gearbox; its 13 mm deep corners sit on the face with the four threaded holes.
const cover = readStl(coverFile)
const COVER_FACE = -476.5
const coverTop = COVER_FACE - cover.size[2]
const coverBoltAt = [coverTop, AXIS[1] - 26.6, AXIS[2] + 26.6]
const onCover = on(coverBoltAt)
const coverPlaced = cover.triangles.map((t) =>
  t.map(([x, y, z]) => [coverTop + z, AXIS[1] + x - cover.size[0] / 2, AXIS[2] + y - cover.size[1] / 2]),
)

// The mount goes round the gearbox, open downwards. Its base lies against the outside of the side
// panel, and its walls are screwed to the gearbox's feet: two slots at the front, four holes at the back.
const MOUNT = [-374.1, -370.06, 723.64]
const mount = readStl(mountFile).triangles.map((t) => t.map(([x, y, z]) => [MOUNT[0] - z, MOUNT[1] + y, MOUNT[2] + x]))
/** Bolt, washer and nut through a wall and a foot, 11.4 mm together. `into` is 1 from the front, -1 from the back. */
const footBolt = (prefix, y, into) => {
  const at = [-470.5, y, 808.64]
  // Turned around z, not mirrored, so that the surfaces keep facing out.
  const place = (triangles) => triangles.map((t) => t.map(([a, b, c]) => [at[0] - into * b, at[1] + into * a, at[2] + c]))
  return [
    part(`${prefix}-bolt`, [0.85, 0.86, 0.88], place([...turned([[-6, 0], [-6, 4.6], [-5.6, 5], [0, 5], [0, 0]], 28), ...turned([[-0.5, 0], [-0.5, 3], [19.4, 3], [20, 2.4], [20, 0]], 20)]), at),
    part(`${prefix}-bolt-socket`, [0.05, 0.05, 0.06], place(turned([[-6.05, 0], [-6.05, 2.89], [-5.9, 2.89], [-5.9, 0]], 6)), at),
    part(`${prefix}-washer`, steel, place(collar(11.4, 13, 3.2, 6)), at),
    part(`${prefix}-nut`, [0.8, 0.8, 0.74], place(collar(13, 18, 3, 5.77, 6)), at),
  ]
}

// The Hole-Guide stops against the end of the sprocket's key, with its slot around it.
// The model's hole is 26 mm; the guide is drawn without the half millimetre extra.
const GUIDE_END = -354.6
const guide = holeGuide(25.5).map((t) => t.map(([x, y, z]) => [GUIDE_END - z, AXIS[1] - y, AXIS[2] - x]))

// The Axle-Cover is glued over the hub of the top sprocket. The flat inside it stops against the end of the hub,
// over the key, so its end with the flat reaches 8.5 mm past the hub towards the gearbox.
// The model's hole is 26 mm; the cover is drawn 0.4 mm smaller, as the guide is.
const HUB_END = -382.7
const COVER_START = HUB_END - 8.5
const axleCoverPlaced = axleCover(25.6).map((t) => t.map(([x, y, z]) => [COVER_START + z, AXIS[1] - y, AXIS[2] + x]))
// The glue on the hub, from its end towards the sprocket, in rings so that it can be drawn along the hub.
const glue = (() => {
  const triangles = []
  const [from, to, r, sides, steps] = [HUB_END + 1, -362, 12.14, 48, 24]
  const at = (i, k) => {
    const a = (k / sides) * 2 * Math.PI
    return [from + ((to - from) * i) / steps, AXIS[1] + r * Math.sin(a), AXIS[2] + r * Math.cos(a)]
  }
  for (let i = 0; i < steps; i++)
    for (let k = 0; k < sides; k++) {
      triangles.push([at(i, k), at(i + 1, k), at(i + 1, k + 1)], [at(i, k), at(i + 1, k + 1), at(i, k + 1)])
    }
  return triangles
})()
// A bottle of glue, standing on its tip just above the top of the hub.
const glueAt = [HUB_END + 2, AXIS[1], AXIS[2] + 13.5]
const glueBottle = (profile) =>
  turned(profile, 32).map((t) => t.map(([x, y, z]) => [glueAt[0] + y, glueAt[1] - z, glueAt[2] - x]))

// A wood screw through the base of the mount, into the side panel.
const screwAt = [MOUNT[0] - 6, MOUNT[1] + 120.25, MOUNT[2] + 119.1]
const atScrew = on(screwAt)

// The top sprocket: a wheel and a hub with threads in it. In its own file the hub's keyway is at
// the front, but the key is at the back, so it is turned half a turn.
const [wheel, hub] = readStep(sprocketFile).meshes
const halfTurn = ([x, y, z]) => [x, 2 * AXIS[1] - y, 2 * AXIS[2] - z]
const SPROCKET = { back: -356.5, joint: -338.5, front: -332.5 }
// Five screws, 17.93 mm from the axis. The first one is straight down after the half turn.
const hubHoles = [0, 1, 2, 3, 4].map((k) => {
  const a = -Math.PI / 2 + (k / 5) * 2 * Math.PI
  return [AXIS[1] + 17.93 * Math.cos(a), AXIS[2] + 17.93 * Math.sin(a)]
})
const trianglesOf = (mesh) => {
  const { position, index } = { position: mesh.attributes.position.array, index: mesh.index.array }
  const at = (i) => halfTurn([position[i * 3], position[i * 3 + 1], position[i * 3 + 2]])
  return Array.from({ length: index.length / 3 }, (_, k) => [at(index[k * 3]), at(index[k * 3 + 1]), at(index[k * 3 + 2])])
}
// The threads are most of the hub's triangles and can't be seen, so the holes are drawn smooth.
const inThread = (t) => hubHoles.some(([y, z]) => t.every((p) => Math.hypot(p[1] - y, p[2] - z) < 2.75))
const smoothHoles = hubHoles.flatMap(([y, z]) =>
  turned([[SPROCKET.back, 0], [SPROCKET.back, 2.55], [SPROCKET.joint, 2.55], [SPROCKET.joint, 0]], 16)
    .filter((t) => t.every((p) => Math.hypot(p[1], p[2]) > 1))
    .map(([a, b, c]) => [a, c, b].map((p) => [p[0], p[1] + y, p[2] + z])),
)
const hubScrewAt = [SPROCKET.front, ...hubHoles[0]]
/** Drawn pointing along x, with the head's underside at 0; the screw goes in towards the side panel. */
const atHubScrew = (triangles) => triangles.map((t) => t.map(([x, y, z]) => [hubScrewAt[0] - x, hubScrewAt[1] - y, hubScrewAt[2] + z]))

// The bolt through the middle, into the threaded hole in the end of the shaft (M6, 16 mm deep),
// with a 1.6 mm washer under its head.
const centreAt = [SPROCKET.front + 1.6, AXIS[1], AXIS[2]]
const atCentre = (triangles) => triangles.map((t) => t.map(([x, y, z]) => [centreAt[0] - x, centreAt[1] - y, centreAt[2] + z]))

const parts = [
  fromCad("motor", [0.2, 0.21, 0.24], biggest("34HS31-6004D-E1000 v1"), MOTOR),
  fromCad("gearbox", [0.6, 0.63, 0.67], biggest("NMRVS40-G50-D14 v1(Mirror)"), AXIS, toLeft, true),
  part(
    "shaft",
    steel,
    onShaft([
      ...keyedShaft([[-486.5, 9], [-483.5, 8.5], [-482.5, 9], [-358.5, 9]], KEYWAYS),
      ...collar(-401.5, -398.5, 8.9, 12),
    ]),
    AXIS,
  ),
  ...KEYWAYS.map((k) =>
    part(
      k.name,
      [0.93, 0.66, 0.16],
      onShaft(parallelKey(k.to - k.from, 6, 5.5, 11.5)).map((t) => t.map(([x, y, z]) => [x + (k.from + k.to) / 2, y, z])),
      AXIS,
    ),
  ),
  part("shaft-washer", [0.93, 0.93, 0.93], onShaft(collar(-482.5, -479.5, 9, 12.85, 48)), AXIS),
  fromCad("circlip", [0.1, 0.1, 0.11], groups.get("circlip")?.[0] ?? groups.get("RV40-AS v1").find((m) => m.name === "circlip"), AXIS),
  part("bolt", [0.85, 0.86, 0.88], atBolt(upright([...turned([[-6, 0], [-6, 4.6], [-5.6, 5], [0, 5], [0, 0]], 28), ...turned([[-0.5, 0], [-0.5, 3], [29.4, 3], [30, 2.4], [30, 0]], 20)], FLANGE.motor)), boltAt),
  part("bolt-socket", [0.05, 0.05, 0.06], atBolt(upright(turned([[-6.05, 0], [-6.05, 2.89], [-5.9, 2.89], [-5.9, 0]], 6), FLANGE.motor)), boltAt),
  part("bolt-washer", steel, atBolt(upright(collar(0, 1.6, 3.2, 6), FLANGE.gearbox)), boltAt),
  part("bolt-nut", [0.8, 0.8, 0.74], atBolt(upright(collar(1.6, 6.6, 3, 5.77, 6), FLANGE.gearbox)), boltAt),
  part(
    "hex-key",
    [0.94, 0.45, 0.1],
    atBolt(
      upright([...turned([[-30, 0], [-30, 2.8], [-4, 2.8], [-4, 0]], 6), ...box([-30, -2.5, -75], [-25, 2.5, 2.5])], FLANGE.motor),
    ),
    boltAt,
  ),
  part("cover", [0.16, 0.5, 0.78], coverPlaced, AXIS),
  part("cover-bolt", [0.85, 0.86, 0.88], onCover([...turned([[-6, 0], [-6, 4.6], [-5.6, 5], [0, 5], [0, 0]], 28), ...turned([[-0.5, 0], [-0.5, 3], [19.4, 3], [20, 2.4], [20, 0]], 20)]), coverBoltAt),
  part("cover-bolt-socket", [0.05, 0.05, 0.06], onCover(turned([[-6.05, 0], [-6.05, 2.89], [-5.9, 2.89], [-5.9, 0]], 6)), coverBoltAt),
  part("cover-key", [0.94, 0.45, 0.1], onCover([...turned([[-30, 0], [-30, 2.8], [-4, 2.8], [-4, 0]], 6), ...box([-30, -75, -2.5], [-25, 2.5, 2.5])]), coverBoltAt),
  part("mount", [0.3, 0.62, 0.45], mount, AXIS),
  ...footBolt("mount", MOUNT[1] + 25, 1),
  ...footBolt("rear", MOUNT[1] + 156.2, -1),
  part("guide", [0.62, 0.42, 0.82], guide, AXIS),
  part("axle-cover", [0.2, 0.62, 0.55], axleCoverPlaced, AXIS),
  part("axle-glue", [0.98, 0.93, 0.62], glue, AXIS),
  part("glue-bottle", [0.92, 0.92, 0.9], glueBottle([[-62, 0], [-62, 9], [-16, 9], [-12, 3.5], [-12, 0]]), glueAt),
  part("glue-tip", [0.86, 0.2, 0.18], glueBottle([[-12, 0], [-12, 3.5], [0, 0.8], [0, 0]]), glueAt),
  part("wall-screw", [0.88, 0.8, 0.5], atScrew([...turned([[-2.6, 0], [-2.6, 2.6], [-1.6, 4.4], [0, 4.4], [0, 0]], 24), ...turned([[-0.5, 0], [-0.5, 2], [20, 2], [25, 0]], 16)]), screwAt),
  part("wall-screw-socket", [0.05, 0.05, 0.06], atScrew(turned([[-2.65, 0], [-2.65, 1.9], [-2.5, 1.9], [-2.5, 0]], 6)), screwAt),
  part("top-wheel", [0.95, 0.78, 0.2], trianglesOf(wheel), AXIS),
  part("top-hub", [0.36, 0.39, 0.44], [...trianglesOf(hub).filter((t) => !inThread(t)), ...smoothHoles], AXIS),
  // M5 x 20 DIN 7985: a rounded head, 10 x 3.7 mm, with a cross recess.
  part("hub-screw", [0.85, 0.86, 0.88], atHubScrew([...turned([[-3.7, 0], [-3.7, 2.6], [-2.9, 4.2], [-1.6, 5], [0, 5], [0, 0]], 28), ...turned([[-0.5, 0], [-0.5, 2.5], [19.5, 2.5], [20, 2], [20, 0]], 20)]), hubScrewAt),
  part("hub-screw-cross", [0.05, 0.05, 0.06], atHubScrew([...box([-3.75, -2.4, -0.45], [-3.5, 2.4, 0.45]), ...box([-3.76, -0.45, -2.4], [-3.5, 0.45, 2.4])]), hubScrewAt),
  part("hub-bolt", [0.85, 0.86, 0.88], atCentre([...turned([[-6, 0], [-6, 4.6], [-5.6, 5], [0, 5], [0, 0]], 28), ...turned([[-0.5, 0], [-0.5, 3], [39.4, 3], [40, 2.4], [40, 0]], 20)]), centreAt),
  part("hub-bolt-socket", [0.05, 0.05, 0.06], atCentre(turned([[-6.05, 0], [-6.05, 2.89], [-5.9, 2.89], [-5.9, 0]], 6)), centreAt),
  part("hub-bolt-washer", steel, atCentre(collar(0, 1.6, 3.2, 6)), centreAt),
  part("hub-key", [0.94, 0.45, 0.1], atCentre([...turned([[-30, 0], [-30, 2.8], [-4, 2.8], [-4, 0]], 6), ...box([-30, -2.5, -75], [-25, 2.5, 2.5])]), centreAt),
  part("screwdriver", [0.94, 0.45, 0.1], atHubScrew(turned([[-165, 0], [-165, 10], [-160, 13], [-90, 13], [-84, 8], [-84, 0]], 10)), hubScrewAt),
  part("screwdriver-blade", steel, atHubScrew(turned([[-84, 0], [-84, 3], [-8, 3], [-3.6, 1], [-3.6, 0]], 20)), hubScrewAt),
]
for (const p of parts) {
  const [a, b] = bounds(p.position)
  const at = (k, v) => ((v[k] + p.origin[k]) * 1000).toFixed(1)
  console.log(p.name.padEnd(13), `${p.index.length / 3} triangles`.padEnd(17), [0, 1, 2].map((k) => `${"xyz"[k]} ${at(k, a)}..${at(k, b)}`).join("  "))
}
console.log(writeGlb(output, parts).bytes, "bytes")
