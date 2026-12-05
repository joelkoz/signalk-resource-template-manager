// The template editor (REQUIREMENTS §7.4–§7.9): Details, Fields, Preview, and
// a JSON tab. Everything is composed into one working template that is
// validated with the shared validator before every write.

import { ReactNode, useEffect, useMemo, useState } from 'react'
import { isBuiltinOverride } from '../../../src/shared/builtins'
import { joinKey } from '../../../src/shared/key'
import { Template } from '../../../src/shared/types'
import { validateTemplate } from '../../../src/shared/validate'
import { viewProblems, VIEW_NAMES } from '../../../src/shared/views'
import { ApiError, saveTemplate } from '../api'
import { applyFields, FieldModel, FieldRow, fieldProblems, fieldsFromTemplate } from '../lib/fields'
import { applyIcons, iconErrors, IconsModel, iconsFromTemplate } from '../lib/icons'
import { isDirty, saveBlocker } from '../lib/editorState'
import { includesDescription, templateShapeError, withDescription, withIncludeDescription } from '../lib/templates'
import { stripMeta } from '../lib/importExport'
import { DEFAULT_PREVIEW_TAB, PreviewTab } from '../lib/previewTabs'
import { draftError, draftFromId, draftId, IdDraft, renamed } from '../lib/templateId'
import { applyViews, splitViewProblems, ViewsModel, viewsFromTemplate } from '../lib/views'
import { FieldsPane } from './FieldsPane'
import { IconsSection } from './IconsSection'
import { IdFields } from './IdFields'
import { ConfirmDialog, ConfirmRequest } from './Modal'
import { PreviewData, PreviewDialog } from './PreviewDialog'
import { usageMessage } from './usage'
import { ViewsSection } from './ViewsSection'

export interface EditorProps {
  template: Template
  /** False for a template that has never been saved (its namespace and id are still editable). */
  saved: boolean
  readOnly: boolean
  source?: string
  /** Keys of every listed template, for the new-id collision check. */
  existingKeys: ReadonlySet<string>
  onSaved: (t: Template) => void
  onClose: () => void
}

interface State {
  base: Template
  name: string
  description: string
  fields: FieldModel
  icons: IconsModel
  /** The Waypoint Description checkbox (`includeDescription`). */
  includeDescription: boolean
  /** The namespace and id while the template has never been saved. */
  idDraft: IdDraft
  /** The Detail and Summary view boxes. */
  views: ViewsModel
}

function stateFrom(t: Template, saved: boolean): State {
  return {
    base: t,
    name: t.name,
    description: typeof t.description === 'string' ? t.description : '',
    fields: fieldsFromTemplate(t, saved),
    icons: iconsFromTemplate(t),
    includeDescription: includesDescription(t),
    idDraft: draftFromId(t.id, t.name),
    views: viewsFromTemplate(t)
  }
}

function compose(s: State, id: string): Template {
  const t = withIncludeDescription(withDescription({ ...s.base, id, name: s.name }, s.description), s.includeDescription)
  return applyViews(applyIcons(applyFields(t, s.fields), s.icons), s.views)
}

/**
 * Rebuilt rows keep the UI state of the row with the same key: always its
 * open/closed state, and its unlocked key when `keepUnlocked` (not after a
 * save, which locks every saved name again).
 */
function keepUiState(rows: FieldRow[], before: FieldRow[], keepUnlocked: boolean): FieldRow[] {
  const prev = new Map(before.map((r) => [r.key, r]))
  return rows.map((r) => {
    const p = prev.get(r.key)
    if (!p) return r
    return { ...r, expanded: p.expanded, keyUnlocked: keepUnlocked && r.saved ? p.keyUnlocked : false }
  })
}

/** The JSON tab's text as a template to preview, or why it cannot be. */
function previewFromJson(text: string): Template | string {
  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch {
    return 'The JSON is not valid, so there is nothing to preview.'
  }
  const problem = templateShapeError(parsed)
  return problem ? `Nothing to preview: ${problem}.` : (parsed as Template)
}

const pretty = (t: Template) => JSON.stringify(stripMeta(t), null, 2)

