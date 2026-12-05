// The Preview popup's Input and Output tabs (REQUIREMENTS §7.4): which tab
// opens first, the tab bar's keyboard model and the ids that tie each tab to
// its panel. DOM-free, so node --test covers it.

export type PreviewTab = 'input' | 'output'

/** The tabs in bar order, left to right. */
export const PREVIEW_TABS: readonly PreviewTab[] = ['input', 'output']

export const PREVIEW_TAB_LABELS: Record<PreviewTab, string> = { input: 'Input', output: 'Output' }

/**
 * The tab the first opening shows. Output is what the popup is for; with no
 * values yet it shows the empty-view notice and Fill in sample values.
 */
export const DEFAULT_PREVIEW_TAB: PreviewTab = 'output'

/**
 * The tab a key pressed on the tab bar moves to, or null for a key the bar
 * leaves alone. Arrows wrap; Home and End go to the first and last tab
 * (WAI-ARIA tabs pattern, automatic activation).
 */
export function tabForKey<T>(tabs: readonly T[], current: T, key: string): T | null {
  if (tabs.length === 0) return null
  const at = Math.max(0, tabs.indexOf(current))
  switch (key) {
    case 'ArrowRight':
      return tabs[(at + 1) % tabs.length]
    case 'ArrowLeft':
      return tabs[(at - 1 + tabs.length) % tabs.length]
    case 'Home':
      return tabs[0]
    case 'End':
      return tabs[tabs.length - 1]
    default:
      return null
  }
}

/** The id of a tab's button; its panel is labelled by it. */
export const previewTabId = (tab: PreviewTab) => `preview-tab-${tab}`

/** The id of a tab's panel; its button controls it. */
export const previewPanelId = (tab: PreviewTab) => `preview-panel-${tab}`
