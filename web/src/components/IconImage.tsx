// Preview of a symbol reference (REQUIREMENTS §7.6 "Preview images"). Images
// always load through <img src>; SVG markup is never injected.

import { SymbolResource } from '../api'
import { useServerData } from '../context'
import { isBuiltinIcon } from '../lib/builtinIcons'

const builtinUrls = import.meta.glob('../icons/*.svg', {
  eager: true,
  query: '?url',
  import: 'default'
}) as Record<string, string>

function builtinUrl(id: string): string | undefined {
  return builtinUrls[`../icons/${id}.svg`]
}

function findByAlias(symbols: SymbolResource[], alias: string): SymbolResource | undefined {
  return symbols.find((s) => s.alias.includes(alias))
}

export function resolveIconUrl(ref: string, symbols: SymbolResource[]): string | undefined {
  if (isBuiltinIcon(ref)) {
    return findByAlias(symbols, `fsk:${ref}`)?.url ?? builtinUrl(ref)
  }
  if (ref.includes(':')) return findByAlias(symbols, ref)?.url
  const matches = symbols.filter((s) => s.alias.some((a) => a.slice(a.indexOf(':') + 1) === ref))
  return matches.length === 1 ? matches[0].url : undefined
}

export function IconImage({ iconRef, size = 32 }: { iconRef: string; size?: number }) {
  const { symbols } = useServerData()
  const url = iconRef ? resolveIconUrl(iconRef, symbols) : undefined
  if (!url) {
    return (
      <span className="icon-missing" style={{ width: size, height: size }} title={iconRef || 'No icon'}>
        ?
      </span>
    )
  }
  return <img className="icon-img" src={url} width={size} height={size} alt={iconRef} title={iconRef} />
}
