import { Template } from '../../../src/shared/types'

export function blankTemplate(name: string, id: string): Template {
  return {
    resourceType: 'waypoints',
    id,
    name,
    schema: { type: 'object', properties: {} }
  }
}

/** A copy of `source` under a new name and id (REQUIREMENTS §7.3). */
export function copyTemplate(source: Template, name: string, id: string): Template {
  const { id: _id, name: _name, $source: _s, timestamp: _t, ...rest } = structuredClone(source)
  return { ...rest, resourceType: source.resourceType, id, name, schema: rest.schema }
}
