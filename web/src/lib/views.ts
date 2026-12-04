// Views authoring (REQUIREMENTS §7.4, Views): the Detail and Summary text boxes, the
// Insert menu's tags, Generate, and what the Preview renders them with. The
// rules of the view language live in signalk-template-views; this module
// only writes text in it and supplies the host's formatting.

import {
  declaredFields,
  escapeMarkdown,
  type Formatters,
  MEMBERS,
  parseTag,
  type Resource,
  type RenderFailure
} from 'signalk-template-views'
import { Template } from '../../../src/shared/types'
import { CATEGORY_KEYWORD, categoryStatus, QuantityCategory } from '../../../src/shared/units'
import { ViewIssue, viewIssueText, ViewName, VIEW_NAMES } from '../../../src/shared/views'
import { formatDateTime } from './dateTime'
import { compileFormula } from './formula'
import { convertsUnits, formatForDisplay, makeConverter } from './unitDisplay'

/** The text of each view box; '' is no view. */
export type ViewsModel = Record<ViewName, string>

const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v)

/** The view's text as its box shows it: '' when the view is absent or has no string text. */
function shownText(t: Template, name: ViewName): string {
  const views = t.views
  if (!isObject(views) || !Object.hasOwn(views, name)) return ''
  const view = views[name]
  return isObject(view) && typeof view.text === 'string' ? view.text : ''
}

export function viewsFromTemplate(t: Template): ViewsModel {
  return { detail: shownText(t, 'detail'), summary: shownText(t, 'summary') }
}

/**
 * The template with the view boxes applied. A box the user has not changed
 * leaves its view exactly as stored, so unknown view names, unknown members
 * and a `format` round-trip verbatim. A changed box sets only `text`; a box
 * changed to nothing but whitespace removes its view (a blank view would
 * stop clients falling back to the `summary` fields), and `views` goes when
 * nothing is left in it. A `views` that is not an object is replaced only
 * when a box changes.
 */
export function applyViews(t: Template, model: ViewsModel): Template {
  const changed = VIEW_NAMES.filter((name) => model[name] !== shownText(t, name))
  if (changed.length === 0) return t
  const views: Record<string, unknown> = isObject(t.views) ? { ...t.views } : {}
  for (const name of changed) {
    const text = model[name]
    if (text.trim() === '') {
      delete views[name]
    } else {
      const old = views[name]
      views[name] = { ...(isObject(old) ? old : {}), text }
    }
  }
  const out: Template = { ...t, views }
  if (Object.keys(views).length === 0) delete out.views
  return out
}

// ---- The Insert menu ----

/** A field the Insert menu offers: a declared property with a usable name. */
export interface ViewField {
  key: string
  label: string
  type: string
  /** The field's `x-sk-category`, when it has one. */
  category?: string
  /** Stored values a comparison can test: choices, or true/false. */
  values: string[]
}

function typeOf(prop: Record<string, unknown>): string {
  const t = prop.type
  if (typeof t === 'string') return t
  if (Array.isArray(t)) return String(t.find((x) => x !== 'null') ?? '')
  return ''
}

function choiceValues(prop: Record<string, unknown>): string[] {
  if (typeOf(prop) === 'boolean') return ['true', 'false']
  const values: string[] = []
  if (Array.isArray(prop.enum)) values.push(...prop.enum.map(String))
  for (const list of [prop.oneOf, prop.anyOf]) {
    if (!Array.isArray(list)) continue
    for (const entry of list) {
      if (isObject(entry) && Object.hasOwn(entry, 'const')) values.push(String(entry.const))
    }
  }
  return [...new Set(values)]
}

/**
 * The fields a view can show: the package's declared fields (a name a view
 * can name, #3407 §1.8, and not reserved). Objects and arrays are left out:
 * views render them empty.
 */
export function viewFields(t: Template): ViewField[] {
  const fields: ViewField[] = []
  for (const [key, prop] of declaredFields(t)) {
    const type = typeOf(prop)
    if (type === 'object' || type === 'array') continue
    const title = typeof prop.title === 'string' && prop.title.trim() ? prop.title.trim() : ''
    const category = prop[CATEGORY_KEYWORD]
    fields.push({
      key,
      label: title ? `${title} (${key})` : key,
      type,
      category: typeof category === 'string' ? category : undefined,
      values: choiceValues(prop)
    })
  }
  return fields
}

