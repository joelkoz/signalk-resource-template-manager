import { PLUGIN_ID, Template } from '../../../src/shared/types'

export function blankTemplate(name: string, id: string): Template {
  return {
    resourceType: 'waypoints',
    id,
    name,
    // A new template offers the description; absent would mean false.
    includeDescription: true,
    schema: { type: 'object', properties: {} }
  }
}

/**
 * A copy of `source` under a new name and id (REQUIREMENTS §7.3). A copy of
 * another provider's template drops the flags that describe that provider's
 * own data: `readOnly: true` on its properties (values the provider writes;
 * in the user's template nobody would, so the fields would be unfillable and
 * locked in the editor) and `userCreatable: false` (waypoints only that
 * provider creates; the user's copy would be missing from a chartplotter's
 * list of templates to create a waypoint from).
 */
export function copyTemplate(source: Template, name: string, id: string): Template {
  const { id: _id, name: _name, $source: from, timestamp: _t, ...rest } = structuredClone(source)
  const properties = rest.schema?.properties
  if (from !== PLUGIN_ID) {
    if (rest.userCreatable === false) delete rest.userCreatable
    if (properties && typeof properties === 'object') {
      for (const prop of Object.values(properties)) {
        if (prop && typeof prop === 'object' && prop.readOnly === true) delete prop.readOnly
      }
    }
  }
  return { ...rest, resourceType: source.resourceType, id, name, schema: rest.schema }
}

const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v)

/**
 * Why a value cannot be shown or edited as a template, or null. This is the
 * shape the UI relies on to render, not the full contract (the shared
 * validator checks that before every write): listings from other providers
 * and text typed into the JSON tab are untrusted.
 */
export function templateShapeError(value: unknown): string | null {
  if (!isObject(value)) return 'it is not a JSON object'
  for (const member of ['resourceType', 'id', 'name'] as const) {
    if (typeof value[member] !== 'string') return `"${member}" is not a string`
  }
  const schema = value.schema
  if (!isObject(schema)) return '"schema" is not an object'
  if (schema.properties !== undefined && !isObject(schema.properties)) return '"schema.properties" is not an object'
  if (schema.required !== undefined && !Array.isArray(schema.required)) return '"schema.required" is not a list'
  if (value.summary !== undefined && !Array.isArray(value.summary)) return '"summary" is not a list'
  if (value.icons !== undefined && !Array.isArray(value.icons)) return '"icons" is not a list'
  if (value.icon !== undefined && typeof value.icon !== 'string') return '"icon" is not a string'
  return null
}

/** Splits a listing into the templates the UI can show and the keys it cannot. */
export function usableListing<T>(all: Record<string, T>): { usable: Record<string, T>; unusable: string[] } {
  const usable: Record<string, T> = {}
  const unusable: string[] = []
  for (const [key, value] of Object.entries(all)) {
    if (templateShapeError(value) === null) usable[key] = value
    else unusable.push(key)
  }
  return { usable, unusable }
}

/**
 * The template with the Details-pane description applied. `value` is what the
 * pane shows: the stored description when it is a string, else ''. When the
 * user has not changed it, the stored member is left exactly as it was (an
 * empty string, or a non-string written by another tool); otherwise an empty
 * value removes the member.
 */
export function withDescription<T extends Template>(t: T, value: string): T {
  const shown = typeof t.description === 'string' ? t.description : ''
  if (value === shown) return t
  const out = { ...t }
  if (value) out.description = value
  else delete out.description
  return out
}

/** Whether data entry offers the root description: only an explicit `true`. */
export function includesDescription(t: Pick<Template, 'includeDescription'>): boolean {
  return t.includeDescription === true
}

/**
 * The template with the Description checkbox applied. Unchanged: the stored
 * member is left exactly as it was. Ticked: `true`. Unticked: the member is
 * removed, since absent already means false.
 */
export function withIncludeDescription<T extends Template>(t: T, include: boolean): T {
  if (include === includesDescription(t)) return t
  const out = { ...t }
  if (include) out.includeDescription = true
  else delete out.includeDescription
  return out
}

/** True when `template` is published by a provider other than this plugin. */
export function fromOtherProvider(template: { $source?: unknown }): boolean {
  return template.$source !== PLUGIN_ID
}

export const CUSTOM_SUFFIX = ' (Custom)'

/**
 * The name offered for the user's copy of another provider's template: the
 * source's name without one trailing "(…)", plus " (Custom)". A chartplotter
 * offers templates by name, so the copy is easy to tell from the original:
 * "Marina (ActiveCaptain)" → "Marina (Custom)" (REQUIREMENTS §7.3).
 */
export function customCopyName(name: string): string {
  const base = name.replace(/\s*\([^()]*\)\s*$/, '').trim()
  return `${base || name.trim()}${CUSTOM_SUFFIX}`
}

/** The source id's part after its namespace (all of a bare id). */
export function localIdOf(id: string): string {
  const i = id.indexOf(':')
  return i >= 0 ? id.slice(i + 1) : id
}
