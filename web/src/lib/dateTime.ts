// Date and time fields (`type: "string", format: "date-time"`): an RFC 3339
// timestamp, shown in the user's local time the way a chartplotter lists it.
// The parse matches Freeboard-SK's, so the preview shows a value as a local
// date exactly when Freeboard-SK does.

const RFC3339 =
  /^(\d{4})-(\d{2})-(\d{2})T([01]\d|2[0-3]):[0-5]\d:[0-5]\d(\.\d+)?(Z|[+-]([01]\d|2[0-3]):[0-5]\d)$/i

/**
 * The instant an RFC 3339 date-time names, in ms, or null. Stricter than
 * `Date.parse`, which accepts other shapes and rolls 30 February into March.
 */
export function parseDateTime(value: string): number | null {
  const m = RFC3339.exec(value)
  if (!m) return null
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])]
  const day = new Date(Date.UTC(y, mo - 1, d))
  if (day.getUTCMonth() !== mo - 1 || day.getUTCDate() !== d) return null
  const ms = Date.parse(value.toUpperCase())
  return Number.isFinite(ms) ? ms : null
}

/** A date-time in local date and time; anything else exactly as stored. */
export function formatDateTime(value: string): string {
  const ms = parseDateTime(value)
  return ms === null ? value : new Date(ms).toLocaleString()
}
