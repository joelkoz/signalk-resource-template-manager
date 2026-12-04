// Pane 2: the ordered property rows, each collapsible (REQUIREMENTS §7.4).

import { DragEvent, useRef, useState } from 'react'
import { categoryLabel, categoryStatus, QuantityCategory } from '../../../src/shared/units'
import { BUILTIN_REQUIRED_MESSAGE } from '../../../src/shared/builtins'
import { useServerData } from '../context'
import { keyWarning, newKeyError } from '../lib/fieldKey'
import {
  FieldModel,
  FieldRow,
  Kind,
  KIND_LABELS,
  keyIsNew,
  keyLocked,
  labelPatch,
  newRow,
  relockKey,
  requiredEditable,
  rowError,
  withKind,
  unlockedKeyWarning
} from '../lib/fields'
import { makeConverter } from '../lib/unitDisplay'
import { NumberInput } from './NumberInput'

/** Members every waypoint has at its root, outside the template's property bag. */
const ROOT_MEMBERS = [
  { key: 'name', title: 'Waypoint Name' },
  { key: 'description', title: 'Waypoint Description' }
] as const

interface Props {
  model: FieldModel
  resourceType: string
  /** Another provider's template: rows cannot be reordered. */
  readOnly: boolean
  /** Whether data entry offers the waypoint's description (`includeDescription`). */
  includeDescription: boolean
  /** The template overrides a built-in waypoint type: no field may be required. */
  builtinOverride: boolean
  onIncludeDescriptionChange: (include: boolean) => void
  onChange: (m: FieldModel) => void
  /** Asks before a destructive change to a saved field; calls `go` to proceed. */
  confirmSavedChange: (what: 'delete' | 'kind', row: FieldRow, go: () => void) => void
}

function hasError(row: FieldRow, rows: FieldRow[], resourceType: string): boolean {
  const others = new Set(rows.filter((r) => r.uid !== row.uid).map((r) => r.key))
  return Boolean((keyIsNew(row) && newKeyError(row.key, others, resourceType)) || (row.kind !== 'locked' && rowError(row)))
}

function categoryText(value: string | undefined, categories: QuantityCategory[]): string {
  const s = categoryStatus(value, categories)
  if (s.kind === 'known') return `${categoryLabel(s.category)} — ${s.category.baseUnit}`
  if (s.kind === 'unknown') return `Unknown category (${s.name})`
  if (s.kind === 'notQuantity') return `Not a quantity (${s.name})`
  return 'None'
}

