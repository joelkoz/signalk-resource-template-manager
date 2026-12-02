// Whether the editor holds unsaved changes (REQUIREMENTS §7.8, §7.9), as a
// pure function so it is tested under Node.

export interface DirtyInput {
  tab: 'form' | 'json'
  /** The form's template, pretty-printed without $source / timestamp. */
  working: string
  /** The JSON tab's text. */
  jsonText: string
  /** The template as last saved, pretty-printed; '' when never saved. */
  lastSaved: string
}

/** The JSON text in the same pretty form as `working`, or null when it does not parse. */
function normalised(text: string): string | null {
  try {
    return JSON.stringify(JSON.parse(text), null, 2)
  } catch {
    return null
  }
}

/**
 * Form tab: the working template differs from the saved one. JSON tab: the
 * text differs from the working template (reformatting alone does not count;
 * text that does not parse always does), or the working template is already
 * unsaved.
 */
export function isDirty({ tab, working, jsonText, lastSaved }: DirtyInput): boolean {
  if (working !== lastSaved) return true
  if (tab === 'form') return false
  const json = normalised(jsonText)
  return json === null || json !== working
}
