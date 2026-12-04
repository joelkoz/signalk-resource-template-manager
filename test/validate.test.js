'use strict'
const { test } = require('node:test')
const assert = require('node:assert/strict')
const { validateTemplate } = require('../.test-build/src/shared/validate.js')
const { globMatch } = require('../.test-build/src/shared/glob.js')

function valid() {
  return {
    resourceType: 'waypoints',
    id: 'custom:marina',
    name: 'Marina',
    description: 'Full-service marina',
    schema: {
      type: 'object',
      properties: {
        fuelDiesel: { type: 'boolean', title: 'Diesel' },
        minDepth: { type: 'number', title: 'Minimum depth', 'x-sk-category': 'depth', minimum: 0 },
        vhfChannel: { type: 'string', title: 'VHF channel', maxLength: 4 }
      },
      required: ['vhfChannel']
    },
    summary: ['minDepth', 'vhfChannel'],
    icon: 'marina',
    icons: ['marina', 'custom:poi_*']
  }
}
const KEY = 'waypoints:custom:marina'

function check(mutate, key = KEY) {
  const t = valid()
  mutate(t)
  return validateTemplate(key, t)
}

test('a valid template has no errors and no warnings', () => {
  assert.deepEqual(validateTemplate(KEY, valid()), { errors: [], warnings: [] })
})

test('error 1: body is not an object', () => {
  for (const body of [null, [], 'x', 3, undefined]) {
    assert.equal(validateTemplate(KEY, body).errors.length, 1)
  }
})

test('error 2: missing or wrongly typed required members', () => {
  for (const m of ['resourceType', 'id', 'name', 'schema']) {
    assert.ok(check((t) => delete t[m]).errors.length > 0, `missing ${m}`)
  }
  assert.ok(check((t) => (t.name = '')).errors.length > 0)
  assert.ok(check((t) => (t.name = 5)).errors.length > 0)
  assert.ok(check((t) => (t.id = 5)).errors.length > 0)
  assert.ok(check((t) => (t.schema = [])).errors.length > 0)
  assert.ok(check((t) => (t.schema = 'object')).errors.length > 0)
})

test('error 3: resourceType or id grammar', () => {
  assert.ok(check((t) => (t.resourceType = 'way:points'), 'way:points:custom:marina').errors.length > 0)
  assert.ok(check((t) => (t.id = 'custom:two words'), 'waypoints:custom:two words').errors.length > 0)
})

test('error 4: key must match resourceType:id', () => {
  assert.ok(check(() => {}, 'waypoints:custom:other').errors.length > 0)
  assert.ok(check(() => {}, 'notes:custom:marina').errors.length > 0)
})

test('error 5: schema.type must be object', () => {
  assert.ok(check((t) => (t.schema.type = 'array')).errors.length > 0)
  assert.ok(check((t) => delete t.schema.type).errors.length > 0)
})

test('error 6: schema.properties must be an object when present', () => {
  assert.ok(check((t) => (t.schema.properties = [])).errors.length > 0)
  assert.deepEqual(check((t) => { delete t.schema.properties; delete t.schema.required; delete t.summary }).errors, [])
})

test('error 7: reserved property names', () => {
  for (const name of ['skIcon', 'skType', 'readOnly']) {
    assert.ok(check((t) => (t.schema.properties[name] = { type: 'string' })).errors.length > 0, name)
  }
  for (const name of ['skipper', 'skiff', 'sky', 'sk', 'sk1']) {
    assert.deepEqual(check((t) => (t.schema.properties[name] = { type: 'string' })).errors, [], name)
  }
})

test('error 7: coordinatesMeta is reserved for routes only', () => {
  const route = (t) => { t.resourceType = 'routes'; t.schema.properties.coordinatesMeta = { type: 'array' } }
  assert.ok(check(route, 'routes:custom:marina').errors.length > 0)
  assert.deepEqual(check((t) => (t.schema.properties.coordinatesMeta = { type: 'array' })).errors, [])
})

