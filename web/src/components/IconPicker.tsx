// Picker over the built-in icons and the Symbols API (REQUIREMENTS §7.6).

import { useState } from 'react'
import { useServerData } from '../context'
import { BUILTIN_ICONS } from '../lib/builtinIcons'
import { preferredAlias } from '../lib/icons'
import { IconImage } from './IconImage'
import { Modal } from './Modal'

interface Props {
  title: string
  onPick: (ref: string) => void
  onClose: () => void
}

export function IconPicker({ title, onPick, onClose }: Props) {
  const { symbols } = useServerData()
  const [showAll, setShowAll] = useState(false)
  const shown = symbols.filter((s) => showAll || (s.roles ?? []).includes('waypoint'))
  const pick = (ref: string) => {
    onPick(ref)
    onClose()
  }
  return (
    <Modal title={title} onClose={onClose} wide actions={<button type="button" onClick={onClose}>Close</button>}>
      <h3>Built-in icons</h3>
      <div className="icon-grid">
        {BUILTIN_ICONS.map((icon) => (
          <button type="button" key={icon.id} className="icon-choice" onClick={() => pick(icon.id)}>
            <IconImage iconRef={icon.id} />
            <span>{icon.label}</span>
          </button>
        ))}
      </div>
      <h3>Symbols</h3>
      <label className="inline">
        <input type="checkbox" checked={showAll} onChange={(e) => setShowAll(e.target.checked)} /> Show all
        symbols, not only waypoint symbols
      </label>
      {shown.length === 0 ? (
        <p className="muted">No {showAll ? '' : 'waypoint '}symbols on this server.</p>
      ) : (
        <div className="icon-grid">
          {shown.map((s) => {
            const ref = preferredAlias(s.alias)
            return (
              <button type="button" key={s.alias.join('|')} className="icon-choice" onClick={() => pick(ref)}>
                <IconImage iconRef={ref} />
                <span>{s.name || ref}</span>
                <code>{ref}</code>
              </button>
            )
          })}
        </div>
      )}
    </Modal>
  )
}
