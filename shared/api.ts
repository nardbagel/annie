import type { Booking, ClubId, Member, Sport } from './types.ts'

export const directory: { id: ClubId; name: string }[] = [
  { id: 'northside', name: 'Northside Racquet Club' },
  { id: 'riverside', name: 'Riverside Sports Center' },
]
export const clubName = (id: ClubId) => directory.find((c) => c.id === id)!.name

export interface Person { name: string; phone: string }

export interface User extends Person {
  id: number
  memberIds: Partial<Record<ClubId, string>>
}

export interface BookingRecord extends Booking {
  memberName: string
  phone: string
  groupId: string
}

export interface MemberBookings { user: User; bookings: BookingRecord[] }

export type MemberName = Pick<Member, 'id' | 'firstName' | 'lastName'>

export type MatchHow = 'member-id' | 'name-and-phone' | 'confirmed' | 'created'

export interface IdentityQuestion {
  clubId: ClubId
  tried: Person
  candidates: MemberName[]
  close: MemberName[]
}
export type IdentityAnswer = { use: string } | { create: Person } | { retry: Person }

export interface OpenTime { date: string; start: string; minutes: number; clubs: ClubId[] }
export interface OpenTimes { times: OpenTime[]; lengths: number[]; maxCourts: number; down: ClubId[] }

export interface BookRequest {
  date: string
  start: string
  minutes: number
  sport: Sport
  courts: number
  clubs?: ClubId[]
  replaceGroupIds?: string[]
  answers?: Partial<Record<ClubId, IdentityAnswer>>
}

export interface BookResult {
  bookings: BookingRecord[]
  member: MemberName
  how: MatchHow
  retried: number
  clubId: ClubId
  skipped?: 'full' | 'not-a-member'
}

export type BookResponse = { booked: BookResult } | { question: IdentityQuestion }

export interface LinkRequest { clubId: ClubId; memberId: string }

export type ApiErrorCode = 'member-mismatch' | 'slot-in-past' | 'not-enough-courts' | 'unauthorized' | 'not-found' | 'bad-request' | 'internal'
