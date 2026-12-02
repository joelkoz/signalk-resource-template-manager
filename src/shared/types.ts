// The template resource (SignalK/signalk-server#3407 §1.5, #3077 §1.3).
// Index signatures keep members and keywords this plugin does not recognise:
// they must round-trip verbatim.

export interface PropertySchema {
  type?: string
  title?: string
  description?: string
  enum?: unknown[]
  minimum?: number
  maximum?: number
  maxLength?: number
  readOnly?: boolean
  'x-sk-category'?: string
  [keyword: string]: unknown
}

export interface TemplateSchema {
  type: 'object'
  properties?: Record<string, PropertySchema>
  required?: string[]
  additionalProperties?: boolean
  [keyword: string]: unknown
}

export interface Template {
  resourceType: string
  id: string
  name: string
  description?: string
  schema: TemplateSchema
  summary?: string[]
  icon?: string
  icons?: string[]
  /** Whether data entry offers the resource's root `description`; absent means false. */
  includeDescription?: boolean
  [member: string]: unknown
}

export interface ValidationResult {
  errors: string[]
  warnings: string[]
}

export const PLUGIN_ID = 'signalk-resource-template-manager'
export const RESOURCE_TYPE = 'templates'
