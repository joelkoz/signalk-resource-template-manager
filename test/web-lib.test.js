'use strict'
const { test } = require('node:test')
const assert = require('node:assert/strict')
const L = '../.test-build/web/src/lib/'
const { compileFormula } = require(L + 'formula.js')
const { makeConverter, displayNumber, formatForDisplay, convertsUnits } = require(L + 'unitDisplay.js')
const { slugify } = require(L + 'slug.js')
const T = require(L + 'templateId.js')
const { keyForLabel, uniqueKey, newKeyError, keyWarning } = require(L + 'fieldKey.js')
const { fieldsFromTemplate, applyFields, newRow, rowError, rowKeyError, fieldProblems, keyIsNew, renamedFrom, renameWarning, keyLocked, unlockedKeyWarning, relockKey, requiredEditable, withKind, labelPatch, isDateTimeProperty } = require(L + 'fields.js')
const icons = require(L + 'icons.js')
const { parseImport, classifyImport, exportListing, stripMeta } = require(L + 'importExport.js')
const { copyTemplate, customCopyName, localIdOf, copyDefaults, untouchedByUser, blankTemplate, templateShapeError, usableListing, withDescription, includesDescription, withIncludeDescription } = require(L + 'templates.js')
const { isDirty } = require(L + 'editorState.js')
const { parseDateTime, formatDateTime } = require(L + 'dateTime.js')
const { quantityCategories, categoryStatus } = require('../.test-build/src/shared/units.js')

// ---- formula -------------------------------------------------------------
test('formula: shipped arithmetic formulas', () => {
  const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9 * Math.max(1, Math.abs(b)), `${a} vs ${b}`)
  near(compileFormula('value * 3.28084')(1), 3.28084)
  near(compileFormula('value / 1852')(1852), 1)
  near(compileFormula('(value - 273.15) * 9/5 + 32')(273.15), 32)
  near(compileFormula('(value - 32) * 5/9 + 273.15')(212), 373.15)
  near(compileFormula('value - 273.15')(300), 26.85)
  near(compileFormula('(value / 0.836)^(2/3)')(0.836 * 8), 4)
  near(compileFormula('0.836 * value^1.5')(4), 0.836 * 8)
  near(compileFormula('value / 3.1688764615412793e-9')(3.1688764615412793e-9), 1)
  near(compileFormula('value / 6.0221412901167415e+26')(6.0221412901167415e+26), 1)
  near(compileFormula('value')(7), 7)
  near(compileFormula('-value')(7), -7)
  near(compileFormula('-2^2')(0), -4)
  near(compileFormula('2^3^2')(0), 512)
})

test('formula: non-arithmetic input is refused', () => {
  for (const src of [
    'formatDurationHMS(value)', 'x * 2', 'value * Math.PI', 'alert(1)', 'value;1',
    'constructor', 'value * (2', 'value 2', '', '1 +', 'value.toString()', '[1]', '`1`', '1 ** 2'
  ]) {
    assert.equal(compileFormula(src), null, src)
  }
})

// ---- unit display --------------------------------------------------------
const cats = quantityCategories(
  { categoryToBaseUnit: { depth: 'm', distance: 'm', temperature: 'K', time: 's', boolean: 'bool' },
    coreCategories: ['depth', 'distance', 'temperature', 'time', 'boolean'] },
  { Memory: 'MB' }
)
const active = {
  categories: {
    depth: { baseUnit: 'm', targetUnit: 'foot', formula: 'value / 0.3048', inverseFormula: 'value * 0.3048', symbol: 'ft' },
    temperature: { baseUnit: 'K', targetUnit: 'F', formula: '(value - 273.15) * 9/5 + 32', inverseFormula: '(value - 32) * 5/9 + 273.15', symbol: '°F' },
    time: { baseUnit: 's', targetUnit: 'HH:MM:SS', formula: 'formatDurationHMS(value)', inverseFormula: 'value', symbol: '' }
  }
}

test('unit display: base unit <-> preferred round trip', () => {
  const depth = makeConverter(categoryStatus('depth', cats), active)
  assert.equal(depth.symbol, 'ft')
  assert.equal(depth.converted, true)
  assert.equal(displayNumber(depth.toDisplay(3.048)), 10)
  assert.equal(displayNumber(depth.fromDisplay(depth.toDisplay(3.048))), 3.048)
  const temp = makeConverter(categoryStatus('temperature', cats), active)
  assert.equal(displayNumber(temp.toDisplay(273.15)), 32)
  assert.equal(displayNumber(temp.fromDisplay(212)), 373.15)
})

test('unit display: shown values use 6 significant digits', () => {
  assert.equal(formatForDisplay(6.561679790026247), 6.56168)
  assert.equal(formatForDisplay(98.42519685039369), 98.4252)
  assert.equal(formatForDisplay(3.048), 3.048)
})

test('unit display: base unit when preferences are missing or unusable', () => {
  for (const prefs of [undefined, null, {}, { categories: {} }]) {
    const c = makeConverter(categoryStatus('distance', cats), prefs)
    assert.equal(c.symbol, 'm')
    assert.equal(c.converted, false)
    assert.equal(c.toDisplay(5), 5)
  }
  const time = makeConverter(categoryStatus('time', cats), active)
  assert.equal(time.symbol, 's')
  assert.equal(time.converted, false)
  const memory = makeConverter(categoryStatus('Memory', cats), active)
  assert.equal(memory.symbol, 'MB')
})

test('unit display: raw stored units for unknown, non-quantity and none', () => {
  for (const v of ['wibble', 'boolean', undefined]) {
    const c = makeConverter(categoryStatus(v, cats), active)
    assert.equal(c.symbol, '')
    assert.equal(c.converted, false)
    assert.equal(c.fromDisplay(4), 4)
  }
})

// ---- slug / keys ---------------------------------------------------------
test('slug: name to id part', () => {
  assert.equal(slugify('Marina'), 'marina')
  assert.equal(slugify('  Dive site #2 '), 'dive-site-2')
  assert.equal(slugify('Café / Bar'), 'cafe-bar')
  assert.equal(slugify('Ærø--Havn'), 'r-havn')
  assert.equal(slugify('!!!'), '')
  assert.equal(slugify(''), '')
})

test('templateId: namespace defaults to custom, id follows the name until typed', () => {
  let d = T.draftForName('')
  assert.equal(d.namespace, 'custom')
  d = T.renamed(d, 'Dive site')
  assert.equal(T.draftId(d), 'custom:dive-site')
  d = { ...d, namespace: 'acme' }
  assert.equal(T.draftId(T.renamed(d, 'Dive spot')), 'acme:dive-spot')
  d = { ...d, local: 'wreck', localEdited: true }
  assert.equal(T.draftId(T.renamed(d, 'Anything')), 'acme:wreck')
  assert.equal(T.draftError(d), null)
})

test('templateId: draft from an existing id', () => {
  assert.deepEqual(T.draftFromId('acme:dive-site', 'Dive site'), { namespace: 'acme', local: 'dive-site', localEdited: false })
  assert.deepEqual(T.draftFromId('custom:x', 'Dive site'), { namespace: 'custom', local: 'x', localEdited: true })
  assert.equal(T.draftFromId('pob', 'POB').namespace, '')
  assert.equal(T.draftError(T.draftFromId('pob', 'POB')), 'Enter a namespace')
})

test('templateId: errors', () => {
  const ok = { namespace: 'my_org-2', local: 'Marina.v2', localEdited: true }
  assert.equal(T.draftError(ok), null)
  assert.match(T.draftError({ ...ok, namespace: 'my org' }), /namespace/)
  assert.match(T.draftError({ ...ok, namespace: 'a.b' }), /namespace/)
  for (const local of ['a b', 'a:b', 'a/b', 'a\\b']) assert.match(T.draftError({ ...ok, local }), /must not contain/)
  assert.equal(T.draftError({ ...ok, local: '' }), 'Enter an id')
  assert.match(T.draftError({ ...ok, local: '', localEdited: false }), /template name needs/)
})

test('fieldKey: label to key', () => {
  assert.equal(keyForLabel('Minimum depth'), 'minimumDepth')
  assert.equal(keyForLabel('VHF channel'), 'vhfChannel')
  assert.equal(keyForLabel('Fuel: diesel?'), 'fuelDiesel')
  assert.equal(keyForLabel('Café bar'), 'cafeBar')
  assert.equal(keyForLabel('2nd berth'), 'field2ndBerth')
  assert.equal(keyForLabel(''), 'field')
  assert.equal(keyForLabel('Sky'), 'sky')
})

test('fieldKey: collisions and checks', () => {
  assert.equal(uniqueKey('depth', new Set()), 'depth')
  assert.equal(uniqueKey('depth', new Set(['depth', 'depth2'])), 'depth3')
  assert.equal(newKeyError('depth', new Set(), 'waypoints'), null)
  assert.notEqual(newKeyError('depth', new Set(['depth']), 'waypoints'), null)
  for (const bad of ['', '1a', 'a b', 'a.b', 'a|b', '-a', ':a', 'skIcon', 'readOnly']) {
    assert.notEqual(newKeyError(bad, new Set(), 'waypoints'), null, bad)
  }
  // a typed key follows the spec's name rule (#3407 §1.8), the same as the validator
  for (const ok of ['seamark:harbour:category', 'marker-color', '_x', 'a1']) {
    assert.equal(newKeyError(ok, new Set(), 'waypoints'), null, ok)
  }
  assert.match(newKeyError('a.b', new Set(), 'waypoints'), /^Use ASCII letters, digits/)
  assert.notEqual(newKeyError('coordinatesMeta', new Set(), 'routes'), null)
  assert.equal(keyWarning('name') !== null && keyWarning('type') !== null, true)
  assert.equal(keyWarning('depth'), null)
})

