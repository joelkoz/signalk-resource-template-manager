// The Preview popup: the Details form as a client renders it, and a
// waypoint card (REQUIREMENTS §7.4).

import Form from '@rjsf/core'
import { RJSFSchema, UiSchema, WidgetProps } from '@rjsf/utils'
import validator from '@rjsf/validator-ajv8'
import { Component, ReactNode } from 'react'
import { Template } from '../../../src/shared/types'
import { categoryStatus, CATEGORY_KEYWORD } from '../../../src/shared/units'
import { ServerData, useServerData } from '../context'
import { formatDateTime } from '../lib/dateTime'
import { DATE_TIME_FORMAT } from '../lib/fields'
import { convertsUnits, formatForDisplay, makeConverter } from '../lib/unitDisplay'
import { includesDescription } from '../lib/templates'
import { IconImage } from './IconImage'
import { Modal } from './Modal'
import { NumberInput } from './NumberInput'

interface FormContext {
  server: ServerData
}

/** Shows a number in the user's unit for its category; form data stays in the base unit. */
function UnitWidget(props: WidgetProps) {
  const ctx = props.registry.formContext as FormContext
  const converter = makeConverter(
    categoryStatus(props.schema[CATEGORY_KEYWORD], ctx.server.categories),
    ctx.server.activeUnits
  )
  return (
    <NumberInput
      id={props.id}
      label=""
      value={typeof props.value === 'number' ? props.value : undefined}
      converter={converter}
      onChange={(v) => props.onChange(v)}
    />
  )
}

class PreviewBoundary extends Component<{ children: ReactNode }, { error?: string }> {
  state: { error?: string } = {}
  static getDerivedStateFromError(e: Error) {
    return { error: e.message }
  }
  render() {
    return this.state.error ? (
      <p className="error">The preview cannot render this schema: {this.state.error}</p>
    ) : (
      this.props.children
    )
  }
}

function uiSchemaFor(template: Template, server: ServerData): UiSchema {
  const ui: UiSchema = { 'ui:submitButtonOptions': { norender: true } }
  for (const [key, prop] of Object.entries(template.schema.properties ?? {})) {
    if (convertsUnits(prop, server.categories)) {
      ui[key] = { 'ui:widget': UnitWidget }
    }
  }
  return ui
}

function summaryText(template: Template, data: Record<string, unknown>, server: ServerData): string {
  const props = template.schema.properties ?? {}
  return (template.summary ?? [])
    .map((key) => {
      const v = data[key]
      if (v === undefined || v === null || v === '') return null
      const label = typeof props[key]?.title === 'string' && props[key].title ? props[key].title : key
      if (typeof v === 'boolean') return `${label}: ${v ? 'Yes' : 'No'}`
      if (typeof v === 'number') {
        if (!convertsUnits(props[key], server.categories)) return `${label}: ${formatForDisplay(v)}`
        const c = makeConverter(categoryStatus(props[key]?.[CATEGORY_KEYWORD], server.categories), server.activeUnits)
        return `${label}: ${formatForDisplay(c.toDisplay(v))}${c.symbol ? ` ${c.symbol}` : ''}`
      }
      if (typeof v === 'string' && props[key]?.format === DATE_TIME_FORMAT) return `${label}: ${formatDateTime(v)}`
      return `${label}: ${typeof v === 'string' ? v : JSON.stringify(v)}`
    })
    .filter(Boolean)
    .join(' · ')
}

export type PreviewData = Record<string, unknown>

interface PreviewProps {
  /** The template to preview, or why it cannot be previewed. */
  template: Template | string
  /** Scratch form values: kept while the editor is open, never saved. */
  data: PreviewData
  onDataChange: (data: PreviewData) => void
  /** The sample waypoint's own name: scratch, like `data`. */
  waypointName: string
  onWaypointNameChange: (name: string) => void
  /** The sample waypoint's own description: scratch, like `data`. */
  waypointDescription: string
  onWaypointDescriptionChange: (description: string) => void
  onClose: () => void
}

export function PreviewDialog({ template, onClose, ...rest }: PreviewProps) {
  return (
    <Modal
      title="Preview"
      wide
      onClose={onClose}
      actions={<button type="button" className="primary" onClick={onClose}>Close</button>}
    >
      <p className="hint">How a chartplotter shows the Details of a waypoint of this kind. Nothing here is saved.</p>
      {typeof template === 'string' ? (
        <p className="error">{template}</p>
      ) : (
        <PreviewContent template={template} {...rest} />
      )}
    </Modal>
  )
}

function PreviewContent({
  template,
  data,
  onDataChange,
  waypointName,
  onWaypointNameChange,
  waypointDescription,
  onWaypointDescriptionChange
}: Omit<PreviewProps, 'onClose' | 'template'> & { template: Template }) {
  const server = useServerData()
  const schemaKey = JSON.stringify(template.schema)
  const summary = summaryText(template, data, server)

  return (
    <div className="preview">
      <fieldset className="preview-group">
        <legend>Input form</legend>
        {/* Every waypoint has its own name and description; they are not template properties. */}
        <div className="form-group">
          <label className="control-label" htmlFor="preview-waypoint-name">Name</label>
          <input
            id="preview-waypoint-name"
            value={waypointName}
            placeholder="Waypoint name"
            onChange={(e) => onWaypointNameChange(e.target.value)}
          />
        </div>
        {includesDescription(template) && (
          <div className="form-group">
            <label className="control-label" htmlFor="preview-waypoint-description">Description</label>
            <textarea
              id="preview-waypoint-description"
              rows={2}
              value={waypointDescription}
              placeholder="Waypoint description"
              onChange={(e) => onWaypointDescriptionChange(e.target.value)}
            />
          </div>
        )}
        <PreviewBoundary key={schemaKey}>
          <Form
            schema={template.schema as RJSFSchema}
            uiSchema={uiSchemaFor(template, server)}
            formData={data}
            validator={validator}
            formContext={{ server } satisfies FormContext}
            liveValidate="onChange"
            showErrorList={false}
            onChange={(e) => onDataChange((e.formData ?? {}) as PreviewData)}
          />
        </PreviewBoundary>
      </fieldset>
      <fieldset className="preview-group">
        <legend>Chartplotter listing</legend>
        <div className="card waypoint-card" aria-label="Waypoint card preview">
          <IconImage iconRef={template.icon ?? ''} size={36} />
          <div>
            <strong>{waypointName.trim() || 'Sample waypoint'}</strong>
            <div className="muted">{template.name || 'Untitled template'}</div>
            {summary && <div className="summary">{summary}</div>}
          </div>
        </div>
      </fieldset>
    </div>
  )
}
