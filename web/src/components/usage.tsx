import { ReactNode } from 'react'
import { countWaypointsUsing } from '../api'

/** The change-safety sentence about waypoints using a template (REQUIREMENTS §7.9). */
export async function usageMessage(id: string): Promise<ReactNode> {
  try {
    const n = await countWaypointsUsing(id)
    if (n === 0) return <p>No waypoints the server lists use this template.</p>
    return (
      <p>
        At least <strong>{n}</strong> waypoint{n === 1 ? '' : 's'} use{n === 1 ? 's' : ''} this template.
      </p>
    )
  } catch {
    return <p>The number of waypoints using this template is unavailable.</p>
  }
}
