// Templates that override a chartplotter's built-in waypoint type
// (SignalK/signalk-server#3407 §1.5: a published template with a built-in's
// bare id overrides it). Waypoints of that type existed before the override,
// and for `waypoint` every untyped waypoint shows under it, so an override
// cannot make a field required, and this plugin refuses `required` on such a
// template (REQUIREMENTS §4.2).

import { Template } from './types'

/** Freeboard-SK's built-in waypoint types (BUILTIN_WAYPOINT_TEMPLATES). */
export const BUILTIN_WAYPOINT_IDS: ReadonlySet<string> = new Set([
  'waypoint',
  'pseudoaton',
  'whale',
  'pob',
  'start-boat',
  'start-pin'
])

/**
 * True when a template of `resourceType` with this `id` is treated as an
 * override of a built-in waypoint type. Matched without case, deliberately
 * stricter than Freeboard-SK, which overrides only on an exact id: legacy
 * waypoints carry mixed-case types such as `pseudoAtoN`, and a template with
 * that exact id would claim them, so a case variant gets the same rule.
 */
export function isBuiltinOverride(resourceType: unknown, id: unknown): boolean {
  return (
    resourceType === 'waypoints' &&
    typeof id === 'string' &&
    BUILTIN_WAYPOINT_IDS.has(id.toLowerCase())
  )
}

/** The fields a built-in override marks required, or [] when it marks none. */
export function builtinRequired(template: Pick<Template, 'resourceType' | 'id' | 'schema'>): string[] {
  if (!isBuiltinOverride(template.resourceType, template.id)) return []
  const required = template.schema?.required
  return Array.isArray(required) ? required.filter((r): r is string => typeof r === 'string') : []
}

/**
 * A built-in override without `schema.required`, and whether anything was
 * removed. Used on load, so a stored template that predates the rule keeps
 * being served.
 */
export function withoutBuiltinRequired<T extends Template>(template: T): { template: T; stripped: string[] } {
  const stripped = builtinRequired(template)
  if (stripped.length === 0 || !template.schema) return { template, stripped }
  const schema = { ...template.schema }
  delete schema.required
  return { template: { ...template, schema }, stripped }
}

export const BUILTIN_REQUIRED_MESSAGE = 'Fields of a built-in waypoint type are always optional'