// ---- fields --------------------------------------------------------------
function sample() {
  return {
    resourceType: 'waypoints', id: 'custom:marina', name: 'Marina',
    schema: {
      $schema: 'x', title: 'T',
      type: 'object',
      properties: {
        notes: { type: 'string', title: 'Notes', maxLength: 100, pattern: '^a', default: 'a', 'x-z': 1 },
        fuel: { type: 'string', title: 'Fuel', enum: ['none', 'diesel'] },
        minDepth: { title: 'Min depth', type: 'number', 'x-sk-category': 'depth', minimum: 0, examples: [1] },
        weird: { type: 'number', 'x-sk-category': 'wibble', maximum: 5 },
        slips: { type: 'integer', minimum: 0, 'x-sk-category': 'dataSize' },
        open: { type: 'boolean' },
        'seamark:harbour:category': { type: 'string' },
        nested: { type: 'object', properties: { a: { type: 'string' } } },
        list: { type: 'array', items: { type: 'string' } },
        ro: { type: 'string', readOnly: true },
        when: { type: 'string', format: 'date-time', title: 'Updated', default: '2026-01-01T00:00:00Z' },
        whenList: { type: 'string', format: 'date-time', enum: ['2026-01-01T00:00:00Z'] },
        site: { type: 'string', format: 'uri' },
        multi: { type: ['string', 'null'] },
        nums: { type: 'string', enum: [1, 2] }
      },
      required: ['fuel', 'ghost', 'notes']
    },
    summary: ['minDepth', 'fuel', 'phantom'],
    icon: 'marina'
  }
}

test('fields: kinds are recognised', () => {
  const m = fieldsFromTemplate(sample())
  const kinds = Object.fromEntries(m.rows.map((r) => [r.key, r.kind]))
  assert.deepEqual(kinds, {
    notes: 'text', fuel: 'choice', minDepth: 'number', weird: 'number', slips: 'integer', open: 'boolean',
    'seamark:harbour:category': 'text', nested: 'locked', list: 'locked', ro: 'locked', when: 'datetime',
    whenList: 'locked', site: 'locked', multi: 'locked', nums: 'locked'
  })
  assert.ok(m.rows.every((r) => r.saved))
})

test('fields: an untouched model round-trips byte for byte', () => {
  const t = sample()
  const out = applyFields(t, fieldsFromTemplate(t))
  assert.equal(JSON.stringify(out), JSON.stringify(sample()))
})

test('fields: required and summary rebuild in field order, keeping undeclared entries', () => {
  const t = sample()
  const m = fieldsFromTemplate(t)
  const row = (k) => m.rows.find((r) => r.key === k)
  row('open').required = true
  row('open').summary = true
  row('notes').summary = true
  const out = applyFields(t, m)
  assert.deepEqual(out.schema.required, ['notes', 'fuel', 'open', 'ghost'])
  assert.deepEqual(out.summary, ['notes', 'fuel', 'minDepth', 'open', 'phantom'])
})

test('fields: reorder follows row order and keeps locked rows verbatim', () => {
  const t = sample()
  const m = fieldsFromTemplate(t)
  m.rows.reverse()
  const out = applyFields(t, m)
  assert.deepEqual(Object.keys(out.schema.properties), Object.keys(sample().schema.properties).reverse())
  assert.deepEqual(out.schema.properties.nested, sample().schema.properties.nested)
  assert.deepEqual(out.schema.properties.ro, sample().schema.properties.ro)
})

test('fields: editing an authored row keeps unmanaged keywords and key order', () => {
  const t = sample()
  const m = fieldsFromTemplate(t)
  const notes = m.rows.find((r) => r.key === 'notes')
  notes.title = 'Remarks'
  notes.maxLength = undefined
  const out = applyFields(t, m)
  assert.deepEqual(out.schema.properties.notes, { type: 'string', title: 'Remarks', pattern: '^a', default: 'a', 'x-z': 1 })
})

test('fields: category picks write x-sk-category only; none removes it; unknown and integer kept', () => {
  const t = sample()
  const m = fieldsFromTemplate(t)
  const row = (k) => m.rows.find((r) => r.key === k)
  row('minDepth').category = 'length'
  let out = applyFields(t, m)
  assert.deepEqual(out.schema.properties.minDepth, { title: 'Min depth', type: 'number', 'x-sk-category': 'length', minimum: 0, examples: [1] })
  assert.deepEqual(out.schema.properties.weird, sample().schema.properties.weird)
  assert.deepEqual(out.schema.properties.slips, sample().schema.properties.slips)
  row('minDepth').category = undefined
  out = applyFields(t, m)
  assert.equal('x-sk-category' in out.schema.properties.minDepth, false)
  assert.equal(out.schema.properties.minDepth.examples[0], 1)
})

test('fields: kind change drops keywords the new kind does not manage', () => {
  const t = sample()
  const m = fieldsFromTemplate(t)
  const fuel = m.rows.find((r) => r.key === 'fuel')
  fuel.kind = 'text'
  const minDepth = m.rows.find((r) => r.key === 'minDepth')
  minDepth.kind = 'boolean'
  const out = applyFields(t, m)
  assert.deepEqual(out.schema.properties.fuel, { type: 'string', title: 'Fuel' })
  assert.deepEqual(out.schema.properties.minDepth, { title: 'Min depth', type: 'boolean', examples: [1] })
})

test('fields: Date and time writes format date-time; changing kind adds or removes it', () => {
  const t = sample()
  const m = fieldsFromTemplate(t)
  const row = (k) => m.rows.find((r) => r.key === k)
  assert.equal(row('when').title, 'Updated')
  // edited, it keeps its unmanaged keywords
  row('when').title = 'Last updated'
  let out = applyFields(t, m)
  assert.deepEqual(out.schema.properties.when, {
    type: 'string', format: 'date-time', title: 'Last updated', default: '2026-01-01T00:00:00Z'
  })
  // Text → Date and time drops maxLength and the string constraints no
  // timestamp meets (pattern), adds the format, keeps the rest
  Object.assign(row('notes'), withKind(row('notes'), 'datetime'))
  // Date and time → Text drops the format
  Object.assign(row('when'), withKind(row('when'), 'text'))
  out = applyFields(t, m)
  assert.deepEqual(out.schema.properties.notes, {
    type: 'string', title: 'Notes', default: 'a', 'x-z': 1, format: 'date-time'
  })
  assert.deepEqual(out.schema.properties.when, { type: 'string', title: 'Last updated', default: '2026-01-01T00:00:00Z' })
  // a new Date and time row
  const added = { ...newRow('Inspected', m.rows), kind: 'datetime' }
  m.rows.push(added)
  out = applyFields(t, m)
  assert.deepEqual(out.schema.properties[added.key], { type: 'string', title: 'Inspected', format: 'date-time' })
  // read back, it is a Date and time row again
  assert.equal(fieldsFromTemplate(out).rows.find((r) => r.key === added.key).kind, 'datetime')
  // other formats and a date-time enum stay locked and verbatim
  assert.deepEqual(out.schema.properties.site, sample().schema.properties.site)
  assert.deepEqual(out.schema.properties.whenList, sample().schema.properties.whenList)
})

test('fields: Date and time to and from Choice and Number', () => {
  const t = sample()
  const m = fieldsFromTemplate(t)
  const row = (k) => m.rows.find((r) => r.key === k)
  Object.assign(row('when'), withKind(row('when'), 'choice'), { choices: ['a'] })
  Object.assign(row('minDepth'), withKind(row('minDepth'), 'datetime'))
  Object.assign(row('fuel'), withKind(row('fuel'), 'datetime'))
  const out = applyFields(t, m)
  assert.deepEqual(out.schema.properties.when, { type: 'string', title: 'Updated', default: '2026-01-01T00:00:00Z', enum: ['a'] })
  assert.deepEqual(out.schema.properties.minDepth, { title: 'Min depth', type: 'string', examples: [1], format: 'date-time' })
  assert.deepEqual(out.schema.properties.fuel, { type: 'string', title: 'Fuel', format: 'date-time' })
})

test('fields: isDateTimeProperty is the plain date-time string only', () => {
  assert.equal(isDateTimeProperty({ type: 'string', format: 'date-time' }), true)
  assert.equal(isDateTimeProperty({ type: 'string', format: 'date-time', readOnly: true, title: 'x' }), true)
  assert.equal(isDateTimeProperty({ type: 'string', format: 'date-time', enum: ['2026-01-01T00:00:00Z'] }), false)
  assert.equal(isDateTimeProperty({ type: 'string', format: 'date-time', oneOf: [] }), false)
  assert.equal(isDateTimeProperty({ type: 'string', format: 'date' }), false)
  assert.equal(isDateTimeProperty({ type: 'number', format: 'date-time' }), false)
  assert.equal(isDateTimeProperty(undefined), false)
})

test('fields: a limit cleared before or after a kind change stays cleared', () => {
  const t = sample()
  const m = fieldsFromTemplate(t)
  const row = (k) => m.rows.find((r) => r.key === k)
  // a saved Text limit, cleared, then Text → Yes/No → Text
  row('notes').maxLength = undefined
  Object.assign(row('notes'), withKind(withKind(row('notes'), 'boolean'), 'text'))
  assert.equal(row('notes').maxLength, undefined)
  // a saved Number limit, cleared, then Number → Text → Number
  row('minDepth').minimum = undefined
  Object.assign(row('minDepth'), withKind(withKind(row('minDepth'), 'text'), 'number'))
  const out = applyFields(t, m)
  assert.equal('maxLength' in out.schema.properties.notes, false)
  assert.equal('minimum' in out.schema.properties.minDepth, false)
  // a limit the old kind did not manage, cleared after the change
  const dt = {
    resourceType: 'waypoints', id: 'custom:a', name: 'A',
    schema: { type: 'object', properties: { when: { type: 'string', format: 'date-time', maxLength: 40 } } }
  }
  const dm = fieldsFromTemplate(dt)
  const text = { ...withKind(dm.rows[0], 'text'), maxLength: undefined }
  assert.deepEqual(applyFields(dt, { ...dm, rows: [text] }).schema.properties.when, { type: 'string' })
})

