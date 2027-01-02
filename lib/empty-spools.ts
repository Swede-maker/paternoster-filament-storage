/**
 * Empty spools kept in storage. Each is a normal spool record with `empty` set, so
 * it takes a slot, is moved and balanced like any other, but it has no filament:
 * it is left out of filament totals and can't be sent to a printer or a dryer.
 */

export const EMPTY_SPOOL_MATERIAL = "Empty spool"
const EMPTY_SPOOL_COLOR = "#9ca3af"
/** Suggested until a brand has been given its own weight. */
export const EMPTY_SPOOL_WEIGHT = 200

/**
 * Spool fields for an empty spool. Its weight is stored as `grams`, which is what
 * balancing and motor compensation read. The brand doubles as the color name, so
 * every list that shows "material · color" says whose spool it is.
 */
export function emptySpoolFields(brand: string, grams: number) {
  const name = brand.trim() || "Generic"
  return {
    empty: true,
    material: EMPTY_SPOOL_MATERIAL,
    brand: name,
    color: EMPTY_SPOOL_COLOR,
    colorName: name,
    grams,
    capacity: grams,
  }
}

/** The weight this brand's empty spool had last time, if it is known. */
export function rememberedEmptyWeight(weights: Record<string, number> | undefined, brand: string): number | undefined {
  return weights?.[brand.trim().toLowerCase()]
}
