// Template views (#3407 §1.7): the rules come from signalk-template-views,
// the reference implementation, so the provider, the editor and every
// chartplotter that uses the package agree on them. This module only words
// its findings for people and says which view each one belongs to.

import { validateViews } from 'signalk-template-views'

/** The view names #3407 §1.7 defines, which the editor has a box for. */
export const VIEW_NAMES = ['detail', 'summary'] as const
export type ViewName = (typeof VIEW_NAMES)[number]

export interface ViewIssue {
  /** The view the issue is in; absent when it is about `views` itself. */
  view?: string
  /** The issue in words, without the view's name. */
  message: string
}

export interface ViewProblems {
  errors: ViewIssue[]
  warnings: ViewIssue[]
}

/** "Detail view" for a defined name, `View "x"` for any other. */
export function viewLabel(view: string): string {
  return (VIEW_NAMES as readonly string[]).includes(view)
    ? `${view.charAt(0).toUpperCase()}${view.slice(1)} view`
    : `View ${JSON.stringify(view)}`
}

/** The issue as one line, naming its view: what the validator reports. */
export function viewIssueText(issue: ViewIssue): string {
  return issue.view === undefined ? issue.message : `${viewLabel(issue.view)}: ${issue.message}`
}

// The package's path is `views` (about `views` itself), `views.<name>` (a
// view that is not an object) or `views.<name>.text` / `.format` (every other
// issue). A view name may itself contain dots, even end in `.text`, so the
// issue's code says which shape the path has.
function viewOfPath(path: string, code: string): string | undefined {
  if (!path.startsWith('views.')) return undefined
  const rest = path.slice('views.'.length)
  return code === 'view-not-object' ? rest : rest.replace(/\.(text|format)$/, '')
}

// Some of the package's messages already name the view (`view "x" must be an
// object`); the label says that, so it is cut from the message.
function issueFrom({ path, code, message }: { path: string; code: string; message: string }): ViewIssue {
  const view = viewOfPath(path, code)
  if (view === undefined) return { message }
  const named = `view ${JSON.stringify(view)} `
  const text = message.startsWith(named) ? message.slice(named.length) : message
  return { view, message: text }
}

/**
 * The errors and warnings for a template's `views` member (#3407 §1.7,
 * §1.9). Errors reject the template; warnings do not. An absent `views` has
 * neither. Never throws.
 */
export function viewProblems(template: Record<string, unknown>): ViewProblems {
  const result = validateViews(template)
  return { errors: result.errors.map(issueFrom), warnings: result.warnings.map(issueFrom) }
}
