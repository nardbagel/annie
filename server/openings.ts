import { clubById } from './clubs/index.ts'
import type { ClubOption } from './booking.ts'
import type { OpenTime, OpenTimes } from '../shared/api.ts'
import type { ClubId, Court, ReservationType, Slot, Sport } from '../shared/types.ts'

interface OpenSlot extends Slot { minutes: number }

const typesFor = async (clubId: ClubId, sport: Sport) => (await clubById[clubId].listReservationTypes()).filter((t) => t.sport === sport)

async function openAt(clubId: ClubId, date: string, types: ReservationType[]): Promise<OpenSlot[]> {
  const perType = await Promise.all(types.map(async (t) =>
    (await clubById[clubId].getAvailability(date, t.id)).map((s) => ({ ...s, minutes: t.durationMinutes }))))
  return perType.flat()
}

const courtsFor = (courts: Court[], sport: Sport) => courts.filter((c) => c.sports.includes(sport))

export async function openTimes(dates: string[], sport: Sport, clubIds: ClubId[], courts: number): Promise<OpenTimes> {
  const read = await Promise.allSettled(clubIds.map(async (id) => {
    const [types, clubCourts] = await Promise.all([typesFor(id, sport), clubById[id].listCourts()])
    const days = await Promise.all(dates.map(async (date) => ({ date, slots: await openAt(id, date, types) })))
    return { id, lengths: types.map((t) => t.durationMinutes), courts: courtsFor(clubCourts, sport).length, days }
  }))
  const up = read.flatMap((r) => (r.status === 'fulfilled' ? [r.value] : []))
  const down = clubIds.filter((_, i) => read[i].status === 'rejected')

  const groups = new Map<string, OpenTime & { free: Map<ClubId, number> }>()
  for (const club of up) for (const { date, slots } of club.days) for (const s of slots) {
    const key = `${date}|${Date.parse(s.start)}|${s.minutes}`
    const g = groups.get(key) ?? { date, start: s.start, minutes: s.minutes, clubs: [], free: new Map() }
    g.free.set(club.id, (g.free.get(club.id) ?? 0) + 1)
    groups.set(key, g)
  }
  const maxCourts = Math.max(1, ...up.map((c) => c.courts))
  const wanted = Math.min(courts, maxCourts)
  const times = [...groups.values()]
    .map(({ free, ...t }) => ({ ...t, clubs: [...free].filter(([, n]) => n >= wanted).map(([id]) => id) }))
    .filter((t) => t.clubs.length)
    .sort((a, b) => Date.parse(a.start) - Date.parse(b.start) || a.minutes - b.minutes)

  return {
    times,
    lengths: [...new Set(up.flatMap((c) => c.lengths))].sort((a, b) => a - b),
    maxCourts,
    down,
  }
}

function rankOptions(options: ClubOption[], flexibility: Map<ClubId, number>): ClubOption[] {
  return options.toSorted((a, b) => flexibility.get(a.clubId)! - flexibility.get(b.clubId)! || b.candidates.length - a.candidates.length)
}

export async function optionsFor(date: string, start: string, minutes: number, sport: Sport, clubIds: ClubId[], courts: number): Promise<ClubOption[]> {
  const at = Date.parse(start)
  const read = await Promise.allSettled(clubIds.map(async (clubId) => {
    const [slots, clubCourts] = await Promise.all([typesFor(clubId, sport).then((types) => openAt(clubId, date, types)), clubById[clubId].listCourts()])
    const candidates: Slot[] = slots.filter((s) => Date.parse(s.start) === at && s.minutes === minutes)
    return { option: { clubId, candidates }, flexibility: Math.max(0, ...courtsFor(clubCourts, sport).map((c) => c.sports.length)) }
  }))
  const up = read.flatMap((r) => (r.status === 'fulfilled' && r.value.option.candidates.length >= courts ? [r.value] : []))
  return rankOptions(up.map((u) => u.option), new Map(up.map((u) => [u.option.clubId, u.flexibility])))
}
