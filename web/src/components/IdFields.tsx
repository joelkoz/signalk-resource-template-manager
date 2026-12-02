// Namespace and id inputs for a template that has not been saved yet
// (REQUIREMENTS §4.1, §7.3, §7.4).

import { IdDraft } from '../lib/templateId'

interface Props {
  /** Prefix for the input ids, unique on the page. */
  idPrefix: string
  draft: IdDraft
  onChange: (draft: IdDraft) => void
}

export function IdFields({ idPrefix, draft, onChange }: Props) {
  return (
    <div className="id-fields">
      <label className="field" htmlFor={`${idPrefix}-namespace`}>
        <span className="label">Namespace</span>
        <input
          id={`${idPrefix}-namespace`}
          value={draft.namespace}
          spellCheck={false}
          autoCapitalize="off"
          onChange={(e) => onChange({ ...draft, namespace: e.target.value })}
        />
      </label>
      <span className="id-colon" aria-hidden="true">:</span>
      <label className="field" htmlFor={`${idPrefix}-id`}>
        <span className="label">Id</span>
        <input
          id={`${idPrefix}-id`}
          value={draft.local}
          spellCheck={false}
          autoCapitalize="off"
          onChange={(e) => onChange({ ...draft, local: e.target.value, localEdited: true })}
        />
      </label>
    </div>
  )
}
