"use client"

import { Download } from "lucide-react"
import { HOLE_SAWS, holeGuide, toStl } from "@/lib/hole-guide"
import { cn } from "@/lib/utils"
import { Button } from "./ui/button"

/** Picks the hole saw and downloads the Hole-Guide that fits its hole, ready to print. */
export function HoleGuidePicker({ value, onPick }: { value: number; onPick: (saw: number) => void }) {
  function download() {
    const url = URL.createObjectURL(new Blob([toStl(holeGuide(value))], { type: "model/stl" }))
    const link = document.createElement("a")
    link.href = url
    link.download = `Hole-Guide-${value}mm.stl`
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
        In mm. The Hole-Guide is printed to fit the hole it makes, and keeps the motor shaft in the middle. Print one, standing up, without supports.
        {value === 25 && " 25 mm is a very tight fit for the sprocket's hub. 26 mm or larger is easier."}
      </p>
      <Button variant="outline" className="self-start" onClick={download}>
        <Download className="h-4 w-4" /> Download Hole-Guide for {value} mm (STL)
      </Button>
    </fieldset>
  )
}
