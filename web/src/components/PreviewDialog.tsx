// The Preview popup (REQUIREMENTS §7.4): an Input tab with the Details form as
// a client renders it, and an Output tab with the waypoint card and the
// Detail view.

import Form from '@rjsf/core'
import { RJSFSchema, UiSchema, WidgetProps } from '@rjsf/utils'
import validator from '@rjsf/validator-ajv8'
import { Component, KeyboardEvent, ReactNode, useMemo, useRef, useState } from 'react'
import { getView, renderSummary, renderView, usesDescription } from 'signalk-template-views'
import { Template } from '../../../src/shared/types'
import { categoryStatus, CATEGORY_KEYWORD } from '../../../src/shared/units'
import { ServerData, useServerData } from '../context'
import { convertsUnits, makeConverter } from '../lib/unitDisplay'
import { includesDescription } from '../lib/templates'
import { markdownLine } from '../lib/markdown'
import {
  PREVIEW_TAB_LABELS,
  PREVIEW_TABS,
  PreviewTab,
  previewPanelId,
  previewTabId,
  tabForKey
} from '../lib/previewTabs'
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

/**
 * Catches a schema the form library cannot render. It reports the error
 * instead of showing it, so the popup can show it above the tabs, where it
 * is seen whichever tab is open.
 */
class PreviewBoundary extends Component<{ children: ReactNode; onError: (message: string) => void }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  componentDidCatch(e: Error) {
    this.props.onError(e.message)
  }
  render() {
    return this.state.failed ? null : this.props.children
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
  /** The tab shown: scratch, like `data`, so it is kept while the editor is open. */
  tab: PreviewTab
  onTabChange: (tab: PreviewTab) => void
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
      {typeof template === 'string' ? (
        <>
          <PreviewHint />
          <p className="error">{template}</p>
        </>
      ) : (
        <PreviewContent template={template} {...rest} />
      )}
    </Modal>
  )
}

function PreviewHint() {
  return <p className="hint">How a chartplotter shows the Details of a waypoint of this kind. Nothing here is saved.</p>
}

/** The Input / Output tab bar: WAI-ARIA tabs, roving focus, automatic activation. */
function PreviewTabBar({ tab, onTabChange }: { tab: PreviewTab; onTabChange: (tab: PreviewTab) => void }) {
  const buttons = useRef<Partial<Record<PreviewTab, HTMLButtonElement | null>>>({})
  const select = (next: PreviewTab) => {
    if (next !== tab) onTabChange(next)
  }
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    // Alt, Ctrl and Cmd with an arrow belong to the browser and the OS.
    if (e.altKey || e.ctrlKey || e.metaKey) return
    const next = tabForKey(PREVIEW_TABS, tab, e.key)
    if (!next) return
    e.preventDefault()
    select(next)
    buttons.current[next]?.focus()
  }
  return (
    <div className="tabs preview-tabs" role="tablist" aria-label="Preview" onKeyDown={onKeyDown}>
      {PREVIEW_TABS.map((t) => (
        <button
          key={t}
          ref={(el) => {
            buttons.current[t] = el
          }}
          type="button"
          role="tab"
          id={previewTabId(t)}
          aria-controls={previewPanelId(t)}
          aria-selected={t === tab}
          tabIndex={t === tab ? 0 : -1}
          onClick={() => select(t)}
        >
          {PREVIEW_TAB_LABELS[t]}
        </button>
      ))}
    </div>
  )
}

/**
 * A tab's panel. Both stay mounted, so switching never loses form state. Not
 * a Tab stop itself: each panel starts with a control that is.
 */
function PreviewPanel({ tab, shown, children }: { tab: PreviewTab; shown: boolean; children: ReactNode }) {
  return (
    <div
      className="preview-panel"
      role="tabpanel"
      id={previewPanelId(tab)}
      aria-labelledby={previewTabId(tab)}
      hidden={!shown}
    >
      {children}
    </div>
  )
}

function PreviewContent({
  template,
  data,
  onDataChange,
  waypointName,
  onWaypointNameChange,
  waypointDescription,
  onWaypointDescriptionChange,
  tab,
  onTabChange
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
  // Why the Details form cannot render this schema, if it cannot. The popup
  // is modal, so the schema cannot change while this is mounted.
  const [formError, setFormError] = useState<string>()
  const root = useRef<HTMLDivElement>(null)
  const showTab = (next: PreviewTab) => {
    onTabChange(next)
    // Each panel starts at its top, with the tab bar still in view.
    root.current?.scrollIntoView({ block: 'start' })
  }

  return (
    <div className="preview" ref={root}>
      <PreviewTabBar tab={tab} onTabChange={showTab} />
      <PreviewHint />
      {formError && (
        <p className="error">
          The preview cannot render this schema: {formError.replace(/\.+$/, '')}. The Input tab shows the Name and Description boxes only.
        </p>
      )}
      <PreviewPanel tab="input" shown={tab === 'input'}>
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
        <PreviewBoundary key={schemaKey} onError={setFormError}>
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
      </PreviewPanel>
      <PreviewPanel tab="output" shown={tab === 'output'}>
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
          <span className="hint">Puts a sample value in every empty field on the Input tab, so the views below have something to show.</span>
        </div>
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
                    The Detail view shows nothing for these values. Enter values on the Input tab, or use Fill in sample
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
      </PreviewPanel>
    </div>
  )
}