test('fields: a kind change shows saved limits the old kind did not read', () => {
  const t = {
    resourceType: 'waypoints', id: 'custom:a', name: 'A',
    schema: { type: 'object', properties: {
      when: { type: 'string', format: 'date-time', maxLength: 40 },
      flag: { type: 'boolean', minimum: 1, maximum: 9 }
    } }
  }
  const m = fieldsFromTemplate(t)
  const when = withKind(m.rows[0], 'text')
  const flag = withKind(m.rows[1], 'number')
  assert.equal(when.maxLength, 40)
  assert.deepEqual([flag.minimum, flag.maximum], [1, 9])
  const out = applyFields(t, { ...m, rows: [when, flag] })
  assert.deepEqual(out.schema.properties.when, { type: 'string', maxLength: 40 })
  assert.deepEqual(out.schema.properties.flag, { type: 'number', minimum: 1, maximum: 9 })
})

test('dateTime: strict RFC 3339 shows locally; anything else as stored', () => {
  const iso = '2026-04-17T11:34:10.679Z'
  assert.equal(parseDateTime(iso), Date.UTC(2026, 3, 17, 11, 34, 10, 679))
  assert.equal(parseDateTime('2026-04-17T13:34:10+02:00'), Date.UTC(2026, 3, 17, 11, 34, 10))
  assert.equal(formatDateTime(iso), new Date(iso).toLocaleString())
  assert.equal(parseDateTime('2026-04-17t11:34:10z'), Date.UTC(2026, 3, 17, 11, 34, 10))
  for (const bad of [
    '2026-02-30T00:00:00Z', '2026-04-17T24:00:00Z', '2026-04-17T11:34:60Z', '2026-04-17T11:34:10+24:00',
    '2026-04-17 11:34:10Z', '2026-04-17', '2026-04-17T11:34:10', '1', 'soon', ''
  ]) {
    assert.equal(parseDateTime(bad), null, bad)
    assert.equal(formatDateTime(bad), bad, bad)
  }
})

test('fields: new rows and deletions', () => {
  const t = sample()
  const m = fieldsFromTemplate(t)
  m.rows = m.rows.filter((r) => r.key !== 'fuel')
  const r = newRow('Pump out', m.rows)
  r.kind = 'number'
  r.category = 'volume'
  r.minimum = 0
  r.required = true
  m.rows.push(r)
  const out = applyFields(t, m)
  assert.equal(r.key, 'pumpOut')
  assert.equal(r.saved, false)
  assert.deepEqual(out.schema.properties.pumpOut, { type: 'number', title: 'Pump out', 'x-sk-category': 'volume', minimum: 0 })
  assert.deepEqual(out.schema.required, ['notes', 'pumpOut', 'ghost'])
  assert.deepEqual(out.summary, ['minDepth', 'phantom'])
})

test('fields: saved rows start collapsed, new rows expanded; expanded is never stored', () => {
  const t = sample()
  assert.ok(fieldsFromTemplate(t).rows.every((r) => r.expanded === false))
  assert.ok(fieldsFromTemplate(t, false).rows.every((r) => r.expanded === true))
  const m = fieldsFromTemplate(t)
  assert.equal(newRow('Pump out', m.rows).expanded, true)
  const blank = newRow('', [])
  assert.equal(blank.title, '')
  assert.equal(blank.key, 'field')
  assert.equal(newRow('', [blank]).key, 'field2')
  m.rows = m.rows.map((r) => ({ ...r, expanded: true }))
  assert.deepEqual(applyFields(t, m), t)
})

test('rowKeyError: a saved name outside the name rule blocks save until renamed or deleted', () => {
  const t = { ...sample(), schema: { type: 'object', properties: { 'pump.out': { type: 'boolean', title: 'Pump-out' }, notes: { type: 'string' } } } }
  const m = fieldsFromTemplate(t)
  const [bad, good] = m.rows
  const others = (row) => new Set(m.rows.filter((r) => r.uid !== row.uid).map((r) => r.key))
  assert.equal(keyIsNew(bad), false)
  assert.match(rowKeyError(bad, others(bad), 'waypoints'), /^Use ASCII letters.*Rename or delete this field/)
  // an unchanged valid saved name passes, even one a new field could not take
  assert.equal(rowKeyError(good, others(good), 'waypoints'), null)
  assert.equal(rowKeyError({ ...good, key: 'notes' }, new Set(['notes']), 'waypoints'), null)
  // renaming it makes it a typed key: every check applies
  assert.equal(rowKeyError({ ...bad, key: 'pumpOut' }, others(bad), 'waypoints'), null)
  assert.match(rowKeyError({ ...bad, key: 'notes' }, others(bad), 'waypoints'), /already uses/)
  // the stored template is unchanged by reading it
  assert.deepEqual(applyFields(t, m), t)
})

test('fieldProblems: a name outside the rule is listed once with the validator', () => {
  const { validateTemplate } = require('../.test-build/src/shared/validate.js')
  const t = { ...sample(), schema: { type: 'object', properties: { 'pump.out': { type: 'boolean', title: 'Pump-out' }, notes: { type: 'string', title: 'Notes' } } } }
  const m = fieldsFromTemplate(t)
  const listed = (rows) => {
    const tpl = applyFields(t, { ...m, rows })
    const v = validateTemplate('waypoints:custom:marina', tpl)
    const f = fieldProblems(rows, 'waypoints')
    return { errors: [...v.errors, ...f.errors], warnings: f.warnings }
  }
  const [bad, good] = m.rows
  const count = (errors, name) => errors.filter((e) => e.includes(name)).length
  // the unchanged saved name
  assert.equal(count(listed(m.rows).errors, 'pump.out'), 1)
  // a new field with a bad name
  const fresh = { ...newRow('', m.rows), key: 'a|b', title: 'AB' }
  assert.equal(count(listed([...m.rows, fresh]).errors, 'a|b'), 1)
  // a saved field renamed to a bad name
  const renamedBad = { ...good, key: 'my notes' }
  assert.equal(count(listed([bad, renamedBad]).errors, 'my notes'), 1)
  assert.deepEqual(listed([bad, renamedBad]).warnings, [])
  // the other key checks still come from the rows
  assert.match(fieldProblems([{ ...good, key: 'skIcon' }], 'waypoints').errors[0], /reserved/)
  assert.ok(fieldProblems([good, { ...fresh, key: 'notes' }], 'waypoints').errors.some((e) => e.includes('Two fields use the key notes')))
  // a valid rename warns about the data
  assert.match(fieldProblems([{ ...bad, key: 'pumpOut' }, good], 'waypoints').warnings[0], /“pump\.out” will be lost/)
})

test('fields: a saved key may be renamed, with a data-loss warning', () => {
  const t = sample()
  const m = fieldsFromTemplate(t)
  const row = m.rows.find((r) => r.key === 'notes')
  assert.equal(row.savedKey, 'notes')
  assert.equal(keyIsNew(row), false)
  assert.equal(renameWarning(row), null)
  const renamed = { ...row, key: 'remarks' }
  assert.equal(keyIsNew(renamed), true)
  assert.equal(renamedFrom(renamed), 'notes')
  assert.match(renameWarning(renamed), /“notes” will be lost/)
  assert.equal(renameWarning({ ...renamed, key: 'notes' }), null)
  // an unsaved row never warns
  assert.equal(renameWarning({ ...newRow('X', []), key: 'y' }), null)
  assert.equal(fieldsFromTemplate(t, false).rows[0].savedKey, undefined)
  // the rename is written as a new property in the same place
  m.rows = m.rows.map((r) => (r.uid === row.uid ? renamed : r))
  const out = applyFields(t, m)
  assert.deepEqual(Object.keys(out.schema.properties), Object.keys(t.schema.properties).map((k) => (k === 'notes' ? 'remarks' : k)))
  assert.deepEqual(out.schema.properties.remarks, t.schema.properties.notes)
})

test('fields: a saved key is locked until unlocked; unlocking warns, relocking restores', () => {
  const row = fieldsFromTemplate(sample()).rows.find((r) => r.key === 'notes')
  assert.equal(keyLocked(row), true)
  assert.equal(unlockedKeyWarning(row), null)
  const open = { ...row, keyUnlocked: true }
  assert.equal(keyLocked(open), false)
  assert.match(unlockedKeyWarning(open), /Renaming “notes” loses any data/)
  const renamed = { ...open, key: 'remarks' }
  assert.match(unlockedKeyWarning(renamed), /Renamed from “notes”/)
  const relocked = relockKey(renamed)
  assert.equal(relocked.key, 'notes')
  assert.equal(keyLocked(relocked), true)
  // a new row has no lock
  assert.equal(keyLocked(newRow('X', [])), false)
  assert.equal(unlockedKeyWarning(newRow('X', [])), null)
})

test('fields: Required is locked off on a built-in override, but a required row can be unchecked', () => {
  const row = newRow('X', [])
  assert.equal(requiredEditable(row, false), true)
  assert.equal(requiredEditable({ ...row, required: true }, false), true)
  assert.equal(requiredEditable(row, true), false)
  assert.equal(requiredEditable({ ...row, required: true }, true), true)
})

