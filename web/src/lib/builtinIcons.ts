// Freeboard-SK's built-in waypoint icons, stored in templates as bare ids
// (shared vocabulary). The SVGs in ../icons are copies used only for previews
// (see ../icons/NOTICE.md).

export interface BuiltinIcon {
  id: string
  label: string
  scale: number
  anchor: [number, number]
}

const POI: Array<[string, string]> = [
  ['anchorage', 'Anchorage'],
  ['boatramp', 'Boat ramp'],
  ['bridge', 'Bridge'],
  ['business', 'Business'],
  ['dam', 'Dam'],
  ['dive-site', 'Dive site'],
  ['dock', 'Dock'],
  ['ferry', 'Ferry'],
  ['fuel', 'Fuel'],
  ['hazard', 'Hazard'],
  ['inlet', 'Inlet'],
  ['lock', 'Lock'],
  ['marina', 'Marina'],
  ['navigation-structure', 'Navigation structure'],
  ['notice-to-mariners', 'Notice to mariners'],
  ['radio-call-point', 'Radio call point'],
  ['transhipment-dock', 'Transhipment dock'],
  ['tunnel', 'Tunnel'],
  ['turning-basin', 'Turning basin'],
  ['waterway-guage', 'Waterway gauge']
]

export const BUILTIN_ICONS: readonly BuiltinIcon[] = [
  { id: 'waypoint', label: 'Waypoint', scale: 1, anchor: [12, 24] },
  ...POI.map(([id, label]) => ({ id, label, scale: 0.65, anchor: [1, 37] as [number, number] }))
]

export function isBuiltinIcon(ref: string): boolean {
  return BUILTIN_ICONS.some((i) => i.id === ref)
}
