/**
 * Makes the models of the four PAX cabinet sizes from the 75 x 201 cm cabinet.
 *
 *   node scripts/manual-models/pax-cabinet-sizes.mjs <cabinet.glb> <Tool.stl> <Motor-Axle-Alignment-Tool.stl> <motor-unit.glb> <chain.glb> <electrics.glb> <idle-unit.glb> <guides.glb> <shelf-end.glb> <out folder>
 *
 * The motor unit comes from motor-unit.mjs, the piece of chain from chain.mjs and the
 * electrics box, which stands on the floor in front of the cabinet, from electrics.mjs, and the
 * idle sprocket with its mount from idle-unit.mjs, the chain guides from guides.mjs, and a shelf end on a table from shelf-end.mjs.
 * Writes <manual id>-<size>-<start of the checksum>.glb and prints the lines
 * for lib/assembly-manuals.ts. A changed model gets a new name, which is how
 * the app knows that a downloaded one is outdated.
 */
import { mkdirSync, renameSync } from "node:fs"
import path from "node:path"
import { drillingParts } from "./drilling.mjs"
import { bounds, readGlb, writeGlb } from "./glb.mjs"
import { box, collar, turned } from "./shapes.mjs"
import { stlPart } from "./stl.mjs"

const [input, tool, alignmentTool, motorUnit, chain, electrics, idleUnit, guides, shelfEnd, outDir] = process.argv.slice(2)
if (!outDir) {
  console.error("usage: node scripts/manual-models/pax-cabinet-sizes.mjs <cabinet.glb> <Tool.stl> <Motor-Axle-Alignment-Tool.stl> <motor-unit.glb> <chain.glb> <electrics.glb> <idle-unit.glb> <guides.glb> <shelf-end.glb> <out folder>")
  process.exit(2)
}

// Metres. Outer sizes are IKEA's: 74.8 or 99.8 cm wide, 201.2 or 236.4 cm high.
const WIDER = 0.25
const TALLER = 0.352
// Measured on a real cabinet. The CAD file has 16.5 mm; the outside is right, so the inside moves.
const PANEL = 0.018
// The rows of holes in the side panels, as drawn in the CAD file. IKEA lists
// 360 holes for the 201 cm frame and 420 for the 236 cm one: 60 and 70 rows.
const HOLE = { radius: 0.00235, depth: 0.0138, columns: [0.024625, 0.248625, 0.548625], first: -0.91115, pitch: 0.0318, rows: 70 }

/** A side panel with its holes on the inside. `inner` and `outer` are x. */
function sidePanel({ name, color }, inner, outer, [y0, y1], [z0, z1]) {
  const position = []
  const normal = []
  const index = []
  // Adds a triangle, turned so that it faces along n.
  const tri = (a, b, c, n, vertexNormals = [n, n, n]) => {
    const u = b.map((v, k) => v - a[k])
    const w = c.map((v, k) => v - a[k])
    const facing = (u[1] * w[2] - u[2] * w[1]) * n[0] + (u[2] * w[0] - u[0] * w[2]) * n[1] + (u[0] * w[1] - u[1] * w[0]) * n[2]
    const order = facing > 0 ? [0, 1, 2] : [0, 2, 1]
    for (const i of order) {
      index.push(position.length / 3)
      position.push(...[a, b, c][i])
      normal.push(...vertexNormals[i])
    }
  }
  const quad = (a, b, c, d, n) => {
    tri(a, b, c, n)
    tri(a, c, d, n)
  }
  const into = Math.sign(outer - inner)
  const front = [-into, 0, 0]
  const at = (x, y, z) => [x, y, z]

  quad(at(outer, y0, z0), at(outer, y1, z0), at(outer, y1, z1), at(outer, y0, z1), [into, 0, 0])

  // The inside is cut in a grid with a hole in the middle of some cells. Every
  // cell shares its corners with its neighbours, so no seam shows up as a line.
  const half = HOLE.pitch / 2
  const ys = [y0, ...Array.from({ length: HOLE.rows + 1 }, (_, i) => HOLE.first - half + i * HOLE.pitch), y1]
  const zs = [z0, ...HOLE.columns.flatMap((c) => [c - 0.012, c + 0.012]), z1]
  for (let r = 0; r < ys.length - 1; r++) {
    for (let c = 0; c < zs.length - 1; c++) {
      const [ya, yb, za, zb] = [ys[r], ys[r + 1], zs[c], zs[c + 1]]
      const corners = [at(inner, yb, zb), at(inner, yb, za), at(inner, ya, za), at(inner, ya, zb)]
      if (c % 2 === 0 || r === 0 || r === ys.length - 2) {
        quad(...corners, front)
        continue
      }
      const [cy, cz] = [(ya + yb) / 2, (za + zb) / 2]
      const dir = (k) => [0, Math.sin((k * Math.PI) / 4), Math.cos((k * Math.PI) / 4)]
      const rim = (k, x) => at(x, cy + dir(k)[1] * HOLE.radius, cz + dir(k)[2] * HOLE.radius)
      const bottom = inner + into * HOLE.depth
      for (let side = 0; side < 4; side++) {
        // Corner `side` lies in direction 45° + side * 90°.
        const [a, b] = [corners[side], corners[(side + 1) % 4]]
        const k = side * 2 + 1
        tri(a, b, rim(k + 1, inner), front)
        tri(a, rim(k + 1, inner), rim(k, inner), front)
        tri(b, rim(k + 2, inner), rim(k + 1, inner), front)
      }
      for (let k = 0; k < 8; k++) {
        const inward = (j) => dir(j).map((v) => -v)
        const facing = inward(k + 0.5)
        tri(rim(k, inner), rim(k + 1, inner), rim(k + 1, bottom), facing, [inward(k), inward(k + 1), inward(k + 1)])
        tri(rim(k, inner), rim(k + 1, bottom), rim(k, bottom), facing, [inward(k), inward(k + 1), inward(k)])
        if (k > 0 && k < 7) tri(rim(0, bottom), rim(k, bottom), rim(k + 1, bottom), front)
      }
    }
  }
  // The four narrow sides, divided where the inside is.
  for (const [z, n] of [[z0, [0, 0, -1]], [z1, [0, 0, 1]]])
    for (let r = 0; r < ys.length - 1; r++) quad(at(inner, ys[r], z), at(inner, ys[r + 1], z), at(outer, ys[r + 1], z), at(outer, ys[r], z), n)
  for (const [y, n] of [[y0, [0, -1, 0]], [y1, [0, 1, 0]]])
    for (let c = 0; c < zs.length - 1; c++) quad(at(inner, y, zs[c]), at(inner, y, zs[c + 1]), at(outer, y, zs[c + 1]), at(outer, y, zs[c]), n)
  return { name, color, position: new Float32Array(position), normal: new Float32Array(normal), index: new Uint32Array(index) }
}

