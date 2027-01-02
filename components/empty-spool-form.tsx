"use client"

import { useMemo, useState } from "react"
import { CircleDashed } from "lucide-react"
import { useStore } from "@/lib/store"
import { allBrands } from "@/lib/filament"
import { EMPTY_SPOOL_WEIGHT, emptySpoolFields, rememberedEmptyWeight } from "@/lib/empty-spools"
import { cn } from "@/lib/utils"
import { useFlow } from "./flow-controller"
import { Button } from "./ui/button"
import { Dialog, DialogBody, DialogFooter, DialogHeader } from "./ui/dialog"
import { Field } from "./ui/field"
import { NumberInput } from "./ui/number-input"
import { PresetCombobox } from "./preset-combobox"
import type { Spool } from "@/lib/types"

export interface EmptySpoolDraft {
  brand: string
  grams: number
}

/** Brands offered as one-tap buttons. */
const QUICK_BRANDS = 6

/**
 * State for an empty spool being described: starts on the brand stored last, and
 * each brand brings back the weight it was given last time.
 */
export function useEmptySpoolDraft(existing?: Spool | null) {
  const { state, dispatch } = useStore()
  const weights = state.settings.emptySpoolWeights

  function initial(): EmptySpoolDraft {
    if (existing) return { brand: existing.brand, grams: Math.round(existing.grams) }
    const last = Object.values(state.spools)
      .filter((s) => s.empty)
      .sort((a, b) => b.createdAt - a.createdAt)[0]
    const brand = last?.brand ?? ""
    return { brand, grams: rememberedEmptyWeight(weights, brand) ?? EMPTY_SPOOL_WEIGHT }
  }

  const [draft, setDraft] = useState<EmptySpoolDraft>(initial)
  return {
    draft,
    setDraft,
    valid: draft.brand.trim().length > 0,
    reset: () => setDraft(initial()),
    /** Spool fields for the draft; remembers the brand's weight for next time. */
    commit() {
      const fields = emptySpoolFields(draft.brand, draft.grams)
      dispatch({
        type: "UPDATE_SETTINGS",
        settings: { emptySpoolWeights: { ...weights, [fields.brand.toLowerCase()]: fields.grams } },
      })
      return fields
    },
  }
}

/** Brand and weight: all there is to say about an empty spool. */
export function EmptySpoolFields({
  value,
  onChange,
}: {
  value: EmptySpoolDraft
  onChange: (v: EmptySpoolDraft) => void
}) {
  const { state, dispatch } = useStore()
  const weights = state.settings.emptySpoolWeights
  const brands = allBrands(state.settings.customBrands)

  // The brands the user has most of come first: those are the spools that run out.
  const quick = useMemo(() => {
    const count = new Map<string, number>()
    for (const s of Object.values(state.spools)) {
      const b = s.brand?.trim()
      if (b) count.set(b, (count.get(b) ?? 0) + 1)
    }
    const own = [...count.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([b]) => b)
    return [...own, ...brands.filter((b) => !count.has(b))].slice(0, QUICK_BRANDS)
  }, [state.spools, brands])

  const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()
  const remembered = rememberedEmptyWeight(weights, value.brand)

  function setBrand(brand: string) {
    onChange({ brand, grams: rememberedEmptyWeight(weights, brand) ?? value.grams })
  }

  return (
    <div className="flex flex-col gap-5">
      <div>
        <p className="mb-1.5 text-sm font-medium text-muted-foreground">Brand</p>
        <div className="mb-2 grid grid-cols-2 gap-2 sm:grid-cols-3">
          {quick.map((b) => {
            const active = same(b, value.brand)
            return (
              <button
                key={b}
                type="button"
                aria-pressed={active}
                onClick={() => setBrand(b)}
                className={cn(
                  "min-h-11 truncate rounded-lg border px-3 text-sm font-medium transition-colors",
                  active
                    ? "border-primary bg-primary/15 text-primary"
                    : "border-border bg-background/50 text-foreground hover:border-primary/50",
                )}
              >
                {b}
              </button>
            )
          })}
        </div>
        <PresetCombobox
          value={value.brand}
          onChange={setBrand}
          options={brands}
          onSaveNew={(v) => {
            dispatch({ type: "ADD_PRESET", kind: "brand", value: v })
            setBrand(v)
          }}
          placeholder="Another brand"
          ariaLabel="Brand"
        />
      </div>
      <Field label="Weight of the empty spool (grams)" htmlFor="empty-spool-weight">
        <NumberInput
          id="empty-spool-weight"
          value={value.grams}
          min={1}
          max={2000}
          unit="g"
          onCommit={(grams) => onChange({ ...value, grams })}
        />
        <p className="mt-1 text-xs text-muted-foreground text-pretty">
          {remembered != null
            ? `Filled in from the last empty ${value.brand.trim()} spool.`
            : "Used to keep the carousel balanced. It is remembered for the brand."}
        </p>
      </Field>
    </div>
  )
}

/** "Store Empty Spool": pick a brand and a weight, and it is queued for the best slot. */
export function EmptySpoolDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  return open ? <EmptySpoolDialogBody onClose={onClose} /> : null
}

function EmptySpoolDialogBody({ onClose }: { onClose: () => void }) {
  const { state } = useStore()
  const { startPlace } = useFlow()
  const { draft, setDraft, valid, commit } = useEmptySpoolDraft()

  function submit() {
    startPlace(commit(), state.activeNodeId)
    onClose()
  }

  return (
    <Dialog open onClose={onClose}>
      <DialogHeader
        icon={<CircleDashed className="h-5 w-5" />}
        title="Store Empty Spool"
        description="Choose the brand and weight. The system picks the slot."
      />
      <DialogBody>
        <EmptySpoolFields value={draft} onChange={setDraft} />
      </DialogBody>
      <DialogFooter>
        <Button variant="ghost" onClick={onClose}>
          Cancel
        </Button>
        <Button onClick={submit} disabled={!valid}>
          <CircleDashed className="h-4 w-4" /> Find best slot
        </Button>
      </DialogFooter>
    </Dialog>
  )
}
