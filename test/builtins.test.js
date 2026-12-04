'use strict'
const { test } = require('node:test')
const assert = require('node:assert/strict')
const {
  BUILTIN_WAYPOINT_IDS,
  isBuiltinOverride,
  builtinRequired,
  withoutBuiltinRequired
} = require('../.test-build/src/shared/builtins.js')

const tpl = (id, extra = {}) => ({
  resourceType: 'waypoints',
  id,
  name: id,
  schema: { type: 'object', properties: { a: { type: 'string' } }, required: ['a'] },
  ...extra
})

test('the built-in ids match Freeboard-SK', () => {
  assert.deepEqual([...BUILTIN_WAYPOINT_IDS].sort(), ['pob', 'pseudoaton', 'start-boat', 'start-pin', 'waypoint', 'whale'])
})

test('a built-in override is a waypoints template with a built-in bare id, any case', () => {
  assert.equal(isBuiltinOverride('waypoints', 'waypoint'), true)
  assert.equal(isBuiltinOverride('waypoints', 'pseudoAtoN'), true)
  assert.equal(isBuiltinOverride('waypoints', 'custom:waypoint'), false)
  assert.equal(isBuiltinOverride('waypoints', 'marina'), false)
  assert.equal(isBuiltinOverride('notes', 'waypoint'), false)
  assert.equal(isBuiltinOverride('waypoints', undefined), false)
})

test('builtinRequired lists an override\'s required fields only', () => {
  assert.deepEqual(builtinRequired(tpl('whale')), ['a'])
  assert.deepEqual(builtinRequired(tpl('custom:whale')), [])
  assert.deepEqual(builtinRequired(tpl('whale', { schema: { type: 'object' } })), [])
})

test('withoutBuiltinRequired removes required from an override and leaves the rest', () => {
  const original = tpl('waypoint', { summary: ['a'] })
  const { template, stripped } = withoutBuiltinRequired(original)
  assert.deepEqual(stripped, ['a'])
  assert.equal('required' in template.schema, false)
  assert.deepEqual(template.schema.properties, original.schema.properties)
  assert.deepEqual(template.summary, ['a'])
  // the input is not modified
  assert.deepEqual(original.schema.required, ['a'])
  // nothing to strip: the same object comes back
  const other = tpl('custom:w')
  assert.equal(withoutBuiltinRequired(other).template, other)
})
