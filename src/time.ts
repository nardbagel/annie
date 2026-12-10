import { useCallback, useSyncExternalStore } from 'react'

export const TZ = 'America/Denver'

export const today = () => new Date().toLocaleDateString('en-CA', { timeZone: TZ })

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
