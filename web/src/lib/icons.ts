// The template's `icon` / `icons` members as an editor model (REQUIREMENTS
// §7.6). Patterns (entries with `*`) round-trip only: they keep their
// position and the picker never removes them.

import { isPattern } from '../../../src/shared/glob'
import { Template } from '../../../src/shared/types'

export interface IconsModel {
  mode: 'any' | 'only'
  /** The `icons` list in order, patterns included. */
  entries: string[]
  /** The default icon; '' when none is chosen. */
  icon: string
}

export function iconsFromTemplate(t: Partial<Template>): IconsModel {
  const entries = Array.isArray(t.icons) ? t.icons.filter((e) => typeof e === 'string') : []
  return {
    mode: Array.isArray(t.icons) ? 'only' : 'any',
    entries,
    icon: typeof t.icon === 'string' ? t.icon : ''
  }
}

export function applyIcons<T extends Partial<Template>>(t: T, m: IconsModel): T {
  const out = { ...t }
  if (m.icon) out.icon = m.icon
  else delete out.icon
  if (m.mode === 'only') out.icons = [...m.entries]
  else delete out.icons
  return out
}

export function patterns(m: IconsModel): string[] {
  return m.entries.filter(isPattern)
}

export function concreteEntries(m: IconsModel): string[] {
  return m.entries.filter((e) => !isPattern(e))
}

/** Switching to Any would drop patterns, so it is not allowed while any exist. */
export function canChooseAny(m: IconsModel): boolean {
  return patterns(m).length === 0
}

export function setMode(m: IconsModel, mode: IconsModel['mode']): IconsModel {
  if (mode === m.mode) return m
  if (mode === 'any') {
    return canChooseAny(m) ? { ...m, mode, entries: [] } : m
  }
  return { ...m, mode, entries: m.entries.length > 0 ? m.entries : m.icon ? [m.icon] : [] }
}

export function addEntry(m: IconsModel, ref: string): IconsModel {
  if (m.entries.includes(ref)) return m
  return { ...m, entries: [...m.entries, ref] }
}

export function removeEntry(m: IconsModel, ref: string): IconsModel {
  if (isPattern(ref)) return m
  return {
    ...m,
    entries: m.entries.filter((e) => e !== ref),
    icon: m.icon === ref ? '' : m.icon
  }
}

/** Sets the default icon; with "Only these" it must be one of the concrete entries. */
export function setDefault(m: IconsModel, ref: string): IconsModel {
  if (m.mode === 'only' && !concreteEntries(m).includes(ref)) return m
  return { ...m, icon: ref }
}

export function iconErrors(m: IconsModel): string[] {
  const errors: string[] = []
  if (m.mode === 'only' && concreteEntries(m).length === 0) {
    errors.push('Pick at least one allowed icon')
  }
  if (!m.icon) {
    errors.push('Choose a default icon')
  } else if (m.mode === 'only' && !concreteEntries(m).includes(m.icon)) {
    errors.push('The default icon must be one of the allowed icons')
  }
  return errors
}

/** How a picked symbol is stored: its first `custom:` alias, else its first alias. */
export function preferredAlias(aliases: readonly string[]): string {
  return aliases.find((a) => a.startsWith('custom:')) ?? aliases[0]
}
