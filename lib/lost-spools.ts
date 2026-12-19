/**
 * Spool records must always be somewhere: in storage, on a printer, in a dryer
 * or in the user's hand. This file keeps track of the ones that are not.
 *
 * `trackLostSpools` runs after every reducer transition. A spool whose place
 * was taken over by another spool goes to "In my hand"; one whose place was
 * merely cleared gets a `lostFrom` note, which is dropped again as soon as it
 * has a new place (a move is a clear followed by a placement).
 * `getErrorSpools` lists what is still without a place, with an error code and
 * an explanation for the Error spools dialog.
 */

import { getDryers } from "./dryers"
import { printerSlotLabel, shelfLabel } from "./selectors"
import type { AppState, HistoryEvent, Spool } from "./types"

interface Place {
  label: string
  /** Who sits in this exact place in a given state; undefined = place is gone. */
  occupant: (s: AppState) => string | null | undefined
  /** Library rows close up when a spool leaves, so a new occupant means nothing. */
  shifts?: boolean
}

function spoolPlaces(state: AppState): Map<string, Place> {
  const places = new Map<string, Place>()
  for (const node of state.nodes) {
    const library = node.type === "library"
    node.slots.forEach((row, shelf) =>
      row.forEach((id, slot) => {
        if (!id) return
        places.set(id, {
          label: library ? node.name : `${node.name} · ${shelfLabel(node, shelf)} · Slot ${slot + 1}`,
          occupant: (s) => s.nodes.find((n) => n.id === node.id)?.slots[shelf]?.[slot],
          shifts: library,
        })
      }),
    )
  }
  for (const printer of state.printers) {
    printer.loaded.forEach((id, slot) => {
      if (!id) return
      places.set(id, {
        label: `${printer.name} · ${printerSlotLabel(printer, slot)}`,
        occupant: (s) => s.printers.find((p) => p.id === printer.id)?.loaded[slot],
      })
    })
  }
  for (const dryer of getDryers(state)) {
    for (const id of dryer.chambers.flatMap((c) => c.spoolIds)) {
      places.set(id, { label: `Dryer · ${dryer.name}`, occupant: () => null })
    }
  }
  return places
}

/** Cheap check so carousel motion and weight updates never scan the places. */
function placesChanged(prev: AppState, next: AppState): boolean {
  if (getDryers(prev) !== getDryers(next)) return true
  if (prev.nodes.length !== next.nodes.length || prev.printers.length !== next.printers.length) return true
  return (
    next.nodes.some((n, i) => n.slots !== prev.nodes[i].slots) ||
    next.printers.some((p, i) => p.loaded !== prev.printers[i].loaded)
  )
}

export function trackLostSpools(prev: AppState, next: AppState, action: string): AppState {
  if (!placesChanged(prev, next)) return next
  const before = spoolPlaces(prev)
  const after = spoolPlaces(next)
  let spools: Record<string, Spool> | null = null
  const set = (id: string, changes: Partial<Spool>) => {
    spools ??= { ...next.spools }
    spools[id] = { ...spools[id], ...changes }
  }
  for (const [id, place] of before) {
    const spool = next.spools[id]
    if (!spool || after.has(id)) continue
    const now = Date.now()
    const occupant = place.occupant(next)
    const replaced = !place.shifts && !!occupant && occupant !== id
    // Replaced by another spool, or the place itself no longer exists (an AMS
    // was removed): the spool has physically come out, so it is in the hand.
    if (replaced || occupant === undefined) set(id, { inHandSince: now, lostFrom: undefined })
    else set(id, { lostFrom: { at: now, place: place.label, action } })
  }
  for (const id of after.keys()) {
    if (next.spools[id]?.lostFrom) set(id, { lostFrom: undefined })
  }
  return spools ? { ...next, spools } : next
}

export interface ErrorSpool {
  spool: Spool
  code: "E1" | "E2" | "E3" | "E4" | "E5" | "E6"
  title: string
  detail: string
  /** When it was last seen somewhere, or created. */
  at: number
}

export function getErrorSpools(state: AppState): ErrorSpool[] {
  const places = spoolPlaces(state)
  // Being handled right now, or waiting to go into a dryer: not an error.
  const busy = new Set(getDryers(state).flatMap((d) => d.awaitingLoad ?? []))
  for (const job of [state.job, ...state.pendingJobs]) for (const it of job?.items ?? []) busy.add(it.spoolId)
  const missing = Object.values(state.spools).filter((s) => !s.inHandSince && !places.has(s.id) && !busy.has(s.id))
  if (missing.length === 0) return []

  const last = new Map<string, HistoryEvent>()
  const ids = new Set(missing.map((s) => s.id))
  for (const e of state.history ?? []) {
    // Newest first, so the first hit is the latest movement.
    if (!ids.has(e.spoolId) || last.has(e.spoolId)) continue
    if (e.kind === "load" || e.kind === "unload" || e.kind === "placed" || e.kind === "removed") last.set(e.spoolId, e)
  }
  return missing.map((s) => diagnose(s, last.get(s.id))).sort((a, b) => b.at - a.at)
}

function diagnose(spool: Spool, event: HistoryEvent | undefined): ErrorSpool {
  if (spool.lostFrom) {
    return {
      spool,
      code: "E2",
      title: "Taken out, never put back",
      detail: `It was in ${spool.lostFrom.place}. That place was emptied, but PAX was never told where the spool went. (${spool.lostFrom.action})`,
      at: spool.lostFrom.at,
    }
  }
  if (!event) {
    return {
      spool,
      code: "E1",
      title: "Added, never placed",
      detail:
        "It was added but never got a place. Most likely the page was closed or reloaded before it was put in storage. If you added it again afterwards, this is a duplicate.",
      at: spool.createdAt,
    }
  }
  const printer = [event.printerName, event.slotLabel].filter(Boolean).join(" · ") || "a printer"
  const storage = [...new Set([event.nodeName, event.locationLabel])].filter(Boolean).join(" · ") || "storage"
  if (event.kind === "load") {
    return {
      spool,
      code: "E3",
      title: "Disappeared from a printer",
      detail: `It was last loaded on ${printer}, and left without being unloaded in PAX. Another spool may have been loaded there, or the printer's slots were changed.`,
      at: event.at,
    }
  }
  if (event.kind === "unload") {
    return {
      spool,
      code: "E4",
      title: "Unloaded, never stored",
      detail: `It was unloaded from ${printer}, but PAX was never told where it went.`,
      at: event.at,
    }
  }
  if (event.kind === "placed") {
    return {
      spool,
      code: "E5",
      title: "Disappeared from storage",
      detail: `It was last stored in ${storage}. Nothing was recorded about it leaving.`,
      at: event.at,
    }
  }
  return {
    spool,
    code: "E6",
    title: "Deleted, but came back",
    detail: "It was deleted, but another device that had not synced yet saved it again. It is safe to delete.",
    at: event.at,
  }
}
