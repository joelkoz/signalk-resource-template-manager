// Schema <-> field-row model for the editor's Fields pane (REQUIREMENTS §7.4,
// §7.5). The mapping never drops data: a row the editor cannot author keeps
// its definition verbatim, and an authored row only touches the keywords it
// manages, and only when the user changed them, so an untouched template
// round-trips byte for byte.

import { PropertySchema, Template } from '../../../src/shared/types'
import { CATEGORY_KEYWORD } from '../../../src/shared/units'
import { isPropertyName, PROPERTY_NAME_HINT } from '../../../src/shared/validate'
import { keyForLabel, newKeyError, uniqueKey } from './fieldKey'

export type Kind = 'text' | 'choice' | 'number' | 'integer' | 'boolean' | 'datetime' | 'locked'

export const KIND_LABELS: Record<Exclude<Kind, 'locked'>, string> = {
  text: 'Text',
  choice: 'Choice',
  number: 'Number',
  integer: 'Whole number',
  boolean: 'Yes/No',
  datetime: 'Date and time'
}

export interface FieldRow {
  /** Stable identity for UI lists; not stored. */
  uid: string
  key: string
  /** True once the row has been saved with the template. */
  saved: boolean
  /** The key the row was last saved under; undefined for an unsaved row. */
  savedKey?: string
  /** UI only, never stored: whether the row's editor is open. */
  expanded: boolean
  /** UI only, never stored: a saved key is locked until the user unlocks it. */
  keyUnlocked: boolean
  /** UI only: true once the key was typed (or came from a template); it then stops following the label. */
  keyEdited: boolean
  kind: Kind
  title: string
  description: string
  required: boolean
  summary: boolean
  maxLength?: number
  choices: string[]
  minimum?: number
  maximum?: number
  category?: string
  /** The property as it was loaded; undefined for a new row. */
  original?: PropertySchema
}

export interface FieldModel {
  rows: FieldRow[]
  /** `required` / `summary` entries naming no declared field, kept at the end. */
  extraRequired: string[]
  extraSummary: string[]
}

// Keywords that change what the value is; a property using one is locked,
// except `format: "date-time"` on a string, which is the Date and time kind.
const STRUCTURAL = [
  'format', 'const', 'oneOf', 'anyOf', 'allOf', 'not', '$ref', 'if', 'then', 'else', 'items', 'properties'
]

const KIND_TYPE: Record<Exclude<Kind, 'locked'>, string> = {
  text: 'string',
  choice: 'string',
  number: 'number',
  integer: 'integer',
  boolean: 'boolean',
  datetime: 'string'
}

// Which managed keywords each kind owns, beyond type / title / description.
const KIND_KEYWORDS: Record<Exclude<Kind, 'locked'>, string[]> = {
  text: ['maxLength'],
  choice: ['enum'],
  number: ['minimum', 'maximum', CATEGORY_KEYWORD],
  integer: ['minimum', 'maximum'],
  boolean: [],
  datetime: ['format']
}
const ALL_KIND_KEYWORDS = ['maxLength', 'enum', 'minimum', 'maximum', CATEGORY_KEYWORD, 'format']

/** The one `format` the editor authors (an RFC 3339 timestamp). */
export const DATE_TIME_FORMAT = 'date-time'

// String constraints that no timestamp is written to satisfy: switching a
// field to Date and time removes them, or every picked date would fail them.
const DROPPED_ENTERING_DATETIME = ['pattern', 'minLength']

/**
 * True for the Date and time shape: a string with `format: "date-time"`, no
 * `enum` and no other keyword that changes what the value is. The same test
 * a chartplotter applies before showing the value as a local date.
 */
export function isDateTimeProperty(prop: unknown): boolean {
  if (typeof prop !== 'object' || prop === null || Array.isArray(prop)) return false
  const p = prop as PropertySchema
  return (
    p.type === 'string' &&
    p.format === DATE_TIME_FORMAT &&
    !('enum' in p) &&
    STRUCTURAL.filter((k) => k in p).length === 1
  )
}

let uidCounter = 0
const nextUid = () => `f${++uidCounter}`

function optionalString(v: unknown): string | null {
  if (v === undefined) return ''
  return typeof v === 'string' ? v : null
}

