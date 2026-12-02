// Number fields that hold a physical quantity declare `x-sk-category`: a
// Signal K Unit Preferences category. The value is stored in that category's
// base unit, and clients display it in the user's preferred unit for it.
// The editor offers the categories the server lists; this module holds the
// fallback for when that request fails, and the helpers both sides share.

export const CATEGORY_KEYWORD = 'x-sk-category'

/** Server categories whose values are not numeric quantities. */
export const NON_QUANTITY_CATEGORIES: ReadonlySet<string> = new Set([
  'dateTime',
  'epoch',
  'unitless',
  'boolean'
])

/**
 * The server's core numeric categories and their base units, used only when
 * `GET /signalk/v1/unitpreferences/categories` cannot be read.
 */
export const FALLBACK_CORE_CATEGORIES: Readonly<Record<string, string>> =
  Object.freeze({
    speed: 'm/s',
    temperature: 'K',
    pressure: 'Pa',
    distance: 'm',
    depth: 'm',
    angle: 'rad',
    angleDegrees: 'deg',
    angularVelocity: 'rad/s',
    volume: 'm3',
    voltage: 'V',
    current: 'A',
    power: 'W',
    percentage: 'ratio',
    frequency: 'Hz',
    time: 's',
    charge: 'C',
    volumeRate: 'm3/s',
    length: 'm',
    energy: 'J',
    mass: 'kg',
    area: 'm2',
    dataSize: 'B'
  })

/** Shape of `GET /signalk/v1/unitpreferences/categories`. */
export interface ServerCategories {
  categoryToBaseUnit: Record<string, string>
  coreCategories: string[]
}

/** Shape of `GET /signalk/v1/unitpreferences/custom-categories`: name → base unit. */
export type ServerCustomCategories = Record<string, string>

export interface QuantityCategory {
  name: string
  baseUnit: string
  custom: boolean
}

function isStringMap(value: unknown): value is Record<string, string> {
  return (
    typeof value === 'object' &&
    value !== null &&
    !Array.isArray(value) &&
    Object.values(value).every((v) => typeof v === 'string')
  )
}

function isServerCategories(value: unknown): value is ServerCategories {
  if (typeof value !== 'object' || value === null) return false
  const v = value as Record<string, unknown>
  return (
    isStringMap(v.categoryToBaseUnit) &&
    Array.isArray(v.coreCategories) &&
    v.coreCategories.every((c) => typeof c === 'string')
  )
}

/**
 * The categories the Number picker offers: the server's core categories,
 * then the user's custom ones, without the non-quantity categories. Either
 * response may be undefined (request failed) or malformed; a missing core
 * list falls back to FALLBACK_CORE_CATEGORIES, a missing custom list adds
 * nothing.
 */
export function quantityCategories(
  core: unknown,
  custom: unknown
): QuantityCategory[] {
  const result: QuantityCategory[] = []
  const seen = new Set<string>()
  const add = (name: string, baseUnit: string | undefined, isCustom: boolean) => {
    if (!baseUnit || seen.has(name) || NON_QUANTITY_CATEGORIES.has(name)) return
    seen.add(name)
    result.push({ name, baseUnit, custom: isCustom })
  }

  if (isServerCategories(core)) {
    for (const name of core.coreCategories) {
      add(name, core.categoryToBaseUnit[name], false)
    }
  } else {
    for (const [name, baseUnit] of Object.entries(FALLBACK_CORE_CATEGORIES)) {
      add(name, baseUnit, false)
    }
  }

  if (isStringMap(custom)) {
    for (const [name, baseUnit] of Object.entries(custom)) {
      add(name, baseUnit, true)
    }
  }
  return result
}

/** "volumeRate" → "Volume rate". Custom category names are shown as written. */
export function categoryLabel(category: QuantityCategory): string {
  if (category.custom) return category.name
  const words = category.name.replace(/([a-z0-9])([A-Z])/g, '$1 $2').toLowerCase()
  return words.charAt(0).toUpperCase() + words.slice(1)
}

export type CategoryStatus =
  | { kind: 'none' }
  | { kind: 'known'; category: QuantityCategory }
  | { kind: 'notQuantity'; name: string }
  | { kind: 'unknown'; name: string }

/**
 * Classifies a property's `x-sk-category` against the picker list. Only a
 * `known` category is converted for display; any other value is kept as it
 * is and its limits are shown in raw stored units.
 */
export function categoryStatus(
  value: unknown,
  categories: readonly QuantityCategory[]
): CategoryStatus {
  if (value === undefined) return { kind: 'none' }
  const name = String(value)
  const category = categories.find((c) => c.name === name)
  if (category) return { kind: 'known', category }
  if (NON_QUANTITY_CATEGORIES.has(name)) return { kind: 'notQuantity', name }
  return { kind: 'unknown', name }
}
