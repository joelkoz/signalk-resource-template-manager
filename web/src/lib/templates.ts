import { joinKey } from '../../../src/shared/key'
import { Template } from '../../../src/shared/types'
import { DEFAULT_NAMESPACE, draftId, IdDraft } from './templateId'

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
 * A copy of `source` under a new name and id (REQUIREMENTS §7.3). `foreign`
 * says the source is another provider's: its key is not in this plugin's own
 * listing (the same rule the rest of the app uses). Such a copy drops the
 * flags that describe that provider's
 * own data: `readOnly: true` on its properties (values the provider writes;
 * in the user's template nobody would, so the fields would be unfillable and
 * locked in the editor) and `userCreatable: false` (waypoints only that
 * provider creates; the user's copy would be missing from a chartplotter's
 * list of templates to create a waypoint from). It also starts with no
 * `description`: theirs describes their data, not the user's.
 */
export function copyTemplate(source: Template, name: string, id: string, foreign: boolean): Template {
  const { id: _id, name: _name, $source: _s, timestamp: _t, ...rest } = structuredClone(source)
  const properties = rest.schema?.properties
  if (foreign) {
    delete rest.description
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

/**
 * The source id's part after its namespace (all of a bare id), made into a
 * valid id part: runs of characters an id part may not hold (whitespace, ":",
 * "/", "\\", NUL) become "-".
 */
export function localIdOf(id: string): string {
  const i = id.indexOf(':')
  const local = i >= 0 ? id.slice(i + 1) : id
  return local.replace(/[\s/\\:\u0000]+/g, '-').replace(/^-+|-+$/g, '')
}

/** What the New dialog last filled in, to tell an untouched default from the user's own entry. */
export interface CopyDefaults {
  name: string
  draft: IdDraft
}

/**
 * The editable defaults for a copy of another provider's template: the
 * "(Custom)" name and the source's id under `custom`, made unique against
 * `existingKeys` with "-2", "-3", … (`actcapt:marina` → `custom:marina`, or
 * `custom:marina-2` if that is taken). The id does not follow later name edits.
 */
export function copyDefaults(source: Template, existingKeys: ReadonlySet<string>): CopyDefaults {
  const name = customCopyName(source.name)
  const base = localIdOf(source.id) || 'copy'
  let local = base
  for (let n = 2; existingKeys.has(joinKey(source.resourceType, `${DEFAULT_NAMESPACE}:${local}`)); n++) {
    local = `${base}-${n}`
  }
  return { name, draft: { namespace: DEFAULT_NAMESPACE, local, localEdited: true } }
}

/**
 * True when the dialog's name and id are free to be replaced by defaults:
 * still empty (and the id not typed), or exactly the defaults last filled in.
 */
export function untouchedByUser(last: CopyDefaults | null, name: string, draft: IdDraft): boolean {
  if (last) return last.name === name && draftId(last.draft) === draftId(draft)
  return name.trim() === '' && !draft.localEdited && draft.namespace === DEFAULT_NAMESPACE
}
