import type { ClubOption } from '../shared/api'
import type { ClubId, ReservationType, Slot } from '../shared/types'

export interface MergedSlot { date: string; start: string; minutes: number; options: ClubOption[] }

export interface DayData { date: string; slots: Slot[] }

export function mergeSlots(days: DayData[], types: Map<string, ReservationType>, courts: number): MergedSlot[] {
  const out: MergedSlot[] = []
  for (const { date, slots } of days) {
    const groups = new Map<string, Map<ClubId, Slot[]>>()
    for (const s of slots) {
      const minutes = types.get(`${s.clubId}:${s.typeId}`)!.durationMinutes
      const key = `${s.start}|${minutes}`
      const g = groups.get(key) ?? new Map<ClubId, Slot[]>()
      g.set(s.clubId, [...(g.get(s.clubId) ?? []), s])
      groups.set(key, g)
    }
    for (const [key, g] of groups) {
      const [start, minutes] = key.split('|')
      const options = [...g].filter(([, c]) => c.length >= courts).map(([clubId, candidates]) => ({ clubId, candidates }))
      if (options.length) out.push({ date, start, minutes: Number(minutes), options })
    }
  }
  return out
}
