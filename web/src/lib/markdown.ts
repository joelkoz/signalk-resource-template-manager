// How the Preview shows a rendered view (REQUIREMENTS §7.4, Views).
//
// Rendered views are untrusted (#3407 §1.7): their text comes from whoever
// published the template, and `{{{x}}}` inserts waypoint data unchanged.
// react-markdown builds React elements, never HTML strings: raw HTML in the
// Markdown is dropped (`skipHtml`), and link and image URLs pass its default
// filter, which empties `javascript:` and other unsafe schemes. A link or
// image left without a URL renders as plain text. Kept here, apart from the
// component, so the tests render with exactly these options.

import { fromMarkdown } from 'mdast-util-from-markdown'
import { gfmFromMarkdown } from 'mdast-util-gfm'
import { gfm } from 'micromark-extension-gfm'
import { createElement } from 'react'
import type { Options } from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { MdNode, plainText } from './views'

export const VIEW_MARKDOWN_OPTIONS: Readonly<Omit<Options, 'children'>> = {
  remarkPlugins: [remarkGfm],
  skipHtml: true,
  components: {
    a: ({ node: _node, href, children, ...props }) =>
      href
        ? createElement('a', { ...props, href, target: '_blank', rel: 'noopener noreferrer' }, children)
        : createElement('span', null, children),
    img: ({ node: _node, src, alt, ...props }) =>
      src ? createElement('img', { ...props, src, alt }) : createElement('span', null, alt ?? '')
  }
}

/** Markdown as one line of plain text, the way a chartplotter may show a summary. */
export function markdownLine(markdown: string): string {
  try {
    return plainText(fromMarkdown(markdown, { extensions: [gfm()], mdastExtensions: [gfmFromMarkdown()] }) as MdNode)
  } catch {
    return markdown.replace(/\s+/g, ' ').trim()
  }
}