/** Moves the points of a part: x away from the middle, y where `up` says so. */
function moved(part, wider, up) {
  const position = part.position.slice()
  for (let k = 0; k < position.length; k += 3) {
    position[k] += (Math.sign(position[k]) * wider) / 2
    if (up(position[k + 1])) position[k + 1] += TALLER
  }
  return { ...part, position }
}

function resize(parts, wide, tall) {
  return parts.map((part) => {
    const wider = wide ? WIDER : 0
    const [min, max] = bounds(part.position)
    if (tall && part.name.startsWith("Side")) {
      const right = max[0] > 0
      const inner = (right ? min[0] : max[0]) + (Math.sign(max[0]) * wider) / 2
      const outer = (right ? max[0] : min[0]) + (Math.sign(max[0]) * wider) / 2
      return sidePanel(part, inner, outer, [min[1], max[1] + TALLER], [min[2], max[2]])
    }
    // The top is lifted, the back grows upwards and the rest stays on the floor.
    return moved(part, wider, (y) => tall && y > 0.5)
  })
}

/** Both motor units in the place they will have, outside the holes for the top sprockets. */
function motorUnits(wide, tall) {
  const place = ([x, y, z]) => [x - (wide ? WIDER / 2 : 0), y + (tall ? TALLER : 0), z]
  const left = readGlb(motorUnit).map((part) => ({ ...part, origin: place(part.origin) }))
  // The file has one bolt of each kind. The motor's is at the front, outermost, with
  // the others 69.5 mm away; the cover's is at the front, on top, with 53.2 mm between.
  const others = (kind, places) =>
    left.filter((part) => part.name.startsWith(kind)).flatMap(({ name, origin }) =>
      places.map((move, i) => ({ name: `${name}-${i + 2}`, copyOf: name, origin: origin.map((v, k) => v + move[k]) })),
    )
  const bolts = [
    ...others("bolt", [[0.0695, 0, 0], [0, 0, -0.0695], [0.0695, 0, -0.0695]]),
    ...others("cover-bolt", [[0, -0.0532, 0], [0, 0, -0.0532], [0, -0.0532, -0.0532]]),
    // The gearbox's feet, 70 mm apart up and down and 60 mm sideways.
    ...others("mount-", [[0, -0.07, 0]]),
    ...others("rear-", [[0, -0.07, 0], [0.06, 0, 0], [0.06, -0.07, 0]]),
    // Two above the gearbox, and three on each side.
    ...others("wall-", [
      [0, 0, 0.0593],
      ...[0.04845, -0.10775].flatMap((z) => [-0.0446, -0.0653, -0.086].map((y) => [0, y, -z])),
    ]),
    // Five round the hub, the first one straight down.
    ...others("hub-screw", [1, 2, 3, 4].map((k) => {
      const a = -Math.PI / 2 + (k / 5) * 2 * Math.PI
      return [0, 0.01793 * (Math.sin(a) + 1), -0.01793 * Math.cos(a)]
    })),
  ]
  const tools = ["hex-key", "cover-key", "screwdriver", "screwdriver-blade", "hub-key", "glue-bottle", "glue-tip"]
  const right = [...left, ...bolts]
    .filter((part) => !tools.includes(part.name))
    .map(({ name, copyOf, origin: [x, y, z] }) => ({ name: `right-${name}`, copyOf: copyOf ?? name, origin: [-x, y, z], mirror: true }))
  return [...left, ...bolts, ...right]
}