const MEMBER_LABELS: Record<string, string> = {
  '@name': 'Waypoint name',
  '@description': 'Waypoint description (its Markdown kept)',
  '@position': 'Position',
  '@latitude': 'Latitude',
  '@longitude': 'Longitude',
  '@template': 'Template name'
}

/**
 * The `@` members the package defines (#3407 §1.7), with what each prints.
 * `@description` goes in raw (`{{{…}}}`) to keep its Markdown.
 */
export const MEMBER_CHOICES: ReadonlyArray<{ tag: string; label: string }> = MEMBERS.map((m) => ({
  tag: m === '@description' ? `{{{${m}}}}` : `{{${m}}}`,
  label: MEMBER_LABELS[m] ?? m
}))

/** `{{key}}`, or `{{key|format}}`. */
export function variableTag(key: string, format?: string): string {
  return format ? `{{${key}|${format}}}` : `{{${key}}}`
}

/** The opening and closing tags of a section on `ref`. */
export function sectionTags(ref: string): [string, string] {
  return [`{{#${ref}}}`, `{{/${ref}}}`]
}

/**
 * The reference for "field equals value" (`kind|eq:full`), or null when a
 * tag cannot test that exact value: an empty value, a brace or line break
 * (which would end the tag), or anything the package does not read back
 * unchanged, such as spaces around it (#3407 §1.7 trims them).
 */
export function comparisonRef(key: string, value: string): string | null {
  if (value === '' || /[{}\r\n]/.test(value)) return null
  const ref = `${key}|eq:${value}`
  const tag = parseTag(ref)
  return tag.ref === key && tag.operator === 'eq' && tag.literal === value ? ref : null
}

export interface Insertion {
  text: string
  selectionStart: number
  selectionEnd: number
}

/**
 * `before` inserted in place of the selection, the caret after it. With
 * `after`, the selection is wrapped instead (a section around it) and stays
 * selected; with nothing selected the caret goes between the two.
 */
export function insertAt(text: string, start: number, end: number, before: string, after?: string): Insertion {
  const s = Math.max(0, Math.min(start, text.length))
  const e = Math.max(s, Math.min(end, text.length))
  if (after === undefined) {
    const caret = s + before.length
    return { text: text.slice(0, s) + before + text.slice(e), selectionStart: caret, selectionEnd: caret }
  }
  return {
    text: text.slice(0, s) + before + text.slice(s, e) + after + text.slice(e),
    selectionStart: s + before.length,
    selectionEnd: e + before.length
  }
}

// ---- Generate ----

/** A label for a table cell: Markdown-escaped, and no brace can start a tag. */
function cellLabel(text: string): string {
  return escapeMarkdown(text).replace(/[{}]/g, '\\$&')
}

/**
 * A starting Detail view: one two-column table of every field that has a
 * value. Each row is in its own section (a yes/no field shows when true), and
 * the header in one section over every field, so a waypoint with no values
 * shows no empty table.
 *
 * Mustache drops a line that holds only section tags, newline included
 * (standalone tags). So every line break here starts a row, on a line that
 * also holds text, and none is lost. '' when the template has no field a view
 * can show.
 */
export function generateDetailView(t: Template): string {
  const fields = viewFields(t)
  if (fields.length === 0) return ''
  const props = (t.schema.properties ?? {}) as Record<string, Record<string, unknown>>
  const all = fields.map((f) => f.key).join(',')
  const [open, close] = sectionTags(all)
  const rows = fields.map(({ key }) => {
    const title = typeof props[key]?.title === 'string' && String(props[key].title).trim() ? String(props[key].title) : key
    const [o, c] = sectionTags(key)
    return `${o}\n| ${cellLabel(title)} | ${variableTag(key)} |${c}`
  })
  return `${open}| | |\n|---|---|${close}${rows.join('')}`
}

// ---- Preview ----