export function FieldsPane({
  model,
  resourceType,
  readOnly,
  includeDescription,
  onIncludeDescriptionChange,
  builtinOverride,
  onChange,
  confirmSavedChange
}: Props) {
  const [dragUid, setDragUid] = useState<string | null>(null)
  // The row just added: its Label box takes the focus.
  const [addedUid, setAddedUid] = useState<string | null>(null)
  // The drag in progress. Refs, not state: dragover fires faster than React
  // re-renders, so each move must see the order the previous move produced.
  const drag = useRef<{ uid: string; original: FieldRow[]; dropped: boolean } | null>(null)
  const latest = useRef(model)
  latest.current = model
  const rows = model.rows

  const setRows = (next: FieldRow[]) => {
    latest.current = { ...latest.current, rows: next }
    onChange(latest.current)
  }
  const update = (uid: string, patch: Partial<FieldRow>) =>
    setRows(rows.map((r) => (r.uid === uid ? { ...r, ...patch } : r)))
  const move = (from: number, to: number) => {
    if (to < 0 || to >= rows.length) return
    const next = [...rows]
    const [r] = next.splice(from, 1)
    next.splice(to, 0, r)
    setRows(next)
  }

  // Live reorder: the dragged row takes a neighbour's place once the pointer
  // crosses that neighbour's middle, so rows of different heights don't
  // swap back and forth.
  const dragOverRow = (e: DragEvent<HTMLElement>, overUid: string) => {
    const d = drag.current
    if (!d) return
    e.preventDefault()
    e.dataTransfer.dropEffect = 'move'
    const current = latest.current.rows
    const from = current.findIndex((r) => r.uid === d.uid)
    const to = current.findIndex((r) => r.uid === overUid)
    if (from < 0 || to < 0 || from === to) return
    const rect = e.currentTarget.getBoundingClientRect()
    const middle = rect.top + rect.height / 2
    if (from < to ? e.clientY < middle : e.clientY > middle) return
    const next = [...current]
    const [r] = next.splice(from, 1)
    next.splice(to, 0, r)
    setRows(next)
  }

  const allowDrop = (e: DragEvent<HTMLElement>) => {
    if (!drag.current) return
    e.preventDefault()
    e.dataTransfer.dropEffect = 'move'
  }

  return (
    <section className="pane" aria-labelledby="fields-h">
      <h2 id="fields-h">Properties</h2>
      {builtinOverride && <p className="hint">{BUILTIN_REQUIRED_MESSAGE}.</p>}
      {rows.length === 0 && <p className="muted">No properties yet. Waypoints of this kind will have no details.</p>}
      <ol
        className="rows"
        onDragOver={allowDrop}
        onDrop={(e) => {
          if (!drag.current) return
          e.preventDefault()
          drag.current.dropped = true
        }}
      >
        {/* Reminders, not properties: every waypoint has these at its root. */}
        {ROOT_MEMBERS.map((m) => (
          <li
            key={m.key}
            className="row row-fixed"
            title={
              m.key === 'name'
                ? 'Every waypoint has a name, and data entry always offers it.'
                : 'Every waypoint can have a description. Tick to offer it in data entry (includeDescription).'
            }
          >
            <div className="row-head">
              <span className="handle spacer-slot" aria-hidden="true">⠿</span>
              <span className="row-toggle fixed-toggle">
                {/* In the chevron's place: whether data entry offers this member. */}
                <input
                  type="checkbox"
                  className="root-include"
                  aria-label={m.key === 'name' ? 'Name is always offered' : 'Offer a description in data entry'}
                  checked={m.key === 'name' ? true : includeDescription}
                  disabled={m.key === 'name'}
                  onChange={(e) => onIncludeDescriptionChange(e.target.checked)}
                />
                <span className="row-title">
                  <strong>{m.title}</strong>
                  <span className="row-meta">
                    <code>{m.key}</code> · {KIND_LABELS.text}
                  </span>
                </span>
              </span>
            </div>
          </li>
        ))}
        {rows.map((row, i) => (
          <li
            key={row.uid}
            className={`row${dragUid === row.uid ? ' dragging' : ''}`}
            onDragOver={(e) => dragOverRow(e, row.uid)}
          >
            <div className="row-head">
              <span
                className="handle"
                draggable={!readOnly}
                onDragStart={(e) => {
                  e.dataTransfer.effectAllowed = 'move'
                  e.dataTransfer.setData('text/plain', row.key)
                  const li = e.currentTarget.closest('li')
                  if (li) e.dataTransfer.setDragImage(li, 12, 12)
                  drag.current = { uid: row.uid, original: rows, dropped: false }
                  // After the browser has captured the drag image, so the
                  // image is not drawn faded.
                  setTimeout(() => setDragUid(row.uid), 0)
                }}
                onDragEnd={() => {
                  const d = drag.current
                  drag.current = null
                  setDragUid(null)
                  // Dropped outside the list or cancelled with Escape.
                  if (d && !d.dropped) setRows(d.original)
                }}
                aria-hidden="true"
                title="Drag to reorder"
              >
                ⠿
              </span>
              <button
                type="button"
                className="row-toggle"
                aria-expanded={row.expanded}
                aria-controls={`${row.uid}-body`}
                onClick={() => update(row.uid, { expanded: !row.expanded })}
              >
                <svg className="chevron" viewBox="0 0 16 16" aria-hidden="true">
                  <path d="M5.5 2.5 11 8l-5.5 5.5" />
                </svg>
                <span className="row-title">
                  <strong>{row.title || row.key}</strong>
                  {!row.expanded && (
                    <span className="row-meta">
                      <code>{row.key}</code> · {row.kind === 'locked' ? 'edit in JSON' : KIND_LABELS[row.kind]}
                      {row.required ? ' · required' : ''}
                    </span>
                  )}
                </span>
              </button>
              {!row.expanded && hasError(row, rows, resourceType) && (
                <span className="error" role="img" aria-label="Has a problem" title="Has a problem">⚠</span>
              )}
              <button type="button" className="link" aria-label={`Move ${row.key} up`} disabled={i === 0} onClick={() => move(i, i - 1)}>↑</button>
              <button type="button" className="link" aria-label={`Move ${row.key} down`} disabled={i === rows.length - 1} onClick={() => move(i, i + 1)}>↓</button>
              <button
                type="button"
                className="link danger"
                aria-label={`Delete ${row.key}`}
                onClick={() => {
                  const go = () => setRows(rows.filter((r) => r.uid !== row.uid))
                  if (row.saved) confirmSavedChange('delete', row, go)
                  else go()
                }}
              >
                Delete
              </button>
            </div>
            {row.expanded && (
              <RowEditor
                row={row}
                autoFocus={row.uid === addedUid}
                requiredLocked={builtinOverride}
                onReplace={(next) => setRows(rows.map((r) => (r.uid === row.uid ? next : r)))}
                rows={rows}
                resourceType={resourceType}
                onChange={(patch) => update(row.uid, patch)}
                onKindChange={(kind) => {
                  const go = () => setRows(rows.map((r) => (r.uid === row.uid ? withKind(r, kind) : r)))
                  if (row.saved) confirmSavedChange('kind', row, go)
                  else go()
                }}
              />
            )}
          </li>
        ))}
      </ol>
      <button
        type="button"
        onClick={() => {
          const row = newRow('', rows)
          setAddedUid(row.uid)
          // Collapse the property that was last, so the new one stands out.
          const before = rows.map((r, i) => (i === rows.length - 1 && r.expanded ? { ...r, expanded: false } : r))
          setRows([...before, row])
        }}
      >
        Add property
      </button>
    </section>
  )
}

