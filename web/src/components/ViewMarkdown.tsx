// Rendered views are untrusted (#3407 §1.7): their text comes from whoever
// published the template, and `{{{x}}}` inserts waypoint data unchanged.
// react-markdown builds React elements, never HTML strings: raw HTML in the
// Markdown is dropped (`skipHtml`), and link and image URLs pass its default
// filter, which removes `javascript:` and other unsafe schemes.

import { fromMarkdown } from 'mdast-util-from-markdown'
import { gfmFromMarkdown } from 'mdast-util-gfm'
import { gfm } from 'micromark-extension-gfm'
import Markdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { MdNode, plainText } from '../lib/views'

export function ViewMarkdown({ markdown }: { markdown: string }) {
  return (
    <div className="view-output">
      <Markdown
        remarkPlugins={[remarkGfm]}
        skipHtml
        components={{
          a: ({ node: _node, ...props }) => <a {...props} target="_blank" rel="noopener noreferrer" />
        }}
      >
        {markdown}
      </Markdown>
    </div>
  )
}

/** Markdown as one line of plain text, the way a chartplotter may show a summary. */
export function markdownLine(markdown: string): string {
  try {
    return plainText(fromMarkdown(markdown, { extensions: [gfm()], mdastExtensions: [gfmFromMarkdown()] }) as MdNode)
  } catch {
    return markdown.replace(/\s+/g, ' ').trim()
  }
}