/** One target unit Unit Preferences offers for a base unit. */
export interface UnitConversion {
  /** The unit's key, as a `{{field|<unit>}}` names it. */
  unit: string
  symbol: string
  longName?: string
  formula: string
}

/**
 * The units a base unit converts to, from GET /signalk/v1/unitpreferences/
 * definitions merged with /custom-definitions (custom wins). Either may be
 * undefined or malformed.
 */
export function unitConversions(baseUnit: string, definitions: unknown, custom?: unknown): UnitConversion[] {
  const byUnit = new Map<string, UnitConversion>()
  for (const source of [definitions, custom]) {
    if (!isObject(source)) continue
    const entry = source[baseUnit]
    if (!isObject(entry) || !isObject(entry.conversions)) continue
    for (const [unit, c] of Object.entries(entry.conversions)) {
      if (!isObject(c) || typeof c.formula !== 'string') continue
      byUnit.set(unit, {
        unit,
        symbol: typeof c.symbol === 'string' && c.symbol ? c.symbol : unit,
        longName: typeof c.longName === 'string' ? c.longName : undefined,
        formula: c.formula
      })
    }
  }
  return [...byUnit.values()]
}

/** What the preview formats values with: the server's unit data. */
export interface UnitData {
  categories: readonly QuantityCategory[]
  activeUnits: unknown
  definitions: unknown
  customDefinitions: unknown
}

/** The base unit of a field's category, when the category is known. */
export function baseUnitOf(category: string | undefined, categories: readonly QuantityCategory[]): string | null {
  const status = categoryStatus(category, categories)
  return status.kind === 'known' ? status.category.baseUnit : null
}

function hemisphere(value: number, positive: string, negative: string, degreesWidth: number): string {
  const abs = Math.abs(value)
  let degrees = Math.floor(abs)
  let minutes = Number(((abs - degrees) * 60).toFixed(3))
  if (minutes >= 60) {
    degrees += 1
    minutes = 0
  }
  return `${String(degrees).padStart(degreesWidth, '0')}° ${minutes.toFixed(3).padStart(6, '0')}′ ${value < 0 ? negative : positive}`
}

/** Degrees and decimal minutes: `50° 45.558′ N`. */
export function formatPosition(
  position: { latitude: number; longitude: number },
  part: 'position' | 'latitude' | 'longitude'
): string {
  const lat = hemisphere(position.latitude, 'N', 'S', 2)
  const lon = hemisphere(position.longitude, 'E', 'W', 3)
  return part === 'latitude' ? lat : part === 'longitude' ? lon : `${lat}, ${lon}`
}

/**
 * The host formatters for signalk-template-views, from the user's Unit
 * Preferences: the same conversion the Preview's input form uses.
 */
export function previewFormatters(units: UnitData): Formatters {
  return {
    number: (value, request) => {
      if (request.unit !== undefined) {
        const base = baseUnitOf(request.category, units.categories)
        if (!base) return null
        if (request.unit === base) return `${formatForDisplay(value)} ${base}`
        const conversions = unitConversions(base, units.definitions, units.customDefinitions)
        const c =
          conversions.find((x) => x.unit === request.unit) ?? conversions.find((x) => x.symbol === request.unit)
        const to = c && compileFormula(c.formula)
        return to && c ? `${formatForDisplay(to(value))} ${c.symbol}` : null
      }
      if (!convertsUnits(request.schema, units.categories)) return String(formatForDisplay(value))
      const converter = makeConverter(categoryStatus(request.category, units.categories), units.activeUnits)
      const shown = formatForDisplay(converter.toDisplay(value))
      return request.symbol && converter.symbol ? `${shown} ${converter.symbol}` : String(shown)
    },
    dateTime: (value) => formatDateTime(value),
    position: (position, part) => formatPosition(position, part)
  }
}

/** Where the Preview's sample waypoint is: a fixed spot, so @position shows something. */
export const SAMPLE_POSITION = { latitude: 50.7593, longitude: -1.2955 }

