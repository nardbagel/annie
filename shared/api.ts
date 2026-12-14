import type { Booking, ClubId, Member, Slot } from './types.ts'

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

export type MatchHow = 'member-id' | 'name-and-phone' | 'confirmed' | 'created'

export interface ClubOption { clubId: ClubId; candidates: Slot[] }

export interface IdentityQuestion {
  clubId: ClubId
  tried: Person
  candidates: Member[]
  close: Member[]
}
export type IdentityAnswer = { use: string } | { create: Person } | { retry: Person }

export interface BookRequest {
  options: ClubOption[]
  courts: number
  replaceGroupIds?: string[]
  answers?: Partial<Record<ClubId, IdentityAnswer>>
}

export interface BookResult {
  bookings: BookingRecord[]
  member: Member
  how: MatchHow
  retried: number
  clubId: ClubId
  skipped?: 'full' | 'not-a-member'
}

export type BookResponse = { booked: BookResult } | { question: IdentityQuestion }

export interface LinkRequest { clubId: ClubId; memberId: string }

export type ApiErrorCode = 'member-mismatch' | 'slot-in-past' | 'not-enough-courts' | 'unauthorized' | 'not-found' | 'bad-request' | 'internal'

export function rankOptions(options: ClubOption[], flexibility: Record<string, number>): ClubOption[] {
  return [...options].sort((a, b) => flexibility[a.clubId] - flexibility[b.clubId] || b.candidates.length - a.candidates.length)
}
