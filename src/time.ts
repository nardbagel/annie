import { useCallback, useSyncExternalStore } from 'react'

export const TZ = 'America/Denver'

const MS_PER_MIN = 60_000

export const minutesMs = (min: number) => min * MS_PER_MIN

export const dateOf = (at: string | number) => new Date(at).toLocaleDateString('en-CA', { timeZone: TZ })

export const today = () => dateOf(Date.now())

export const addMinutes = (iso: string, min: number) => new Date(Date.parse(iso) + min * MS_PER_MIN).toISOString()

export const minutesBetween = (startIso: string, endIso: string) => (Date.parse(endIso) - Date.parse(startIso)) / MS_PER_MIN

export const addDays = (date: string, n: number) => {
  const d = new Date(`${date}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}

export const dayLabel = (date: string) => {
  const d = new Date(`${date}T12:00:00Z`)
  return { dow: d.toLocaleDateString('en-US', { weekday: 'short', timeZone: 'UTC' }), dom: d.getUTCDate() }
}

export const minutesOfDay = (iso: string) => {
  const [h, m] = new Date(iso).toLocaleTimeString('en-GB', { timeZone: TZ, hour12: false }).split(':').map(Number)
  return h * 60 + m
}

export const clock = (min: number) => {
  const h = Math.floor(min / 60), m = min % 60
  return `${((h + 11) % 12) + 1}${m ? `:${String(m).padStart(2, '0')}` : ''} ${h < 12 ? 'am' : 'pm'}`
}

export const timeOf = (iso: string) => clock(minutesOfDay(iso))

export const dayOf = (iso: string) =>
  new Date(iso).toLocaleDateString('en-US', { timeZone: TZ, weekday: 'short', month: 'short', day: 'numeric' })

let now = Date.now()
const readNow = () => now

export function useNow(intervalMs = 30_000) {
  const subscribe = useCallback((onTick: () => void) => {
    now = Date.now()
    const id = setInterval(() => { now = Date.now(); onTick() }, intervalMs)
    return () => clearInterval(id)
  }, [intervalMs])
  return useSyncExternalStore(subscribe, readNow)
}
