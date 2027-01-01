/**
 * Where the alarm band goes. Whoever watches the ships puts it here once, and every
 * page shows it on top, so no page has to know that the horn of another ship has sounded.
 */
import { createContext, useContext, type ReactNode } from 'react'

export const AlarmSlot = createContext<ReactNode>(null)

/** The band, or null while there is nothing to warn about. It belongs right inside the outermost element of the page. */
export const useAlarm = () => useContext(AlarmSlot)
