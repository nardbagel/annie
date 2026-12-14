import type { Booking, BookingRequest, ClubId, Court, CourtBlock, Member, NewMember, ReservationType, Slot } from '../../shared/types.ts'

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
  timeZone(): Promise<string>
}
