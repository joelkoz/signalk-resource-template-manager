// Icon globs (SignalK/signalk-server#3077 §1.3). `*` is the only wildcard.
// An entry containing ":" matches the full `namespace:id` reference; an entry
// without one matches the id part in any namespace (or a bare reference).

function toRegExp(glob: string): RegExp {
  const body = glob
    .split('*')
    .map((part) => part.replace(/[.+?^${}()|[\]\\]/g, '\\$&'))
    .join('.*')
  return new RegExp(`^${body}$`)
}

function idPart(ref: string): string {
  const i = ref.indexOf(':')
  return i < 0 ? ref : ref.slice(i + 1)
}

export function globMatch(entry: string, ref: string): boolean {
  const re = toRegExp(entry)
  return entry.includes(':') ? re.test(ref) : re.test(idPart(ref))
}

export function isPattern(entry: string): boolean {
  return entry.includes('*')
}