test('error 14: a declared property name outside the name rule (#3407 §1.8)', () => {
  const declare = (name) => check((t) => (t.schema.properties[name] = { type: 'string' }))
  for (const name of ['pump.out', 'a|b', 'reviews@ac', 'a b', 'a\tb', '{x}', 'x}', '1a', ':a', '-a', '', 'café', 'ünits']) {
    const { errors } = declare(name)
    assert.equal(errors.length, 1, name)
    assert.match(errors[0], /is not allowed: use ASCII letters, digits/, name)
    assert.ok(errors[0].includes(JSON.stringify(name)), name)
  }
  // the spec's own examples, GPX, OpenSeaMap and simplestyle-spec names pass
  for (const name of ['seamark:harbour:category', 'ac:reviewScore', 'marker-color', '_private', 'a1', 'A', 'x_y-z:9']) {
    assert.deepEqual(declare(name).errors, [], name)
  }
  // a bad name is reported once, not also as reserved or root metadata
  assert.equal(declare('sk.Icon').errors.length, 1)
  // undeclared keys are not the validator's business: required and summary only warn
  const undeclared = check((t) => { t.summary = ['pump.out']; t.schema.required = ['pump.out'] })
  assert.deepEqual(undeclared.errors, [])
  // nested definitions are not declared template fields
  assert.deepEqual(check((t) => (t.schema.properties.berths = { type: 'object', properties: { 'max.loa': { type: 'number' } } })).errors, [])
})

test('error 8: additionalProperties absent or true only', () => {
  assert.deepEqual(check((t) => (t.schema.additionalProperties = true)).errors, [])
  assert.ok(check((t) => (t.schema.additionalProperties = false)).errors.length > 0)
  assert.ok(check((t) => (t.schema.additionalProperties = { type: 'string' })).errors.length > 0)
})

test('error 9: required must be an array of strings', () => {
  assert.ok(check((t) => (t.schema.required = 'vhfChannel')).errors.length > 0)
  assert.ok(check((t) => (t.schema.required = [1])).errors.length > 0)
})

test('error 10: summary must be an array of strings', () => {
  assert.ok(check((t) => (t.summary = 'minDepth')).errors.length > 0)
  assert.ok(check((t) => (t.summary = [null])).errors.length > 0)
})

test('error 12: includeDescription must be a boolean', () => {
  assert.deepEqual(check((t) => (t.includeDescription = 'no')).errors, ['includeDescription must be true or false'])
  assert.deepEqual(check((t) => (t.includeDescription = false)).errors, [])
  assert.deepEqual(check((t) => (t.includeDescription = true)).errors, [])
})

test('error 13: a built-in override cannot mark fields required', () => {
  // the base template's icons hold a namespaced pattern; drop them so the
  // override's only error is the one under test
  const builtin = (id) => (t) => { t.id = id; delete t.icons }
  const r = check(builtin('waypoint'), 'waypoints:waypoint')
  assert.deepEqual(r.errors, [
    '"waypoint" names a built-in waypoint type: its fields are always optional, so schema.required must be empty'
  ])
  // every built-in id, and any case variant of one (a legacy "pseudoAtoN" type)
  for (const id of ['pseudoaton', 'pseudoAtoN', 'whale', 'pob', 'start-boat', 'start-pin', 'Waypoint']) {
    assert.equal(check(builtin(id), `waypoints:${id}`).errors.length, 1, id)
  }
  // no required, or an empty list, is fine
  assert.deepEqual(check((t) => { builtin('waypoint')(t); delete t.schema.required }, 'waypoints:waypoint').errors, [])
  assert.deepEqual(check((t) => { builtin('waypoint')(t); t.schema.required = [] }, 'waypoints:waypoint').errors, [])
  // a namespaced id, another bare id, or another resource type is not an override
  assert.deepEqual(check(builtin('custom:waypoint'), 'waypoints:custom:waypoint').errors, [])
  assert.deepEqual(check(builtin('marina'), 'waypoints:marina').errors, [])
  assert.deepEqual(check((t) => { builtin('waypoint')(t); t.resourceType = 'notes' }, 'notes:waypoint').errors, [])
})

