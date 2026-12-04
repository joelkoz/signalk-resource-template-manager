'use strict'
const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const crypto = require('node:crypto')
const { TemplateStore, fileNameFor } = require('../plugin/store.js')

function tmpDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'rtm-store-'))
}
const tpl = (id, extra = {}) => ({
  resourceType: 'waypoints', id, name: id, schema: { type: 'object' }, ...extra
})

test('file names are the hex SHA-256 of the key', () => {
  const key = 'waypoints:custom:marina'
  const hex = crypto.createHash('sha256').update(key, 'utf8').digest('hex')
  assert.equal(fileNameFor(key), `${hex}.json`)
  assert.match(fileNameFor(key), /^[0-9a-f]{64}\.json$/)
})

test('keys differing only in case map to different files', () => {
  assert.notEqual(fileNameFor('waypoints:custom:Marina'), fileNameFor('waypoints:custom:marina'))
})

test('put, get, list, delete', () => {
  const dir = tmpDir()
  const s = new TemplateStore(dir)
  s.put('waypoints:custom:a', tpl('custom:a'))
  s.put('waypoints:custom:A', tpl('custom:A'))
  assert.equal(s.list().length, 2)
  assert.equal(s.get('waypoints:custom:a').template.id, 'custom:a')
  assert.equal(fs.readdirSync(path.join(dir, 'templates')).length, 2)
  assert.equal(s.delete('waypoints:custom:a'), true)
  assert.equal(s.delete('waypoints:custom:a'), false)
  assert.equal(s.get('waypoints:custom:a'), undefined)
  assert.equal(fs.readdirSync(path.join(dir, 'templates')).length, 1)
})

test('stored file holds key, timestamp and template', () => {
  const dir = tmpDir()
  const s = new TemplateStore(dir)
  s.put('waypoints:custom:a', tpl('custom:a'))
  const file = path.join(dir, 'templates', fileNameFor('waypoints:custom:a'))
  const content = JSON.parse(fs.readFileSync(file, 'utf8'))
  assert.equal(content.key, 'waypoints:custom:a')
  assert.ok(!Number.isNaN(Date.parse(content.timestamp)))
  assert.deepEqual(content.template, tpl('custom:a'))
})

test('timestamp changes on replace', () => {
  const s = new TemplateStore(tmpDir())
  const first = s.put('waypoints:custom:a', tpl('custom:a')).timestamp
  const second = s.put('waypoints:custom:a', tpl('custom:a', { description: 'x' })).timestamp
  assert.ok(Date.parse(second) > Date.parse(first))
})

test('an unparseable stored timestamp does not block later writes', () => {
  const dir = tmpDir()
  const key = 'waypoints:custom:a'
  const tdir = path.join(dir, 'templates')
  new TemplateStore(dir).put(key, tpl('custom:a'))
  const file = path.join(tdir, fileNameFor(key))
  const stored = JSON.parse(fs.readFileSync(file, 'utf8'))
  fs.writeFileSync(file, JSON.stringify({ ...stored, timestamp: 'not a date' }))
  const s = new TemplateStore(dir)
  const written = s.put(key, tpl('custom:a', { description: 'x' }))
  assert.ok(Number.isFinite(Date.parse(written.timestamp)))
})

test('reload from disk reproduces the same listing', () => {
  const dir = tmpDir()
  const s = new TemplateStore(dir)
  s.put('waypoints:custom:a', tpl('custom:a', { display: { x: 1 } }))
  s.put('notes:custom:b', { ...tpl('custom:b'), resourceType: 'notes' })
  const again = new TemplateStore(dir)
  assert.deepEqual(again.list(), s.list())
})