test('fields: empty model on a template without properties stays without them', () => {
  const t = { resourceType: 'waypoints', id: 'custom:x', name: 'X', schema: { type: 'object' } }
  assert.deepEqual(applyFields(t, fieldsFromTemplate(t)), t)
})

test('fields: row checks', () => {
  const r = newRow('Depth', [])
  r.kind = 'number'
  r.minimum = 5
  r.maximum = 1
  assert.notEqual(rowError(r), null)
  r.kind = 'integer'
  r.minimum = 1.5
  r.maximum = 3
  assert.notEqual(rowError(r), null)
  r.kind = 'choice'
  r.choices = ['a', 'a']
  assert.notEqual(rowError(r), null)
  r.choices = []
  assert.notEqual(rowError(r), null)
  r.choices = ['a', '']
  assert.notEqual(rowError(r), null)
  r.choices = ['a', 'b']
  assert.equal(rowError(r), null)
})

// ---- icons ---------------------------------------------------------------
test('icons: Any <-> list', () => {
  let m = icons.iconsFromTemplate({ icon: 'marina' })
  assert.equal(m.mode, 'any')
  m = icons.setMode(m, 'only')
  assert.deepEqual(m.entries, ['marina'])
  m = icons.addEntry(m, 'fuel')
  m = icons.addEntry(m, 'fuel')
  assert.deepEqual(icons.applyIcons({ icon: 'marina' }, m), { icon: 'marina', icons: ['marina', 'fuel'] })
  m = icons.setMode(m, 'any')
  assert.deepEqual(icons.applyIcons({ icon: 'marina', icons: ['x'] }, m), { icon: 'marina' })
})

test('icons: patterns keep their position and are never removed by the picker', () => {
  let m = icons.iconsFromTemplate({ icon: 'marina', icons: ['marina', 'custom:poi_*', 'fuel'] })
  assert.equal(m.mode, 'only')
  assert.equal(icons.canChooseAny(m), false)
  assert.equal(icons.setMode(m, 'any'), m)
  m = icons.removeEntry(m, 'custom:poi_*')
  m = icons.removeEntry(m, 'marina')
  m = icons.addEntry(m, 'dock')
  assert.deepEqual(m.entries, ['custom:poi_*', 'fuel', 'dock'])
  assert.deepEqual(icons.concreteEntries(m), ['fuel', 'dock'])
})

test('icons: default-icon rules', () => {
  let m = icons.iconsFromTemplate({})
  assert.ok(icons.iconErrors(m).length > 0)
  m = icons.setDefault(m, 'marina')
  assert.deepEqual(icons.iconErrors(m), [])
  m = icons.setMode(m, 'only')
  m = icons.addEntry(m, 'fuel')
  m = icons.removeEntry(m, 'marina')
  assert.equal(m.icon, '')
  assert.ok(icons.iconErrors(m).length > 0)
  m = icons.setDefault(m, 'dock')
  assert.equal(m.icon, '')
  m = icons.setDefault(m, 'fuel')
  assert.deepEqual(icons.iconErrors(m), [])
  // a default allowed only by a pattern is valid (#3077 §1.3) and offered as a choice
  const onlyPatterns = icons.iconsFromTemplate({ icon: 'custom:poi_a', icons: ['custom:poi_*'] })
  assert.deepEqual(icons.iconErrors(onlyPatterns), [])
  assert.deepEqual(icons.defaultChoices(onlyPatterns), ['custom:poi_a'])
  // a default no entry matches is still an error
  const unmatched = icons.iconsFromTemplate({ icon: 'custom:dock', icons: ['custom:poi_*'] })
  assert.deepEqual(icons.iconErrors(unmatched), ['The default icon must be one of the allowed icons'])
  assert.deepEqual(icons.defaultChoices(unmatched), [])
  // no entries at all with "Only these"
  assert.ok(icons.iconErrors(icons.iconsFromTemplate({ icon: 'x', icons: [] })).includes('Pick at least one allowed icon'))
})

test('icons: preferred alias for a picked symbol', () => {
  assert.equal(icons.preferredAlias(['fsk:dive-site', 'custom:dive-flag', 'custom:x']), 'custom:dive-flag')
  assert.equal(icons.preferredAlias(['garmin:Flag', 'fsk:flag']), 'garmin:Flag')
})

// ---- import / export -----------------------------------------------------
const imp = (id) => ({ resourceType: 'waypoints', id, name: id, schema: { type: 'object' } })

test('import: the three accepted shapes', () => {
  assert.equal(parseImport(JSON.stringify(imp('custom:a'))).templates.length, 1)
  assert.equal(parseImport(JSON.stringify([imp('custom:a'), imp('custom:b')])).templates.length, 2)
  assert.equal(parseImport(JSON.stringify({ 'waypoints:custom:a': imp('custom:a'), 'waypoints:custom:b': imp('custom:b') })).templates.length, 2)
  assert.ok(parseImport('{nope').error)
  assert.ok(parseImport('42').error)
})

test('import: strips $source/timestamp and classifies', () => {
  const items = classifyImport(
    [
      { ...imp('custom:new'), $source: 'x', timestamp: 't' },
      imp('custom:mine'),
      imp('custom:theirs'),
      { ...imp('custom:bad'), schema: { type: 'array' } },
      'junk'
    ],
    new Set(['waypoints:custom:mine']),
    new Set(['waypoints:custom:theirs'])
  )
  assert.deepEqual(items.map((i) => i.status), ['new', 'replace', 'conflict', 'invalid', 'invalid'])
  assert.equal('$source' in items[0].template, false)
  assert.equal('timestamp' in items[0].template, false)
  assert.equal(items[0].key, 'waypoints:custom:new')
  assert.ok(items[3].errors.length > 0)
})

test('import: a built-in override with required is invalid', () => {
  const override = { ...imp('waypoint'), schema: { type: 'object', properties: { a: { type: 'string' } }, required: ['a'] } }
  const [item] = classifyImport([override], new Set(), new Set())
  assert.equal(item.status, 'invalid')
  assert.match(item.errors.join(' '), /built-in waypoint type/)
  // without required it imports
  const { required, ...schema } = override.schema
  assert.equal(classifyImport([{ ...override, schema }], new Set(), new Set())[0].status, 'new')
})

test('import: a declared property name outside the name rule is invalid', () => {
  const t = { ...imp('custom:pump'), schema: { type: 'object', properties: { 'pump.out': { type: 'boolean' } } } }
  const [item] = classifyImport([t], new Set(), new Set())
  assert.equal(item.status, 'invalid')
  assert.match(item.errors.join(' '), /"pump\.out" is not allowed/)
  const ok = { ...t, schema: { type: 'object', properties: { 'seamark:pump-out': { type: 'boolean' } } } }
  assert.equal(classifyImport([ok], new Set(), new Set())[0].status, 'new')
})

test('export: listing shape without metadata', () => {
  const out = exportListing([{ ...imp('custom:a'), $source: 's', timestamp: 't' }])
  assert.deepEqual(out, { 'waypoints:custom:a': imp('custom:a') })
  assert.deepEqual(stripMeta({ a: 1, $source: 'x', timestamp: 'y' }), { a: 1 })
})

// ---- templates -----------------------------------------------------------
test('copy takes every member except id, name and metadata', () => {
  const src = { ...sample(), $source: 'other', timestamp: 't', views: { x: 1 } }
  const copy = copyTemplate(src, 'My marina', 'acme:my-marina', true)
  assert.equal(copy.id, 'acme:my-marina')
  assert.equal(copy.name, 'My marina')
  assert.equal('$source' in copy, false)
  assert.deepEqual(copy.views, { x: 1 })
  const { readOnly: _ro, ...ro } = sample().schema.properties.ro
  assert.deepEqual(copy.schema, { ...sample().schema, properties: { ...sample().schema.properties, ro } })
  copy.schema.properties.notes.title = 'changed'
  assert.equal(src.schema.properties.notes.title, 'Notes')
  assert.deepEqual(blankTemplate('Dive site', 'custom:dive-site'), {
    resourceType: 'waypoints', id: 'custom:dive-site', name: 'Dive site', includeDescription: true, schema: { type: 'object', properties: {} }
  })
  // a copy keeps the source's setting, including its absence
  assert.equal('includeDescription' in copyTemplate(sample(), 'X', 'custom:x', false), false)
  assert.equal(copyTemplate({ ...sample(), includeDescription: true }, 'X', 'custom:x', false).includeDescription, true)
})

test('copy defaults: "(Custom)" name and the source id under custom', () => {
  assert.equal(customCopyName('Marina (ActiveCaptain)'), 'Marina (Custom)')
  assert.equal(customCopyName('Marina'), 'Marina (Custom)')
  assert.equal(customCopyName('  Boat ramp  (ActiveCaptain) '), 'Boat ramp (Custom)')
  // only one trailing "(…)" is removed
  assert.equal(customCopyName('Fuel (diesel) dock (AC)'), 'Fuel (diesel) dock (Custom)')
  assert.equal(customCopyName('Marina (Custom)'), 'Marina (Custom)')
  // a name that is only a "(…)" keeps it rather than becoming empty
  assert.equal(customCopyName('(AC)'), '(AC) (Custom)')
  assert.equal(localIdOf('actcapt:marina'), 'marina')
  assert.equal(localIdOf('marina'), 'marina')
  // made into a valid id part
  assert.equal(localIdOf('a:b:c'), 'b-c')
  assert.equal(localIdOf('acme:dive site/2'), 'dive-site-2')
  assert.equal(localIdOf('acme::'), '')
})

