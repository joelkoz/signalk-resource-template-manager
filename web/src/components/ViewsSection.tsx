// The Views section (REQUIREMENTS §7.4, Views): a text box for each view #3407 §1.7
// defines, each with an Insert menu, and Generate for Detail.

import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Template } from '../../../src/shared/types'
import { ViewIssue, ViewName } from '../../../src/shared/views'
import { useServerData } from '../context'
import {
  baseUnitOf,
  comparisonRef,
  generateDetailView,
  insertAt,
  MEMBER_CHOICES,
  preferredUnit,
  sectionTags,
  unitConversions,
  variableTag,
  ViewField,
  viewFields,
  ViewsModel
} from '../lib/views'

const BOXES: ReadonlyArray<{ name: ViewName; title: string; hint: string; rows: number }> = [
  {
    name: 'detail',
    title: 'Detail',
    hint: 'Shown in a waypoint’s details, in place of the chartplotter’s own list of fields. Markdown with Mustache tags.',
    rows: 10
  },
  {
    name: 'summary',
    title: 'Summary',
    hint: 'One line for lists and popups. Without it, chartplotters use the fields marked Summary.',
    rows: 2
  }
]

interface Props {
  template: Template
  model: ViewsModel
  /** The validator's view problems, by view name. */
  issues: Partial<Record<ViewName, { errors: ViewIssue[]; warnings: ViewIssue[] }>>
  readOnly: boolean
  /** One box's new text. */
  onChange: (name: ViewName, text: string) => void
  /** Asks before Generate replaces text; calls `go` on yes. */
  confirmReplace: (go: () => void) => void
}

export function ViewsSection({ template, model, issues, readOnly, onChange, confirmReplace }: Props) {
  const fields = useMemo(() => viewFields(template), [template])
  return (
    <section className="pane views-pane" aria-labelledby="views-h">
      <h2 id="views-h">Views</h2>
      <p className="hint">
        Optional: how a chartplotter that supports views displays these waypoints. An empty box means no view. Preview
        shows the result.
      </p>
      {BOXES.map((box) => (
        <ViewBox
          key={box.name}
          {...box}
          text={model[box.name]}
          fields={fields}
          issues={issues[box.name]}
          readOnly={readOnly}
          onChange={(text) => onChange(box.name, text)}
          onGenerate={
            box.name === 'detail'
              ? () => {
                  const text = generateDetailView(template)
                  const go = () => onChange('detail', text)
                  if (model.detail.trim() === '') go()
                  else confirmReplace(go)
                }
              : undefined
          }
          canGenerate={fields.length > 0}
        />
      ))}
    </section>
  )
}

interface BoxProps {
  name: ViewName
  title: string
  hint: string
  rows: number
  text: string
  fields: ViewField[]
  issues?: { errors: ViewIssue[]; warnings: ViewIssue[] }
  readOnly: boolean
  onChange: (text: string) => void
  onGenerate?: () => void
  canGenerate: boolean
}

function ViewBox({ name, title, hint, rows, text, fields, issues, readOnly, onChange, onGenerate, canGenerate }: BoxProps) {
  const ref = useRef<HTMLTextAreaElement>(null)
  const [selection, setSelection] = useState<[number, number] | null>(null)
  const id = `view-${name}`

  // After an insertion, put the caret (or the wrapped text's selection) back.
  useLayoutEffect(() => {
    if (!selection || !ref.current) return
    ref.current.focus()
    ref.current.setSelectionRange(selection[0], selection[1])
    setSelection(null)
  }, [selection])

  const insert = (before: string, after?: string) => {
    const el = ref.current
    const start = el ? el.selectionStart : text.length
    const end = el ? el.selectionEnd : text.length
    const result = insertAt(text, start, end, before, after)
    onChange(result.text)
    setSelection([result.selectionStart, result.selectionEnd])
  }

  const errors = issues?.errors ?? []
  const warnings = issues?.warnings ?? []
  return (
    <div className="field view-box">
      <div className="view-head">
        <label className="label" htmlFor={id}>{title}</label>
        <span className="spacer" />
        {!readOnly && <InsertMenu fields={fields} onInsert={insert} />}
        {!readOnly && onGenerate && (
          <button type="button" disabled={!canGenerate} onClick={onGenerate} title="Write a table of every field">
            Generate
          </button>
        )}
      </div>
      <textarea
        id={id}
        ref={ref}
        className="view-text"
        rows={rows}
        spellCheck={false}
        value={text}
        readOnly={readOnly}
        aria-invalid={errors.length > 0}
        aria-describedby={[`${id}-hint`, errors.length > 0 && `${id}-errors`, warnings.length > 0 && `${id}-warnings`]
          .filter(Boolean)
          .join(' ')}
        onChange={(e) => onChange(e.target.value)}
      />
      <span className="hint" id={`${id}-hint`}>{hint}</span>
      {/* Not a live region: messages carry character offsets, so they change on every keystroke. */}
      {errors.length > 0 && (
        <ul className="error" id={`${id}-errors`}>{errors.map((e) => <li key={e.message}>{e.message}</li>)}</ul>
      )}
      {warnings.length > 0 && (
        <ul className="warning" id={`${id}-warnings`}>{warnings.map((w) => <li key={w.message}>{w.message}</li>)}</ul>
      )}
    </div>
  )
}

