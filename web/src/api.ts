// Signal K server access (REQUIREMENTS §7.1). Templates are read and written
// only through the standard Resources API; writes always name this plugin as
// the provider so a new key never lands in another `templates` provider.

import { joinKey } from '../../src/shared/key'
import { PLUGIN_ID, Template } from '../../src/shared/types'

const RESOURCES = '/signalk/v2/api/resources'
const UNITS = '/signalk/v1/unitpreferences'

export type StoredTemplate = Template & { $source?: string; timestamp?: string }

export interface SymbolResource {
  name?: string
  alias: string[]
  url?: string
  roles?: string[]
}

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number
  ) {
    super(message)
  }
  get unauthorized(): boolean {
    return this.status === 401 || this.status === 403
  }
}

export const LOGIN_MESSAGE = 'Log in to Signal K with a user that can write resources'
export const READ_LOGIN_MESSAGE = 'Log in to Signal K to see the templates'

async function request(url: string, init?: RequestInit): Promise<unknown> {
  const res = await fetch(url, { credentials: 'same-origin', ...init })
  const text = await res.text()
  let body: unknown = undefined
  try {
    body = text ? JSON.parse(text) : undefined
  } catch {
    body = text
  }
  if (!res.ok) {
    if (res.status === 401 || res.status === 403) {
      const read = (init?.method ?? 'GET') === 'GET'
      throw new ApiError(read ? READ_LOGIN_MESSAGE : LOGIN_MESSAGE, res.status)
    }
    const message =
      typeof body === 'object' && body !== null && 'message' in body
        ? String((body as { message: unknown }).message)
        : `${res.status} ${res.statusText}`
    throw new ApiError(message, res.status)
  }
  return body
}

const templatesUrl = (query: string) => `${RESOURCES}/templates?${query}`
const templateUrl = (key: string) =>
  `${RESOURCES}/templates/${encodeURIComponent(key)}?provider=${PLUGIN_ID}`

function asListing(body: unknown): Record<string, StoredTemplate> {
  return typeof body === 'object' && body !== null && !Array.isArray(body)
    ? (body as Record<string, StoredTemplate>)
    : {}
}

export async function listWaypointTemplates(): Promise<Record<string, StoredTemplate>> {
  return asListing(await request(templatesUrl('resourceType=waypoints')))
}

export async function listOwnWaypointTemplates(): Promise<Record<string, StoredTemplate>> {
  return asListing(await request(templatesUrl(`resourceType=waypoints&provider=${PLUGIN_ID}`)))
}

export async function saveTemplate(template: Template): Promise<void> {
  await request(templateUrl(joinKey(template.resourceType, template.id)), {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(template)
  })
}

export async function deleteTemplate(key: string): Promise<void> {
  await request(templateUrl(key), { method: 'DELETE' })
}

export async function listSymbols(): Promise<SymbolResource[]> {
  const body = await request(`${RESOURCES}/symbols`)
  if (typeof body !== 'object' || body === null) return []
  return Object.values(body).filter(
    (s): s is SymbolResource =>
      typeof s === 'object' && s !== null && Array.isArray((s as SymbolResource).alias)
  )
}

export const getUnitCategories = () => request(`${UNITS}/categories`)
export const getCustomUnitCategories = () => request(`${UNITS}/custom-categories`)
export const getActiveUnitPreferences = () => request(`${UNITS}/active`)
export const getUnitDefinitions = () => request(`${UNITS}/definitions`)
export const getCustomUnitDefinitions = () => request(`${UNITS}/custom-definitions`)

/** How many waypoints the server lists with `type` equal to `id` (a lower bound). */
export async function countWaypointsUsing(id: string): Promise<number> {
  const body = await request(`${RESOURCES}/waypoints`)
  if (typeof body !== 'object' || body === null) return 0
  return Object.values(body).filter(
    (w) => typeof w === 'object' && w !== null && (w as { type?: unknown }).type === id
  ).length
}
