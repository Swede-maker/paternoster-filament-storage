import "server-only"
import { createHash, randomUUID } from "node:crypto"
import { mkdir, readdir, readFile, rename, rm, writeFile } from "node:fs/promises"
import path from "node:path"
import { ASSEMBLY_MANUALS, manualFile, type AssemblyManual, type ManualSize } from "@/lib/assembly-manuals"
import { labsEnabled } from "./labs"

/**
 * Manuals are downloaded one at a time, when someone wants to build them, and
 * kept next to the database where an update never touches them.
 */
const DIR = path.join(path.dirname(process.env.PATERNOSTER_DB_PATH ?? path.join(process.cwd(), "paternoster.db")), "manual-models")

/** Where they come from: a web address, or a folder on this computer for trying out new ones. */
const SOURCE =
  process.env.PAX_MANUALS_SOURCE || "https://github.com/Swede-maker/paternoster-filament-storage/releases/download/manuals"

export type ManualChoice = { manual: AssemblyManual; size: ManualSize }

/** Looks the ids up in the list, so they can never point at another file. Null also when manuals are not released yet. */
export async function findManual(id: string, sizeId: string): Promise<ManualChoice | null> {
  if (!(await labsEnabled())) return null
  const manual = ASSEMBLY_MANUALS.find((m) => m.id === id)
  const size = manual?.sizes.find((s) => s.id === sizeId)
  return manual && size ? { manual, size } : null
}

/** File names of the downloaded models. */
export async function downloadedManuals(): Promise<string[]> {
  if (!(await labsEnabled())) return []
  return (await readdir(DIR).catch(() => [])).filter((name) => name.endsWith(".glb"))
}

export function readManual({ manual, size }: ManualChoice) {
  return readFile(path.join(DIR, manualFile(manual, size)))
}

/** Removes every version of this size, the current one and older ones. */
export async function removeManual({ manual, size }: ManualChoice, except?: string): Promise<void> {
  const version = new RegExp(`^${manual.id}-${size.id}-[0-9a-f]{8}\\.glb$`)
  for (const name of await readdir(DIR).catch(() => [])) {
    if (version.test(name) && name !== except) await rm(path.join(DIR, name), { force: true })
  }
}

/** Fetches a manual. Returns what went wrong in words for the user, or null. */
export async function downloadManual(choice: ManualChoice): Promise<string | null> {
  const name = manualFile(choice.manual, choice.size)
  let data: Buffer
  try {
    if (/^https?:\/\//.test(SOURCE)) {
      const res = await fetch(`${SOURCE}/${name}`, { cache: "no-store", signal: AbortSignal.timeout(120_000) })
      if (res.status === 404) return "This manual can't be downloaded yet. It will be available later."
      if (!res.ok) return `The download failed (${res.status}). Try again in a while.`
      data = Buffer.from(await res.arrayBuffer())
    } else {
      data = await readFile(path.join(SOURCE, name))
    }
  } catch {
    return "The download failed. Check that the device PAX runs on has an internet connection, then try again."
  }
  if (createHash("sha256").update(data).digest("hex") !== choice.size.sha256) return "The download was damaged. Try again."
  // Written under another name first: a power cut must not leave half a file.
  const temporary = path.join(DIR, `${name}.${randomUUID()}.tmp`)
  try {
    await mkdir(DIR, { recursive: true })
    await writeFile(temporary, data)
    await rename(temporary, path.join(DIR, name))
  } catch {
    await rm(temporary, { force: true }).catch(() => {})
    return "The manual could not be saved. Check that there is free space on the device PAX runs on."
  }
  await removeManual(choice, name).catch(() => {})
  return null
}
