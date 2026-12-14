import type { ApiErrorCode, BookRequest, BookResponse, BookingRecord, LinkRequest, MemberBookings, Person, User } from '../shared/api'
import type { ClubId, Court, CourtBlock, ReservationType, Slot } from '../shared/types'

export class ApiError extends Error {
  readonly status: number
  readonly code: ApiErrorCode
  constructor(status: number, code: ApiErrorCode, message: string) {
    super(message)
    this.status = status
    this.code = code
  }
}

async function call<T>(method: 'GET' | 'POST' | 'PUT', path: string, body?: unknown): Promise<T> {
  const res = await fetch(`/api/${path}`, {
    method,
    credentials: 'same-origin',
    headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  const data = await res.json().catch(() => null)
  if (!res.ok) throw new ApiError(res.status, data?.error ?? 'internal', data?.message ?? `HTTP ${res.status}`)
  return data as T
}

const qs = (p: Record<string, string>) => new URLSearchParams(p).toString()

export const api = {
  courts: (club: ClubId) => call<Court[]>('GET', `clubs/${club}/courts`),
  types: (club: ClubId) => call<ReservationType[]>('GET', `clubs/${club}/types`),
  availability: (club: ClubId, date: string, typeId: string) => call<Slot[]>('GET', `clubs/${club}/availability?${qs({ date, typeId })}`),
  schedule: (club: ClubId, date: string) => call<CourtBlock[]>('GET', `clubs/${club}/schedule?${qs({ date })}`),
  me: () => call<User | null>('GET', 'me'),
  login: (p: Person) => call<User>('POST', 'login', p),
  logout: () => call<null>('POST', 'logout'),
  updateMe: (u: Person) => call<User>('PUT', 'me', u),
  linkMember: (r: LinkRequest) => call<User>('POST', 'me/links', r),
  myBookings: () => call<BookingRecord[][]>('GET', 'bookings/mine'),
  book: (r: BookRequest) => call<BookResponse>('POST', 'bookings', r),
  cancel: (groupId: string) => call<null>('POST', 'bookings/cancel', { groupId }),
  allBookings: () => call<BookingRecord[]>('GET', 'admin/bookings'),
  adminMembers: () => call<MemberBookings[]>('GET', 'admin/members'),
  adminCancel: (clubId: ClubId, bookingId: string) => call<null>('POST', 'admin/cancel', { clubId, bookingId }),
}