function optionalNumber(v: unknown): number | undefined | null {
  if (v === undefined) return undefined
  return typeof v === 'number' && Number.isFinite(v) ? v : null
}

interface Parsed {
  kind: Kind
  title: string
  description: string
  maxLength?: number
  choices: string[]
  minimum?: number
  maximum?: number
  category?: string
}

function parseProperty(prop: unknown): Parsed {
  const locked: Parsed = { kind: 'locked', title: '', description: '', choices: [] }
  if (typeof prop !== 'object' || prop === null || Array.isArray(prop)) return locked
  const p = prop as PropertySchema
  const title = optionalString(p.title)
  const description = optionalString(p.description)
  if (title === null || description === null) return locked
  if (p.readOnly === true) return { ...locked, title }
  // Only the plain shape is the Date and time kind; with an enum it is a
  // fixed list of instants, which the editor cannot author.
  const dateTime = isDateTimeProperty(p)
  if (!dateTime && STRUCTURAL.some((k) => k in p)) return { ...locked, title }

  // Every authored row reads the stored limits, whether or not its kind
  // manages them: after a kind change, a kept limit then shows in the row,
  // and clearing it is seen as a change (§7.4).
  const base = {
    title,
    description,
    choices: [] as string[],
    maxLength: optionalNumber(p.maxLength) ?? undefined,
    minimum: optionalNumber(p.minimum) ?? undefined,
    maximum: optionalNumber(p.maximum) ?? undefined
  }
  if (dateTime) return { ...base, kind: 'datetime' }
  switch (p.type) {
    case 'string': {
      if ('enum' in p) {
        const e = p.enum
        if (!Array.isArray(e) || !e.every((c) => typeof c === 'string')) return { ...locked, title }
        return { ...base, kind: 'choice', choices: [...(e as string[])] }
      }
      const maxLength = optionalNumber(p.maxLength)
      if (maxLength === null) return { ...locked, title }
      return { ...base, kind: 'text', maxLength }
    }
    case 'number':
    case 'integer': {
      if ('enum' in p) return { ...locked, title }
      const minimum = optionalNumber(p.minimum)
      const maximum = optionalNumber(p.maximum)
      const cat = p[CATEGORY_KEYWORD]
      if (minimum === null || maximum === null) return { ...locked, title }
      if (cat !== undefined && typeof cat !== 'string') return { ...locked, title }
      return { ...base, kind: p.type, minimum, maximum, category: cat as string | undefined }
    }
    case 'boolean':
      if ('enum' in p) return { ...locked, title }
      return { ...base, kind: 'boolean' }
    default:
      return { ...locked, title }
  }
}

export function fieldsFromTemplate(template: Template, saved = true): FieldModel {
  const props = template.schema?.properties ?? {}
  const keys = Object.keys(props)
  const required = Array.isArray(template.schema?.required) ? template.schema.required : []
  const summary = Array.isArray(template.summary) ? template.summary : []
  const rows: FieldRow[] = keys.map((key) => {
    const original = props[key]
    return {
      uid: nextUid(),
      key,
      saved,
      savedKey: saved ? key : undefined,
      // An existing template opens with its properties collapsed.
      expanded: !saved,
      keyUnlocked: false,
      keyEdited: true,
      required: required.includes(key),
      summary: summary.includes(key),
      original,
      ...parseProperty(original)
    }
  })
  return {
    rows,
    extraRequired: required.filter((k) => !keys.includes(k)),
    extraSummary: summary.filter((k) => !keys.includes(k))
  }
}

/** A new, unsaved Text row with a key derived from the label. */
export function newRow(label: string, existing: readonly FieldRow[]): FieldRow {
  const taken = new Set(existing.map((r) => r.key))
  return {
    uid: nextUid(),
    key: uniqueKey(keyForLabel(label), taken),
    saved: false,
    expanded: true,
    keyUnlocked: false,
    keyEdited: false,
    kind: 'text',
    title: label,
    description: '',
    required: false,
    summary: false,
    choices: []
  }
}

function same(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b)
}

function rowValue(row: Parsed, keyword: string): unknown {
  switch (keyword) {
    case 'type':
      return row.kind === 'locked' ? undefined : KIND_TYPE[row.kind]
    case 'title':
      return row.title || undefined
    case 'description':
      return row.description || undefined
    case 'maxLength':
      return row.maxLength
    case 'enum':
      return row.kind === 'choice' ? row.choices : undefined
    case 'minimum':
      return row.minimum
    case 'maximum':
      return row.maximum
    case CATEGORY_KEYWORD:
      return row.category
    case 'format':
      return row.kind === 'datetime' ? DATE_TIME_FORMAT : undefined
    default:
      return undefined
  }
}

