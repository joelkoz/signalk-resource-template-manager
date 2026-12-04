// New → Start from (REQUIREMENTS §7.3).

import { useState } from 'react'
import { joinKey } from '../../../src/shared/key'
import { Template } from '../../../src/shared/types'
import { StoredTemplate } from '../api'
import { DEFAULT_NAMESPACE, draftError, draftForName, draftId, renamed } from '../lib/templateId'
import { blankTemplate, copyTemplate, customCopyName, fromOtherProvider, localIdOf } from '../lib/templates'
import { IdFields } from './IdFields'
import { Modal } from './Modal'

interface Props {
  templates: Array<[string, StoredTemplate]>
  existingKeys: ReadonlySet<string>
  onCreate: (t: Template) => void
  onClose: () => void
}

export function NewDialog({ templates, existingKeys, onCreate, onClose }: Props) {
  const [name, setName] = useState('')
  const [draft, setDraft] = useState(() => draftForName(''))
  const [source, setSource] = useState('')
  // The name and id last filled in for a copy of another provider's template,
  // so they can be cleared again if the user picks another source untouched.
  const [prefill, setPrefill] = useState<{ name: string; id: string } | null>(null)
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
    if (src && fromOtherProvider(src)) {
      // "Marina (ActiveCaptain)", actcapt:marina → "Marina (Custom)", custom:marina
      const next = { name: customCopyName(src.name), draft: { namespace: DEFAULT_NAMESPACE, local: localIdOf(src.id), localEdited: true } }
      setName(next.name)
      setDraft(next.draft)
      setPrefill({ name: next.name, id: draftId(next.draft) })
    } else {
      if (prefill && prefill.name === name && prefill.id === id) {
        setName('')
        setDraft(draftForName(''))
      }
      setPrefill(null)
    }
  }

  const create = () => {
    const src = templates.find(([k]) => k === source)?.[1]
    onCreate(src ? copyTemplate(src, name.trim(), id) : blankTemplate(name.trim(), id))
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
