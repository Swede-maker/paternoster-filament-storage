// Builds windows/pax.ico from public/icon.svg (the app's favicon) for the
// Windows desktop and Start menu shortcuts. Run after changing the icon:
//   node scripts/make-windows-icon.mjs
// The .ico holds PNG images (supported since Windows Vista).
import sharp from "sharp"
import { readFile, writeFile } from "node:fs/promises"

const svg = await readFile(new URL("../public/icon.svg", import.meta.url))
const sizes = [16, 24, 32, 48, 64, 128, 256]
const pngs = await Promise.all(sizes.map((s) => sharp(svg, { density: 600 }).resize(s, s).png().toBuffer()))

const header = Buffer.alloc(6)
header.writeUInt16LE(0, 0) // reserved
header.writeUInt16LE(1, 2) // type: icon
header.writeUInt16LE(sizes.length, 4)
const entries = []
let offset = 6 + 16 * sizes.length
sizes.forEach((s, i) => {
  const e = Buffer.alloc(16)
  e.writeUInt8(s >= 256 ? 0 : s, 0) // width (0 = 256)
  e.writeUInt8(s >= 256 ? 0 : s, 1) // height
  e.writeUInt8(0, 2) // palette
  e.writeUInt8(0, 3) // reserved
  e.writeUInt16LE(1, 4) // colour planes
  e.writeUInt16LE(32, 6) // bits per pixel
  e.writeUInt32LE(pngs[i].length, 8)
  e.writeUInt32LE(offset, 12)
  offset += pngs[i].length
  entries.push(e)
})
await writeFile(new URL("../windows/pax.ico", import.meta.url), Buffer.concat([header, ...entries, ...pngs]))
console.log(`windows/pax.ico: ${sizes.join(", ")} px`)