function toProperty(row: FieldRow): PropertySchema {
  if (row.kind === 'locked') return structuredClone(row.original ?? {})
  const prop: PropertySchema = structuredClone(row.original ?? {})
  const before = row.original ? parseProperty(row.original) : undefined
  const kindChanged = !before || before.kind !== row.kind

  const managed = ['type', 'title', 'description', ...KIND_KEYWORDS[row.kind]]
  for (const keyword of managed) {
    const next = rowValue(row, keyword)
    if (before && !kindChanged && same(rowValue(before, keyword), next)) continue
    if (before && kindChanged && keyword !== 'type' && same(rowValue(before, keyword), next)) continue
    if (next === undefined) delete prop[keyword]
    else prop[keyword] = structuredClone(next)
  }
  if (kindChanged && before) {
    // The new kind does not manage these; leaving them would change the
    // meaning of the field (an enum on a free-text field, say).
    const keep = new Set(KIND_KEYWORDS[row.kind])
    for (const keyword of ALL_KIND_KEYWORDS) {
      if (!keep.has(keyword) && !(row.kind === 'integer' && keyword === CATEGORY_KEYWORD)) {
        delete prop[keyword]
      }
    }
    if (row.kind === 'datetime') for (const keyword of DROPPED_ENTERING_DATETIME) delete prop[keyword]
  }
  return prop
}

/** A copy of `template` with properties, required and summary rebuilt from the rows. */
export function applyFields(template: Template, model: FieldModel): Template {
  const out = structuredClone(template)
  const hadProperties = template.schema?.properties !== undefined
  if (model.rows.length > 0 || hadProperties) {
    const properties: Record<string, PropertySchema> = {}
    // defineProperty, not assignment: a key named "__proto__" (possible from
    // JSON or an import) must stay an own property, not set the prototype.
    for (const row of model.rows) {
      Object.defineProperty(properties, row.key, {
        value: toProperty(row),
        enumerable: true,
        writable: true,
        configurable: true
      })
    }
    out.schema.properties = properties
  }

  const required = rebuildList(
    template.schema?.required,
    [...model.rows.filter((r) => r.required).map((r) => r.key), ...model.extraRequired]
  )
  if (required) out.schema.required = required
  else delete out.schema.required

  const summary = rebuildList(
    template.summary,
    [...model.rows.filter((r) => r.summary).map((r) => r.key), ...model.extraSummary]
  )
  if (summary) out.summary = summary
  else delete out.summary
  return out
}

// `required` / `summary` are rebuilt in field order only when their members
// change; an unchanged list keeps its original order, so an untouched
// template round-trips exactly.
function rebuildList(original: unknown, next: string[]): string[] | undefined {
  if (Array.isArray(original)) {
    const before = new Set(original)
    if (before.size === next.length && next.every((k) => before.has(k))) return [...original]
    return next
  }
  return next.length > 0 ? next : undefined
}

/**
 * True when the row's key must pass the new-key rules: an unsaved row, or a
 * saved one the user renamed. An unchanged saved key is kept whatever its
 * form (keys from elsewhere may fall outside the new-key grammar).
 */
export function keyIsNew(row: FieldRow): boolean {
  return !row.saved || row.key !== row.savedKey
}

/**
 * Why a row's property name cannot be saved, or null. A typed name (new, or
 * a saved one renamed) gets every key check; a saved name kept as it is was
 * valid when stored, so only the name rule (#3407 §1.8) can fail it now.
 */
export function rowKeyError(row: FieldRow, otherKeys: ReadonlySet<string>, resourceType: string): string | null {
  if (keyIsNew(row)) return newKeyError(row.key, otherKeys, resourceType)
  return isPropertyName(row.key) ? null : `${PROPERTY_NAME_HINT}. Rename or delete this field to save the template.`
}

/** The saved key a saved row has been renamed from, or null. */
export function renamedFrom(row: FieldRow): string | null {
  return row.saved && row.savedKey !== undefined && row.key !== row.savedKey ? row.savedKey : null
}