test('a stored built-in override with required is served without it, and the file is kept', () => {
  const dir = tmpDir()
  const key = 'waypoints:waypoint'
  const template = tpl('waypoint', { schema: { type: 'object', properties: { a: { type: 'string' } }, required: ['a'] } })
  // written as an older version of the plugin would have stored it
  new TemplateStore(dir).put(key, template)
  const errors = []
  const s = new TemplateStore(dir, (m) => errors.push(m))
  assert.equal(s.size, 1)
  assert.equal('required' in s.get(key).template.schema, false)
  assert.deepEqual(s.get(key).template.schema.properties, { a: { type: 'string' } })
  assert.equal(errors.length, 1)
  assert.match(errors[0], /waypoints:waypoint: ignoring required \(a\).*next save/)
  const onDisk = JSON.parse(fs.readFileSync(path.join(dir, 'templates', fileNameFor(key)), 'utf8'))
  assert.deepEqual(onDisk.template.schema.required, ['a'])
  // a namespaced template keeps its required and is not warned about
  const other = tpl('custom:w', { schema: { type: 'object', properties: { a: { type: 'string' } }, required: ['a'] } })
  s.put('waypoints:custom:w', other)
  const errors2 = []
  const again = new TemplateStore(dir, (m) => errors2.push(m))
  assert.deepEqual(again.get('waypoints:custom:w').template.schema.required, ['a'])
  assert.equal(errors2.some((m) => m.includes('custom:w')), false)
})

test('a stored template that breaks a rule is served as it is, with a log line', () => {
  const dir = tmpDir()
  const key = 'waypoints:custom:pump'
  // stored before the property-name rule existed (#3407 §1.8)
  const template = tpl('custom:pump', { schema: { type: 'object', properties: { 'pump.out': { type: 'boolean' }, ok: { type: 'string' } } } })
  new TemplateStore(dir).put(key, template)
  const before = fs.readFileSync(path.join(dir, 'templates', fileNameFor(key)), 'utf8')
  const errors = []
  const s = new TemplateStore(dir, (m) => errors.push(m))
  assert.deepEqual(s.get(key).template, template)
  assert.equal(s.list().length, 1)
  assert.equal(errors.length, 1)
  assert.match(errors[0], /^waypoints:custom:pump: Field name "pump\.out" is not allowed: .*still served, but cannot be saved until fixed$/)
  assert.equal(fs.readFileSync(path.join(dir, 'templates', fileNameFor(key)), 'utf8'), before)
  // a valid template logs nothing
  s.put('waypoints:custom:ok', tpl('custom:ok'))
  const errors2 = []
  new TemplateStore(dir, (m) => errors2.push(m))
  assert.equal(errors2.some((m) => m.includes('custom:ok')), false)
})

test('corrupt and mismatched files are skipped and left on disk', () => {
  const dir = tmpDir()
  const s = new TemplateStore(dir)
  s.put('waypoints:custom:a', tpl('custom:a'))
  const tdir = path.join(dir, 'templates')
  fs.writeFileSync(path.join(tdir, 'corrupt.json'), '{not json')
  fs.writeFileSync(
    path.join(tdir, fileNameFor('waypoints:custom:x')),
    JSON.stringify({ key: 'waypoints:custom:y', timestamp: new Date().toISOString(), template: tpl('custom:y') })
  )
  fs.writeFileSync(path.join(tdir, `${'0'.repeat(64)}.json`), JSON.stringify({ nope: true }))
  const errors = []
  const again = new TemplateStore(dir, (m) => errors.push(m))
  assert.equal(again.list().length, 1)
  assert.equal(errors.length, 3)
  assert.equal(fs.readdirSync(tdir).length, 4)
})

test('a failed write leaves no partial file and the old template intact', () => {
  const dir = tmpDir()
  const s = new TemplateStore(dir)
  const before = s.put('waypoints:custom:a', tpl('custom:a'))
  const failing = new TemplateStore(dir, undefined, {
    writeFileSync: (file, data) => {
      fs.writeFileSync(file, String(data).slice(0, 5))
      throw new Error('disk full')
    }
  })
  assert.throws(() => failing.put('waypoints:custom:a', tpl('custom:a', { description: 'new' })), /disk full/)
  const tdir = path.join(dir, 'templates')
  assert.deepEqual(fs.readdirSync(tdir), [fileNameFor('waypoints:custom:a')])
  assert.deepEqual(failing.get('waypoints:custom:a'), before)
  assert.deepEqual(new TemplateStore(dir).get('waypoints:custom:a'), before)
})

test('a stored template is a copy, not the caller object', () => {
  const s = new TemplateStore(tmpDir())
  const t = tpl('custom:a')
  s.put('waypoints:custom:a', t)
  t.name = 'changed'
  assert.equal(s.get('waypoints:custom:a').template.name, 'custom:a')
})
