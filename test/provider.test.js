'use strict'
const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const createPlugin = require('../plugin/index.js')

function fakeApp() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rtm-plugin-'))
  const app = {
    dir,
    status: [],
    providers: [],
    debugs: [],
    errors: [],
    getDataDirPath: () => dir,
    // Like the server's registry: registering a type again replaces it.
    registerResourceProvider: (p) => {
      app.providers = app.providers.filter((q) => q.type !== p.type)
      app.providers.push(p)
    },
    // What the server does after every plugin stop.
    unRegister: () => {
      app.providers = []
    },
    setPluginStatus: (s) => app.status.push(s),
    setPluginError: () => {},
    debug: (m) => app.debugs.push(m),
    error: (m) => app.errors.push(m)
  }
  return app
}

/** Stops the plugin the way the server does: stop(), then unregister. */
function stopLikeServer(app, plugin) {
  plugin.stop()
  app.unRegister()
}

function started() {
  const app = fakeApp()
  const plugin = createPlugin(app)
  plugin.start({}, () => {})
  return { app, plugin, m: app.providers[0].methods }
}

const marina = () => ({
  resourceType: 'waypoints',
  id: 'custom:marina',
  name: 'Marina',
  schema: {
    type: 'object',
    properties: {
      minDepth: { type: 'number', 'x-sk-category': 'depth', minimum: 0, 'x-future': { a: 1 } },
      nested: { type: 'object', properties: { b: { type: 'array', items: { type: 'string' } } } }
    }
  },
  summary: ['minDepth'],
  icon: 'marina',
  display: { card: ['minDepth'] },
  // A defined view with a format and an unknown member, and an unknown view name.
  views: {
    detail: { text: '{{#minDepth}}Depth {{minDepth}}{{/minDepth}}', format: 'text/markdown', 'x-note': 1 },
    map: { text: '{{minDepth|raw}}' }
  }
})
const KEY = 'waypoints:custom:marina'

async function rejectsENOENT(p) {
  await assert.rejects(p, (e) => e.code === 'ENOENT')
}

test('registers one templates provider and reports the count', () => {
  const { app } = started()
  assert.equal(app.providers.length, 1)
  assert.equal(app.providers[0].type, 'templates')
  assert.equal(app.status.at(-1), '0 templates')
})

test('create, get, replace, delete round trip', async () => {
  const { app, m } = started()
  await m.setResource(KEY, marina())
  assert.equal(app.status.at(-1), '1 template')
  const got = await m.getResource(KEY)
  assert.equal(got.$source, 'signalk-resource-template-manager')
  assert.ok(!Number.isNaN(Date.parse(got.timestamp)))
  const { $source, timestamp, ...stored } = got
  assert.deepEqual(stored, marina())

  await m.setResource(KEY, { ...marina(), name: 'Marina 2' })
  const replaced = await m.getResource(KEY)
  assert.equal(replaced.name, 'Marina 2')
  assert.ok(Date.parse(replaced.timestamp) > Date.parse(timestamp))

  await m.deleteResource(KEY)
  await rejectsENOENT(m.getResource(KEY))
  assert.equal(app.status.at(-1), '0 templates')
})

test('$source and timestamp in a request body are ignored', async () => {
  const { m } = started()
  await m.setResource(KEY, { ...marina(), $source: 'evil', timestamp: '2000-01-01T00:00:00Z' })
  const got = await m.getResource(KEY)
  assert.equal(got.$source, 'signalk-resource-template-manager')
  assert.notEqual(got.timestamp, '2000-01-01T00:00:00Z')
})

test('listResources filters by resourceType and ignores other query keys', async () => {
  const { m } = started()
  await m.setResource(KEY, marina())
  await m.setResource('notes:custom:n', { resourceType: 'notes', id: 'custom:n', name: 'N', schema: { type: 'object' } })
  assert.deepEqual(Object.keys(await m.listResources({})).sort(), ['notes:custom:n', KEY])
  assert.deepEqual(Object.keys(await m.listResources({ resourceType: 'waypoints' })), [KEY])
  assert.deepEqual(
    Object.keys(await m.listResources({ resourceType: 'waypoints', position: [1, 2], distance: 100, limit: 1 })),
    [KEY]
  )
  assert.deepEqual(await m.listResources({ resourceType: 'routes' }), {})
  // the server JSON-parses query values: ?resourceType=2024 arrives as a number
  await m.setResource('2024:custom:y', { resourceType: '2024', id: 'custom:y', name: 'Y', schema: { type: 'object' } })
  assert.deepEqual(Object.keys(await m.listResources({ resourceType: 2024 })), ['2024:custom:y'])
  assert.deepEqual(await m.listResources({ resourceType: true }), {})
  assert.deepEqual(await m.listResources({ resourceType: null }), {})
  const listed = (await m.listResources({}))[KEY]
  assert.equal(listed.$source, 'signalk-resource-template-manager')
})

