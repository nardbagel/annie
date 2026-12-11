import { QueryClient, queryOptions, useMutation, useQueries, useQuery, useQueryClient } from '@tanstack/react-query'
import { clubById, clubs, type ClubId, type ReservationType, type Slot, type Sport } from './clubs'
import { bookAnywhere, cancelGroup, loadBookings, type AskIdentity, type BookingRecord, type ClubOption, type Person } from './booking'
import { digits } from './clubs/util'
import type { DayData } from './slots'
import { dateOf, minutesMs } from './time'


export { NotEnoughCourtsError, SlotInPastError, rankOptions } from './booking'

export const directory = clubs.map(({ id, name }) => ({ id, name }))
export const clubName = (id: ClubId) => clubById[id].name

export const queryClient = new QueryClient({
  defaultOptions: { queries: { staleTime: 0, gcTime: minutesMs(30), refetchOnWindowFocus: true } },
})

export const q = {
  courts: (club: ClubId) => queryOptions({
    queryKey: ['courts', club], queryFn: () => clubById[club].listCourts(),
  }),
  types: (club: ClubId) => queryOptions({
    queryKey: ['types', club], queryFn: () => clubById[club].listReservationTypes(),
  }),
  availability: (club: ClubId, date: string, typeId: string) => queryOptions({
    queryKey: ['availability', club, date, typeId], queryFn: () => clubById[club].getAvailability(date, typeId),
  }),
  schedule: (club: ClubId, date: string) => queryOptions({
    queryKey: ['schedule', club, date], queryFn: () => clubById[club].getSchedule(date),
  }),
  ourBookings: () => queryOptions({
    queryKey: ['our-bookings'], queryFn: loadBookings,
  }),
  myBookings: (phone: string) => queryOptions({
    queryKey: ['my-bookings', digits(phone)], queryFn: () => upcomingFor(phone),
  }),
}

export function upcomingFor(phone: string): BookingRecord[][] {
  const p = digits(phone)
  const now = Date.now()
  const groups = new Map<string, BookingRecord[]>()
  for (const b of loadBookings()) {
    if (b.status !== 'confirmed' || b.phone !== p || Date.parse(b.end) < now) continue
    groups.set(b.groupId, [...(groups.get(b.groupId) ?? []), b])
  }
  return [...groups.values()].sort((a, b) => a[0].start.localeCompare(b[0].start))
}

export interface Week {
  days: DayData[]
  types: Map<string, ReservationType>
  maxCourts: number
  flexibility: Record<string, number>
}

export function useWeek(dates: string[], sport: Sport, only: ClubId[]) {
  const ids = clubs.filter((c) => only.includes(c.id)).map((c) => c.id)
  const meta = useQueries({ queries: ids.flatMap((id) => [q.courts(id), q.types(id)]) })
  const metaReady = meta.every((m) => m.data)
  const perClub = ids.map((id, i) => ({
    id,
    courts: (meta[i * 2].data as Awaited<ReturnType<typeof clubById[ClubId]['listCourts']>> | undefined)?.filter((c) => c.sports.includes(sport)) ?? [],
    types: (meta[i * 2 + 1].data as ReservationType[] | undefined)?.filter((t) => t.sport === sport) ?? [],
  }))
  const avail = useQueries({
    queries: perClub.flatMap((c) => dates.flatMap((date) => c.types.map((t) => q.availability(c.id, date, t.id)))),
  })

  const loading = !metaReady || avail.some((a) => a.isPending)
  const fetching = avail.some((a) => a.isFetching)
  const error = [...meta, ...avail].find((r) => r.error)?.error

  const slotsByDay = new Map<string, Slot[]>(dates.map((d) => [d, []]))
  for (const a of avail) for (const s of a.data ?? []) {
    const date = dates.find((d) => dateOf(s.start) === d)
    if (date) slotsByDay.get(date)!.push(s)
  }
  const week: Week | undefined = metaReady ? {
    days: dates.map((date) => ({ date, slots: slotsByDay.get(date)! })),
    types: new Map(perClub.flatMap((c) => c.types.map((t) => [`${c.id}:${t.id}`, t] as const))),
    maxCourts: Math.max(1, ...perClub.map((c) => c.courts.length)),
    flexibility: Object.fromEntries(perClub.map((c) => [c.id, Math.max(0, ...c.courts.map((x) => x.sports.length))])),
  } : undefined
  return { week, loading, fetching, error }
}

export function useClubSchedules(date: string) {
  const courtQs = useQueries({ queries: directory.map((c) => q.courts(c.id)) })
  const schedQs = useQueries({ queries: directory.map((c) => q.schedule(c.id, date)) })
  const error = [...courtQs, ...schedQs].find((r) => r.error)?.error
  const data = directory.map((club, i) => ({ club, courts: courtQs[i].data ?? [], blocks: schedQs[i].data ?? [] }))
  return { data, error }
}

export function useOurBookings() {
  return useQuery(q.ourBookings())
}

export function useMyBookings(phone: string | undefined) {
  return useQuery({ ...q.myBookings(phone ?? ''), enabled: !!phone })
}

function useInvalidateBookings() {
  const qc = useQueryClient()
  return () => Promise.all(['availability', 'schedule', 'my-bookings', 'our-bookings'].map((key) => qc.invalidateQueries({ queryKey: [key] })))
}

export function useBook() {
  const invalidate = useInvalidateBookings()
  return useMutation({
    mutationFn: async (v: { options: ClubOption[]; courts: number; person: Person; ask: AskIdentity; replace?: BookingRecord[][] }) => {
      const r = await bookAnywhere(v.options, v.courts, v.person, v.ask)
      for (const g of v.replace ?? []) await cancelGroup(g[0].clubId, g.map((b) => b.id))
      return r
    },
    onSettled: invalidate,
  })
}

export function useCancel() {
  const invalidate = useInvalidateBookings()
  return useMutation({
    mutationFn: (v: { clubId: ClubId; bookingIds: string[] }) => cancelGroup(v.clubId, v.bookingIds),
    onSettled: invalidate,
  })
}