/** The Preview's scratch entries as a waypoint of the template. */
export function previewWaypoint(t: Template, data: Record<string, unknown>, name: string, description: string): Resource {
  const resource: Resource = {
    name: name.trim() || 'Sample waypoint',
    type: t.id,
    feature: {
      geometry: { type: 'Point', coordinates: [SAMPLE_POSITION.longitude, SAMPLE_POSITION.latitude] },
      properties: { ...data }
    }
  }
  if (description.trim()) resource.description = description
  return resource
}

/** The time a sample date-time field gets: fixed, so the Preview is the same every time. */
export const SAMPLE_DATE_TIME = '2026-06-01T12:00:00.000Z'

const SAMPLE_FORMATS: Record<string, string> = {
  'date-time': SAMPLE_DATE_TIME,
  date: '2026-06-01',
  time: '12:00:00',
  email: 'name@example.com',
  uri: 'https://example.com',
  url: 'https://example.com',
  iri: 'https://example.com'
}

/**
 * A value the form accepts for one property, or undefined when there is no
 * safe one to make up (a `pattern`, an unknown `format`, an exclusive limit
 * or `multipleOf`, an object or array).
 * Choices take their first value, yes/no is Yes (so its section shows),
 * numbers are 1 moved inside their limits (in the base unit), text is
 * "Sample <title>" cut to its maximum length.
 */
export function sampleValue(key: string, prop: unknown): unknown {
  if (!isObject(prop)) return undefined
  if (Object.hasOwn(prop, 'const')) return prop.const
  if (Array.isArray(prop.enum) && prop.enum.length > 0) return prop.enum[0]
  for (const list of [prop.oneOf, prop.anyOf]) {
    if (!Array.isArray(list)) continue
    const entry = list.find((e) => isObject(e) && Object.hasOwn(e, 'const'))
    if (entry) return (entry as Record<string, unknown>).const
  }
  const type = typeOf(prop)
  if (type === 'boolean') return true
  if (type === 'number' || type === 'integer') {
    // Limits a made-up number cannot be sure to meet: leave the field empty.
    if (prop.exclusiveMinimum !== undefined || prop.exclusiveMaximum !== undefined || prop.multipleOf !== undefined) {
      return undefined
    }
    const min = typeof prop.minimum === 'number' ? prop.minimum : undefined
    const max = typeof prop.maximum === 'number' ? prop.maximum : undefined
    let v = 1
    if (min !== undefined && v < min) v = min
    if (max !== undefined && v > max) v = max
    if (type === 'integer' && !Number.isInteger(v)) {
      v = min !== undefined && v === min ? Math.ceil(v) : Math.floor(v)
      if ((min !== undefined && v < min) || (max !== undefined && v > max)) return undefined
    }
    return v
  }
  if (type !== 'string') return undefined
  if (typeof prop.format === 'string') {
    return Object.hasOwn(SAMPLE_FORMATS, prop.format) ? SAMPLE_FORMATS[prop.format] : undefined
  }
  if (prop.pattern !== undefined) return undefined
  const title = typeof prop.title === 'string' && prop.title.trim() ? prop.title.trim() : key
  let text = `Sample ${title}`
  if (typeof prop.maxLength === 'number') text = text.slice(0, Math.max(0, prop.maxLength))
  if (typeof prop.minLength === 'number' && text.length < prop.minLength) return undefined
  return text === '' ? undefined : text
}

const isBlank = (v: unknown) => v === undefined || v === null || v === ''

/**
 * The Preview's scratch values with every empty field given a sample value,
 * so a view whose rows sit in "has a value" sections shows something. A value
 * already entered, a No included, is kept.
 */
export function withSampleValues(t: Template, data: Record<string, unknown>): Record<string, unknown> {
  const out = { ...data }
  const props = isObject(t.schema.properties) ? t.schema.properties : {}
  for (const [key, prop] of Object.entries(props)) {
    if (!isBlank(out[key])) continue
    const value = sampleValue(key, prop)
    if (value !== undefined) out[key] = value
  }
  return out
}

/**
 * Whether a view rendered to nothing a reader would see: no text and no
 * image. A view whose every part is in a section for an empty field does.
 * `line` is `markdownLine` (lib/markdown.ts), passed in because that module
 * imports `plainText` from this one.
 */