/** True when the row's key input is read-only: a saved key not unlocked. */
export function keyLocked(row: FieldRow): boolean {
  return row.saved && !row.keyUnlocked
}

/**
 * Whether the row's Required checkbox can be changed. An override of a
 * built-in waypoint type cannot mark fields required (REQUIREMENTS §4.2),
 * but a row that is somehow required can still be unchecked.
 */
export function requiredEditable(row: FieldRow, builtinOverride: boolean): boolean {
  return !builtinOverride || row.required
}

/** The data-loss warning for a renamed saved key, or null. */
export function renameWarning(row: FieldRow): string | null {
  const old = renamedFrom(row)
  return old === null
    ? null
    : `Renamed from “${old}”: any data waypoints stored under “${old}” will be lost.`
}

/**
 * The warning shown under a saved key while it is unlocked: the rename
 * warning once it differs, before that a notice that renaming loses data.
 */
export function unlockedKeyWarning(row: FieldRow): string | null {
  if (!row.saved || !row.keyUnlocked) return renameWarning(row)
  return (
    renameWarning(row) ??
    `Renaming “${row.savedKey ?? row.key}” loses any data waypoints stored under it.`
  )
}

/** The row locked again, its key restored to the saved one. */
export function relockKey(row: FieldRow): FieldRow {
  return { ...row, keyUnlocked: false, key: row.savedKey ?? row.key }
}

/**
 * The row with a new kind. A whole-number row does not author a category but
 * keeps the one its saved definition had (if any), so its category is reset
 * to that: the editor then shows what will be written.
 */
export function withKind(row: FieldRow, kind: Exclude<Kind, 'locked'>): FieldRow {
  if (kind !== 'integer') return { ...row, kind }
  const original = row.original?.[CATEGORY_KEYWORD]
  return { ...row, kind, category: typeof original === 'string' ? original : undefined }
}

/** The patch for a label edit: an unsaved row's key follows the label until typed. */
export function labelPatch(row: FieldRow, title: string, otherKeys: ReadonlySet<string>): Partial<FieldRow> {
  return row.saved || row.keyEdited ? { title } : { title, key: uniqueKey(keyForLabel(title), otherKeys) }
}

/** Why a row's own settings cannot be saved, or null. */
export function rowError(row: FieldRow): string | null {
  if (row.kind === 'choice') {
    if (row.choices.length === 0) return 'Add at least one choice'
    if (row.choices.some((c) => c.trim() === '')) return 'Choices cannot be empty'
    if (new Set(row.choices).size !== row.choices.length) return 'Choices must be different'
  }
  if (row.kind === 'number' || row.kind === 'integer') {
    if (row.kind === 'integer') {
      for (const v of [row.minimum, row.maximum]) {
        if (v !== undefined && !Number.isInteger(v)) return 'Min and max must be whole numbers'
      }
    }
    if (row.minimum !== undefined && row.maximum !== undefined && row.minimum > row.maximum) {
      return 'Min must not be greater than max'
    }
  }
  if (row.kind === 'text' && row.maxLength !== undefined) {
    if (!Number.isInteger(row.maxLength) || row.maxLength < 1) return 'Max length must be a whole number of 1 or more'
  }
  return null
}

/**
 * The editor's per-row errors and warnings, to list beside the validator's
 * (REQUIREMENTS §7.4). A name outside the name rule is left to the validator,
 * which already reports it, so the list shows it once; the row shows it
 * inline.
 */
export function fieldProblems(rows: FieldRow[], resourceType: string): { errors: string[]; warnings: string[] } {
  const errors: string[] = []
  const warnings: string[] = []
  const keys = new Set<string>()
  for (const row of rows) {
    const others = new Set(rows.filter((r) => r.uid !== row.uid).map((r) => r.key))
    const nameOk = isPropertyName(row.key)
    const e = (nameOk && rowKeyError(row, others, resourceType)) || (row.kind !== 'locked' && rowError(row))
    if (e) errors.push(`${row.title || row.key}: ${e}`)
    const loss = renameWarning(row)
    if (!e && nameOk && loss) warnings.push(`${row.title || row.key}: ${loss}`)
    if (keys.has(row.key)) errors.push(`Two fields use the key ${row.key}`)
    keys.add(row.key)
  }
  return { errors, warnings }
}
