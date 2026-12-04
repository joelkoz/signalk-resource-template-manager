// Template validation (REQUIREMENTS §5), shared by the provider and the web
// app. Pure: no I/O.

import { isBuiltinOverride } from './builtins'
import { globMatch } from './glob'
import { idError, joinKey, resourceTypeError } from './key'
import { isValidPropertyName } from 'signalk-template-views'
import { ValidationResult } from './types'
import { CATEGORY_KEYWORD, NON_QUANTITY_CATEGORIES } from './units'
import { viewIssueText, viewProblems } from './views'

const RESERVED_PREFIX = /^sk[A-Z]/
const ROOT_METADATA = new Set(['name', 'description', 'type'])

/** The name rule in words, to follow a colon in a message. */
export const PROPERTY_NAME_RULE =
  'use ASCII letters, digits, "_", ":" and "-", not starting with a digit, ":" or "-"'
/** The name rule as a sentence, for an inline hint. */
export const PROPERTY_NAME_HINT =
  'Use ASCII letters, digits, "_", ":" and "-", not starting with a digit, ":" or "-"'

type Json = Record<string, unknown>

function isObject(v: unknown): v is Json {
  return typeof v === 'object' && v !== null && !Array.isArray(v)
}

function isStringArray(v: unknown): v is string[] {
  return Array.isArray(v) && v.every((s) => typeof s === 'string')
}

function isNonEmptyString(v: unknown): v is string {
  return typeof v === 'string' && v !== ''
}

/**
 * Whether `name` may be declared in a template's schema (#3407 §1.8:
 * `^[A-Za-z_][A-Za-z0-9_:-]*$`; views give `.`, `|`, `@`, `,`, whitespace and
 * braces a meaning). The rule is the views package's, so the two never
 * disagree. Applies to declared names only: a resource's bag may still hold
 * any other key.
 */
export function isPropertyName(name: string): boolean {
  return isValidPropertyName(name)
}

export function isReservedName(name: string, resourceType: string): boolean {
  return (
    RESERVED_PREFIX.test(name) ||
    name === 'readOnly' ||
    (resourceType === 'routes' && name === 'coordinatesMeta')
  )
}

export function validateTemplate(key: string, body: unknown): ValidationResult {
  const errors: string[] = []
  const warnings: string[] = []

  if (!isObject(body)) {
    return { errors: ['The template must be a JSON object'], warnings }
  }

  const { resourceType, id, name, schema } = body

  if (typeof resourceType !== 'string') errors.push('resourceType is required and must be a string')
  if (typeof id !== 'string') errors.push('id is required and must be a string')
  if (!isNonEmptyString(name)) errors.push('name is required and must be a non-empty string')
  if (!isObject(schema)) errors.push('schema is required and must be an object')

  if (typeof resourceType === 'string') {
    const e = resourceTypeError(resourceType)
    if (e) errors.push(e)
  }
  if (typeof id === 'string') {
    const e = idError(id)
    if (e) errors.push(e)
  }
  if (typeof resourceType === 'string' && typeof id === 'string') {
    const expected = joinKey(resourceType, id)
    if (key !== expected) {
      errors.push(`The key "${key}" does not match resourceType:id ("${expected}")`)
    }
  }

  let propertyNames: string[] = []
  if (isObject(schema)) {
    if (schema.type !== 'object') errors.push('schema.type must be "object"')

    if (schema.properties !== undefined) {
      if (!isObject(schema.properties)) {
        errors.push('schema.properties must be an object')
      } else {
        propertyNames = Object.keys(schema.properties)
        const rt = typeof resourceType === 'string' ? resourceType : ''
        for (const p of propertyNames) {
          if (!isPropertyName(p)) {
            errors.push(`Field name ${JSON.stringify(p)} is not allowed: ${PROPERTY_NAME_RULE}`)
          } else if (isReservedName(p, rt)) {
            errors.push(`Field name "${p}" is reserved`)
          } else if (ROOT_METADATA.has(p)) {
            warnings.push(
              `Field "${p}" shadows the resource's own ${p}; keep ${p} at the resource root`
            )
          }
          const prop = (schema.properties as Record<string, unknown>)[p]
          if (isObject(prop) && prop[CATEGORY_KEYWORD] !== undefined) {
            const category = String(prop[CATEGORY_KEYWORD])
            const types = Array.isArray(prop.type) ? prop.type : [prop.type]
            if (!types.includes('number') && !types.includes('integer')) {
              warnings.push(`Field "${p}": ${CATEGORY_KEYWORD} applies only to number fields`)
            } else if (NON_QUANTITY_CATEGORIES.has(category)) {
              warnings.push(`Field "${p}": ${CATEGORY_KEYWORD} "${category}" is not a physical quantity`)
            }
          }
        }
      }
    }

    if ('additionalProperties' in schema && schema.additionalProperties !== true) {
      errors.push('schema.additionalProperties must be absent or true (the property bag stays open)')
    }

    if (schema.required !== undefined) {
      if (!isStringArray(schema.required)) {
        errors.push('schema.required must be an array of strings')
      } else if (schema.required.length > 0 && isBuiltinOverride(resourceType, id)) {
        // Waypoints of a built-in type exist without these fields, and every
        // untyped waypoint shows as `waypoint`: none may become unsaveable.
        errors.push(
          `"${String(id)}" names a built-in waypoint type: its fields are always optional, so schema.required must be empty`
        )
      } else {
        const rt = typeof resourceType === 'string' ? resourceType : ''
        for (const r of schema.required) {
          if (isReservedName(r, rt)) {
            // Clients remove reserved names before validating (#3407 §1.6),
            // so a required reserved name fails every resource.
            warnings.push(`required lists the reserved name "${r}", so every resource would fail validation`)
          } else if (!propertyNames.includes(r)) {
            warnings.push(`required lists "${r}", which the schema does not declare`)
          }
        }
      }
    }
  }

  if (body.summary !== undefined) {
    if (!isStringArray(body.summary)) {
      errors.push('summary must be an array of strings')
    } else {
      for (const s of body.summary) {
        if (!propertyNames.includes(s)) {
          warnings.push(`summary lists "${s}", which the schema does not declare`)
        }
      }
    }
  }

  if (body.includeDescription !== undefined && typeof body.includeDescription !== 'boolean') {
    errors.push('includeDescription must be true or false')
  }

  const { icon, icons } = body
  if (icon !== undefined && !isNonEmptyString(icon)) {
    errors.push('icon must be a non-empty string')
  }
  const iconsValid = Array.isArray(icons) && icons.every(isNonEmptyString)
  if (icons !== undefined && !iconsValid) {
    errors.push('icons must be an array of non-empty strings')
  }
  if (isNonEmptyString(icon) && iconsValid) {
    if (!(icons as string[]).some((entry) => globMatch(entry, icon))) {
      warnings.push(`The default icon "${icon}" is not one of the allowed icons`)
    }
  }

  // Views (#3407 §1.7): their text is checked against the declared fields.
  const views = viewProblems(body)
  errors.push(...views.errors.map(viewIssueText))
  warnings.push(...views.warnings.map(viewIssueText))

  return { errors, warnings }
}
