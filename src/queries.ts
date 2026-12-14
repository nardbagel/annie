import { QueryClient, keepPreviousData, queryOptions, useMutation, useQueries, useQuery, useQueryClient } from '@tanstack/react-query'
import { directory, type BookRequest, type LinkRequest, type Person, type User } from '../shared/api'
import type { ClubId, Sport } from '../shared/types'
import { api } from './api'
import { minutesMs } from './time'

export { ApiError } from './api'
export { clubName, directory } from '../shared/api'

export const queryClient = new QueryClient({
  defaultOptions: { queries: { staleTime: 0, gcTime: minutesMs(30), refetchOnWindowFocus: true } },
})

export const q = {
  courts: (club: ClubId) => queryOptions({ queryKey: ['courts', club], queryFn: () => api.courts(club) }),
  openTimes: (dates: string[], sport: Sport, clubs: ClubId[], courts: number) => queryOptions({
    queryKey: ['open-times', dates, sport, clubs, courts], queryFn: () => api.openTimes(dates, sport, clubs, courts), placeholderData: keepPreviousData,
  }),
  schedule: (club: ClubId, date: string) => queryOptions({ queryKey: ['schedule', club, date], queryFn: () => api.schedule(club, date) }),
  me: () => queryOptions({ queryKey: ['me'], queryFn: api.me, staleTime: Infinity }),
  ourBookings: () => queryOptions({ queryKey: ['our-bookings'], queryFn: api.allBookings }),
  myBookings: () => queryOptions({ queryKey: ['my-bookings'], queryFn: api.myBookings }),
  adminMembers: () => queryOptions({ queryKey: ['admin-members'], queryFn: api.adminMembers }),
}

export function useWeek(dates: string[], sport: Sport, only: ClubId[], courts: number) {
  const ids = directory.filter((c) => only.includes(c.id)).map((c) => c.id)
  const r = useQuery(q.openTimes(dates, sport, ids, courts))
  return { week: r.data, loading: r.isFetching, error: r.error }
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
  return () => Promise.all(['open-times', 'schedule', 'my-bookings', 'our-bookings', 'admin-members', 'me'].map((key) => qc.invalidateQueries({ queryKey: [key] })))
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
