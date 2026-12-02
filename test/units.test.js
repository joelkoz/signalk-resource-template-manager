'use strict'
const { test } = require('node:test')
const assert = require('node:assert/strict')

const {
  FALLBACK_CORE_CATEGORIES,
  NON_QUANTITY_CATEGORIES,
  quantityCategories,
  categoryLabel,
  categoryStatus
} = require('../.test-build/src/shared/units.js')

const serverCategories = {
  categoryToBaseUnit: {
    depth: 'm',
    speed: 'm/s',
    dateTime: 'RFC 3339 (UTC)',
    boolean: 'bool',
    dataSize: 'B',
    Memory: 'MB'
  },
  coreCategories: ['depth', 'speed', 'dateTime', 'boolean', 'dataSize']
}

test('server core categories are offered in order, non-quantities left out', () => {
  const list = quantityCategories(serverCategories, undefined)
  assert.deepEqual(
    list.map((c) => c.name),
    ['depth', 'speed', 'dataSize']
  )
  assert.equal(list[0].baseUnit, 'm')
  assert.equal(list[0].custom, false)
})

test('custom categories follow the core ones with their own base unit', () => {
  const list = quantityCategories(serverCategories, { Memory: 'MB' })
  const memory = list.find((c) => c.name === 'Memory')
  assert.deepEqual(memory, { name: 'Memory', baseUnit: 'MB', custom: true })
  assert.equal(list.at(-1).name, 'Memory')
})

test('a failed or malformed core response falls back to the built-in list', () => {
  for (const core of [undefined, null, {}, { coreCategories: 'x' }]) {
    const list = quantityCategories(core, undefined)
    assert.deepEqual(
      list.map((c) => c.name),
      Object.keys(FALLBACK_CORE_CATEGORIES)
    )
  }
})

test('the fallback list holds no non-quantity category', () => {
  for (const name of Object.keys(FALLBACK_CORE_CATEGORIES)) {
    assert.equal(NON_QUANTITY_CATEGORIES.has(name), false, name)
  }
})

test('a malformed custom response adds nothing', () => {
  const list = quantityCategories(serverCategories, ['Memory'])
  assert.equal(list.some((c) => c.custom), false)
})

test('labels: core names are humanised, custom names kept', () => {
  assert.equal(categoryLabel({ name: 'volumeRate', baseUnit: 'm3/s', custom: false }), 'Volume rate')
  assert.equal(categoryLabel({ name: 'depth', baseUnit: 'm', custom: false }), 'Depth')
  assert.equal(categoryLabel({ name: 'Memory', baseUnit: 'MB', custom: true }), 'Memory')
})

test('categoryStatus classifies none, known, not-a-quantity and unknown', () => {
  const list = quantityCategories(serverCategories, undefined)
  assert.deepEqual(categoryStatus(undefined, list), { kind: 'none' })
  assert.equal(categoryStatus('depth', list).kind, 'known')
  assert.deepEqual(categoryStatus('boolean', list), { kind: 'notQuantity', name: 'boolean' })
  assert.deepEqual(categoryStatus('wibble', list), { kind: 'unknown', name: 'wibble' })
})