test('error 11: icon and icons types', () => {
  assert.ok(check((t) => (t.icon = '')).errors.length > 0)
  assert.ok(check((t) => (t.icon = 3)).errors.length > 0)
  assert.ok(check((t) => (t.icons = 'marina')).errors.length > 0)
  assert.ok(check((t) => (t.icons = ['marina', ''])).errors.length > 0)
  assert.deepEqual(check((t) => { delete t.icon; delete t.icons }).errors, [])
})

test('warning 1: name, description or type in the schema', () => {
  for (const name of ['name', 'description', 'type']) {
    const r = check((t) => (t.schema.properties[name] = { type: 'string' }))
    assert.deepEqual(r.errors, [])
    assert.equal(r.warnings.length, 1, name)
  }
})

test('warning 2: summary names an undeclared field', () => {
  const r = check((t) => t.summary.push('nope'))
  assert.deepEqual(r.errors, [])
  assert.equal(r.warnings.length, 1)
})

test('warning 3: required names an undeclared field', () => {
  const r = check((t) => t.schema.required.push('nope'))
  assert.deepEqual(r.errors, [])
  assert.equal(r.warnings.length, 1)
})

test('warning 5: required names a reserved name', () => {
  const r = check((t) => t.schema.required.push('skIcon'))
  assert.deepEqual(r.errors, [])
  assert.deepEqual(r.warnings, ['required lists the reserved name "skIcon", so every resource would fail validation'])
})

test('warning 6: x-sk-category on a field that is not a number', () => {
  const r = check((t) => (t.schema.properties.vhfChannel = { type: 'string', 'x-sk-category': 'depth' }))
  assert.deepEqual(r.errors, [])
  assert.deepEqual(r.warnings, ['Field "vhfChannel": x-sk-category applies only to number fields'])
  assert.deepEqual(check((t) => (t.schema.properties.vhfChannel = { type: 'integer', 'x-sk-category': 'depth' })).warnings, [])
  assert.deepEqual(check((t) => (t.schema.properties.vhfChannel = { type: ['number', 'null'], 'x-sk-category': 'depth' })).warnings, [])
})

test('warning 7: x-sk-category that is not a physical quantity', () => {
  const r = check((t) => (t.schema.properties.vhfChannel = { type: 'number', 'x-sk-category': 'epoch' }))
  assert.deepEqual(r.warnings, ['Field "vhfChannel": x-sk-category "epoch" is not a physical quantity'])
})

test('warning 4: icon matches none of icons', () => {
  const r = check((t) => (t.icon = 'fuel'))
  assert.deepEqual(r.errors, [])
  assert.equal(r.warnings.length, 1)
  assert.deepEqual(check((t) => (t.icon = 'custom:poi_fuel')).warnings, [])
  assert.deepEqual(check((t) => delete t.icons).warnings, [])
})

test('unknown members and keywords are not errors', () => {
  const r = check((t) => {
    t.display = { card: {} }
    t.schema.$schema = 'https://json-schema.org/draft/2020-12/schema'
    t.schema.properties.minDepth['x-other'] = 1
    t.schema.properties.nested = { type: 'object', properties: { a: { type: 'string' } } }
  })
  assert.deepEqual(r, { errors: [], warnings: [] })
})

test('glob: entries with a colon match the full reference', () => {
  assert.equal(globMatch('custom:poi_*', 'custom:poi_fuel'), true)
  assert.equal(globMatch('custom:poi_*', 'other:poi_fuel'), false)
  assert.equal(globMatch('custom:poi_*', 'poi_fuel'), false)
})

test('glob: entries without a colon match the id in any namespace', () => {
  for (const ref of ['custom:poi_fuel', 'x:poi_fuel', 'poi_fuel']) {
    assert.equal(globMatch('poi_*', ref), true, ref)
  }
  assert.equal(globMatch('*:poi_*', 'x:poi_fuel'), globMatch('poi_*', 'x:poi_fuel'))
})