test('copy defaults: unique id under custom, not following the name', () => {
  const src = { resourceType: 'waypoints', id: 'actcapt:marina', name: 'Marina (ActiveCaptain)', schema: { type: 'object' } }
  const d = copyDefaults(src, new Set())
  assert.deepEqual(d, { name: 'Marina (Custom)', draft: { namespace: 'custom', local: 'marina', localEdited: true } })
  // taken ids get -2, -3, …
  const taken = new Set(['waypoints:custom:marina', 'waypoints:custom:marina-2'])
  assert.equal(copyDefaults(src, taken).draft.local, 'marina-3')
  // an id with nothing usable after its namespace
  assert.equal(copyDefaults({ ...src, id: 'acme::' }, new Set()).draft.local, 'copy')
})

test('copy defaults replace only an untouched name and id', () => {
  const empty = { namespace: 'custom', local: '', localEdited: false }
  // nothing entered yet
  assert.equal(untouchedByUser(null, '', empty), true)
  // the user typed a name, a namespace or an id
  assert.equal(untouchedByUser(null, 'Dive site', { ...empty, local: 'dive-site' }), false)
  assert.equal(untouchedByUser(null, '', { ...empty, namespace: 'acme' }), false)
  assert.equal(untouchedByUser(null, '', { ...empty, local: 'x', localEdited: true }), false)
  // still exactly the last defaults, or changed since
  const last = { name: 'Marina (Custom)', draft: { namespace: 'custom', local: 'marina', localEdited: true } }
  assert.equal(untouchedByUser(last, 'Marina (Custom)', last.draft), true)
  assert.equal(untouchedByUser(last, 'My marina', last.draft), false)
  assert.equal(untouchedByUser(last, 'Marina (Custom)', { ...last.draft, local: 'mine' }), false)
  assert.equal(untouchedByUser(last, 'Marina (Custom)', { ...last.draft, namespace: 'acme' }), false)
})

test('copy of another provider drops readOnly, userCreatable: false and description; an own copy keeps them', () => {
  const src = (from) => ({
    ...sample(),
    $source: from,
    description: 'ActiveCaptain marina: community data, read-only',
    userCreatable: false,
    schema: { type: 'object', properties: {
      a: { type: 'string', readOnly: true, title: 'A' },
      b: { type: 'string', enum: ['Yes', 'No'], readOnly: true },
      c: { type: 'object', readOnly: true, properties: { d: { type: 'string', readOnly: true } } },
      e: { type: 'string', readOnly: false }
    } }
  })
  const theirs = src('signalk-activecaptain-structured')
  const other = copyTemplate(theirs, 'X', 'custom:x', true)
  assert.equal('userCreatable' in other, false)
  assert.equal(theirs.userCreatable, false)
  assert.equal('description' in other, false)
  assert.equal(theirs.description, 'ActiveCaptain marina: community data, read-only')
  // userCreatable: true is left alone
  assert.equal(copyTemplate({ ...theirs, userCreatable: true }, 'X', 'custom:x', true).userCreatable, true)
  assert.deepEqual(other.schema.properties.a, { type: 'string', title: 'A' })
  assert.deepEqual(other.schema.properties.b, { type: 'string', enum: ['Yes', 'No'] })
  // only the property's own flag; nested definitions are copied as they are
  assert.deepEqual(other.schema.properties.c, { type: 'object', properties: { d: { type: 'string', readOnly: true } } })
  assert.deepEqual(other.schema.properties.e, { type: 'string', readOnly: false })
  // the rows are now authorable kinds
  const kinds = fieldsFromTemplate(other, false).rows.map((r) => r.kind)
  assert.deepEqual(kinds, ['text', 'choice', 'locked', 'text'])
  // the source is untouched
  assert.equal(theirs.schema.properties.a.readOnly, true)
  assert.equal(theirs.schema.properties.c.readOnly, true)
  // an own template keeps its readOnly
  const own = copyTemplate(src('signalk-resource-template-manager'), 'X', 'custom:x', false)
  assert.equal(own.schema.properties.a.readOnly, true)
  assert.equal(own.userCreatable, false)
  assert.equal(own.description, 'ActiveCaptain marina: community data, read-only')
  // whose template it is comes from the caller (this plugin's own listing), not $source
  assert.equal('readOnly' in copyTemplate(src('signalk-resource-template-manager'), 'X', 'custom:x', true).schema.properties.a, false)
})

// ---- editor state --------------------------------------------------------
test('editorState: JSON-tab edits make the editor dirty; reformatting does not', () => {
  const saved = JSON.stringify({ a: 1, b: [1, 2] }, null, 2)
  const base = { working: saved, lastSaved: saved }
  assert.equal(isDirty({ ...base, tab: 'form', jsonText: '' }), false)
  // JSON tab just opened: text equals the working template
  assert.equal(isDirty({ ...base, tab: 'json', jsonText: saved }), false)
  // same content, different formatting
  assert.equal(isDirty({ ...base, tab: 'json', jsonText: '{"a":1,"b":[1,2]}' }), false)
  // an added member
  assert.equal(isDirty({ ...base, tab: 'json', jsonText: '{"a":1,"b":[1,2],"c":3}' }), true)
  // text that does not parse is an unsaved edit
  assert.equal(isDirty({ ...base, tab: 'json', jsonText: '{"a":1,' }), true)
  // a form change shows on either tab
  const changed = JSON.stringify({ a: 2, b: [1, 2] }, null, 2)
  assert.equal(isDirty({ tab: 'form', working: changed, lastSaved: saved, jsonText: '' }), true)
  assert.equal(isDirty({ tab: 'json', working: changed, lastSaved: saved, jsonText: changed }), true)
  // never saved
  assert.equal(isDirty({ tab: 'form', working: saved, lastSaved: '', jsonText: '' }), true)
})

test('templates: shape check guards untrusted listings and JSON', () => {
  const ok = { resourceType: 'waypoints', id: 'x:y', name: 'Y', schema: { type: 'object' } }
  assert.equal(templateShapeError(ok), null)
  assert.match(templateShapeError(null), /not a JSON object/)
  assert.match(templateShapeError({ ...ok, schema: undefined }), /schema/)
  assert.match(templateShapeError({ ...ok, name: 3 }), /name/)
  assert.match(templateShapeError({ ...ok, summary: 'x' }), /summary/)
  assert.match(templateShapeError({ ...ok, icon: 7 }), /icon/)
  assert.match(templateShapeError({ ...ok, icons: 'a' }), /icons/)
  assert.match(templateShapeError({ ...ok, schema: { properties: [] } }), /properties/)
  assert.match(templateShapeError({ ...ok, schema: { required: 'a' } }), /required/)
  const { usable, unusable } = usableListing({ 'waypoints:x:y': ok, 'waypoints:bad': null, 'waypoints:b2': { ...ok, schema: 1 } })
  assert.deepEqual(Object.keys(usable), ['waypoints:x:y'])
  assert.deepEqual(unusable, ['waypoints:bad', 'waypoints:b2'])
})

test('fields: a typed key stops following the label; template keys never follow it', () => {
  const r = newRow('', [])
  assert.deepEqual(labelPatch(r, 'Max draft', new Set()), { title: 'Max draft', key: 'maxDraft' })
  const typed = { ...r, key: 'draft', keyEdited: true }
  assert.deepEqual(labelPatch(typed, 'Max draft', new Set()), { title: 'Max draft' })
  const copied = fieldsFromTemplate(sample(), false).rows[0]
  assert.equal(copied.keyEdited, true)
  assert.deepEqual(labelPatch(copied, 'Anything', new Set()), { title: 'Anything' })
})

test('fields: switching to Whole number shows the category that will be written', () => {
  // a new row set to Number + depth, then Whole number: integer does not author a category
  const r = { ...newRow('Depth', []), kind: 'number', category: 'depth' }
  assert.equal(withKind(r, 'integer').category, undefined)
  // a saved integer row with a category keeps it
  const t = { ...sample(), schema: { type: 'object', properties: { n: { type: 'integer', 'x-sk-category': 'depth' } } } }
  const saved = fieldsFromTemplate(t).rows[0]
  const viaNumber = withKind({ ...withKind(saved, 'number'), category: undefined }, 'integer')
  assert.equal(viaNumber.category, 'depth')
  assert.deepEqual(applyFields(t, { ...fieldsFromTemplate(t), rows: [viaNumber] }).schema.properties.n, t.schema.properties.n)
  assert.equal(withKind(r, 'text').kind, 'text')
})

test('fields: a property named __proto__ survives a form save', () => {
  const t = JSON.parse('{"resourceType":"waypoints","id":"custom:p","name":"P","schema":{"type":"object","properties":{"__proto__":{"type":"string","title":"Odd"},"b":{"type":"number"}}}}')
  const out = applyFields(t, fieldsFromTemplate(t))
  assert.deepEqual(Object.keys(out.schema.properties), ['__proto__', 'b'])
  assert.equal(Object.getPrototypeOf(out.schema.properties), Object.prototype)
  assert.equal(JSON.stringify(out), JSON.stringify(t))
})

test('templates: an unchanged description is left exactly as stored', () => {
  const base = { resourceType: 'waypoints', id: 'x:y', name: 'Y', schema: { type: 'object' } }
  assert.equal(withDescription({ ...base, description: '' }, '').description, '')
  assert.equal(withDescription({ ...base, description: 5 }, '').description, 5)
  assert.equal('description' in withDescription(base, ''), false)
  assert.equal(withDescription({ ...base, description: 'a' }, 'b').description, 'b')
  assert.equal('description' in withDescription({ ...base, description: 'a' }, ''), false)
  assert.equal(withDescription({ ...base, description: 5 }, 'typed').description, 'typed')
})