interface RowProps {
  row: FieldRow
  autoFocus: boolean
  /** Required cannot be set (a built-in override). */
  requiredLocked: boolean
  /** Replaces the whole row (for changes that set several members). */
  onReplace: (row: FieldRow) => void
  rows: FieldRow[]
  resourceType: string
  onChange: (patch: Partial<FieldRow>) => void
  onKindChange: (kind: Exclude<Kind, 'locked'>) => void
}

function RowEditor({ row, autoFocus, requiredLocked, onReplace, rows, resourceType, onChange, onKindChange }: RowProps) {
  const { categories, activeUnits } = useServerData()
  const id = (s: string) => `${row.uid}-${s}`
  const otherKeys = new Set(rows.filter((r) => r.uid !== row.uid).map((r) => r.key))
  const keyErr = keyIsNew(row) ? newKeyError(row.key, otherKeys, resourceType) : null
  const keyWarn = keyWarning(row.key)
  const lossWarn = unlockedKeyWarning(row)
  const locked = keyLocked(row)
  const err = row.kind === 'locked' ? null : rowError(row)
  // Whole-number limits are shown raw (REQUIREMENTS §7.4).
  const limitConverter =
    row.kind === 'number' ? makeConverter(categoryStatus(row.category, categories), activeUnits) : undefined

  if (row.kind === 'locked') {
    return (
      <div className="row-body" id={`${row.uid}-body`}>
        <p>
          <code>{row.key}</code> — <span className="muted">edit in JSON</span>
        </p>
        <p className="hint">This field uses settings the form cannot edit. It is kept exactly as it is.</p>
      </div>
    )
  }

  const known = categories.some((c) => c.name === row.category)

  return (
    <div className="row-body" id={`${row.uid}-body`}>
      <label className="field" htmlFor={id('title')}>
        <span className="label">Label</span>
        <input
          id={id('title')}
          value={row.title}
          autoFocus={autoFocus}
          onChange={(e) => onChange(labelPatch(row, e.target.value, otherKeys))}
        />
      </label>
      <label className="field" htmlFor={id('key')}>
        <span className="label">Property name</span>
        <span className="with-lock">
          {row.saved && (
            <button
              type="button"
              className="lock"
              aria-pressed={!locked}
              aria-label={locked ? 'Unlock property name to rename it' : 'Lock property name (restores the saved name)'}
              title={locked ? 'Locked: waypoints store data under this name. Click to rename.' : `Lock again and restore “${row.savedKey}”`}
              onClick={(e) => {
                e.preventDefault()
                onReplace(locked ? { ...row, keyUnlocked: true } : relockKey(row))
              }}
            >
              <LockIcon open={!locked} />
            </button>
          )}
          <input id={id('key')} value={row.key} readOnly={locked} onChange={(e) => onChange({ key: e.target.value, keyEdited: true })} />
        </span>
        {keyErr && <span className="error">{keyErr}</span>}
        {!keyErr && keyWarn && <span className="warning">{keyWarn}</span>}
        {!keyErr && lossWarn && <span className="warning" role="alert">{lossWarn}</span>}
      </label>
      <label className="field" htmlFor={id('desc')}>
        <span className="label">Description</span>
        <input id={id('desc')} value={row.description} onChange={(e) => onChange({ description: e.target.value })} />
      </label>
      <label className="field" htmlFor={id('kind')}>
        <span className="label">Kind</span>
        <select id={id('kind')} value={row.kind} onChange={(e) => onKindChange(e.target.value as Exclude<Kind, 'locked'>)}>
          {Object.entries(KIND_LABELS).map(([k, label]) => (
            <option key={k} value={k}>{label}</option>
          ))}
        </select>
      </label>
      {row.kind === 'text' && (
        <NumberInput id={id('maxlen')} label="Max length" value={row.maxLength} onChange={(maxLength) => onChange({ maxLength })} />
      )}

      {row.kind === 'datetime' && <p className="hint">Stored as an ISO 8601 timestamp and shown in local time.</p>}

      {row.kind === 'choice' && <ChoiceEditor row={row} onChange={onChange} />}

      {row.kind === 'number' && (
        <label className="field" htmlFor={id('cat')}>
          <span className="label">Category</span>
          <select
            id={id('cat')}
            value={row.category ?? ''}
            onChange={(e) => onChange({ category: e.target.value === '' ? undefined : e.target.value })}
          >
            {categories.map((c) => (
              <option key={c.name} value={c.name}>{categoryLabel(c)} — {c.baseUnit}</option>
            ))}
            {row.category !== undefined && !known && (
              <option value={row.category}>{categoryText(row.category, categories)}</option>
            )}
            <option value="">(none) — a plain number</option>
          </select>
        </label>
      )}
      {row.kind === 'integer' && row.category !== undefined && (
        <p className="hint">Category: {categoryText(row.category, categories)} (edit in JSON)</p>
      )}

      {(row.kind === 'number' || row.kind === 'integer') && (
        <div className="inline-group">
          <NumberInput id={id('min')} label="Min" value={row.minimum} converter={limitConverter} onChange={(minimum) => onChange({ minimum })} />
          <NumberInput id={id('max')} label="Max" value={row.maximum} converter={limitConverter} onChange={(maximum) => onChange({ maximum })} />
        </div>
      )}
      <div className="inline-group">
        <label className="inline" title={requiredLocked ? BUILTIN_REQUIRED_MESSAGE : undefined}>
          <input
            type="checkbox"
            checked={row.required}
            disabled={!requiredEditable(row, requiredLocked)}
            onChange={(e) => onChange({ required: e.target.checked })}
          />{' '}
          Required
        </label>
        <label className="inline">
          <input type="checkbox" checked={row.summary} onChange={(e) => onChange({ summary: e.target.checked })} /> Show in summary
        </label>
      </div>
      {err && <p className="error">{err}</p>}
    </div>
  )
}