export function Editor(props: EditorProps) {
  const [saved, setSaved] = useState(props.saved)
  const [state, setState] = useState(() => stateFrom(stripMeta(props.template) as Template, props.saved))
  const [lastSaved, setLastSaved] = useState(() => (props.saved ? pretty(props.template) : ''))
  const [tab, setTab] = useState<'form' | 'json'>(props.readOnly ? 'json' : 'form')
  // A read-only template opens on the JSON tab, so its text is there from the start.
  const [jsonText, setJsonText] = useState(() => (props.readOnly ? pretty(props.template) : ''))
  const [jsonErrors, setJsonErrors] = useState<string[]>([])
  const [saveError, setSaveError] = useState('')
  const [busy, setBusy] = useState(false)
  const [confirm, setConfirm] = useState<ConfirmRequest | null>(null)
  const [previewOpen, setPreviewOpen] = useState(false)
  const [previewData, setPreviewData] = useState<PreviewData>({})
  const [previewName, setPreviewName] = useState('')
  const [previewDescription, setPreviewDescription] = useState('')
  const [previewTab, setPreviewTab] = useState<PreviewTab>(DEFAULT_PREVIEW_TAB)

  const id = saved ? state.base.id : draftId(state.idDraft)
  const key = joinKey(state.base.resourceType, id)
  const working = useMemo(() => compose(state, id), [state, id])
  const dirty = isDirty({ tab, working: pretty(working), jsonText, lastSaved })

  useEffect(() => {
    if (!dirty || props.readOnly) return
    const warn = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty, props.readOnly])

  const problems = useMemo(() => {
    const errors: string[] = []
    if (!saved) {
      const idProblem = draftError(state.idDraft)
      if (idProblem) errors.push(idProblem)
      else if (props.existingKeys.has(key)) {
        errors.push(`A template with id ${id} already exists — choose a different id.`)
      }
    }
    const v = validateTemplate(key, working)
    errors.push(...v.errors)
    errors.push(...iconErrors(state.icons))
    const rows = fieldProblems(state.fields.rows, state.base.resourceType)
    errors.push(...rows.errors)
    // A view box shows its own problems under it and the list above leaves
    // them out; `errors` keeps them all, so they still block Save.
    const warnings = [...v.warnings, ...rows.warnings]
    return { errors, warnings, ...splitViewProblems(errors, warnings, viewProblems(working)) }
  }, [working, state, saved, key, id, props.existingKeys])

  const askUsage = (title: string, body: ReactNode, confirmLabel: string, go: () => void) => {
    void usageMessage(state.base.id).then((usage) =>
      setConfirm({
        title,
        confirmLabel,
        danger: true,
        message: (
          <>
            {usage}
            {body}
          </>
        ),
        onConfirm: go
      })
    )
  }

  const confirmSavedChange = (what: 'delete' | 'kind', row: FieldRow, go: () => void) => {
    const name = row.title || row.key
    askUsage(
      what === 'delete' ? `Delete property “${name}”?` : `Change the kind of “${name}”?`,
      <p>
        Existing waypoints keep their data: the details are an open bag.{' '}
        {what === 'delete'
          ? 'Values stored under this field simply stop being described by the template.'
          : 'Values already stored may not fit the new kind.'}
      </p>,
      what === 'delete' ? 'Delete property' : 'Change kind',
      go
    )
  }

  /**
   * Parses the JSON tab into the form state; returns null if it cannot.
   * Saving needs a valid template. Switching to the form needs only one the
   * form can hold: it lists the validator's errors itself and keeps Save
   * disabled, so a stored template that breaks a rule can still reach the
   * form's rename and delete controls (REQUIREMENTS §7.8).
   */
  const applyJson = (purpose: 'save' | 'form'): Template | null => {
    let parsed: unknown
    try {
      parsed = JSON.parse(jsonText)
    } catch (e) {
      setJsonErrors([`Not valid JSON: ${(e as Error).message}`])
      return null
    }
    const shape = templateShapeError(parsed)
    if (shape) {
      setJsonErrors([`Not a usable template: ${shape}`])
      return null
    }
    const t = stripMeta(parsed as Record<string, unknown>) as Template
    const errors: string[] = []
    if (t.resourceType !== state.base.resourceType) {
      errors.push(`resourceType is fixed to ${state.base.resourceType}`)
    }
    if (saved && t.id !== state.base.id) {
      errors.push('id is locked; use New → Start from')
    }
    const tKey = typeof t.resourceType === 'string' && typeof t.id === 'string' ? joinKey(t.resourceType, t.id) : ''
    if (purpose === 'save') errors.push(...validateTemplate(saved ? key : tKey, t).errors)
    if (!saved) {
      const idProblem = typeof t.id === 'string' ? draftError(draftFromId(t.id, String(t.name ?? ''))) : null
      if (idProblem) errors.push(`id: ${idProblem}`)
      else if (props.existingKeys.has(tKey)) errors.push(`A template with id ${t.id} already exists — choose a different id.`)
    }
    if (errors.length > 0) {
      setJsonErrors(errors)
      return null
    }
    setJsonErrors([])
    // A row keeps its saved status (and the key it was saved under) by its
    // current key, so a rename made in the form still warns after the JSON tab.
    const savedRows = new Map(state.fields.rows.filter((r) => r.saved).map((r) => [r.key, r]))
    const next = stateFrom(t, false)
    next.fields.rows = keepUiState(
      next.fields.rows.map((r) => {
        const before = savedRows.get(r.key)
        return { ...r, saved: before !== undefined, savedKey: before?.savedKey }
      }),
      state.fields.rows,
      true
    )
    setState(next)
    return t
  }

  const showTab = (next: 'form' | 'json') => {
    if (next === tab) return
    if (next === 'json') {
      setJsonText(pretty(working))
      setJsonErrors([])
      setTab('json')
    } else if (props.readOnly || applyJson('form')) {
      setTab('form')
    }
  }

  const save = async () => {
    let toSave = working
    if (tab === 'json') {
      const t = applyJson('save')
      if (!t) return
      toSave = t
    } else if (problems.errors.length > 0) {
      return
    }
    setBusy(true)
    setSaveError('')
    try {
      await saveTemplate(toSave)
      setSaved(true)
      setLastSaved(pretty(toSave))
      const next = stateFrom(toSave, true)
      next.fields.rows = keepUiState(next.fields.rows, state.fields.rows, false)
      setState(next)
      if (tab === 'json') setJsonText(pretty(toSave))
      props.onSaved(toSave)
    } catch (e) {
      setSaveError(e instanceof ApiError ? e.message : `Save failed: ${(e as Error).message}`)
    } finally {
      setBusy(false)
    }
  }

  const close = () => {
    if (dirty && !props.readOnly) {
      setConfirm({
        title: 'Discard changes?',
        message: <p>This template has unsaved changes.</p>,
        confirmLabel: 'Discard',
        danger: true,
        onConfirm: props.onClose
      })
    } else {
      props.onClose()
    }
  }

  const errorCount = problems.errors.length
  const blocker = saveBlocker({ tab, busy, saved, dirty, errorCount })
  const canSave = !props.readOnly && blocker === null

  // The first error may be far from where the user is typing: the list above
  // the panes, or under a view box.
  const showFirstProblem = () => {
    const viewBox = problems.listedErrors.length === 0 && VIEW_NAMES.find((n) => (problems.byView[n]?.errors.length ?? 0) > 0)
    const target = document.getElementById(viewBox ? `view-${viewBox}` : 'editor-problems')
    target?.scrollIntoView({ block: viewBox ? 'center' : 'start' })
    target?.focus({ preventScroll: true })
  }

  return (
    <div className="editor">
      <header className="editor-bar">
        <button type="button" onClick={close}>← Templates</button>
        <h1>{state.name || 'Untitled template'}</h1>
        {props.readOnly && <span className="badge">read-only · {props.source ?? 'other provider'}</span>}
        <span className="spacer" />
        <button type="button" onClick={() => setPreviewOpen(true)}>Preview</button>
        <div className="tabs" role="tablist" aria-label="Editor view">
          <button type="button" role="tab" aria-selected={tab === 'form'} onClick={() => showTab('form')}>Form</button>
          <button type="button" role="tab" aria-selected={tab === 'json'} onClick={() => showTab('json')}>JSON</button>
        </div>
        {!props.readOnly && (
          <>
            <button type="button" onClick={close}>Cancel</button>
            {tab === 'form' && errorCount > 0 && (
              <button type="button" className="link error" onClick={showFirstProblem} title="Show the first problem">
                ⚠ {errorCount === 1 ? '1 problem' : `${errorCount} problems`}
              </button>
            )}
            <button
              type="button"
              className="primary"
              disabled={!canSave}
              title={blocker ?? undefined}
              aria-describedby={blocker && !busy ? 'save-blocker' : undefined}
              onClick={() => void save()}
            >
              {busy ? 'Saving…' : 'Save'}
            </button>
            {blocker && !busy && <span id="save-blocker" className="visually-hidden">{blocker}</span>}
          </>
        )}
      </header>

      {saveError && <p className="error banner" role="alert">{saveError}</p>}

      {tab === 'json' ? (
        <section className="json-tab">
          <label htmlFor="json-text" className="label">Template JSON</label>
          <textarea
            id="json-text"
            spellCheck={false}
            value={jsonText}
            readOnly={props.readOnly}
            onChange={(e) => setJsonText(e.target.value)}
          />
          {jsonErrors.length > 0 && (
            <ul className="error" role="alert">
              {jsonErrors.map((e) => <li key={e}>{e}</li>)}
            </ul>
          )}
        </section>
      ) : (
        <>
          {(problems.listedErrors.length > 0 || problems.listedWarnings.length > 0) && (
            <div className="problems" id="editor-problems" tabIndex={-1} aria-live="polite">
              {problems.listedErrors.length > 0 && (
                <ul className="error">{problems.listedErrors.map((e) => <li key={e}>{e}</li>)}</ul>
              )}
              {problems.listedWarnings.length > 0 && (
                <ul className="warning">{problems.listedWarnings.map((w) => <li key={w}>{w}</li>)}</ul>
              )}
            </div>
          )}
          <div className="panes">
            <fieldset className="pane-set" disabled={props.readOnly}>
              <section className="pane" aria-labelledby="details-h">
                <h2 id="details-h">Details</h2>
                <label className="field" htmlFor="t-name">
                  <span className="label">Template name (required)</span>
                  <input
                    id="t-name"
                    value={state.name}
                    onChange={(e) =>
                      setState({
                        ...state,
                        name: e.target.value,
                        idDraft: saved ? state.idDraft : renamed(state.idDraft, e.target.value)
                      })
                    }
                  />
                </label>
                {saved ? (
                  <div className="field">
                    <span className="label">Id</span>
                    <code>{id}</code>
                    <span className="hint">Locked: waypoints store it. Use New → Start from for a new id.</span>
                  </div>
                ) : (
                  <>
                    <IdFields idPrefix="t" draft={state.idDraft} onChange={(idDraft) => setState({ ...state, idDraft })} />
                    <p className="hint">Waypoints store the id, so it locks at the first save.</p>
                  </>
                )}
                <div className="field">
                  <span className="label">Resource type</span>
                  <code>{state.base.resourceType}</code>
                </div>
                <label className="field" htmlFor="t-desc">
                  <span className="label">Description</span>
                  <textarea id="t-desc" rows={3} value={state.description} onChange={(e) => setState({ ...state, description: e.target.value })} />
                </label>
                <IconsSection model={state.icons} onChange={(icons) => setState({ ...state, icons })} />
              </section>
              <FieldsPane
                model={state.fields}
                resourceType={state.base.resourceType}
                readOnly={props.readOnly}
                includeDescription={state.includeDescription}
                builtinOverride={isBuiltinOverride(state.base.resourceType, id)}
                onIncludeDescriptionChange={(includeDescription) => setState({ ...state, includeDescription })}
                onChange={(fields) => setState({ ...state, fields })}
                confirmSavedChange={(what, row, go) => (saved ? confirmSavedChange(what, row, go) : go())}
              />
              <ViewsSection
                template={working}
                model={state.views}
                issues={problems.byView}
                readOnly={props.readOnly}
                onChange={(name, text) => setState((s) => ({ ...s, views: { ...s.views, [name]: text } }))}
                confirmReplace={(go) =>
                  setConfirm({
                    title: 'Replace the Detail view?',
                    message: <p>Generate writes a new table of every field in place of the text in the Detail box.</p>,
                    confirmLabel: 'Replace',
                    danger: true,
                    onConfirm: go
                  })
                }
              />
            </fieldset>
          </div>
        </>
      )}
      {previewOpen && (
        <PreviewDialog
          template={tab === 'json' ? previewFromJson(jsonText) : working}
          data={previewData}
          onDataChange={setPreviewData}
          waypointName={previewName}
          onWaypointNameChange={setPreviewName}
          waypointDescription={previewDescription}
          onWaypointDescriptionChange={setPreviewDescription}
          tab={previewTab}
          onTabChange={setPreviewTab}
          onClose={() => setPreviewOpen(false)}
        />
      )}
      {confirm && <ConfirmDialog request={confirm} onClose={() => setConfirm(null)} />}
    </div>
  )
}
