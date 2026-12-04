// New → Start from (REQUIREMENTS §7.3).

import { useState } from 'react'
import { joinKey } from '../../../src/shared/key'
import { Template } from '../../../src/shared/types'
import { StoredTemplate } from '../api'
import { draftError, draftForName, draftId, renamed } from '../lib/templateId'
import { blankTemplate, copyDefaults, CopyDefaults, copyTemplate, untouchedByUser } from '../lib/templates'
import { IdFields } from './IdFields'
import { Modal } from './Modal'

interface Props {
  templates: Array<[string, StoredTemplate]>
  /** Keys in this plugin's own listing; any other source is another provider's. */
  ownKeys: ReadonlySet<string>
  existingKeys: ReadonlySet<string>
  onCreate: (t: Template) => void
  onClose: () => void
}

export function NewDialog({ templates, ownKeys, existingKeys, onCreate, onClose }: Props) {
  const [name, setName] = useState('')
  const [draft, setDraft] = useState(() => draftForName(''))
  const [source, setSource] = useState('')
  // The defaults last filled in for a copy of another provider's template.
  const [prefill, setPrefill] = useState<CopyDefaults | null>(null)
  const id = draftId(draft)
  const idProblem = draftError(draft)
  const taken = !idProblem && existingKeys.has(joinKey('waypoints', id))
  const error = !name.trim()
    ? ''
    : idProblem ?? (taken ? `A template with id ${id} already exists — choose a different id.` : '')
  const canCreate = name.trim() !== '' && !idProblem && !taken

  const pickSource = (key: string) => {
    setSource(key)
    const src = templates.find(([k]) => k === key)?.[1]
    // Defaults replace the name and id only while the user has not changed
    // them; picking Blank or an own template clears untouched defaults.
    const untouched = untouchedByUser(prefill, name, draft)
    if (src && !ownKeys.has(key)) {
      if (!untouched) return
      const defaults = copyDefaults(src, existingKeys)
      setName(defaults.name)
      setDraft(defaults.draft)
      setPrefill(defaults)
    } else {
      if (untouched && prefill) {
        setName('')
        setDraft(draftForName(''))
      }
      setPrefill(null)
    }
  }

  const create = () => {
    const src = templates.find(([k]) => k === source)?.[1]
    onCreate(src ? copyTemplate(src, name.trim(), id, !ownKeys.has(source)) : blankTemplate(name.trim(), id))
  }

  return (
    <Modal
      title="New template"
      onClose={onClose}
      actions={
        <>
          <button type="button" onClick={onClose}>Cancel</button>
          <button type="button" className="primary" disabled={!canCreate} onClick={create}>Create</button>
        </>
      }
    >
      <label className="field" htmlFor="new-source">
        <span className="label">Start from</span>
        <select id="new-source" value={source} onChange={(e) => pickSource(e.target.value)}>
          <option value="">Blank</option>
          {templates.map(([key, t]) => (
            <option key={key} value={key}>
              Copy of {t.name} ({t.id}{t.$source ? ` · ${t.$source}` : ''})
            </option>
          ))}
        </select>
      </label>
      <label className="field" htmlFor="new-name">
        <span className="label">Template name</span>
        <input
          id="new-name"
          value={name}
          autoFocus
          onChange={(e) => {
            setName(e.target.value)
            setDraft(renamed(draft, e.target.value))
          }}
        />
      </label>
      <IdFields idPrefix="new" draft={draft} onChange={setDraft} />
      <p className="hint">Waypoints store the id, so it cannot change after the first save.</p>
      {error && <p className="error">{error}</p>}
    </Modal>
  )
}