interface InsertProps {
  fields: ViewField[]
  /** Inserts `before` at the caret, or wraps the selection in `before`…`after`. */
  onInsert: (before: string, after?: string) => void
}

function InsertMenu({ fields, onInsert }: InsertProps) {
  const [open, setOpen] = useState(false)
  const [fieldKey, setFieldKey] = useState('')
  const [unit, setUnit] = useState('')
  const [literal, setLiteral] = useState('')
  const panelId = useId()
  const rootRef = useRef<HTMLDivElement>(null)
  const buttonRef = useRef<HTMLButtonElement>(null)
  const server = useServerData()

  const field = fields.find((f) => f.key === fieldKey) ?? fields[0]
  const numeric = field?.type === 'number' || field?.type === 'integer'
  // Units only for a number with a known category (§7.4).
  const base = field && numeric ? baseUnitOf(field.category, server.categories) : null
  const units = useMemo(
    () => (base ? unitConversions(base, server.unitDefinitions, server.customUnitDefinitions) : []),
    [base, server.unitDefinitions, server.customUnitDefinitions]
  )
  const chosenUnit =
    units.find((u) => u.unit === unit)?.unit ?? preferredUnit(units, field?.category, server.activeUnits)
  // A choice is compared exactly as stored; a typed value is trimmed.
  const eqRef = field
    ? comparisonRef(field.key, field.values.length > 0 ? literal || field.values[0] : literal.trim())
    : null

  useEffect(() => {
    if (!open) return
    const close = (e: Event) => {
      if (e instanceof KeyboardEvent) {
        if (e.key !== 'Escape') return
        setOpen(false)
        buttonRef.current?.focus()
      } else if (!rootRef.current?.contains(e.target as Node)) {
        setOpen(false)
      }
    }
    document.addEventListener('keydown', close)
    document.addEventListener('pointerdown', close)
    return () => {
      document.removeEventListener('keydown', close)
      document.removeEventListener('pointerdown', close)
    }
  }, [open])

  const put = (before: string, after?: string) => {
    onInsert(before, after)
    setOpen(false)
  }

  return (
    <div className="insert-menu" ref={rootRef}>
      <button type="button" ref={buttonRef} aria-expanded={open} aria-controls={panelId} onClick={() => setOpen(!open)}>
        Insert ▾
      </button>
      {open && (
        <div className="insert-panel" id={panelId} role="group" aria-label="Insert">
          <h3>Field</h3>
          {fields.length === 0 ? (
            <p className="hint">The template has no fields yet.</p>
          ) : (
            <>
              <select
                aria-label="Field"
                value={field?.key}
                onChange={(e) => {
                  setFieldKey(e.target.value)
                  setUnit('')
                  setLiteral('')
                }}
              >
                {fields.map((f) => <option key={f.key} value={f.key}>{f.label}</option>)}
              </select>
              {field && (
                <div className="insert-actions">
                  <button type="button" onClick={() => put(variableTag(field.key))} title="In the user’s units, choices by title">
                    Value
                  </button>
                  {numeric && (
                    <button type="button" onClick={() => put(variableTag(field.key, 'value'))} title="The number without its unit">
                      Number only
                    </button>
                  )}
                  <button type="button" onClick={() => put(variableTag(field.key, 'raw'))} title="As stored: base unit, choice value, ISO date">
                    Stored value
                  </button>
                  {units.length > 0 && chosenUnit && (
                    <span className="inline">
                      <select aria-label="Unit" value={chosenUnit} onChange={(e) => setUnit(e.target.value)}>
                        {units.map((u) => (
                          <option key={u.unit} value={u.unit}>
                            {u.longName ? `${u.symbol} (${u.longName})` : u.symbol}
                          </option>
                        ))}
                      </select>
                      <button type="button" onClick={() => put(variableTag(field.key, chosenUnit))}>In this unit</button>
                    </span>
                  )}
                </div>
              )}
              {field && (
                <>
                  <h3>Section</h3>
                  <p className="hint">Wraps the selected text, or inserts an empty section at the cursor.</p>
                  <div className="insert-actions">
                    <button
                      type="button"
                      onClick={() => put(...sectionTags(field.key))}
                      title={field.type === 'boolean' ? 'Shown when the field is Yes' : 'Shown when the field has a value'}
                    >
                      {field.type === 'boolean' ? 'If yes' : 'If it has a value'}
                    </button>
                    <span className="inline">
                      <span>If it equals</span>
                      {field.values.length > 0 ? (
                        <select aria-label="Value to compare" value={literal || field.values[0]} onChange={(e) => setLiteral(e.target.value)}>
                          {field.values.map((v) => <option key={v} value={v}>{v}</option>)}
                        </select>
                      ) : (
                        <input aria-label="Value to compare" value={literal} placeholder="stored value" onChange={(e) => setLiteral(e.target.value)} />
                      )}
                      <button type="button" disabled={!eqRef} title={eqRef ? undefined : "A view cannot test this value"} onClick={() => eqRef && put(...sectionTags(eqRef))}>
                        Wrap
                      </button>
                    </span>
                  </div>
                </>
              )}
            </>
          )}
          <h3>Waypoint</h3>
          <div className="insert-actions">
            {MEMBER_CHOICES.map((m) => (
              <button key={m.tag} type="button" onClick={() => put(m.tag)}>{m.label}</button>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