/** The piece of chain against the left side panel, where the assembly steps show it. */
/** One section of chain, 10 links, for each shelf; in a row, as many as fit in the tallest of these cabinets. */
const SECTION = /^(chain-|shelf-arm-|arm-insert-|hanger-)/
/**
 * Where the shelf hangs between two arms, in the first section: the insert in the upper arm, on the side
 * towards the panel. An M5 x 25 mm hex socket screw comes in from the middle of the cabinet, through the
 * bushing that the shelf's bearing later sits behind, into it. Millimetres.
 */
const HANGER = { y: 408.4, z: 445.2, arms: -308.5 }
function hangerParts(shift) {
  const at = [HANGER.arms / 1000 - shift, HANGER.y / 1000, HANGER.z / 1000]
  // Millimetres from there, + x into the cabinet.
  const part = (name, color, triangles) => ({ ...stlPart(name, color, triangles, (p) => p.map((v) => v / 1000)), origin: at })
  return [
    part("hanger-bushing", [0.86, 0.86, 0.88], collar(0, 8, 2.6, 4.5, 32)),
    part("hanger-screw", [0.12, 0.12, 0.13], [...turned([[-17, 0], [-17, 2.5], [8, 2.5], [8, 0]], 16), ...turned([[8, 0], [8, 4.25], [12.6, 4.25], [13, 3.85], [13, 0]], 32)]),
    part("hanger-screw-socket", [0.03, 0.03, 0.03], collar(12.95, 13.02, 0, 2.3, 6)),
    // A strip of aluminium foil for the home sensor, along the outer edge of the dark plate of link 4, the
    // link with the plate for the arms: the edge away from the sprocket, which passes under the sensor.
    {
      ...stlPart("chain-foil", [0.86, 0.87, 0.9], box([-3, -17, 9], [3, 17, 9.3]), (p) => p.map((v) => v / 1000)),
      origin: [-0.3485 - shift, 0.5813, 0.3952],
    },
    // A line straight across the cabinet, from this joint to the same one on the right chain, for putting the chains in phase.
    {
      ...stlPart("level-line", [0.9, 0.15, 0.12], box([0, -1.5, -1.5], [-2 * HANGER.arms + 2000 * shift, 1.5, 1.5]), (p) => p.map((v) => v / 1000)),
      origin: at,
    },
  ]
}
const SECTION_LENGTH = 0.34565
function chainPiece(wide, tall) {
  const piece = readGlb(chain).map((part) => ({ ...part, origin: [part.origin[0] - (wide ? WIDER / 2 : 0), part.origin[1], part.origin[2]] }))
  piece.push(...hangerParts(wide ? WIDER / 2 : 0))
  const sections = tall ? 11 : 9
  const more = []
  for (let k = 2; k <= sections; k++) {
    for (const { name, origin } of piece.filter((part) => SECTION.test(part.name))) {
      more.push({ name: `section-${k}-${name}`, copyOf: name, origin: [origin[0], origin[1] + (k - 1) * SECTION_LENGTH, origin[2]] })
    }
  }
  // The right chain, the left one mirrored, for when it is hung on its sprocket.
  const right = [...piece.filter((part) => SECTION.test(part.name)), ...more].map(({ name, copyOf, origin: [x, y, z] }) => ({
    name: `right-${name}`,
    copyOf: copyOf ?? name,
    origin: [-x, y, z],
    mirror: true,
  }))
  return [...piece, ...more, ...right]
}

/** The idle sprockets and their mounts, against the side panels: the right one mirrored. The manual moves them up and down. */
function idleParts(wide) {
  const left = readGlb(idleUnit).map((part) => ({ ...part, origin: [part.origin[0] - (wide ? WIDER / 2 : 0), part.origin[1], part.origin[2]] }))
  const right = left.map(({ name, origin: [x, y, z] }) => ({ name: `right-${name}`, copyOf: name, origin: [-x, y, z], mirror: true }))
  return [...left, ...right]
}

