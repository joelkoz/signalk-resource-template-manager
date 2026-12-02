// Converts a number field's stored value (the category's base unit) to and
// from the user's preferred unit, using GET /signalk/v1/unitpreferences/active.

import { CATEGORY_KEYWORD, CategoryStatus, categoryStatus, QuantityCategory } from '../../../src/shared/units'
import { compileFormula } from './formula'

export interface Converter {
  /** Unit symbol to show next to the value; '' for raw stored units. */
  symbol: string
  /** True when values are converted to a preferred unit. */
  converted: boolean
  toDisplay: (stored: number) => number
  fromDisplay: (shown: number) => number
}

interface ActiveCategory {
  formula?: unknown
  inverseFormula?: unknown
  symbol?: unknown
  targetUnit?: unknown
}

const identity = (v: number) => v

function activeEntry(active: unknown, name: string): ActiveCategory | undefined {
  if (typeof active !== 'object' || active === null) return undefined
  const categories = (active as { categories?: unknown }).categories
  if (typeof categories !== 'object' || categories === null) return undefined
  const entry = (categories as Record<string, unknown>)[name]
  return typeof entry === 'object' && entry !== null ? (entry as ActiveCategory) : undefined
}

export function makeConverter(status: CategoryStatus, active: unknown): Converter {
  if (status.kind !== 'known') {
    return { symbol: '', converted: false, toDisplay: identity, fromDisplay: identity }
  }
  const { name, baseUnit } = status.category
  const base: Converter = { symbol: baseUnit, converted: false, toDisplay: identity, fromDisplay: identity }
  const entry = activeEntry(active, name)
  if (!entry || typeof entry.formula !== 'string' || typeof entry.inverseFormula !== 'string') {
    return base
  }
  const to = compileFormula(entry.formula)
  const from = compileFormula(entry.inverseFormula)
  if (!to || !from) return base
  const symbol =
    typeof entry.symbol === 'string' && entry.symbol !== ''
      ? entry.symbol
      : typeof entry.targetUnit === 'string'
        ? entry.targetUnit
        : baseUnit
  return { symbol, converted: true, toDisplay: to, fromDisplay: from }
}

/** Shows a converted value to 6 significant digits; storage is never rounded this far. */
export function formatForDisplay(n: number): number {
  return Number.isFinite(n) ? Number(n.toPrecision(6)) : n
}

/** Rounds away floating-point noise from a conversion (10 significant digits). */
export function displayNumber(n: number): number {
  return Number.isFinite(n) ? Number(n.toPrecision(10)) : n
}

/**
 * Whether the preview shows a property's value in the user's unit: number
 * fields with a known category only. Whole-number fields stay raw (the editor
 * shows their limits raw, and a converted value is rarely a whole number).
 */
export function convertsUnits(prop: unknown, categories: readonly QuantityCategory[]): boolean {
  if (typeof prop !== 'object' || prop === null) return false
  const p = prop as Record<string, unknown>
  return p.type === 'number' && categoryStatus(p[CATEGORY_KEYWORD], categories).kind === 'known'
}