function LockIcon({ open }: { open: boolean }) {
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true">
      <rect x="3" y="7" width="10" height="7.5" rx="1.5" />
      <path d={open ? 'M5.5 7V4.8a2.5 2.5 0 0 1 4.9-.7' : 'M5.5 7V4.8a2.5 2.5 0 0 1 5 0V7'} />
    </svg>
  )
}

function ChoiceEditor({ row, onChange }: { row: FieldRow; onChange: (patch: Partial<FieldRow>) => void }) {
  const set = (choices: string[]) => onChange({ choices })
  return (
    <fieldset className="choices">
      <legend>Choices</legend>
      <ol>
        {row.choices.map((c, i) => (
          <li key={i} className="choice">
            <input
              aria-label={`Choice ${i + 1}`}
              value={c}
              onChange={(e) => set(row.choices.map((x, j) => (j === i ? e.target.value : x)))}
            />
            <button type="button" className="link" aria-label={`Move choice ${i + 1} up`} disabled={i === 0}
              onClick={() => { const n = [...row.choices]; [n[i - 1], n[i]] = [n[i], n[i - 1]]; set(n) }}>↑</button>
            <button type="button" className="link" aria-label={`Move choice ${i + 1} down`} disabled={i === row.choices.length - 1}
              onClick={() => { const n = [...row.choices]; [n[i + 1], n[i]] = [n[i], n[i + 1]]; set(n) }}>↓</button>
            <button type="button" className="link danger" aria-label={`Delete choice ${i + 1}`}
              onClick={() => set(row.choices.filter((_, j) => j !== i))}>✕</button>
          </li>
        ))}
      </ol>
      <button type="button" onClick={() => set([...row.choices, ''])}>Add choice</button>
    </fieldset>
  )
}