test('unitDisplay: only number fields with a known category convert', () => {
  const cats = quantityCategories(undefined, undefined)
  assert.equal(convertsUnits({ type: 'number', 'x-sk-category': 'depth' }, cats), true)
  assert.equal(convertsUnits({ type: 'integer', 'x-sk-category': 'depth' }, cats), false)
  assert.equal(convertsUnits({ type: 'number', 'x-sk-category': 'nope' }, cats), false)
  assert.equal(convertsUnits({ type: 'number' }, cats), false)
  assert.equal(convertsUnits(undefined, cats), false)
})

test('templates: includeDescription defaults to false and is written only when changed', () => {
  const base = { resourceType: 'waypoints', id: 'x:y', name: 'Y', schema: { type: 'object' } }
  assert.equal(includesDescription(base), false)
  assert.equal(includesDescription({ ...base, includeDescription: false }), false)
  assert.equal(includesDescription({ ...base, includeDescription: true }), true)
  // unchanged: left exactly as stored (absent stays absent, explicit false stays)
  assert.equal('includeDescription' in withIncludeDescription(base, false), false)
  assert.equal(withIncludeDescription({ ...base, includeDescription: false }, false).includeDescription, false)
  // ticked writes true; unticked again removes it
  const on = withIncludeDescription(base, true)
  assert.equal(on.includeDescription, true)
  assert.equal('includeDescription' in withIncludeDescription(on, false), false)
})

// ---- views (REQUIREMENTS §7.4 Views, §9.3) --------------------------------
const V = require(L + 'views.js')
const tv = require('signalk-template-views')
const AC = require('./fixtures/activecaptain-templates.json')

function viewTemplate(views) {
  const t = {
    resourceType: 'waypoints',
    id: 'custom:marina',
    name: 'Marina',
    schema: {
      type: 'object',
      properties: {
        depth: { type: 'number', title: 'Depth | min', 'x-sk-category': 'depth' },
        kind: { type: 'string', title: 'Kind', enum: ['full', 'self'] },
        fuel: { type: 'boolean', title: 'Fuel' },
        opened: { type: 'string', format: 'date-time' },
        tags: { type: 'array', items: { type: 'string' } },
        'pump.out': { type: 'boolean' }
      }
    }
  }
  if (views !== undefined) t.views = views
  return t
}

test('views: the boxes read each view, and an untouched template round-trips as the same object', () => {
  const views = {
    detail: { text: 'D', format: 'text/markdown', 'x-note': 1 },
    summary: { text: 'S' },
    map: { text: 'M' }
  }
  const t = viewTemplate(views)
  assert.deepEqual(V.viewsFromTemplate(t), { detail: 'D', summary: 'S' })
  assert.equal(V.applyViews(t, V.viewsFromTemplate(t)), t)
  for (const [key, ac] of Object.entries(AC.templates)) {
    assert.equal(V.applyViews(ac, V.viewsFromTemplate(ac)), ac, key)
  }
  // Absent, non-object, or text that is not a string: an empty box.
  assert.deepEqual(V.viewsFromTemplate(viewTemplate()), { detail: '', summary: '' })
  assert.deepEqual(V.viewsFromTemplate(viewTemplate([])), { detail: '', summary: '' })
  assert.deepEqual(V.viewsFromTemplate(viewTemplate({ detail: { text: 1 }, summary: 'x' })), { detail: '', summary: '' })
  const odd = viewTemplate({ detail: { text: 1 } })
  assert.equal(V.applyViews(odd, V.viewsFromTemplate(odd)), odd)
})

test('views: a changed box sets only text; an emptied one removes its view; other views and members stay', () => {
  const t = viewTemplate({ detail: { text: 'D', format: 'text/markdown', 'x-note': 1 }, summary: { text: 'S' }, map: { text: 'M' } })
  const edited = V.applyViews(t, { detail: 'D2', summary: '' })
  assert.deepEqual(edited.views, { detail: { text: 'D2', format: 'text/markdown', 'x-note': 1 }, map: { text: 'M' } })
  assert.equal(t.views.detail.text, 'D', 'the input is not changed')
  // `format` is never added.
  assert.deepEqual(V.applyViews(viewTemplate(), { detail: 'x', summary: '' }).views, { detail: { text: 'x' } })
  // A box changed to whitespace only removes its view: a blank summary view
  // would stop clients falling back to the summary fields.
  assert.deepEqual(V.applyViews(t, { detail: 'D', summary: ' \n ' }).views, { detail: t.views.detail, map: { text: 'M' } })
  assert.ok(!('views' in V.applyViews(viewTemplate(), { detail: '\n', summary: ' ' })))
  // A stored whitespace view, untouched, is kept.
  const blank = viewTemplate({ summary: { text: ' ' } })
  assert.equal(V.applyViews(blank, V.viewsFromTemplate(blank)), blank)
  // The last view emptied removes `views`.
  assert.ok(!('views' in V.applyViews(viewTemplate({ detail: { text: 'D' } }), { detail: '', summary: '' })))
  // A `views` that is not an object is replaced once a box changes.
  assert.deepEqual(V.applyViews(viewTemplate([]), { detail: '', summary: 'S' }).views, { summary: { text: 'S' } })
})

test('views: the Insert menu offers the fields a view can name, with comparable values', () => {
  const fields = V.viewFields(viewTemplate())
  assert.deepEqual(fields.map((f) => f.key), ['depth', 'kind', 'fuel', 'opened'])
  assert.deepEqual(fields[0], { key: 'depth', label: 'Depth | min (depth)', type: 'number', category: 'depth', values: [] })
  assert.deepEqual(fields[1].values, ['full', 'self'])
  assert.deepEqual(fields[2].values, ['true', 'false'])
  assert.equal(fields[3].label, 'opened')
  const oneOf = { ...viewTemplate(), schema: { type: 'object', properties: { k: { type: 'string', oneOf: [{ const: 'a', title: 'A' }, { const: 'b' }] } } } }
  assert.deepEqual(V.viewFields(oneOf)[0].values, ['a', 'b'])
  assert.deepEqual(V.viewFields({ schema: { type: 'object' } }), [])
})

test('views: tags, comparisons and insertion', () => {
  assert.equal(V.variableTag('depth'), '{{depth}}')
  assert.equal(V.variableTag('depth', 'ft'), '{{depth|ft}}')
  assert.deepEqual(V.sectionTags('kind|eq:full'), ['{{#kind|eq:full}}', '{{/kind|eq:full}}'])
  assert.equal(V.comparisonRef('kind', 'full'), 'kind|eq:full')
  assert.equal(V.comparisonRef('kind', 'a, b|c:d'), 'kind|eq:a, b|c:d')
  // A value a tag cannot test exactly: spaces around it are trimmed by §1.7.
  for (const bad of ['', '  ', ' full', 'full ', 'a}b', '{x', 'a\nb']) assert.equal(V.comparisonRef('kind', bad), null)
  assert.deepEqual(V.MEMBER_CHOICES.map((m) => m.tag), tv.MEMBERS.map((m) => (m === '@description' ? `{{{${m}}}}` : `{{${m}}}`)))
  assert.ok(V.MEMBER_CHOICES.every((m) => tv.validateViewText(m.tag).warnings.length === 0 && m.label !== m.tag))
  assert.deepEqual(V.insertAt('abcd', 1, 3, 'X'), { text: 'aXd', selectionStart: 2, selectionEnd: 2 })
  assert.deepEqual(V.insertAt('abcd', 1, 3, '<', '>'), { text: 'a<bc>d', selectionStart: 2, selectionEnd: 4 })
  assert.deepEqual(V.insertAt('ab', 2, 2, '<', '>'), { text: 'ab<>', selectionStart: 3, selectionEnd: 3 })
  assert.deepEqual(V.insertAt('ab', 9, 1, 'X'), { text: 'abX', selectionStart: 3, selectionEnd: 3 })
})

test('views: Generate writes a valid table that keeps its line breaks and hides empty rows', () => {
  const t = viewTemplate()
  const text = V.generateDetailView(t)
  assert.deepEqual(tv.validateViews({ ...t, views: { detail: { text } } }).errors, [])
  assert.deepEqual(tv.validateViews({ ...t, views: { detail: { text } } }).warnings, [])
  const render = (props) => {
    const r = tv.renderText(text, t, { name: 'W', feature: { properties: props } })
    assert.ok(r.ok, r.error)
    return r.markdown
  }
  assert.equal(render({}), '')
  assert.equal(render({ kind: 'full' }), '| | |\n|---|---|\n| Kind | full |')
  assert.equal(
    render({ depth: 3, kind: 'self', fuel: true, opened: '2026-01-02T03:04:05Z' }),
    '| | |\n|---|---|\n| Depth \\| min | 3 |\n| Kind | self |\n| Fuel | Yes |\n| opened | 2026-01-02T03:04:05Z |'
  )
  // A yes/no field shows when true.
  assert.equal(render({ fuel: false, kind: 'full' }), '| | |\n|---|---|\n| Kind | full |')
  // A title cannot open a tag.
  const braces = { ...t, schema: { type: 'object', properties: { a: { type: 'string', title: 'A {{b}}' } } } }
  const r = tv.renderText(V.generateDetailView(braces), braces, { feature: { properties: { a: 'x' } } })
  assert.ok(r.ok)
  assert.match(r.markdown, /\| A \\\{\\\{b\\\}\\\} \| x \|$/)
  assert.equal(V.generateDetailView({ ...t, schema: { type: 'object', properties: {} } }), '')
  // A real template: ActiveCaptain's marina.
  const marina = AC.templates['waypoints:actcapt:marina']
  const generated = V.generateDetailView(marina)
  assert.deepEqual(tv.validateViews({ ...marina, views: { detail: { text: generated } } }).errors, [])
  const out = tv.renderText(generated, marina, AC.waypoints.marina)
  assert.ok(out.ok && out.markdown.startsWith('| | |\n|---|---|\n|'))
})

