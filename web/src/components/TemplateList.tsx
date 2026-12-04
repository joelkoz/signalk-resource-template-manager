// List view (REQUIREMENTS §7.2): this plugin's own templates only.

import { validateTemplate } from '../../../src/shared/validate'
import { StoredTemplate } from '../api'
import { IconImage } from './IconImage'

interface Props {
  /** This plugin's templates; other providers' are not listed. */
  templates: Array<[string, StoredTemplate]>
  onNew: () => void
  onImport: () => void
  onExportAll: () => void
  onOpen: (key: string) => void
  onDelete: (key: string) => void
  onExport: (key: string) => void
}

export function TemplateList(p: Props) {
  return (
    <main className="list">
      <header className="list-bar">
        <h1>Waypoint templates</h1>
        <span className="spacer" />
        <button type="button" className="primary" onClick={p.onNew}>New</button>
        <button type="button" onClick={p.onImport}>Import</button>
        <button type="button" onClick={p.onExportAll} disabled={p.templates.length === 0}>Export</button>
      </header>
      {p.templates.length === 0 ? (
        <div className="empty">
          <p>
            A template defines a kind of waypoint — a marina, an anchorage, a dive site — with its own
            fields, units and icons. Chartplotters that support Structured Waypoints show these fields when
            you create or edit a waypoint of that kind.
          </p>
          <button type="button" className="primary" onClick={p.onNew}>New</button>
        </div>
      ) : (
        <ul className="cards">
          {p.templates.map(([key, t]) => {
            const count = Object.keys(t.schema?.properties ?? {}).length
            // A stored template that breaks a rule added since it was saved
            // (§6.1): listed and editable, but Save stays blocked until fixed.
            const invalid = validateTemplate(key, t).errors.length > 0
            return (
              <li key={key} className="card">
                <IconImage iconRef={typeof t.icon === 'string' ? t.icon : ''} size={40} />
                <div className="card-text">
                  <strong>{t.name}</strong>
                  <code>{t.id}</code>
                  <span className="muted">{count} propert{count === 1 ? 'y' : 'ies'}</span>
                  {invalid && (
                    <span className="badge invalid" title="Open it to see what to fix; it cannot be saved until then">
                      Needs fixing
                    </span>
                  )}
                </div>
                <div className="card-actions">
                  <button type="button" onClick={() => p.onOpen(key)}>Edit</button>
                  <button type="button" className="danger" onClick={() => p.onDelete(key)}>Delete</button>
                  <button type="button" onClick={() => p.onExport(key)}>Export</button>
                </div>
              </li>
            )
          })}
        </ul>
      )}
    </main>
  )
}
