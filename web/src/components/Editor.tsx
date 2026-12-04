// The template editor (REQUIREMENTS §7.4–§7.9): Details, Fields, Preview, and
// a JSON tab. Everything is composed into one working template that is
// validated with the shared validator before every write.

import { ReactNode, useEffect, useMemo, useState } from 'react'
import { isBuiltinOverride } from '../../../src/shared/builtins'
import { joinKey } from '../../../src/shared/key'
import { Template } from '../../../src/shared/types'
import { isPropertyName, validateTemplate } from '../../../src/shared/validate'
import { ApiError, saveTemplate } from '../api'
import { applyFields, FieldModel, FieldRow, fieldsFromTemplate, renameWarning, rowError, rowKeyError } from '../lib/fields'
import { applyIcons, iconErrors, IconsModel, iconsFromTemplate } from '../lib/icons'
import { isDirty } from '../lib/editorState'
import { includesDescription, templateShapeError, withDescription, withIncludeDescription } from '../lib/templates'
import { stripMeta } from '../lib/importExport'
import { draftError, draftFromId, draftId, IdDraft, renamed } from '../lib/templateId'
import { FieldsPane } from './FieldsPane'
import { IconsSection } from './IconsSection'
import { IdFields } from './IdFields'
import { ConfirmDialog, ConfirmRequest } from './Modal'
import { PreviewData, PreviewDialog } from './PreviewDialog'
import { usageMessage } from './usage'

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
}

function stateFrom(t: Template, saved: boolean): State {
  return {
    base: t,
    name: t.name,
    description: typeof t.description === 'string' ? t.description : '',
    fields: fieldsFromTemplate(t, saved),
    icons: iconsFromTemplate(t),
    includeDescription: includesDescription(t),
    idDraft: draftFromId(t.id, t.name)
  }
}

function compose(s: State, id: string): Template {
  const t = withIncludeDescription(withDescription({ ...s.base, id, name: s.name }, s.description), s.includeDescription)
  return applyIcons(applyFields(t, s.fields), s.icons)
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
    const warnings: string[] = []
    const keys = new Set<string>()
    for (const row of state.fields.rows) {
      const others = new Set(state.fields.rows.filter((r) => r.uid !== row.uid).map((r) => r.key))
      // The validator already lists a name outside the name rule; the row shows it inline.
      const nameOk = isPropertyName(row.key)
      const e = (nameOk && rowKeyError(row, others, state.base.resourceType)) || (row.kind !== 'locked' && rowError(row))
      if (e) errors.push(`${row.title || row.key}: ${e}`)
      const loss = renameWarning(row)
      if (!e && nameOk && loss) warnings.push(`${row.title || row.key}: ${loss}`)
      if (keys.has(row.key)) errors.push(`Two fields use the key ${row.key}`)
      keys.add(row.key)
    }
    return { errors, warnings: [...v.warnings, ...warnings] }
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

  /** Parses the JSON tab into the form state; returns false if it cannot. */
  const applyJson = (): Template | null => {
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
    errors.push(...validateTemplate(saved ? key : tKey, t).errors)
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
    } else if (props.readOnly || applyJson()) {
      setTab('form')
    }
  }

  const save = async () => {
    let toSave = working
    if (tab === 'json') {
      const t = applyJson()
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

  const canSave = !props.readOnly && !busy && (tab === 'json' || problems.errors.length === 0) && (dirty || !saved)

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
            <button type="button" className="primary" disabled={!canSave} onClick={() => void save()}>
              {busy ? 'Saving…' : 'Save'}
            </button>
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
          {(problems.errors.length > 0 || problems.warnings.length > 0) && (
            <div className="problems" aria-live="polite">
              {problems.errors.length > 0 && (
                <ul className="error">{problems.errors.map((e) => <li key={e}>{e}</li>)}</ul>
              )}
              {problems.warnings.length > 0 && (
                <ul className="warning">{problems.warnings.map((w) => <li key={w}>{w}</li>)}</ul>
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
          onClose={() => setPreviewOpen(false)}
        />
      )}
      {confirm && <ConfirmDialog request={confirm} onClose={() => setConfirm(null)} />}
    </div>
  )
}
