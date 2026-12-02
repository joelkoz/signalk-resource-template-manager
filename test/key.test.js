'use strict'
const { test } = require('node:test')
const assert = require('node:assert/strict')
const { splitKey, joinKey, resourceTypeError, idError } = require('../.test-build/src/shared/key.js')

test('splits at the first colon', () => {
  assert.deepEqual(splitKey('waypoints:custom:marina'), { resourceType: 'waypoints', id: 'custom:marina' })
  assert.deepEqual(splitKey('waypoints:marina'), { resourceType: 'waypoints', id: 'marina' })
  assert.deepEqual(splitKey('notes:a:b:c'), { resourceType: 'notes', id: 'a:b:c' })
})

test('join is the inverse of split', () => {
  for (const key of ['waypoints:custom:marina', 'waypoints:marina', 'notes:a:b:c']) {
    const { resourceType, id } = splitKey(key)
    assert.equal(joinKey(resourceType, id), key)
  }
})

test('a key without a colon or with an empty part does not split', () => {
  for (const key of ['waypoints', ':marina', 'waypoints:', '']) {
    assert.equal(splitKey(key), null, key)
  }
})

test('resourceType grammar', () => {
  for (const ok of ['waypoints', 'my_type', 'fishing-zones', 'A1']) {
    assert.equal(resourceTypeError(ok), null, ok)
  }
  for (const bad of ['', 'way:points', 'way/points', 'way points', 'wäypoints', '..']) {
    assert.notEqual(resourceTypeError(bad), null, bad)
  }
})

test('id grammar', () => {
  for (const ok of ['marina', 'custom:marina', 'my-plugin:a:b', 'seamark:harbour', 'Marina.2', 'pob']) {
    assert.equal(idError(ok), null, ok)
  }
  for (const bad of [
    '', 'two words', 'tab\there', 'a/b', 'a\\b', 'nul\u0000', ':marina',
    'marina:', 'bad ns:marina', 'b@d:marina', 'ns.x:marina'
  ]) {
    assert.notEqual(idError(bad), null, JSON.stringify(bad))
  }
})

test('ids are case-sensitive and never normalised', () => {
  assert.deepEqual(splitKey('waypoints:custom:Marina'), { resourceType: 'waypoints', id: 'custom:Marina' })
})