test('glob: exact match and no regex metacharacter leaks', () => {
  assert.equal(globMatch('marina', 'marina'), true)
  assert.equal(globMatch('marina', 'marinas'), false)
  assert.equal(globMatch('a.b', 'axb'), false)
  assert.equal(globMatch('a+', 'aa'), false)
  assert.equal(globMatch('(x)', '(x)'), true)
  assert.equal(globMatch('[ab]', 'a'), false)
})

// ---- views (#3407 §1.7, §1.9; REQUIREMENTS §5 error 15, warning 8) -------
const { viewProblems, viewIssueText } = require('../.test-build/src/shared/views.js')
const AC = require('./fixtures/activecaptain-templates.json')

test('views: valid views have no errors and no warnings', () => {
  const r = check((t) => {
    t.views = {
      detail: { text: '{{#minDepth}}Depth {{minDepth}}{{/minDepth}}{{#fuelDiesel}} · diesel{{/fuelDiesel}}', format: 'text/markdown' },
      summary: { text: '{{vhfChannel}} {{@name}} {{{@description}}}' },
      map: { text: '{{#minDepth,vhfChannel}}x{{/minDepth,vhfChannel}}', 'x-other': 1 }
    }
  })
  assert.deepEqual(r, { errors: [], warnings: [] })
})

test('error 15: views break the view rules, each named by its view', () => {
  const errors = (views) => check((t) => (t.views = views)).errors
  assert.deepEqual(errors([]), ['views must be an object'])
  assert.deepEqual(errors({ detail: 'x' }), ['Detail view: must be an object'])
  assert.deepEqual(errors({ detail: {} }), ['Detail view: must have a string text'])
  assert.deepEqual(errors({ summary: { text: 1 } }), ['Summary view: must have a string text'])
  assert.match(errors({ detail: { text: 'x', format: 'text/html' } })[0], /^Detail view: has format "text\/html"; the only format defined is text\/markdown$/)
  assert.match(errors({ detail: { text: '{{#minDepth}}x' } })[0], /^Detail view: Unclosed section "minDepth"/)
  assert.match(errors({ detail: { text: '{{> p}}' } })[0], /^Detail view: partials are not allowed/)
  assert.match(errors({ detail: { text: '{{=<% %>=}}' } })[0], /^Detail view: delimiter changes are not allowed/)
  assert.match(errors({ detail: { text: '{{#minDepth|ft}}x{{/minDepth|ft}}' } })[0], /^Detail view: a section tag takes no format/)
  assert.match(errors({ detail: { text: '{{minDepth,vhfChannel}}' } })[0], /^Detail view: a comma list is allowed only in a section tag/)
  assert.match(errors({ map: { text: '{{#a' } })[0], /^View "map": /)
})

test('warning 8: a view names an undeclared field or an unknown member', () => {
  const r = check((t) => (t.views = { detail: { text: '{{depth}} {{@nope}}' } }))
  assert.deepEqual(r.errors, [])
  assert.equal(r.warnings.length, 2)
  assert.match(r.warnings[0], /^Detail view: \{\{depth\}\}: "depth" is not a field the template's schema declares/)
  assert.match(r.warnings[1], /^Detail view: \{\{@nope\}\}: @nope is not a defined @ member/)
})

test('viewProblems says which view each issue is in', () => {
  const t = { ...valid(), views: { detail: { text: '{{x}}' }, 'a.text': { text: 1 }, 'detail.text': 'x', 'b.format': 3 } }
  const p = viewProblems(t)
  assert.deepEqual(p.errors.map((e) => e.view), ['a.text', 'detail.text', 'b.format'])
  assert.equal(viewIssueText(p.errors[1]), 'View "detail.text": must be an object')
  assert.deepEqual(p.warnings.map((e) => e.view), ['detail'])
  assert.equal(viewIssueText(p.errors[0]), 'View "a.text": must have a string text')
  assert.deepEqual(viewProblems(valid()), { errors: [], warnings: [] })
})

test('the ActiveCaptain templates, views included, validate with no errors', () => {
  for (const [key, t] of Object.entries(AC.templates)) {
    assert.ok(t.views, `${key} has views`)
    assert.deepEqual(validateTemplate(key, t), { errors: [], warnings: [] }, key)
  }
})
