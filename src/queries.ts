import { QueryClient, queryOptions, useMutation, useQueries, useQuery, useQueryClient } from '@tanstack/react-query'
import { directory, type BookRequest, type LinkRequest, type Person, type User } from '../shared/api'
import type { ClubId, ReservationType, Slot, Sport } from '../shared/types'
import { api } from './api'
import type { DayData } from './slots'
import { dateOf, minutesMs } from './time'

export { ApiError } from './api'
export { clubName, directory, rankOptions } from '../shared/api'

export const queryClient = new QueryClient({
  defaultOptions: { queries: { staleTime: 0, gcTime: minutesMs(30), refetchOnWindowFocus: true } },
})

export const q = {
  courts: (club: ClubId) => queryOptions({ queryKey: ['courts', club], queryFn: () => api.courts(club) }),
  types: (club: ClubId) => queryOptions({ queryKey: ['types', club], queryFn: () => api.types(club) }),
  availability: (club: ClubId, date: string, typeId: string) => queryOptions({
    queryKey: ['availability', club, date, typeId], queryFn: () => api.availability(club, date, typeId),
  }),
  schedule: (club: ClubId, date: string) => queryOptions({ queryKey: ['schedule', club, date], queryFn: () => api.schedule(club, date) }),
  me: () => queryOptions({ queryKey: ['me'], queryFn: api.me, staleTime: Infinity }),
  ourBookings: () => queryOptions({ queryKey: ['our-bookings'], queryFn: api.allBookings }),
  myBookings: () => queryOptions({ queryKey: ['my-bookings'], queryFn: api.myBookings }),
  adminMembers: () => queryOptions({ queryKey: ['admin-members'], queryFn: api.adminMembers }),
}

export interface Week {
  days: DayData[]
  types: Map<string, ReservationType>
  maxCourts: number
  flexibility: Record<string, number>
}

export function useWeek(dates: string[], sport: Sport, only: ClubId[]) {
  const ids = directory.filter((c) => only.includes(c.id)).map((c) => c.id)
  const courtQs = useQueries({ queries: ids.map(q.courts) })
  const typeQs = useQueries({ queries: ids.map(q.types) })
  const metaReady = [...courtQs, ...typeQs].every((m) => m.data)
  const perClub = ids.map((id, i) => ({
    id,
    courts: courtQs[i].data?.filter((c) => c.sports.includes(sport)) ?? [],
    types: typeQs[i].data?.filter((t) => t.sport === sport) ?? [],
  }))
  const avail = useQueries({
    queries: perClub.flatMap((c) => dates.flatMap((date) => c.types.map((t) => q.availability(c.id, date, t.id)))),
  })

  const loading = !metaReady || avail.some((a) => a.isPending)
  const error = [...courtQs, ...typeQs, ...avail].find((r) => r.error)?.error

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
  return { week, loading, error }
}

export function useMe() {
  return useQuery(q.me())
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

export function useAdminMembers() {
  return useQuery(q.adminMembers())
}

export function useMyBookings(enabled: boolean) {
  return useQuery({ ...q.myBookings(), enabled })
}

function useInvalidateBookings() {
  const qc = useQueryClient()
  return () => Promise.all(['availability', 'schedule', 'my-bookings', 'our-bookings', 'admin-members', 'me'].map((key) => qc.invalidateQueries({ queryKey: [key] })))
}

export function useAccount() {
  const qc = useQueryClient()
  const set = (u: User | null) => {
    qc.setQueryData(q.me().queryKey, u)
    return qc.invalidateQueries({ queryKey: ['my-bookings'] })
  }
  const login = useMutation({ mutationFn: (p: Person) => api.login(p), onSuccess: set })
  const logout = useMutation({ mutationFn: api.logout, onSuccess: () => set(null) })
  const update = useMutation({ mutationFn: (u: Person) => api.updateMe(u), onSuccess: set })
  return { login, logout, update }
}

export function useLinkMember() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (r: LinkRequest) => api.linkMember(r),
    onSuccess: (u) => qc.setQueryData(q.me().queryKey, u),
  })
}

export function useBook() {
  const invalidate = useInvalidateBookings()
  return useMutation({
    mutationFn: (r: BookRequest) => api.book(r),
    onSuccess: (r) => { if ('booked' in r) return invalidate() },
  })
}

export function useCancel() {
  const invalidate = useInvalidateBookings()
  return useMutation({ mutationFn: (groupId: string) => api.cancel(groupId), onSettled: invalidate })
}

export function useAdminCancel() {
  const invalidate = useInvalidateBookings()
  return useMutation({ mutationFn: (v: { clubId: ClubId; bookingId: string }) => api.adminCancel(v.clubId, v.bookingId), onSettled: invalidate })
}
