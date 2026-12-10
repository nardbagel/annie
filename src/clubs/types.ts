export type Sport = 'tennis' | 'pickleball'
export type ClubId = 'northside' | 'riverside'

export interface ReservationType {
  id: string
  sport: Sport
  label: string
  durationMinutes: number
}

export interface Court {
  id: string
  name: string
  sports: Sport[]
}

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
  phone: string
  email: string | null
  birthDate: string | null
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

export interface CourtBlock {
  courtId: string
  start: string
  end: string
  kind: 'booking' | 'unavailable'
  bookingId?: string
  typeId?: string
  memberName?: string
}

export class SlotTakenError extends Error {}

export interface ClubAdapter {
  readonly id: ClubId
  readonly name: string
  listReservationTypes(): Promise<ReservationType[]>
  listCourts(): Promise<Court[]>
  getAvailability(date: string, typeId: string): Promise<Slot[]>
  findMembers(q: { phone: string; firstName?: string; lastName?: string }): Promise<Member[]>
  getMember(id: string): Promise<Member | null>
  createMember(m: NewMember): Promise<Member>
  book(req: BookingRequest): Promise<Booking>
  cancel(bookingId: string): Promise<void>
  getSchedule(date: string): Promise<CourtBlock[]>
}
