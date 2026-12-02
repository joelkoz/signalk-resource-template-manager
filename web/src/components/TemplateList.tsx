// List view (REQUIREMENTS §7.2).

import { StoredTemplate } from '../api'
import { IconImage } from './IconImage'

interface Props {
  templates: Array<[string, StoredTemplate]>
  ownKeys: ReadonlySet<string>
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
        <button type="button" onClick={p.onExportAll} disabled={p.ownKeys.size === 0}>Export</button>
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
            const own = p.ownKeys.has(key)
            const count = Object.keys(t.schema?.properties ?? {}).length
            return (
              <li key={key} className="card">
                <IconImage iconRef={typeof t.icon === 'string' ? t.icon : ''} size={40} />
                <div className="card-text">
                  <strong>{t.name}</strong>
                  <code>{t.id}</code>
                  <span className="muted">{count} propert{count === 1 ? 'y' : 'ies'}</span>
                  {!own && <span className="badge">read-only · {t.$source ?? 'other provider'}</span>}
                </div>
                <div className="card-actions">
                  <button type="button" onClick={() => p.onOpen(key)}>{own ? 'Edit' : 'View'}</button>
                  {own && <button type="button" className="danger" onClick={() => p.onDelete(key)}>Delete</button>}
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
