// Signal K plugin entry: the reference provider of resource templates
// (custom resource type `templates`, SignalK/signalk-server#3407). The web
// app in public/ is served by the server at /signalk-resource-template-manager/
// and writes templates through the standard Resources API only.

import path from 'node:path'
import { Plugin, ResourceProviderRegistry, ServerAPI } from '@signalk/server-api'
import { createProviderMethods } from './provider'
import { TemplateStore } from './store'
import { PLUGIN_ID, RESOURCE_TYPE } from './shared/types'

type App = ServerAPI & Partial<ResourceProviderRegistry> & {
  config?: { configPath: string }
}

module.exports = (app: App): Plugin => {
  let store: TemplateStore | null = null

  const dataDir = (): string =>
    typeof app.getDataDirPath === 'function'
      ? app.getDataDirPath()
      : path.join(app.config?.configPath ?? '.', 'plugin-config-data', PLUGIN_ID)

  const getStore = (): TemplateStore => {
    if (!store) throw new Error('Resource Template Manager is not running')
    return store
  }

  const reportStatus = () => {
    const n = store?.size ?? 0
    app.setPluginStatus(`${n} template${n === 1 ? '' : 's'}`)
  }

  // Called on every start: the server unregisters a plugin's providers
  // whenever it stops, and registering again replaces the old entry.
  const registerProvider = () => {
    if (typeof app.registerResourceProvider !== 'function') {
      app.error('server has no resource provider registry; templates are not served')
      return
    }
    try {
      app.registerResourceProvider({
        type: RESOURCE_TYPE,
        methods: createProviderMethods({
          getStore,
          debug: (m) => app.debug(m),
          onChange: reportStatus
        })
      })
    } catch (e) {
      app.error(`resource provider registration failed: ${(e as Error).message}`)
    }
  }

  return {
    id: PLUGIN_ID,
    name: 'Resource Template Manager',
    description:
      'Stores Signal K resource templates (the `templates` resource type) and provides a web app to create and edit waypoint templates.',
    schema: () => ({ type: 'object', properties: {} }),

    start() {
      store = new TemplateStore(dataDir(), (m) => app.error(m))
      registerProvider()
      reportStatus()
    },

    stop() {
      store = null
    }
  }
}
