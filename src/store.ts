// One JSON file per template under <dataDir>/templates/, named by the SHA-256
// of the resource key: keys contain ":" (invalid on Windows) and are
// case-sensitive (they would collide on case-insensitive file systems).
// Everything is loaded at start and served from memory.

import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { withoutBuiltinRequired } from './shared/builtins'
import { Template } from './shared/types'
import { validateTemplate } from './shared/validate'

export interface StoredTemplate {
  key: string
  timestamp: string
  template: Template
}

/** The file-system calls a write makes; replaceable in tests. */
export interface WriteOps {
  writeFileSync: (file: string, data: string) => void
  renameSync: (from: string, to: string) => void
}

const defaultOps: WriteOps = {
  // Flushed before the rename: on a power cut (common on boats) a renamed but
  // unflushed file can come back empty, and the template would be lost.
  writeFileSync: (file, data) => {
    const fd = fs.openSync(file, 'w')
    try {
      fs.writeFileSync(fd, data, 'utf8')
      fs.fsyncSync(fd)
    } finally {
      fs.closeSync(fd)
    }
  },
  renameSync: (from, to) => fs.renameSync(from, to)
}

export function fileNameFor(key: string): string {
  return `${crypto.createHash('sha256').update(key, 'utf8').digest('hex')}.json`
}

function isStoredTemplate(v: unknown): v is StoredTemplate {
  if (typeof v !== 'object' || v === null) return false
  const s = v as Record<string, unknown>
  return (
    typeof s.key === 'string' &&
    typeof s.timestamp === 'string' &&
    typeof s.template === 'object' &&
    s.template !== null &&
    !Array.isArray(s.template)
  )
}

export class TemplateStore {
  private readonly dir: string
  private readonly entries = new Map<string, StoredTemplate>()
  private readonly ops: WriteOps

  constructor(
    dataDir: string,
    onError: (message: string) => void = () => {},
    ops: Partial<WriteOps> = {}
  ) {
    this.dir = path.join(dataDir, 'templates')
    this.ops = { ...defaultOps, ...ops }
    fs.mkdirSync(this.dir, { recursive: true })
    this.load(onError)
  }

  private load(onError: (message: string) => void): void {
    for (const name of fs.readdirSync(this.dir).sort()) {
      if (!name.endsWith('.json')) continue
      const file = path.join(this.dir, name)
      let parsed: unknown
      try {
        parsed = JSON.parse(fs.readFileSync(file, 'utf8'))
      } catch (e) {
        onError(`skipping ${name}: ${(e as Error).message}`)
        continue
      }
      if (!isStoredTemplate(parsed)) {
        onError(`skipping ${name}: not a stored template`)
        continue
      }
      if (fileNameFor(parsed.key) !== name) {
        onError(`skipping ${name}: its key "${parsed.key}" does not match the file name`)
        continue
      }
      // A hand-edited or copied-in file, or one stored before built-in
      // overrides could not mark fields required: keep serving it, without
      // `required`. Loading never writes; the next save drops it from disk.
      const { template, stripped } = withoutBuiltinRequired(parsed.template)
      if (stripped.length > 0) {
        onError(
          `${parsed.key}: ignoring required (${stripped.join(', ')}); fields of a built-in waypoint type are always optional. The next save of this template removes it from the file`
        )
      }
      // A template stored before a rule existed (a property name outside
      // #3407 §1.8, say) is still served as it is: never drop data the editor
      // did not write. Writes are validated, so it cannot be saved until fixed.
      const { errors } = validateTemplate(parsed.key, template)
      if (errors.length > 0) {
        onError(`${parsed.key}: ${errors.join('; ')}. It is still served, but cannot be saved until fixed`)
      }
      this.entries.set(parsed.key, { ...parsed, template })
    }
  }

  list(): StoredTemplate[] {
    return [...this.entries.values()].map((e) => structuredClone(e))
  }

  get(key: string): StoredTemplate | undefined {
    const e = this.entries.get(key)
    return e ? structuredClone(e) : undefined
  }

  get size(): number {
    return this.entries.size
  }

  /** Creates or replaces a template; the timestamp always moves forward. */
  put(key: string, template: Template): StoredTemplate {
    const previous = this.entries.get(key)
    let now = Date.now()
    // A hand-edited, unparseable timestamp is ignored rather than turned into
    // an invalid date that would make every later write throw.
    const before = previous ? Date.parse(previous.timestamp) : NaN
    if (Number.isFinite(before)) now = Math.max(now, before + 1)
    const entry: StoredTemplate = {
      key,
      timestamp: new Date(now).toISOString(),
      template: structuredClone(template)
    }
    const final = path.join(this.dir, fileNameFor(key))
    const tmp = `${final}.${process.pid}.${crypto.randomUUID()}.tmp`
    try {
      this.ops.writeFileSync(tmp, JSON.stringify(entry, null, 2))
      this.ops.renameSync(tmp, final)
    } catch (e) {
      fs.rmSync(tmp, { force: true })
      throw e
    }
    this.entries.set(key, entry)
    return structuredClone(entry)
  }

  /** Removes a template; false when the key is unknown. */
  delete(key: string): boolean {
    if (!this.entries.has(key)) return false
    fs.rmSync(path.join(this.dir, fileNameFor(key)), { force: true })
    this.entries.delete(key)
    return true
  }
}
