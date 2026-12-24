/**
 * The bill of materials for the PAX cabinet carousel, for a cabinet full of shelves: what to buy, taken
 * from the Assembly Manual's parts list so the two always agree, and what to print, file by file.
 */
import { ASSEMBLY_MANUALS, type ManualItem, type ManualSize } from "./assembly-manuals"

export const BOM_MANUAL = ASSEMBLY_MANUALS.find((manual) => manual.id === "pax-cabinet-carousel")!

/** Parts in the manual's list that are 3D printed; they are in the print list instead. */
const PRINTED = new Set(["Shelf end", "Shelf arm, top", "Shelf arm, bottom", "Bushing in front of the 625 bearing", "Idle sprocket", "Top sprocket"])
const isPrinted = (item: ManualItem) => PRINTED.has(item.name) || /3D printed/.test(`${item.name} ${item.note ?? ""}`)

export type BomItem = ManualItem & { id: string }

/** What to buy: the manual's list without the printed parts, the same part once with the quantities added up. */
export function shoppingList(size: ManualSize, tube: number): BomItem[] {
  const merged = new Map<string, BomItem>()
  for (const item of BOM_MANUAL.parts(size, size.maxShelves)) {
    if (isPrinted(item)) continue
    const note = item.name === "Shelf tube" ? item.note?.replace(/^\d+ mm thick/, `${tube} mm thick`) : item.note
    const same = merged.get(item.name)
    if (same) {
      same.quantity += item.quantity
      if (note && !same.note?.includes(note)) same.note = same.note ? `${same.note}; ${note}` : note
    } else {
      merged.set(item.name, { ...item, note, id: `buy:${item.name}` })
    }
  }
  return [...merged.values()]
}

/** The tools, with the hole saw that was picked. */
export function toolList(saw: number): BomItem[] {
  return BOM_MANUAL.tools
    .filter((tool) => !tool.startsWith("3D printed"))
    .map((tool) => (tool.startsWith("Hole saw") ? `Hole saw, ${saw} mm` : tool))
    .map((tool) => ({ name: tool, quantity: 1, id: `tool:${tool}` }))
}

/** How a printed file is made: as it is in 3D-print-files/STL, with other tube holes, or for the hole saw. */
export type PrintSource =
  | { kind: "file"; path: string }
  | { kind: "shelf-end"; path: string; side: "L" | "R" }
  | { kind: "hole-guide" }
  | { kind: "axle-cover" }

export type PrintItem = { id: string; group: string; name: string; quantity: number; note?: string; source: PrintSource }

const file = (group: string, name: string, quantity: number, note?: string): PrintItem => ({
  id: `print:${group}/${name}`,
  group,
  name,
  quantity,
  note,
  source: { kind: "file", path: `${group}/${name}.stl` },
})

/** Every file to print, and how many of each, for a cabinet full of shelves. */
export function printList(size: ManualSize, tube: number, saw: number): PrintItem[] {
  const shelves = size.maxShelves
  const tall = size.id.endsWith("x236")
  const shelfEnd = (side: "L" | "R"): PrintItem => ({
    id: `print:Shelf/Shelf frame outer${side} v2`,
    group: "Shelf",
    name: `Shelf frame outer${side} v2`,
    quantity: shelves,
    note: `shelf end, ${side === "L" ? "left" : "right"}, for ${tube} mm tubes`,
    source: { kind: "shelf-end", path: `Shelf/Shelf frame outer${side} v2.stl`, side },
  })
  return [
    file("Chain", "Chain-Link", shelves * 10, "outer plate"),
    file("Chain", "Chain-Link-Chamfer", shelves * 20, "inner plate"),
    file("Chain", "Chain-Link-Heatinsert", shelves * 8, "plate with heat inserts"),
    file("Chain", "Chain-Link-Heatinsert-Arm-Mount", shelves * 2, "plate for the shelf arms"),
    file("Chain", "Chain-Link-Bushing", shelves * 20, "bushing"),
    file("Chain-Guides", "Chain-Guide-Curve", 4, "top and bottom of the chain runs"),
    file("Chain-Guides", "Chain-Guide-Curve-Mirrored", 4, "the mirror image of the curved guide"),
    file("Chain-Guides", "Chain-Guide-Straight", tall ? 8 : 4, "between the curved guides"),
    shelfEnd("L"),
    shelfEnd("R"),
    file("Shelf", "Shelf-Chain-Link-Arm-TopL", shelves, "shelf arm, top, left"),
    file("Shelf", "Shelf-Chain-Link-Arm-TopR", shelves, "shelf arm, top, right"),
    file("Shelf", "Shelf-Chain-Link-Arm-BottomL", shelves, "shelf arm, bottom, left"),
    file("Shelf", "Shelf-Chain-Link-Arm-BottomR", shelves, "shelf arm, bottom, right"),
    file("Shelf", "Bearing-Washer", shelves * 2, "the thin ring under the 625 bearing"),
    file("Shelf", "Bearing-distance", shelves * 2, "the bushing in front of the 625 bearing"),
    file("NEMA34", "Shelf bottom holder", shelves * 2, "two for each shelf"),
    file("NEMA34", "Motor-MountL-NEMA34", 1, "motor mount, left"),
    file("NEMA34", "Motor-MountR-NEMA34", 1, "motor mount, right"),
    file("NEMA34", "Motor-Backplate-Cover NEMA34", 2),
    file("NEMA34", "Sprocket-Motor-Side", 2, "top sprocket, 19 teeth"),
    file("NEMA34", "Idle-sprocket", 2, "19 teeth, at the bottom"),
    file("NEMA34", "Idle-Axle mountLower", 2, "one for each idle sprocket"),
    { id: "print:NEMA34/Axle-Cover", group: "NEMA34", name: `Axle-Cover-${saw}mm`, quantity: 2, note: `for a ${saw} mm hole saw`, source: { kind: "axle-cover" } },
    { id: "print:NEMA34/Hole-Guide", group: "NEMA34", name: `Hole-Guide-${saw}mm`, quantity: 1, note: `for a ${saw} mm hole saw, used on both sides`, source: { kind: "hole-guide" } },
    file("Tools", "Tool", 2, "marks the holes for the top sprockets"),
    file("Tools", "Motor-Axle-Aligment-Tool", 1, "marks the holes for the top sprockets"),
    file("Electronics", "Frame-Electronic", 1),
    file("Electronics", "PCB-Rack", 1),
    file("Electronics", "ESP32-Frame", 1),
    file("Electronics", "RPI-Frame", 1),
    file("Electronics", "Opto-Frame", 1),
    file("Electronics", "Frame-Body", 1),
    file("Electronics", "Front", 1),
    file("Electronics", "Back", 1),
  ]
}

/** The text file in the download: what to print, how many, and what was picked. */
export function printListText(size: ManualSize, tube: number, saw: number, items: PrintItem[], fileName: (item: PrintItem) => string): string {
  const width = Math.max(...items.map((item) => fileName(item).length))
  const lines = [
    `PAX cabinet carousel, ${size.label}, ${size.maxShelves} shelves`,
    `Shelf tubes: ${tube} mm. Hole saw: ${saw} mm.`,
    "",
    "Print this many of each file:",
    "",
    ...items.map((item) => `${String(item.quantity).padStart(4)} x  ${fileName(item).padEnd(width)}  ${item.note ?? ""}`.trimEnd()),
    "",
    `${items.reduce((sum, item) => sum + item.quantity, 0)} parts in all.`,
    "The Assembly Manual shows where each part goes: https://swede-maker.github.io/paternoster-filament-storage/",
    "",
  ]
  return lines.join("\r\n")
}
