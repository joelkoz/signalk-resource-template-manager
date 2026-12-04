import { useCallback, useEffect, useMemo, useState } from 'react'
import { joinKey } from '../../src/shared/key'
import { Template } from '../../src/shared/types'
import { quantityCategories } from '../../src/shared/units'
import * as api from './api'
import { ConfirmDialog, ConfirmRequest } from './components/Modal'
import { Editor } from './components/Editor'
import { ImportDialog } from './components/ImportDialog'
import { NewDialog } from './components/NewDialog'
import { TemplateList } from './components/TemplateList'
import { usageMessage } from './components/usage'
import { ServerData, ServerDataContext } from './context'
import { exportListing } from './lib/importExport'
import { slugify } from './lib/slug'
import { usableListing } from './lib/templates'

interface Listing {
  all: Record<string, api.StoredTemplate>
  own: Set<string>
  /** Keys of listed templates too malformed to show (other providers' data). */
  unusable: string[]
}

interface Editing {
  template: Template
  saved: boolean
  readOnly: boolean
  source?: string
}

const settle = <T,>(p: Promise<T>) => p.then((v) => v, () => undefined)

function download(filename: string, data: unknown) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = filename
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}

export function App() {
  const [listing, setListing] = useState<Listing>({ all: {}, own: new Set(), unusable: [] })
  const [loadError, setLoadError] = useState('')
  const [server, setServer] = useState<ServerData>({
    symbols: [],
    categories: quantityCategories(undefined, undefined),
    activeUnits: undefined,
    unitDefinitions: undefined,
    customUnitDefinitions: undefined
  })
  const [editing, setEditing] = useState<Editing | null>(null)
  const [dialog, setDialog] = useState<'new' | 'import' | null>(null)
  const [confirm, setConfirm] = useState<ConfirmRequest | null>(null)
  const [notice, setNotice] = useState('')

  const reload = useCallback(async () => {
    try {
      // Both are required: the page lists own templates only, so a failed own
      // listing must show an error, never an empty page (the previous listing
      // is kept).
      const [all, own] = await Promise.all([api.listWaypointTemplates(), api.listOwnWaypointTemplates()])
      const { usable, unusable } = usableListing(all)
      setListing({ all: usable, own: new Set(Object.keys(own)), unusable })
      setLoadError('')
    } catch (e) {
      setLoadError(
        e instanceof api.ApiError && e.unauthorized ? e.message : `Cannot list templates: ${(e as Error).message}`
      )
    }
  }, [])

  useEffect(() => {
    void reload()
    void Promise.all([
      settle(api.listSymbols()),
      settle(api.getUnitCategories()),
      settle(api.getCustomUnitCategories()),
      settle(api.getActiveUnitPreferences()),
      settle(api.getUnitDefinitions()),
      settle(api.getCustomUnitDefinitions())
    ]).then(([symbols, core, custom, active, definitions, customDefinitions]) =>
      setServer({
        symbols: symbols ?? [],
        categories: quantityCategories(core, custom),
        activeUnits: active,
        unitDefinitions: definitions,
        customUnitDefinitions: customDefinitions
      })
    )
  }, [reload])

  const entries = useMemo(
    () => Object.entries(listing.all).sort(([, a], [, b]) => String(a.name).localeCompare(String(b.name))),
    [listing.all]
  )
  // Unusable keys still count, so a new template cannot take one of their ids.
  const allKeys = useMemo(
    () => new Set([...Object.keys(listing.all), ...listing.unusable]),
    [listing.all, listing.unusable]
  )
  const foreignKeys = useMemo(() => new Set([...allKeys].filter((k) => !listing.own.has(k))), [allKeys, listing.own])

  const open = (key: string) => {
    const t = listing.all[key]
    const own = listing.own.has(key)
    setEditing({ template: t, saved: true, readOnly: !own, source: t.$source })
  }

  const remove = (key: string) => {
    const t = listing.all[key]
    void usageMessage(t.id).then((usage) =>
      setConfirm({
        title: `Delete “${t.name}”?`,
        confirmLabel: 'Delete template',
        danger: true,
        message: (
          <>
            {usage}
            <p>Existing waypoints keep their data; it is simply no longer described by a template.</p>
          </>
        ),
        onConfirm: () =>
          void api
            .deleteTemplate(key)
            .then(reload)
            .catch((e: Error) => setNotice(e.message))
      })
    )
  }

  // The main page lists this plugin's templates only. Other providers'
  // templates still count as taken ids and can be copied (New → Start from).
  const ownEntries = useMemo(() => entries.filter(([k]) => listing.own.has(k)), [entries, listing.own])
  const ownUnusable = listing.unusable.filter((k) => listing.own.has(k))

  return (
    <ServerDataContext.Provider value={server}>
      {loadError && <p className="error banner" role="alert">{loadError}</p>}
      {ownUnusable.length > 0 && (
        <p className="warning banner">
          {ownUnusable.length === 1 ? '1 template is' : `${ownUnusable.length} templates are`} malformed and not
          shown: {ownUnusable.join(', ')}
        </p>
      )}
      {notice && (
        <p className="error banner" role="alert">
          {notice} <button type="button" className="link" onClick={() => setNotice('')}>Dismiss</button>
        </p>
      )}
      {editing ? (
        <Editor
          key={joinKey(editing.template.resourceType, editing.template.id) + String(editing.saved)}
          template={editing.template}
          saved={editing.saved}
          readOnly={editing.readOnly}
          source={editing.source}
          existingKeys={allKeys}
          onSaved={() => void reload()}
          onClose={() => {
            setEditing(null)
            void reload()
          }}
        />
      ) : (
        <TemplateList
          templates={ownEntries}
          onNew={() => setDialog('new')}
          onImport={() => setDialog('import')}
          onExportAll={() => download('waypoint-templates.json', exportListing(ownEntries.map(([, t]) => t)))}
          onOpen={open}
          onDelete={remove}
          onExport={(key) => download(`${slugify(listing.all[key].name) || 'template'}.json`, exportListing([listing.all[key]]))}
        />
      )}
      {dialog === 'new' && (
        <NewDialog
          templates={entries}
          ownKeys={listing.own}
          existingKeys={allKeys}
          onClose={() => setDialog(null)}
          onCreate={(template) => {
            setDialog(null)
            setEditing({ template, saved: false, readOnly: false })
          }}
        />
      )}
      {dialog === 'import' && (
        <ImportDialog ownKeys={listing.own} foreignKeys={foreignKeys} onDone={() => void reload()} onClose={() => setDialog(null)} />
      )}
      {confirm && <ConfirmDialog request={confirm} onClose={() => setConfirm(null)} />}
    </ServerDataContext.Provider>
  )
}
