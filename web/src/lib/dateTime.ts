// Date and time fields (`type: "string", format: "date-time"`): an RFC 3339
// timestamp, shown in the user's local time the way a chartplotter lists it.

const RFC3339 =
  /^(\d{4})-(\d{2})-(\d{2})[Tt ](\d{2}):(\d{2}):(\d{2})(\.\d+)?([Zz]|[+-]\d{2}:\d{2})$/

/**
 * The instant an RFC 3339 date-time names, in ms, or null. Stricter than
 * `Date.parse`, which accepts other shapes and rolls 30 February into March.
 */
export function parseDateTime(value: string): number | null {
  const m = RFC3339.exec(value)
  if (!m) return null
  const [year, month, day, hour, minute, second] = m.slice(1, 7).map(Number)
  if (month < 1 || month > 12 || hour > 23 || minute > 59 || second > 60) return null
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate()
  if (day < 1 || day > daysInMonth) return null
  const ms = Date.parse(value.replace(' ', 'T'))
  return Number.isNaN(ms) ? null : ms
}

/** A date-time in local date and time; anything else exactly as stored. */
export function formatDateTime(value: string): string {
  const ms = parseDateTime(value)
  return ms === null ? value : new Date(ms).toLocaleString()
}
