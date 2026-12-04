// A rendered view as Markdown. It is untrusted: VIEW_MARKDOWN_OPTIONS
// (lib/markdown.ts) says how it is kept safe. Never show it any other way.

import Markdown from 'react-markdown'
import { VIEW_MARKDOWN_OPTIONS } from '../lib/markdown'

export function ViewMarkdown({ markdown }: { markdown: string }) {
  return (
    <div className="view-output">
      <Markdown {...VIEW_MARKDOWN_OPTIONS}>{markdown}</Markdown>
    </div>
  )
}