test('getResource with a property path', async () => {
  const { m } = started()
  await m.setResource(KEY, marina())
  assert.equal(await m.getResource(KEY, 'name'), 'Marina')
  assert.equal(await m.getResource(KEY, 'schema.properties.minDepth.minimum'), 0)
  assert.deepEqual(await m.getResource(KEY, 'summary'), ['minDepth'])
  await rejectsENOENT(m.getResource(KEY, 'schema.nope'))
  await rejectsENOENT(m.getResource(KEY, 'name.length.x'))
})

test('unknown keys reject with ENOENT', async () => {
  const { m } = started()
  await rejectsENOENT(m.getResource('waypoints:custom:none'))
  await rejectsENOENT(m.deleteResource('waypoints:custom:none'))
})

test('a validation error rejects and leaves storage unchanged', async () => {
  const { m } = started()
  await m.setResource(KEY, marina())
  const before = await m.getResource(KEY)
  const bad = { ...marina(), schema: { type: 'object', additionalProperties: false } }
  await assert.rejects(m.setResource(KEY, bad), /additionalProperties/)
  await assert.rejects(m.setResource('waypoints:custom:other', marina()), /does not match/)
  await assert.rejects(m.setResource(KEY, 'nope'), /JSON object/)
  const override = { ...marina(), id: 'waypoint', schema: { ...marina().schema, required: ['minDepth'] } }
  await assert.rejects(m.setResource('waypoints:waypoint', override), /built-in waypoint type/)
  const dotted = { ...marina(), schema: { ...marina().schema, properties: { 'pump.out': { type: 'boolean' } } } }
  await assert.rejects(m.setResource(KEY, dotted), /"pump\.out" is not allowed/)
  const badView = { ...marina(), views: { detail: { text: '{{#minDepth}}never closed' } } }
  await assert.rejects(m.setResource(KEY, badView), /^Error: Detail view: Unclosed section/)
  assert.deepEqual(await m.getResource(KEY), before)
  await rejectsENOENT(m.getResource('waypoints:custom:other'))
})

test('warnings are logged and the write proceeds', async () => {
  const { app, m } = started()
  await m.setResource(KEY, { ...marina(), summary: ['nope'] })
  assert.equal((await m.getResource(KEY)).summary[0], 'nope')
  assert.ok(app.debugs.some((d) => String(d).includes('nope')))
  // A view naming an undeclared field is a warning (#3407 §1.9), not a rejection.
  await m.setResource(KEY, { ...marina(), views: { summary: { text: '{{undeclaredThing}}' } } })
  assert.equal((await m.getResource(KEY)).views.summary.text, '{{undeclaredThing}}')
  assert.ok(app.debugs.some((d) => String(d).includes('undeclaredThing')))
})

test('unknown members and keywords survive write and read verbatim', async () => {
  const { app, plugin, m } = started()
  await m.setResource(KEY, marina())
  stopLikeServer(app, plugin)
  plugin.start({}, () => {})
  const { $source, timestamp, ...stored } = await app.providers[0].methods.getResource(KEY)
  assert.deepEqual(stored, marina())
})

test('methods reject while stopped; a restart registers the provider again', async () => {
  const { app, plugin, m } = started()
  await m.setResource(KEY, marina())
  plugin.stop()
  await assert.rejects(m.listResources({}), /not running/)
  await assert.rejects(m.setResource(KEY, marina()), /not running/)
  app.unRegister()
  assert.equal(app.providers.length, 0)
  plugin.start({}, () => {})
  assert.equal(app.providers.length, 1)
  assert.equal(app.providers[0].type, 'templates')
  const again = app.providers[0].methods
  assert.equal(Object.keys(await again.listResources({})).length, 1)
  // a second restart cycle works the same way
  stopLikeServer(app, plugin)
  plugin.start({}, () => {})
  assert.equal(app.providers.length, 1)
  assert.equal(Object.keys(await app.providers[0].methods.listResources({})).length, 1)
})

test('returned templates are copies', async () => {
  const { m } = started()
  await m.setResource(KEY, marina())
  const got = await m.getResource(KEY)
  got.name = 'mutated'
  assert.equal((await m.getResource(KEY)).name, 'Marina')
})
