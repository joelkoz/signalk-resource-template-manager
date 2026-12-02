// The `templates` resource provider (REQUIREMENTS §6). The methods are
// registered with the server once and resolve the live store lazily, so they
// keep working across plugin stop/start.

import { ResourceProviderMethods } from '@signalk/server-api'
import { StoredTemplate, TemplateStore } from './store'
import { PLUGIN_ID, Template } from './shared/types'
import { validateTemplate } from './shared/validate'

export interface ProviderHooks {
  getStore: () => TemplateStore
  debug: (message: string) => void
  onChange: () => void
}

/** The server's not-found convention for resource providers. */
function notFound(message: string): Error {
  return Object.assign(new Error(message), { code: 'ENOENT' })
}

function toResource(entry: StoredTemplate): Record<string, unknown> {
  return { ...entry.template, $source: PLUGIN_ID, timestamp: entry.timestamp }
}

function atPath(value: unknown, property: string): unknown {
  let current = value
  for (const part of property.split('.')) {
    if (typeof current !== 'object' || current === null || !Object.hasOwn(current, part)) {
      return undefined
    }
    current = (current as Record<string, unknown>)[part]
  }
  return current
}

export function createProviderMethods(hooks: ProviderHooks): ResourceProviderMethods {
  return {
    listResources: async (query) => {
      const store = hooks.getStore()
      // The server JSON-parses query values, so ?resourceType=2024 arrives
      // as a number and ?resourceType=null as null; compare as text.
      const raw = query?.resourceType
      const resourceType = raw === undefined ? undefined : String(raw)
      const result: Record<string, unknown> = {}
      for (const entry of store.list()) {
        if (resourceType !== undefined && entry.template.resourceType !== resourceType) {
          continue
        }
        result[entry.key] = toResource(entry)
      }
      return result
    },

    getResource: async (key, property) => {
      const entry = hooks.getStore().get(key)
      if (!entry) throw notFound(`Template ${key} not found`)
      const resource = toResource(entry)
      if (!property) return resource
      const value = atPath(resource, property)
      if (value === undefined) throw notFound(`Template ${key} has no ${property}`)
      return value as object
    },

    setResource: async (key, value) => {
      const store = hooks.getStore()
      let body: unknown = value
      if (typeof value === 'object' && value !== null && !Array.isArray(value)) {
        const { $source: _source, timestamp: _timestamp, ...rest } = value
        body = rest
      }
      const { errors, warnings } = validateTemplate(key, body)
      if (errors.length > 0) throw new Error(errors[0])
      for (const w of warnings) hooks.debug(`${key}: ${w}`)
      store.put(key, body as Template)
      hooks.onChange()
    },

    deleteResource: async (key) => {
      if (!hooks.getStore().delete(key)) throw notFound(`Template ${key} not found`)
      hooks.onChange()
    }
  }
}
