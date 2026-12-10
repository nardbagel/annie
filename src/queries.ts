import { QueryClient, queryOptions, useMutation, useQueries, useQuery, useQueryClient } from '@tanstack/react-query'
import { clubById, clubs, type ClubId, type ReservationType, type Slot, type Sport } from './clubs'
import { bookAnywhere, cancelGroup, loadBookings, type AskIdentity, type BookingRecord, type ClubOption, type Person } from './booking'
import { digits } from './clubs/util'
import type { DayData } from './WeekCalendar'
import { TZ } from './time'

const sameDay = (iso: string, date: string) => new Date(iso).toLocaleDateString('en-CA', { timeZone: TZ }) === date

// Stale-while-revalidate everywhere: any cached answer renders immediately, and every
// mount, key change or window focus refetches in the background.
export const queryClient = new QueryClient({
  defaultOptions: { queries: { staleTime: 0, gcTime: 30 * 60_000, refetchOnWindowFocus: true } },
})

// ── Query definitions: one place for keys, so invalidation can't drift ─────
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
  myBookings: (phone: string) => queryOptions({
    queryKey: ['my-bookings', digits(phone)], queryFn: () => upcomingFor(phone),
  }),
}

/** Upcoming, still-confirmed bookings for this phone number, grouped (multi-court bookings stay together). */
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

// ── The week view ─────────────────────────────────────────────────────────
export interface Week {
  days: DayData[]
  types: Map<string, ReservationType> // `${clubId}:${typeId}`
  maxCourts: number // most courts for this sport at any one club
  flexibility: Record<string, number> // how many sports each club's courts serve
}

/**
 * Every availability request is its own query keyed by club/date/type, so flipping
 * sport, clubs or weeks and coming back renders instantly from cache.
 */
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
    // Group by the club's calendar day, not the UTC date (an 8pm MST slot is tomorrow in UTC).
    const date = dates.find((d) => sameDay(s.start, d))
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

export function useMyBookings(phone: string | undefined) {
  return useQuery({ ...q.myBookings(phone ?? ''), enabled: !!phone })
}

// ── Mutations: booking and cancelling invalidate what they change ─────────
function useInvalidateBookings() {
  const qc = useQueryClient()
  return () => Promise.all(['availability', 'schedule', 'my-bookings'].map((key) => qc.invalidateQueries({ queryKey: [key] })))
}

export function useBook() {
  const invalidate = useInvalidateBookings()
  return useMutation({
    // `replace`: the player's overlapping bookings to cancel. We book the new time first and
    // cancel the old only once that succeeds, so a failed swap never leaves them with nothing.
    mutationFn: async (v: { options: ClubOption[]; courts: number; person: Person; ask: AskIdentity; replace?: BookingRecord[][] }) => {
      const r = await bookAnywhere(v.options, v.courts, v.person, v.ask)
      for (const g of v.replace ?? []) await cancelGroup(g[0].clubId, g.map((b) => b.id))
      return r
    },
    // Even a failed booking tells us the calendar was stale; refresh either way.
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
