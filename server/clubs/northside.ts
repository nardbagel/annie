import { SlotTakenError, type ClubAdapter } from './adapter.ts'
import { clubName } from '../../shared/api.ts'
import { type Booking, type CourtBlock, type Member, type ReservationType, type Slot } from '../../shared/types.ts'
import { HttpError, digits, request } from './util.ts'

const BASE = 'https://club-a-production.up.railway.app'
const api = <T>(path: string, init?: RequestInit) => request<T>(BASE, path, { ...init, headers: { Authorization: `Bearer ${process.env.CLUB_API_KEY}`, ...init?.headers } })

interface RawMember { id: string; firstName: string; lastName: string; phone: string; email: string | null; birthDate: string | null }
interface RawBooking { id: string; courtId: string; typeId: string; start: string; end: string; memberId: string; status: 'confirmed' | 'cancelled' }

type Interval = [number, number]

export const gapsWithin = (intervals: Interval[], [from, to]: Interval): Interval[] => {
  const gaps: Interval[] = []
  let cursor = from
  for (const [a, b] of [...intervals].sort((x, y) => x[0] - y[0])) {
    if (a > cursor) gaps.push([cursor, Math.min(a, to)])
    cursor = Math.max(cursor, b)
    if (cursor >= to) return gaps
  }
  if (cursor < to) gaps.push([cursor, to])
  return gaps
}

const toMember = (m: RawMember): Member => ({ ...m, phone: digits(m.phone) })
const toBooking = (b: RawBooking): Booking => ({ ...b, clubId: 'northside', start: new Date(b.start).toISOString(), end: new Date(b.end).toISOString() })

export const northside: ClubAdapter = {
  id: 'northside',
  name: clubName('northside'),

  async timeZone() {
    return 'America/Denver'
  },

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

  async getSchedule(date) {
    const [courts, types, { bookings }] = await Promise.all([
      this.listCourts(), this.listReservationTypes(),
      api<{ bookings: (RawBooking & { memberName: string })[] }>(`/bookings?date=${date}`),
    ])
    const slots = (await Promise.all(types.map((t) => this.getAvailability(date, t.id)))).flat()
    const blocks: CourtBlock[] = bookings
      .filter((b) => b.status === 'confirmed')
      .map((b) => ({ ...toBooking(b), kind: 'booking', bookingId: b.id, memberName: b.memberName }))
    if (slots.length) {
      const window: Interval = [Math.min(...slots.map((s) => Date.parse(s.start))), Math.max(...slots.map((s) => Date.parse(s.end)))]
      for (const c of courts) {
        const covered = [...slots, ...blocks].filter((x) => x.courtId === c.id).map((x): Interval => [Date.parse(x.start), Date.parse(x.end)])
        for (const [a, b] of gapsWithin(covered, window)) {
          blocks.push({ courtId: c.id, start: new Date(a).toISOString(), end: new Date(b).toISOString(), kind: 'unavailable' })
        }
      }
    }
    return blocks
  },
}
