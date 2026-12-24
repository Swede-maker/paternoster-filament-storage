/**
 * The bill of materials for the PAX cabinet carousel, for a cabinet full of shelves: what to buy, taken
 * from the Assembly Manual's parts list so the two always agree, and what to print, file by file.
 */
import { ASSEMBLY_MANUALS, type ManualItem, type ManualSize } from "./assembly-manuals"
import { DISCORD_URL } from "./community"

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

/** The recommended print settings, from the one who designed the parts. Parts with the same settings share one. */
export const PRINT_SETTINGS = {
  strong: { parts: "Chain links, shelf arms, sprockets, motor mounts and idle mounts", materials: ["PET-CF", "PC-CF", "PA-CF"], nozzle: 0.6, layer: 0.3 },
  shelf: { parts: "Shelf ends and chain guides", materials: ["PETG", "ABS"], nozzle: 0.4, layer: 0.25 },
  box: { parts: "The electrics box: Frame-Electronic, Frame-Body, Front and Back", materials: ["PETG-GF", "ABS-GF"], nozzle: 0.6, layer: 0.3 },
  petg: { parts: "The holders for the boards in the electrics box, and the shelf bottom holders", materials: ["PETG"], nozzle: 0.4, layer: 0.25 },
  cover: { parts: "Motor backplate covers", materials: ["PLA", "PETG", "ABS", "PET-CF", "PC-CF"], nozzle: 0.4, layer: 0.25 },
  small: { parts: "Tools, Axle-Covers, bearing washers, bearing bushings and chain bushings", materials: ["PLA", "PETG", "ABS"], nozzle: 0.4, layer: 0.25 },
} as const
export type PrintSettingsKey = keyof typeof PRINT_SETTINGS

/** "PET-CF, PC-CF or PA-CF, 0.6 mm nozzle, 0.3 mm layers" */
export function settingsText(key: PrintSettingsKey): string {
  const { materials, nozzle, layer } = PRINT_SETTINGS[key]
  const list = materials.length > 1 ? `${materials.slice(0, -1).join(", ")} or ${materials[materials.length - 1]}` : materials[0]
  return `${list}, ${nozzle} mm nozzle, ${layer} mm layers`
}

/** How a printed file is made: as it is in 3D-print-files/STL, with other tube holes, or for the hole saw. */
export type PrintSource =
  | { kind: "file"; path: string }
  | { kind: "shelf-end"; path: string; side: "L" | "R" }
  | { kind: "hole-guide" }
  | { kind: "axle-cover" }

export type PrintItem = { id: string; group: string; name: string; quantity: number; note?: string; settings: PrintSettingsKey; source: PrintSource }

