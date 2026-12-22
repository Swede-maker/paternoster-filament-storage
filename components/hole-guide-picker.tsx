"use client"

import { Download } from "lucide-react"
import { axleCover } from "@/lib/axle-cover"
import { HOLE_SAWS, holeGuide, toStl, type Triangle } from "@/lib/hole-guide"
import { cn } from "@/lib/utils"
import { Button } from "./ui/button"

/** The printed parts whose outside is made to fit the hole. */
export type HolePart = "hole-guide" | "axle-cover"
const PARTS: Record<HolePart, { name: string; make: (saw: number) => Triangle[]; about: string }> = {
  "hole-guide": {
    name: "Hole-Guide",
    make: holeGuide,
    about: "The Hole-Guide keeps the motor shaft in the middle of the hole while the motor is screwed on.",
  },
  "axle-cover": {
    name: "Axle-Cover",
    make: axleCover,
    about: "The Axle-Cover is glued over the sprocket's hub, and keeps the key on the motor shaft in place.",
  },
}

/** Picks the hole saw and downloads the printed parts that fit its hole. */
export function HoleGuidePicker({
  value,
  onPick,
  parts = ["hole-guide"],
}: {
  value: number
  onPick: (saw: number) => void
  parts?: HolePart[]
}) {
  function download(part: HolePart) {
    const { name, make } = PARTS[part]
    const url = URL.createObjectURL(new Blob([toStl(make(value))], { type: "model/stl" }))
    const link = document.createElement("a")
    link.href = url
    link.download = `${name}-${value}mm.stl`
    link.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-2 text-base font-semibold">Which hole saw do you use?</legend>
      <div className="flex flex-wrap gap-2">
        {HOLE_SAWS.map((saw) => (
          <label
            key={saw}
            className={cn(
              "flex h-11 w-11 cursor-pointer items-center justify-center rounded-lg border border-border font-mono text-base transition-colors hover:bg-muted/40 has-focus-visible:ring-2 has-focus-visible:ring-ring",
              saw === value && "border-primary bg-primary/10 font-semibold",
            )}
          >
            <input
              type="radio"
              className="sr-only"
              name="hole-saw"
              value={saw}
              checked={saw === value}
              onChange={() => onPick(saw)}
            />
            {saw}
          </label>
        ))}
      </div>
      <p className="text-sm text-muted-foreground text-pretty">
        In mm. {parts.length > 1 ? "These parts are" : `The ${PARTS[parts[0]].name} is`} printed to fit the hole the saw makes.{" "}
        {parts.map((part) => PARTS[part].about).join(" ")} Print {parts.length > 1 ? "them" : "it"} standing up, without supports.
        {value === 25 && " 25 mm is a very tight fit for the sprocket's hub. 26 mm or larger is easier."}
      </p>
      <div className="flex flex-wrap gap-2">
        {parts.map((part) => (
          <Button key={part} variant="outline" onClick={() => download(part)}>
            <Download className="h-4 w-4" /> Download {PARTS[part].name} for {value} mm (STL)
          </Button>
        ))}
      </div>
    </fieldset>
  )
}
