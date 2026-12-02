// Import and export of template files (REQUIREMENTS §7.10).

import { joinKey } from '../../../src/shared/key'
import { Template } from '../../../src/shared/types'
import { validateTemplate } from '../../../src/shared/validate'

export type ImportStatus = 'new' | 'replace' | 'conflict' | 'invalid'

export interface ImportItem {
  key: string
  template: Record<string, unknown>
  status: ImportStatus
  errors: string[]
}

export function stripMeta<T extends Record<string, unknown>>(t: T): Omit<T, '$source' | 'timestamp'> {
  const { $source: _s, timestamp: _t, ...rest } = t
  return rest
}

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v)
}

function looksLikeTemplate(v: Record<string, unknown>): boolean {
  return typeof v.resourceType === 'string' && typeof v.id === 'string'
}

/** Accepts a listing object, a single template, or an array of templates. */
export function parseImport(text: string): { templates: unknown[]; error?: undefined } | { error: string } {
  let data: unknown
  try {
    data = JSON.parse(text)
  } catch (e) {
    return { error: `Not valid JSON: ${(e as Error).message}` }
  }
  if (Array.isArray(data)) return { templates: data }
  if (isObject(data)) {
    return { templates: looksLikeTemplate(data) ? [data] : Object.values(data) }
  }
  return { error: 'Expected a template, a list of templates, or an exported file' }
}

export function classifyImport(
  items: readonly unknown[],
  ownKeys: ReadonlySet<string>,
  foreignKeys: ReadonlySet<string>
): ImportItem[] {
  return items.map((item) => {
    if (!isObject(item)) {
      return { key: '', template: {}, status: 'invalid', errors: ['Not a template object'] }
    }
    const template = stripMeta(item)
    const key =
      typeof template.resourceType === 'string' && typeof template.id === 'string'
        ? joinKey(template.resourceType, template.id)
        : ''
    const { errors } = validateTemplate(key, template)
    if (errors.length > 0) return { key, template, status: 'invalid', errors }
    if (foreignKeys.has(key)) return { key, template, status: 'conflict', errors: [] }
    return { key, template, status: ownKeys.has(key) ? 'replace' : 'new', errors: [] }
  })
}

/** A listing-shaped export: `{ "<key>": template }`, without $source / timestamp. */
export function exportListing(templates: readonly Template[]): Record<string, unknown> {
  const out: Record<string, unknown> = {}
  for (const t of templates) out[joinKey(t.resourceType, t.id)] = stripMeta(t)
  return out
}
