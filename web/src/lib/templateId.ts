// Ids the UI creates: `<namespace>:<id>`, entered as two fields
// (REQUIREMENTS §4.1). The id part follows the name until the user types in
// it; both lock at the first save.

import { slugify } from './slug'

export const DEFAULT_NAMESPACE = 'custom'

const NAMESPACE = /^[A-Za-z0-9_-]+$/
// The namespace has its own field, so the id part takes no ":".
const LOCAL_FORBIDDEN = /[\s/\\:\u0000]/

export interface IdDraft {
  namespace: string
  /** The part after the namespace's ":". */
  local: string
  /** True once the user has typed the id; until then it follows the name. */
  localEdited: boolean
}

export function draftForName(name: string, namespace: string = DEFAULT_NAMESPACE): IdDraft {
  return { namespace, local: slugify(name), localEdited: false }
}

/** The draft for an existing id; a bare id gets an empty namespace. */
export function draftFromId(id: string, name: string): IdDraft {
  const i = id.indexOf(':')
  const namespace = i >= 0 ? id.slice(0, i) : ''
  const local = i >= 0 ? id.slice(i + 1) : id
  return { namespace, local, localEdited: local !== slugify(name) }
}

/** The draft after the name changes: the id follows unless the user typed it. */
export function renamed(draft: IdDraft, name: string): IdDraft {
  return draft.localEdited ? draft : { ...draft, local: slugify(name) }
}

export function draftId(draft: IdDraft): string {
  return `${draft.namespace}:${draft.local}`
}

export function namespaceError(namespace: string): string | null {
  if (namespace === '') return 'Enter a namespace'
  if (!NAMESPACE.test(namespace)) return 'The namespace may use only letters, digits, "_" and "-"'
  return null
}

export function localIdError(draft: IdDraft): string | null {
  if (draft.local === '') {
    return draft.localEdited ? 'Enter an id' : 'The template name needs at least one letter or digit, or type an id'
  }
  if (LOCAL_FORBIDDEN.test(draft.local)) return 'The id must not contain spaces, ":", "/" or "\\"'
  return null
}

/** Why the draft cannot be saved, or null. */
export function draftError(draft: IdDraft): string | null {
  return namespaceError(draft.namespace) ?? localIdError(draft)
}
