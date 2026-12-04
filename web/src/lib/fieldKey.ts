// Field keys for new fields: camelCase of the label's ASCII letters and digits.

import { isPropertyName, isReservedName, PROPERTY_NAME_RULE } from '../../../src/shared/validate'

/** The name rule as an inline hint: "Use ASCII letters, …". */
export const NAME_RULE_HINT = PROPERTY_NAME_RULE.charAt(0).toUpperCase() + PROPERTY_NAME_RULE.slice(1)
const ROOT_METADATA = new Set(['name', 'description', 'type'])

export function keyForLabel(label: string): string {
  const words = label
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .split(/[^A-Za-z0-9]+/)
    .filter(Boolean)
  if (words.length === 0) return 'field'
  const key = words
    .map((w, i) => {
      const lower = w.toLowerCase()
      return i === 0 ? lower : lower.charAt(0).toUpperCase() + lower.slice(1)
    })
    .join('')
  return /^[0-9]/.test(key) ? `field${key}` : key
}

export function uniqueKey(base: string, taken: ReadonlySet<string>): string {
  if (!taken.has(base)) return base
  let n = 2
  while (taken.has(`${base}${n}`)) n++
  return `${base}${n}`
}

/** Why a key typed for a new field cannot be used, or null. */
export function newKeyError(
  key: string,
  taken: ReadonlySet<string>,
  resourceType: string
): string | null {
  if (!isPropertyName(key)) return NAME_RULE_HINT
  if (isReservedName(key, resourceType)) return `"${key}" is reserved`
  if (taken.has(key)) return `Another field already uses "${key}"`
  return null
}

export function keyWarning(key: string): string | null {
  return ROOT_METADATA.has(key)
    ? `"${key}" shadows the waypoint's own ${key}; a different key is better`
    : null
}