const UNITS = {
  categories: quantityCategories(undefined, undefined),
  activeUnits: { categories: { depth: { formula: 'value * 3.28084', inverseFormula: 'value / 3.28084', symbol: 'ft' } } },
  definitions: {
    m: { conversions: { m: { formula: 'value', symbol: 'm' }, ft: { formula: 'value * 3.28084', symbol: 'ft', longName: 'feet' }, fathom: { formula: 'value * 0.546807', symbol: 'fm' } } }
  },
  customDefinitions: { m: { conversions: { cubit: { formula: 'value / 0.4572', symbol: 'cbt' } } } }
}

test('views: unit conversions merge the server definitions with custom ones', () => {
  assert.deepEqual(V.unitConversions('m', UNITS.definitions, UNITS.customDefinitions).map((c) => c.unit), ['m', 'ft', 'fathom', 'cubit'])
  assert.deepEqual(V.unitConversions('m', undefined, 'x'), [])
  assert.equal(V.baseUnitOf('depth', UNITS.categories), 'm')
  assert.equal(V.baseUnitOf('nope', UNITS.categories), null)
})

test('views: the Preview formats values in the user’s units', () => {
  const f = V.previewFormatters(UNITS)
  const depth = { field: 'depth', schema: { type: 'number', 'x-sk-category': 'depth' }, category: 'depth' }
  assert.equal(f.number(2, { ...depth, symbol: true }), '6.56168 ft')
  assert.equal(f.number(2, { ...depth, symbol: false }), '6.56168')
  assert.equal(f.number(2, { ...depth, unit: 'fathom', symbol: true }), '1.09361 fm')
  assert.equal(f.number(2, { ...depth, unit: 'fm', symbol: true }), '1.09361 fm', 'by symbol')
  assert.equal(f.number(0.4572, { ...depth, unit: 'cubit', symbol: true }), '1 cbt')
  assert.equal(f.number(2, { ...depth, unit: 'm', symbol: true }), '2 m')
  assert.equal(f.number(2, { ...depth, unit: 'furlong', symbol: true }), null)
  assert.equal(f.number(7, { field: 'n', schema: { type: 'integer' }, symbol: true }), '7')
  assert.equal(f.dateTime('not a date', { field: 'd', schema: {} }), 'not a date')
  assert.equal(f.position({ latitude: 50.7593, longitude: -1.2955 }, 'position'), '50° 45.558′ N, 001° 17.730′ W')
  assert.equal(V.formatPosition({ latitude: -0.99999999, longitude: 179.5 }, 'latitude'), '01° 00.000′ S')
  assert.equal(V.formatPosition({ latitude: 0, longitude: 179.5 }, 'longitude'), '179° 30.000′ E')
})

test('views: the Preview renders an ActiveCaptain template’s views from its sample waypoint', () => {
  const marina = AC.templates['waypoints:actcapt:marina']
  const wp = V.previewWaypoint(marina, AC.waypoints.marina.feature.properties, ' Test ', '')
  assert.equal(wp.name, 'Test')
  assert.equal(wp.type, 'actcapt:marina')
  assert.ok(!('description' in wp))
  assert.deepEqual(wp.feature.geometry, { type: 'Point', coordinates: [V.SAMPLE_POSITION.longitude, V.SAMPLE_POSITION.latitude] })
  const options = { formatters: V.previewFormatters(UNITS) }
  const detail = tv.renderView(marina, wp, 'detail', options)
  assert.ok(detail.ok, detail.error)
  assert.ok(detail.markdown.length > 0)
  const summary = tv.renderSummary(marina, wp, options)
  assert.equal(summary.source, 'view')
  assert.ok(summary.markdown.length > 0)
  assert.equal(V.previewWaypoint(marina, {}, '', 'Notes').description, 'Notes')
  assert.equal(V.previewWaypoint(marina, {}, '', '').name, 'Sample waypoint')
})

test('views: plain text of a Markdown tree, on one line', () => {
  const tree = {
    type: 'root',
    children: [
      { type: 'paragraph', children: [{ type: 'text', value: 'Depth ' }, { type: 'strong', children: [{ type: 'text', value: '3 m' }] }, { type: 'text', value: '\nnext' }] },
      { type: 'html', value: '<script>x</script>' },
      { type: 'table', children: [{ type: 'tableRow', children: [{ type: 'tableCell', children: [{ type: 'text', value: 'a' }] }, { type: 'tableCell', children: [{ type: 'inlineCode', value: 'b' }] }] }] },
      { type: 'paragraph', children: [{ type: 'image', alt: 'logo' }, { type: 'break' }, { type: 'link', children: [{ type: 'text', value: 'site' }] }] }
    ]
  }
  assert.equal(V.plainText(tree), 'Depth 3 m next a b logo site')
  assert.equal(V.plainText({ type: 'root', children: [] }), '')
})

test('import: views round-trip verbatim; invalid views make a template invalid', () => {
  const listing = JSON.parse(JSON.stringify(AC.templates))
  const parsed = parseImport(JSON.stringify(listing))
  const items = classifyImport(parsed.templates, new Set(), new Set())
  assert.ok(items.every((i) => i.status === 'new'))
  for (const item of items) assert.deepEqual(item.template, stripMeta(AC.templates[item.key]))
  const extra = { ...imp('custom:v'), views: { detail: { text: 'x', 'x-note': 1 }, map: { text: 'y' } } }
  assert.deepEqual(classifyImport([extra], new Set(), new Set())[0].template.views, extra.views)
  const bad = { ...imp('custom:v'), views: { summary: { text: '{{#a' } } }
  const [item] = classifyImport([bad], new Set(), new Set())
  assert.equal(item.status, 'invalid')
  assert.match(item.errors.join(' '), /^Summary view: /)
})

test('views: detail and summary problems show under their box; the rest stay listed; all still count', () => {
  const issues = {
    errors: [{ view: 'detail', message: 'bad' }, { view: 'map', message: 'odd' }, { message: 'views must be an object' }],
    warnings: [{ view: 'summary', message: 'hmm' }]
  }
  const errors = ['Detail view: bad', 'View "map": odd', 'views must be an object', 'id is bad']
  const warnings = ['Summary view: hmm', 'Field "type" shadows']
  const split = V.splitViewProblems(errors, warnings, issues)
  assert.deepEqual(split.byView, {
    detail: { errors: [{ view: 'detail', message: 'bad' }], warnings: [] },
    summary: { errors: [], warnings: [{ view: 'summary', message: 'hmm' }] }
  })
  assert.deepEqual(split.listedErrors, ['View "map": odd', 'views must be an object', 'id is bad'])
  assert.deepEqual(split.listedWarnings, ['Field "type" shadows'])
  assert.deepEqual(errors.length, 4, 'the inputs are not changed')
})

test('views: render failures and the unit list start in words and the preferred unit', () => {
  assert.equal(V.renderFailureText('invalid'), 'its text is not valid')
  assert.equal(V.renderFailureText('invalid', 'Unclosed tag at 3'), 'its text is not valid: Unclosed tag at 3')
  assert.equal(V.renderFailureText('unsupported-format'), 'its format is not text/markdown')
  const units = V.unitConversions('m', UNITS.definitions)
  assert.equal(V.preferredUnit(units, 'depth', { categories: { depth: { targetUnit: 'ft' } } }), 'ft')
  assert.equal(V.preferredUnit(units, 'depth', { categories: { depth: { targetUnit: 'furlong' } } }), 'm')
  assert.equal(V.preferredUnit(units, 'depth', undefined), 'm')
  assert.equal(V.preferredUnit([], 'depth', undefined), undefined)
})

test('views: the Preview shows rendered views safely', () => {
  const { createElement } = require('react')
  const { renderToStaticMarkup } = require('react-dom/server')
  const Markdown = require('react-markdown').default
  const { VIEW_MARKDOWN_OPTIONS, markdownLine } = require(L + 'markdown.js')
  const html = (md) => renderToStaticMarkup(createElement(Markdown, VIEW_MARKDOWN_OPTIONS, md))
  const out = html(
    'Hi <b>bold</b> <img src=x onerror="alert(1)"> [a](javascript:alert(1)) [b](JAVASCRIPT:x) [c]( vbscript:x) ' +
      '[d](data:text/html,x) [e](&#106;avascript:x) [f][r] ![i](javascript:x) [ok](https://example.com)\n\n' +
      '[r]: javascript:x\n\n<script>alert(2)</script>\n\n| a | b |\n|---|---|\n| 1 | 2 |'
  )
  assert.doesNotMatch(out, /javascript|vbscript|data:|<script|<b>|onerror|<img/i)
  assert.match(out, /<a href="https:\/\/example.com" target="_blank" rel="noopener noreferrer">ok<\/a>/)
  assert.match(out, /<span>a<\/span>/, 'a link with its URL removed is plain text')
  assert.match(out, /<span>i<\/span>/, 'an image with its URL removed is its alt text')
  assert.match(out, /<table>/)
  // One line of plain text, from the real parser.
  assert.equal(markdownLine('**3 m** · <b>x</b> [site](https://e.com)\n\n| a | b |\n|---|---|\n| 1 | 2 |'), '3 m · x site a b 1 2')
  assert.equal(markdownLine('Fuel\\_dock \\| 2'), 'Fuel_dock | 2')
})

