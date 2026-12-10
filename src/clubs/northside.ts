import { SlotTakenError, type Booking, type CourtBlock, type ClubAdapter, type Member, type ReservationType, type Slot } from './types'
import { HttpError, digits, request, zonedToUtc } from './util'

const TZ = 'America/Denver' // per the spec; Northside doesn't publish it

const BASE = '/api/northside'
const api = <T>(path: string, init?: RequestInit) => request<T>(BASE, path, init)

interface RawMember { id: string; firstName: string; lastName: string; phone: string; email: string | null; birthDate: string | null }
interface RawBooking { id: string; courtId: string; typeId: string; start: string; end: string; memberId: string; status: 'confirmed' | 'cancelled' }

const toMember = (m: RawMember): Member => ({ ...m, phone: digits(m.phone) })
const toBooking = (b: RawBooking): Booking => ({ ...b, clubId: 'northside', start: new Date(b.start).toISOString(), end: new Date(b.end).toISOString() })

export const northside: ClubAdapter = {
  id: 'northside',
  name: 'Northside Racquet Club',

  async listReservationTypes() {
    const { reservationTypes } = await api<{ reservationTypes: { id: string; name: string; durationMinutes: number; sport: ReservationType['sport'] }[] }>('/reservation-types')
    return reservationTypes.map((t) => ({ id: t.id, sport: t.sport, label: t.name, durationMinutes: t.durationMinutes }))
  },

  async listCourts() {
    const { courts } = await api<{ courts: { id: string; name: string; sport: ReservationType['sport'] }[] }>('/courts')
    return courts.map((c) => ({ id: c.id, name: c.name, sports: [c.sport] }))
  },

  async getAvailability(date, typeId) {
    const { slots } = await api<{ slots: { courtId: string; start: string; end: string }[] }>(
      `/availability?date=${date}&typeId=${encodeURIComponent(typeId)}`,
    )
    return slots.map((s): Slot => ({
      clubId: 'northside', courtId: s.courtId, typeId,
      start: new Date(s.start).toISOString(), end: new Date(s.end).toISOString(),
    }))
  },

  async findMembers({ phone, firstName, lastName }) {
    const qs = new URLSearchParams({ phone })
    if (firstName) qs.set('firstName', firstName)
    if (lastName) qs.set('lastName', lastName)
    const { members } = await api<{ members: RawMember[] }>(`/members?${qs}`)
    return members.map(toMember)
  },

  async getMember(id) {
    try {
      return toMember(await api<RawMember>(`/members/${encodeURIComponent(id)}`))
    } catch (e) {
      if (e instanceof HttpError && e.status === 404) return null
      throw e
    }
  },

  async createMember(m) {
    try {
      return toMember(await api<RawMember>('/members', { method: 'POST', body: JSON.stringify(m) }))
    } catch (e) {
      // Northside dedupes on name+phone and tells us who the existing member is.
      const existing = e instanceof HttpError && e.status === 409 && (e.body as { error?: { memberId?: string } })?.error?.memberId
      if (existing) return (await this.getMember(existing))!
      throw e
    }
  },

  async book(req) {
    try {
      return toBooking(await api<RawBooking>('/bookings', { method: 'POST', body: JSON.stringify(req) }))
    } catch (e) {
      if (e instanceof HttpError && e.status === 409) throw new SlotTakenError('Court already booked')
      throw e
    }
  },

  async cancel(bookingId) {
    await api(`/bookings/${encodeURIComponent(bookingId)}`, { method: 'DELETE' })
  },

  // Northside only shows our own bookings. Everything else is inferred as
  // "unavailable": time inside club hours that no open slot covers.
  async getSchedule(date) {
    const [courts, types, { bookings }] = await Promise.all([
      this.listCourts(), this.listReservationTypes(),
      api<{ bookings: (RawBooking & { memberName: string })[] }>(`/bookings?date=${date}`),
    ])
    const slots = (await Promise.all(types.map((t) => this.getAvailability(date, t.id)))).flat()
    const blocks: CourtBlock[] = bookings
      .filter((b) => b.status === 'confirmed')
      .map((b) => ({ ...toBooking(b), kind: 'booking', bookingId: b.id, memberName: b.memberName }))
    const open = zonedToUtc(date, '07:00', TZ).getTime()
    const close = zonedToUtc(date, '22:00', TZ).getTime()
    const step = 15 * 60000
    for (const c of courts) {
      const free = slots.filter((s) => s.courtId === c.id).map((s) => [Date.parse(s.start), Date.parse(s.end)])
      const mine = blocks.filter((b) => b.courtId === c.id).map((b) => [Date.parse(b.start), Date.parse(b.end)])
      let runStart: number | null = null
      for (let t = open; t <= close; t += step) {
        const taken = t < close && !free.some(([a, b]) => a <= t && t < b) && !mine.some(([a, b]) => a <= t && t < b)
        if (taken && runStart === null) runStart = t
        if (!taken && runStart !== null) {
          blocks.push({ courtId: c.id, start: new Date(runStart).toISOString(), end: new Date(t).toISOString(), kind: 'unavailable' })
          runStart = null
        }
      }
    }
    return blocks
  },
}