const file = (group: string, name: string, quantity: number, settings: PrintSettingsKey, note?: string): PrintItem => ({
  id: `print:${group}/${name}`,
  group,
  name,
  quantity,
  note,
  settings,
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
    settings: "shelf",
    source: { kind: "shelf-end", path: `Shelf/Shelf frame outer${side} v2.stl`, side },
  })
  return [
    file("Chain", "Chain-Link", shelves * 10, "strong", "outer plate"),
    file("Chain", "Chain-Link-Chamfer", shelves * 20, "strong", "inner plate"),
    file("Chain", "Chain-Link-Heatinsert", shelves * 8, "strong", "plate with heat inserts"),
    file("Chain", "Chain-Link-Heatinsert-Arm-Mount", shelves * 2, "strong", "plate for the shelf arms"),
    file("Chain", "Chain-Link-Bushing", shelves * 20, "small", "bushing"),
    file("Chain-Guides", "Chain-Guide-Curve", 4, "shelf", "top and bottom of the chain runs"),
    file("Chain-Guides", "Chain-Guide-Curve-Mirrored", 4, "shelf", "the mirror image of the curved guide"),
    file("Chain-Guides", "Chain-Guide-Straight", tall ? 8 : 4, "shelf", "between the curved guides"),
    shelfEnd("L"),
    shelfEnd("R"),
    file("Shelf", "Shelf-Chain-Link-Arm-TopL", shelves, "strong", "shelf arm, top, left"),
    file("Shelf", "Shelf-Chain-Link-Arm-TopR", shelves, "strong", "shelf arm, top, right"),
    file("Shelf", "Shelf-Chain-Link-Arm-BottomL", shelves, "strong", "shelf arm, bottom, left"),
    file("Shelf", "Shelf-Chain-Link-Arm-BottomR", shelves, "strong", "shelf arm, bottom, right"),
    file("Shelf", "Bearing-Washer", shelves * 2, "small", "the thin ring under the 625 bearing"),
    file("Shelf", "Bearing-distance", shelves * 2, "small", "the bushing in front of the 625 bearing"),
    file("NEMA34", "Shelf bottom holder", shelves * 2, "petg", "two for each shelf"),
    file("NEMA34", "Motor-MountL-NEMA34", 1, "strong", "motor mount, left"),
    file("NEMA34", "Motor-MountR-NEMA34", 1, "strong", "motor mount, right"),
    file("NEMA34", "Motor-Backplate-Cover NEMA34", 2, "cover"),
    file("NEMA34", "Sprocket-Motor-Side", 2, "strong", "top sprocket, 19 teeth"),
    file("NEMA34", "Idle-sprocket", 2, "strong", "19 teeth, at the bottom"),
    file("NEMA34", "Idle-Axle mountLower", 2, "strong", "one for each idle sprocket"),
    { id: "print:NEMA34/Axle-Cover", group: "NEMA34", name: `Axle-Cover-${saw}mm`, quantity: 2, note: `for a ${saw} mm hole saw`, settings: "small", source: { kind: "axle-cover" } },
    { id: "print:Tools/Hole-Guide", group: "Tools", name: `Hole-Guide-${saw}mm`, quantity: 1, note: `for a ${saw} mm hole saw, used on both sides`, settings: "small", source: { kind: "hole-guide" } },
    file("Tools", "Tool", 2, "small", "marks the holes for the top sprockets"),
    file("Tools", "Motor-Axle-Aligment-Tool", 1, "small", "marks the holes for the top sprockets"),
    file("Electronics", "Frame-Electronic", 1, "box"),
    file("Electronics", "PCB-Rack", 1, "petg"),
    file("Electronics", "ESP32-Frame", 1, "petg"),
    file("Electronics", "RPI-Frame", 1, "petg"),
    file("Electronics", "Opto-Frame", 1, "petg"),
    file("Electronics", "Frame-Body", 1, "box"),
    file("Electronics", "Front", 1, "box"),
    file("Electronics", "Back", 1, "box"),
  ]
}

const line = (item: PrintItem, name: string, width: number) => `${String(item.quantity).padStart(4)} x  ${name.padEnd(width)}  ${item.note ?? ""}`.trimEnd()

/** The text file in the download: what to print, how many, and what was picked. */
export function printListText(size: ManualSize, tube: number, saw: number, items: PrintItem[], fileName: (item: PrintItem) => string): string {
  const width = Math.max(...items.map((item) => fileName(item).length))
  const lines = [
    `PAX cabinet carousel, ${size.label}, ${size.maxShelves} shelves`,
    `Shelf tubes: ${tube} mm. Hole saw: ${saw} mm.`,
    "",
    "Print this many of each file:",
    "",
    ...items.map((item) => line(item, fileName(item), width)),
    "",
    `${items.reduce((sum, item) => sum + item.quantity, 0)} parts in all.`,
    "How to print them is in README.txt. The Assembly Manual shows where each part goes:",
    "https://swede-maker.github.io/paternoster-filament-storage/",
    "",
  ]
  return lines.join("\r\n")
}

/** README.txt in the download: the recommended settings, with the files that each is for. */
export function printReadmeText(size: ManualSize, tube: number, saw: number, items: PrintItem[], fileName: (item: PrintItem) => string): string {
  const width = Math.max(...items.map((item) => fileName(item).length))
  const sections = (Object.keys(PRINT_SETTINGS) as PrintSettingsKey[]).flatMap((key) => {
    const { parts, materials, nozzle, layer } = PRINT_SETTINGS[key]
    const own = items.filter((item) => item.settings === key)
    if (!own.length) return []
    return [
      parts,
      "-".repeat(parts.length),
      `Material:      ${materials.join(", ")}`,
      `Nozzle:        ${nozzle} mm`,
      `Layer height:  ${layer} mm`,
      "",
      ...own.map((item) => line(item, fileName(item), width)),
      "",
      "",
    ]
  })
  const lines = [
    "PAX cabinet carousel: 3D print files",
    "====================================",
    "",
    `For the ${size.label} cabinet with ${size.maxShelves} shelves, ${tube} mm shelf tubes and a ${saw} mm hole saw.`,
    "Each file name ends with how many to print. PRINT-LIST.txt has them all in one list.",
    "",
    "Recommended print settings",
    "",
    "",
    ...sections,
    "Where each part goes is in the Assembly Manual:",
    "https://swede-maker.github.io/paternoster-filament-storage/",
    "",
    "Questions, ideas or improvements? Join the PAX Discord:",
    DISCORD_URL,
    "",
  ]
  return lines.join("\r\n")
}
