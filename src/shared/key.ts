// Template resource keys: `<resourceType>:<id>`, split at the FIRST colon
// (SignalK/signalk-server#3407 §1.5). Ids are compared exactly and never
// normalised.

const NAME = /^[A-Za-z0-9_-]+$/
// Whitespace, path separators and NUL are never valid in an id.
const ID_FORBIDDEN = /[\s/\\\u0000]/

export interface KeyParts {
  resourceType: string
  id: string
}

/** Splits a key at its first colon; null when either part would be empty. */
export function splitKey(key: string): KeyParts | null {
  const i = key.indexOf(':')
  if (i <= 0 || i === key.length - 1) return null
  return { resourceType: key.slice(0, i), id: key.slice(i + 1) }
}

export function joinKey(resourceType: string, id: string): string {
  return `${resourceType}:${id}`
}

/** An error message, or null when `resourceType` is valid. */
export function resourceTypeError(resourceType: string): string | null {
  if (!NAME.test(resourceType)) {
    return `resourceType "${resourceType}" must be letters, digits, "_" or "-"`
  }
  return null
}

/** An error message, or null when `id` is valid. */
export function idError(id: string): string | null {
  if (id === '') return 'id must not be empty'
  if (ID_FORBIDDEN.test(id)) {
    return `id "${id}" must not contain whitespace, "/", "\\" or NUL`
  }
  if (id.startsWith(':') || id.endsWith(':')) {
    return `id "${id}" must not start or end with ":"`
  }
  const colon = id.indexOf(':')
  if (colon > 0 && !NAME.test(id.slice(0, colon))) {
    return `id "${id}": the namespace before ":" must be letters, digits, "_" or "-"`
  }
  return null
}
