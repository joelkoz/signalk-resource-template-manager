'use strict'
const { test } = require('node:test')
const assert = require('node:assert/strict')

const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const createPlugin = require('../plugin/index.js')

function fakeApp() {
  const status = []
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rtm-smoke-'))
  return {
    status,
    getDataDirPath: () => dir,
    setPluginStatus: (s) => status.push(s),
    setPluginError: () => {},
    debug: () => {},
    error: () => {}
  }
}

test('plugin loads with its id and a configuration schema', () => {
  const plugin = createPlugin(fakeApp())
  assert.equal(plugin.id, 'signalk-resource-template-manager')
  const schema = typeof plugin.schema === 'function' ? plugin.schema() : plugin.schema
  assert.equal(schema.type, 'object')
})

test('plugin starts and stops without configuration', () => {
  const app = fakeApp()
  const plugin = createPlugin(app)
  plugin.start({}, () => {})
  plugin.stop()
  assert.ok(app.status.length > 0)
})