// ---- views authoring fixes: Save explains itself; the Preview never shows a blank view unexplained ----
test('editorState: a view box edit reaches the dirty check, so Save is enabled (the path of the Save report)', () => {
  const { saveBlocker } = require(L + 'editorState.js')
  const t = viewTemplate({ detail: { text: '{{kind}}' } })
  const pretty = (x) => JSON.stringify(x, null, 2)
  const lastSaved = pretty(t)
  const untouched = V.applyViews(t, V.viewsFromTemplate(t))
  const edited = V.applyViews(t, { ...V.viewsFromTemplate(t), detail: '{{kind}} and more' })
  const summaryOnly = V.applyViews(t, { ...V.viewsFromTemplate(t), summary: '{{depth}}' })
  for (const [working, dirty] of [[untouched, false], [edited, true], [summaryOnly, true]]) {
    const d = isDirty({ tab: 'form', working: pretty(working), jsonText: '', lastSaved })
    assert.equal(d, dirty)
    assert.equal(saveBlocker({ tab: 'form', busy: false, saved: true, dirty: d, errorCount: 0 }), dirty ? null : 'No changes to save')
  }
})

test('editorState: a disabled Save always says why', () => {
  const { saveBlocker } = require(L + 'editorState.js')
  const base = { tab: 'form', busy: false, saved: true, dirty: true, errorCount: 0 }
  assert.equal(saveBlocker(base), null)
  assert.equal(saveBlocker({ ...base, errorCount: 1 }), 'Fix the problem marked in red to save')
  assert.equal(saveBlocker({ ...base, errorCount: 3 }), 'Fix the 3 problems marked in red to save')
  // errors come first: an untouched template that breaks a rule says what to fix
  assert.equal(saveBlocker({ ...base, dirty: false, errorCount: 2 }), 'Fix the 2 problems marked in red to save')
  assert.equal(saveBlocker({ ...base, dirty: false }), 'No changes to save')
  // a template never saved can always be saved once it has no errors
  assert.equal(saveBlocker({ ...base, saved: false, dirty: false }), null)
  // the JSON tab checks on Save instead
  assert.equal(saveBlocker({ ...base, tab: 'json', errorCount: 4 }), null)
  assert.equal(saveBlocker({ ...base, busy: true }), 'Saving…')
})

test('views: sample values fit each field, keep what was entered, and skip what cannot be made up', () => {
  assert.equal(V.sampleValue('k', { type: 'string', enum: ['full', 'self'] }), 'full')
  assert.equal(V.sampleValue('k', { type: 'string', oneOf: [{ title: 'x' }, { const: 'a' }] }), 'a')
  assert.equal(V.sampleValue('k', { const: 7 }), 7)
  assert.equal(V.sampleValue('k', { type: 'boolean' }), true)
  assert.equal(V.sampleValue('k', { type: 'number' }), 1)
  assert.equal(V.sampleValue('k', { type: 'number', minimum: 5 }), 5)
  assert.equal(V.sampleValue('k', { type: 'number', maximum: 0.5 }), 0.5)
  assert.equal(V.sampleValue('k', { type: 'integer', minimum: 2.5 }), 3)
  assert.equal(V.sampleValue('k', { type: 'integer', minimum: 0.2, maximum: 0.8 }), undefined)
  assert.equal(V.sampleValue('k', { type: 'integer', maximum: 0.5 }), 0)
  assert.equal(V.sampleValue('k', { type: 'integer', minimum: -3.5, maximum: -1.5 }), -2)
  assert.equal(V.sampleValue('k', { type: 'number', exclusiveMaximum: 1 }), undefined)
  assert.equal(V.sampleValue('k', { type: 'number', exclusiveMinimum: 0 }), undefined)
  assert.equal(V.sampleValue('k', { type: 'number', multipleOf: 3 }), undefined)
  // an inherited name is not a known format
  assert.equal(V.sampleValue('k', { type: 'string', format: 'constructor' }), undefined)
  assert.equal(V.sampleValue('k', { type: 'string', format: 'toString' }), undefined)
  assert.equal(V.sampleValue('k', { type: ['integer', 'null'] }), 1)
  assert.equal(V.sampleValue('k', { type: 'string', format: 'date-time' }), V.SAMPLE_DATE_TIME)
  assert.equal(V.sampleValue('k', { type: 'string', format: 'uri' }), 'https://example.com')
  assert.equal(V.sampleValue('k', { type: 'string', format: 'ipv4' }), undefined)
  assert.equal(V.sampleValue('vhf', { type: 'string', title: ' VHF channel ' }), 'Sample VHF channel')
  assert.equal(V.sampleValue('vhf', { type: 'string' }), 'Sample vhf')
  assert.equal(V.sampleValue('k', { type: 'string', title: 'Name', maxLength: 6 }), 'Sample')
  assert.equal(V.sampleValue('k', { type: 'string', minLength: 50 }), undefined)
  assert.equal(V.sampleValue('k', { type: 'string', pattern: '^[0-9]+$' }), undefined)
  assert.equal(V.sampleValue('k', { type: 'object' }), undefined)
  assert.equal(V.sampleValue('k', { type: 'array' }), undefined)
  assert.equal(V.sampleValue('k', true), undefined)

  const t = viewTemplate()
  const filled = V.withSampleValues(t, { kind: 'self', fuel: false, depth: '' })
  // entered values are kept, a No included; empty ones are filled
  assert.equal(filled.kind, 'self')
  assert.equal(filled.fuel, false)
  assert.equal(filled.depth, 1)
  assert.equal(filled.opened, V.SAMPLE_DATE_TIME)
  assert.equal(filled['pump.out'], true)
  assert.ok(!('tags' in filled))
  // the input is not changed
  assert.deepEqual(V.withSampleValues(t, {}), { depth: 1, kind: 'full', fuel: true, opened: V.SAMPLE_DATE_TIME, 'pump.out': true })
  assert.deepEqual(V.withSampleValues({ ...t, schema: { type: 'object' } }, { a: 1 }), { a: 1 })
})

test('views: a generated view is blank with no values, and the Preview says so; sample values fill it', () => {
  const { markdownLine } = require(L + 'markdown.js')
  const marina = AC.templates['waypoints:actcapt:marina']
  const t = { ...marina, views: { detail: { text: V.generateDetailView(marina) } } }
  const options = { formatters: V.previewFormatters(UNITS) }
  const empty = tv.renderView(t, V.previewWaypoint(t, {}, '', ''), 'detail', options)
  assert.ok(empty.ok, empty.error)
  assert.equal(V.rendersBlank(empty.markdown, markdownLine), true)
  const sample = tv.renderView(t, V.previewWaypoint(t, V.withSampleValues(t, {}), '', ''), 'detail', options)
  assert.ok(sample.ok, sample.error)
  assert.equal(V.rendersBlank(sample.markdown, markdownLine), false)
  assert.match(sample.markdown, /^\| \| \|\n\|---\|---\|\n\|/)
  // ActiveCaptain's own view, whose every part is in a section, too
  const own = tv.renderView(marina, V.previewWaypoint(marina, {}, '', ''), 'detail', options)
  assert.ok(own.ok && V.rendersBlank(own.markdown, markdownLine))
  // blank means nothing to see: whitespace, or Markdown with no text and no image
  assert.equal(V.rendersBlank('  \n\n', markdownLine), true)
  assert.equal(V.rendersBlank('| | |\n|---|---|', markdownLine), true)
  assert.equal(V.rendersBlank('![](https://e.com/a.png)', markdownLine), false)
  assert.equal(V.rendersBlank('**x**', markdownLine), false)
})

// ---- preview tabs (REQUIREMENTS §7.4 Preview popup) ------------------------
const PT = require(L + 'previewTabs.js')

test('preview tabs: Input then Output, opening on Output', () => {
  assert.deepEqual([...PT.PREVIEW_TABS], ['input', 'output'])
  assert.equal(PT.DEFAULT_PREVIEW_TAB, 'output')
  assert.deepEqual(PT.PREVIEW_TABS.map((t) => PT.PREVIEW_TAB_LABELS[t]), ['Input', 'Output'])
})

test('preview tabs: arrows wrap, Home and End go to the ends, other keys are left alone', () => {
  const tabs = PT.PREVIEW_TABS
  assert.equal(PT.tabForKey(tabs, 'input', 'ArrowRight'), 'output')
  assert.equal(PT.tabForKey(tabs, 'output', 'ArrowRight'), 'input')
  assert.equal(PT.tabForKey(tabs, 'output', 'ArrowLeft'), 'input')
  assert.equal(PT.tabForKey(tabs, 'input', 'ArrowLeft'), 'output')
  assert.equal(PT.tabForKey(tabs, 'output', 'Home'), 'input')
  assert.equal(PT.tabForKey(tabs, 'input', 'End'), 'output')
  for (const key of ['ArrowUp', 'ArrowDown', 'Enter', ' ', 'Tab', 'a']) {
    assert.equal(PT.tabForKey(tabs, 'input', key), null, key)
  }
  // Longer bars step one at a time; an unknown current tab counts as the first.
  const three = ['a', 'b', 'c']
  assert.equal(PT.tabForKey(three, 'a', 'ArrowRight'), 'b')
  assert.equal(PT.tabForKey(three, 'b', 'ArrowLeft'), 'a')
  assert.equal(PT.tabForKey(three, 'a', 'ArrowLeft'), 'c')
  assert.equal(PT.tabForKey(three, 'x', 'ArrowRight'), 'b')
  assert.equal(PT.tabForKey([], 'a', 'ArrowRight'), null)
})

test('preview tabs: each tab and its panel point at each other by distinct ids', () => {
  const ids = new Set()
  for (const t of PT.PREVIEW_TABS) {
    ids.add(PT.previewTabId(t))
    ids.add(PT.previewPanelId(t))
  }
  assert.equal(ids.size, PT.PREVIEW_TABS.length * 2)
  assert.equal(PT.previewTabId('input'), 'preview-tab-input')
  assert.equal(PT.previewPanelId('output'), 'preview-panel-output')
})