export function rendersBlank(markdown: string, line: (markdown: string) => string): boolean {
  return markdown.trim() === '' || (line(markdown) === '' && !/!\[/.test(markdown))
}

// ---- Plain text for one line ----

/** A Markdown syntax tree node (mdast), as far as plain text needs it. */
export interface MdNode {
  type: string
  value?: string
  alt?: string | null
  children?: MdNode[]
}

// Raw HTML is untrusted (§1.7) and never shown, even as text.
const DROPPED = new Set(['html', 'definition', 'footnoteDefinition'])
// Inline nodes join their neighbours as written; anything else is a block, row
// or cell, and a space separates it from the next.
const INLINE = new Set(['emphasis', 'strong', 'delete', 'inlineCode', 'link', 'linkReference', 'image', 'imageReference', 'break', 'footnoteReference'])

/**
 * The text of a parsed Markdown tree on one line: block and cell boundaries
 * become spaces, an image its alt text, raw HTML nothing.
 */
export function plainText(node: MdNode): string {
  const parts: string[] = []
  const walk = (n: MdNode) => {
    if (DROPPED.has(n.type)) return
    if (n.type === 'image') {
      if (n.alt) parts.push(n.alt)
      return
    }
    if (n.type === 'break') {
      parts.push(' ')
      return
    }
    if (typeof n.value === 'string') parts.push(n.value)
    if (n.children) {
      for (const child of n.children) {
        walk(child)
        if (child.type !== 'text' && !INLINE.has(child.type)) parts.push(' ')
      }
    }
  }
  walk(node)
  return parts.join('').replace(/\s+/g, ' ').trim()
}

// ---- The editor's problem lists ----

export interface ProblemSplit {
  /** Each view box's own problems, shown under it. */
  byView: Partial<Record<ViewName, { errors: ViewIssue[]; warnings: ViewIssue[] }>>
  /** The rest, for the list above the panes. */
  listedErrors: string[]
  listedWarnings: string[]
}

/**
 * Splits the editor's problems: a `detail` or `summary` view issue shows
 * under its box and is left out of the list; every other problem, a view
 * with no box included, stays in the list. Only the display is split: every
 * error, wherever shown, still blocks Save.
 */
export function splitViewProblems(
  errors: readonly string[],
  warnings: readonly string[],
  views: { errors: ViewIssue[]; warnings: ViewIssue[] }
): ProblemSplit {
  const byView: ProblemSplit['byView'] = {}
  const inline = new Set<string>()
  for (const kind of ['errors', 'warnings'] as const) {
    for (const issue of views[kind]) {
      const name = VIEW_NAMES.find((n) => n === issue.view)
      if (!name) continue
      const entry = (byView[name] ??= { errors: [], warnings: [] })
      entry[kind].push(issue)
      inline.add(viewIssueText(issue))
    }
  }
  return {
    byView,
    listedErrors: errors.filter((e) => !inline.has(e)),
    listedWarnings: warnings.filter((w) => !inline.has(w))
  }
}

const FAILURE_WORDS: Record<RenderFailure, string> = {
  absent: 'there is no view',
  'unsupported-format': 'its format is not text/markdown',
  invalid: 'its text is not valid',
  error: 'a value could not be formatted'
}

/** Why a view did not render, in words. */
export function renderFailureText(reason: RenderFailure, error?: string): string {
  return error ? `${FAILURE_WORDS[reason] ?? reason}: ${error}` : (FAILURE_WORDS[reason] ?? reason)
}

/** The unit a unit list starts on: the user's preferred one for the category, else the first. */
export function preferredUnit(conversions: readonly UnitConversion[], category: string | undefined, activeUnits: unknown): string | undefined {
  const categories = isObject(activeUnits) && isObject(activeUnits.categories) ? activeUnits.categories : {}
  const entry = category !== undefined ? categories[category] : undefined
  const target = isObject(entry) && typeof entry.targetUnit === 'string' ? entry.targetUnit : undefined
  return conversions.find((c) => c.unit === target)?.unit ?? conversions[0]?.unit
}
