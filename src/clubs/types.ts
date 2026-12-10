// Club-agnostic domain model. Nothing outside src/clubs/<club>.ts should know
// which vendor API sits behind a club.

export type Sport = 'tennis' | 'pickleball'
export type ClubId = 'northside' | 'riverside'

export interface ReservationType {
  id: string // the club's own id/code, opaque to callers
  sport: Sport
  label: string
  durationMinutes: number
}

export interface Court {
  id: string
  name: string
  sports: Sport[]
}

/** An open time on one court. Times are ISO 8601 UTC. */
export interface Slot {
  clubId: ClubId
  courtId: string
  typeId: string
  start: string
  end: string
}

export interface Member {
  id: string
  firstName: string
  lastName: string
  phone: string // digits only, 10-digit US
  email: string | null
  birthDate: string | null
  /** When the club last changed this record, if the club tells us. */
  updatedAt?: string
}

export interface NewMember {
  firstName: string
  lastName: string
  phone: string
  email?: string
}

export interface Booking {
  id: string
  clubId: ClubId
  courtId: string
  typeId: string
  start: string
  end: string
  memberId: string
  status: 'confirmed' | 'cancelled'
}

export interface BookingRequest {
  courtId: string
  typeId: string
  start: string
  memberId: string
}

/** Something occupying a court, for the admin view. */
export interface CourtBlock {
  courtId: string
  start: string
  end: string
  /** booking: a real reservation. unavailable: the club won't sell it (closed, or busy and the club hides why). */
  kind: 'booking' | 'unavailable'
  bookingId?: string
  typeId?: string
  memberName?: string
}

/** The club turned the booking down (someone else got there first, etc). */
export class SlotTakenError extends Error {}

export interface ClubAdapter {
  readonly id: ClubId
  readonly name: string
  listReservationTypes(): Promise<ReservationType[]>
  listCourts(): Promise<Court[]>
  /** `date` is a YYYY-MM-DD calendar date at the club. */
  getAvailability(date: string, typeId: string): Promise<Slot[]>
  findMembers(q: { phone: string; firstName?: string; lastName?: string }): Promise<Member[]>
  getMember(id: string): Promise<Member | null>
  createMember(m: NewMember): Promise<Member>
  book(req: BookingRequest): Promise<Booking>
  cancel(bookingId: string): Promise<void>
  /** Everything we can see on every court that day. */
  getSchedule(date: string): Promise<CourtBlock[]>
}