/** From the bottom of one middle guide to the bottom of the next one on top of it: 287.4 mm long, with a 0.5 mm gap. */
const MIDDLE_GUIDE = 0.2879
/**
 * The chain guides on the side panels, between the sprockets: the right ones mirrored. The taller cabinet has
 * a second middle guide in each run, on top of the first, with the upper guide on top of it.
 */
function guideParts(wide, tall) {
  const placed = readGlb(guides).map((part) => ({ ...part, origin: [part.origin[0] - (wide ? WIDER / 2 : 0), part.origin[1], part.origin[2]] }))
  const raised = placed.map((part) => (tall && part.name.includes("-upper") ? { ...part, origin: [part.origin[0], part.origin[1] + MIDDLE_GUIDE, part.origin[2]] } : part))
  const second = tall
    ? placed
        .filter(({ name }) => name.includes("-middle"))
        .map(({ name, origin: [x, y, z] }) => ({ name: name.replace("-middle", "-middle-2"), copyOf: name, origin: [x, y + MIDDLE_GUIDE, z] }))
    : []
  const left = [...raised, ...second]
  // A copy of a copy is a copy of the first one.
  const right = left.map(({ name, copyOf, origin: [x, y, z] }) => ({ name: `right-${name}`, copyOf: copyOf ?? name, origin: [-x, y, z], mirror: true }))
  return [...left, ...right]
}

/** The electrics box stands on the floor; the home sensor is on a side panel, above the top sprocket. */
const electricsParts = (wide, tall) => {
  const parts = readGlb(electrics).map((part) =>
    part.name.startsWith("home-sensor") ? { ...part, origin: [part.origin[0] - (wide ? WIDER / 2 : 0), part.origin[1] + (tall ? TALLER : 0), part.origin[2]] } : part,
  )
  // It is built on the right side: the same, mirrored.
  const right = parts
    .filter((part) => part.name.startsWith("home-sensor"))
    .map(({ name, origin: [x, y, z] }) => ({ name: `right-${name}`, copyOf: name, origin: [-x, y, z], mirror: true }))
  return [...parts, ...right]
}

/** Gives a side panel its real thickness by moving its inner surface. */
function thickened(part) {
  if (!part.name.startsWith("Side")) return part
  const [min, max] = bounds(part.position)
  const right = max[0] > 0
  const inner = right ? min[0] : max[0]
  const wanted = right ? max[0] - PANEL : min[0] + PANEL
  const position = part.position.map((v, k) => (k % 3 === 0 && Math.abs(v - inner) < 0.0001 ? wanted : v))
  return { ...part, position }
}

/**
 * The shelf tubes are as long as the cabinet is wide: the 100 cm cabinet's parts are the ones named "-wide".
 * The shelf hung on the first section's arms is there once more for each of the other sections, where the
 * manual moves it to: named like that section's chain parts, so that only as many as there are shelves show.
 */
const shelfEndParts = (wide, tall) => {
  const all = readGlb(shelfEnd)
  const twins = new Set(all.filter((part) => part.name.endsWith("-wide")).map((part) => part.name.replace(/-wide$/, "")))
  const kept = all
    .filter((part) => (part.name.endsWith("-wide") ? wide : !(wide && twins.has(part.name))))
    .map((part) => ({ ...part, name: part.name.replace(/-wide$/, "") }))
  const hung = kept.filter((part) => /^(right-)?hung-/.test(part.name))
  const sections = tall ? 11 : 9
  const more = []
  for (let k = 2; k <= sections; k++) {
    for (const { name, origin } of hung) {
      const copy = name.startsWith("right-") ? `right-section-${k}-${name.slice("right-".length)}` : `section-${k}-${name}`
      more.push({ name: copy, copyOf: name, origin })
    }
  }
  return [...kept, ...more]
}

const parts = readGlb(input).map(thickened)
mkdirSync(outDir, { recursive: true })
for (const [size, wide, tall] of [["75x201", false, false], ["100x201", true, false], ["75x236", false, true], ["100x236", true, true]]) {
  const resized = resize(parts, wide, tall)
  const temporary = path.join(outDir, `${size}.tmp`)
  const { bytes, sha256 } = writeGlb(temporary, [...resized, ...drillingParts(resized, tool, alignmentTool), ...motorUnits(wide, tall), ...chainPiece(wide, tall), ...idleParts(wide), ...guideParts(wide, tall), ...shelfEndParts(wide, tall), ...electricsParts(wide, tall)])
  renameSync(temporary, path.join(outDir, `pax-cabinet-carousel-${size}-${sha256.slice(0, 8)}.glb`))
  const all = resized.map((p) => bounds(p.position))
  const outside = [0, 1, 2].map((k) => Math.round((Math.max(...all.map((b) => b[1][k])) - Math.min(...all.map((b) => b[0][k]))) * 10000) / 10)
  console.log(`${size}: ${outside.join(" x ")} mm`)
  console.log(`  bytes: ${bytes},\n  sha256: "${sha256}",`)
}
