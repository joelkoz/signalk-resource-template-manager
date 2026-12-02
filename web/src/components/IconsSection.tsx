// Allowed icons (`icons`) and default icon (`icon`), REQUIREMENTS §7.6.

import { useState } from 'react'
import { isPattern } from '../../../src/shared/glob'
import * as M from '../lib/icons'
import { IconImage } from './IconImage'
import { IconPicker } from './IconPicker'

interface Props {
  model: M.IconsModel
  onChange: (m: M.IconsModel) => void
}

export function IconsSection({ model, onChange }: Props) {
  const [picker, setPicker] = useState<'add' | 'default' | null>(null)
  const choices = M.defaultChoices(model)
  const anyAllowed = M.canChooseAny(model)
  const effect =
    model.mode === 'any'
      ? 'Waypoints may use any icon.'
      : model.entries.length === 1
        ? 'Waypoints always use this icon.'
        : 'Waypoints choose from these icons.'

  return (
    <fieldset className="icons">
      <legend>Icons</legend>
      <div role="radiogroup" aria-label="Allowed icons" className="inline-group">
        <label className="inline">
          <input
            type="radio"
            name="icons-mode"
            checked={model.mode === 'any'}
            disabled={!anyAllowed}
            onChange={() => onChange(M.setMode(model, 'any'))}
          />{' '}
          Any icon
        </label>
        <label className="inline">
          <input
            type="radio"
            name="icons-mode"
            checked={model.mode === 'only'}
            onChange={() => onChange(M.setMode(model, 'only'))}
          />{' '}
          Only these
        </label>
      </div>
      {!anyAllowed && <p className="hint">This template has icon patterns; remove them in the JSON tab to allow any icon.</p>}
      <p className="hint">{effect}</p>

      {model.mode === 'only' && (
        <>
          <ul className="chips">
            {model.entries.map((ref) =>
              isPattern(ref) ? (
                <li key={ref} className="chip chip-pattern" title="Pattern: edit in JSON">
                  <code>{ref}</code> <span className="muted">pattern, edit in JSON</span>
                </li>
              ) : (
                <li key={ref} className="chip">
                  <IconImage iconRef={ref} size={24} /> <code>{ref}</code>
                  <button type="button" className="link" aria-label={`Remove ${ref}`} onClick={() => onChange(M.removeEntry(model, ref))}>
                    ✕
                  </button>
                </li>
              )
            )}
          </ul>
          <button type="button" onClick={() => setPicker('add')}>Add icon…</button>
        </>
      )}

      <div className="field">
        <span className="label">Default icon (required)</span>
        <p className="hint">What a chartplotter that does not know this template draws.</p>
        {model.mode === 'only' ? (
          choices.length === 0 ? (
            <p className="muted">
              {model.entries.length === 0
                ? 'Add an allowed icon first.'
                : 'The allowed list holds only patterns: add an icon to it to choose a default.'}
            </p>
          ) : (
            <div className="icon-row" role="radiogroup" aria-label="Default icon">
              {choices.map((ref) => (
                <button
                  type="button"
                  key={ref}
                  role="radio"
                  aria-checked={model.icon === ref}
                  className={`icon-choice${model.icon === ref ? ' selected' : ''}`}
                  onClick={() => onChange(M.setDefault(model, ref))}
                >
                  <IconImage iconRef={ref} />
                  <code>{ref}</code>
                </button>
              ))}
            </div>
          )
        ) : (
          <div className="icon-row">
            {model.icon ? <IconImage iconRef={model.icon} /> : null}
            <code>{model.icon || 'none'}</code>
            <button type="button" onClick={() => setPicker('default')}>Choose…</button>
          </div>
        )}
      </div>

      {picker && (
        <IconPicker
          title={picker === 'add' ? 'Add an allowed icon' : 'Choose the default icon'}
          onClose={() => setPicker(null)}
          onPick={(ref) => {
            if (picker === 'add') {
              let next = M.addEntry(model, ref)
              if (!next.icon) next = M.setDefault(next, ref)
              onChange(next)
            } else {
              onChange(M.setDefault(model, ref))
            }
          }}
        />
      )}
    </fieldset>
  )
}
