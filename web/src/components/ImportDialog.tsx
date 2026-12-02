// Import (REQUIREMENTS §7.10): classify, confirm, then PUT each accepted item.

import { useState } from 'react'
import { Template } from '../../../src/shared/types'
import { ApiError, saveTemplate } from '../api'
import { classifyImport, ImportItem, parseImport } from '../lib/importExport'
import { Modal } from './Modal'

interface Props {
  ownKeys: ReadonlySet<string>
  foreignKeys: ReadonlySet<string>
  onDone: () => void
  onClose: () => void
}

const STATUS: Record<ImportItem['status'], string> = {
  new: 'New',
  replace: 'Replaces your template',
  conflict: 'Conflicts with another provider’s template (skipped)',
  invalid: 'Invalid'
}

export function ImportDialog({ ownKeys, foreignKeys, onDone, onClose }: Props) {
  const [items, setItems] = useState<ImportItem[] | null>(null)
  const [error, setError] = useState('')
  const [ticked, setTicked] = useState<Set<number>>(new Set())
  const [results, setResults] = useState<Record<number, string>>({})
  const [busy, setBusy] = useState(false)

  const load = async (file: File) => {
    const parsed = parseImport(await file.text())
    if ('error' in parsed && parsed.error) {
      setError(parsed.error)
      setItems(null)
      return
    }
    const classified = classifyImport((parsed as { templates: unknown[] }).templates, ownKeys, foreignKeys)
    setError('')
    setResults({})
    setItems(classified)
    setTicked(new Set(classified.flatMap((it, i) => (it.status === 'new' ? [i] : []))))
  }

  const run = async () => {
    if (!items) return
    setBusy(true)
    const out: Record<number, string> = {}
    for (const i of ticked) {
      try {
        await saveTemplate(items[i].template as Template)
        out[i] = 'Imported'
      } catch (e) {
        out[i] = e instanceof ApiError ? e.message : (e as Error).message
      }
    }
    setResults(out)
    setBusy(false)
    onDone()
  }

  const finished = Object.keys(results).length > 0

  return (
    <Modal
      title="Import templates"
      wide
      onClose={onClose}
      actions={
        <>
          <button type="button" onClick={onClose}>{finished ? 'Close' : 'Cancel'}</button>
          {!finished && (
            <button type="button" className="primary" disabled={!items || ticked.size === 0 || busy} onClick={() => void run()}>
              {busy ? 'Importing…' : `Import ${ticked.size}`}
            </button>
          )}
        </>
      }
    >
      <label className="field" htmlFor="import-file">
        <span className="label">Template file (.json)</span>
        <input id="import-file" type="file" accept=".json,application/json" onChange={(e) => e.target.files?.[0] && void load(e.target.files[0])} />
      </label>
      {error && <p className="error">{error}</p>}
      {items && (
        <ul className="import-list">
          {items.map((it, i) => {
            const selectable = it.status === 'new' || it.status === 'replace'
            return (
              <li key={i}>
                <label className="inline">
                  <input
                    type="checkbox"
                    disabled={!selectable || finished}
                    checked={ticked.has(i)}
                    onChange={(e) => {
                      const next = new Set(ticked)
                      if (e.target.checked) next.add(i)
                      else next.delete(i)
                      setTicked(next)
                    }}
                  />{' '}
                  <strong>{typeof it.template.name === 'string' ? it.template.name : it.key || 'Unnamed'}</strong>{' '}
                  <code>{it.key}</code> — {STATUS[it.status]}
                </label>
                {it.errors.length > 0 && <ul className="error">{it.errors.map((e) => <li key={e}>{e}</li>)}</ul>}
                {results[i] && <div className={results[i] === 'Imported' ? 'ok' : 'error'}>{results[i]}</div>}
              </li>
            )
          })}
        </ul>
      )}
    </Modal>
  )
}
