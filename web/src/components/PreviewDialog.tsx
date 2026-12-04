// The Preview popup: the Details form as a client renders it, a waypoint
// card, and the Detail view (REQUIREMENTS §7.4).

import Form from '@rjsf/core'
import { RJSFSchema, UiSchema, WidgetProps } from '@rjsf/utils'
import validator from '@rjsf/validator-ajv8'
import { Component, ReactNode, useMemo } from 'react'
import { getView, renderSummary, renderView, usesDescription } from 'signalk-template-views'
import { Template } from '../../../src/shared/types'
import { categoryStatus, CATEGORY_KEYWORD } from '../../../src/shared/units'
import { ServerData, useServerData } from '../context'
import { convertsUnits, makeConverter } from '../lib/unitDisplay'
import { includesDescription } from '../lib/templates'
import { markdownLine } from '../lib/markdown'
import { previewFormatters, previewWaypoint, renderFailureText, rendersBlank, withSampleValues } from '../lib/views'
import { IconImage } from './IconImage'
import { Modal } from './Modal'
import { NumberInput } from './NumberInput'
import { ViewMarkdown } from './ViewMarkdown'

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

export type PreviewData = Record<string, unknown>

/** What Fill in sample values puts in an empty Description box. */
const SAMPLE_DESCRIPTION = 'A sample description.'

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
  // Views render from the unsaved text and the scratch entries above, with
  // the user's units (#3407 §1.7).
  const rendered = useMemo(() => {
    const resource = previewWaypoint(template, data, waypointName, waypointDescription)
    const options = {
      formatters: previewFormatters({
        categories: server.categories,
        activeUnits: server.activeUnits,
        definitions: server.unitDefinitions,
        customDefinitions: server.customUnitDefinitions
      })
    }
    const summary = renderSummary(template, resource, options)
    const detail = getView(template, 'detail') ? renderView(template, resource, 'detail', options) : null
    return {
      summary: markdownLine(summary.markdown),
      summaryFromView: summary.source === 'view',
      detail,
      detailBlank: detail?.ok === true && rendersBlank(detail.markdown, markdownLine),
      placesDescription: usesDescription(getView(template, 'detail'))
    }
  }, [template, data, waypointName, waypointDescription, server])
  const summary = rendered.summary

  return (
    <div className="preview">
      <fieldset className="preview-group">
        <legend>Input form</legend>
        <div className="preview-fill">
          <button
            type="button"
            onClick={() => {
              onDataChange(withSampleValues(template, data))
              if (includesDescription(template) && !waypointDescription.trim()) {
                onWaypointDescriptionChange(SAMPLE_DESCRIPTION)
              }
            }}
          >
            Fill in sample values
          </button>
          <span className="hint">Puts a sample value in every empty field, so the views below have something to show.</span>
        </div>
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
            {summary && (
              <div className="summary" title={rendered.summaryFromView ? 'From the Summary view' : 'From the Summary fields'}>
                {summary}
              </div>
            )}
          </div>
        </div>
      </fieldset>
      {rendered.detail && (
        <fieldset className="preview-group">
          <legend>Detail view</legend>
          {rendered.detail.ok ? (
            <>
              {!rendered.placesDescription && waypointDescription.trim() && (
                <p className="hint">The chartplotter shows the waypoint’s description too: this view does not print it.</p>
              )}
              {rendered.detailBlank ? (
                <p className="hint" role="status">
                  The Detail view shows nothing for these values. Enter values in the form above, or use Fill in sample
                  values.
                </p>
              ) : (
                <ViewMarkdown markdown={rendered.detail.markdown} />
              )}
            </>
          ) : (
            <p className="error">
              The Detail view does not render ({renderFailureText(rendered.detail.reason, rendered.detail.error)}), so a
              chartplotter shows its own list of fields instead.
            </p>
          )}
        </fieldset>
      )}
    </div>
  )
}
