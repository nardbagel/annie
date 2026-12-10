import { SlotTakenError, type Booking, type CourtBlock, type ClubAdapter, type Court, type Member, type ReservationType, type Slot, type Sport } from './types'
import { HttpError, digits, request, toZonedIso, zonedToUtc } from './util'

const BASE = '/api/riverside/v1'
const api = <T>(path: string, init?: RequestInit) => request<T>(BASE, path, init)
const GRID_MINUTES = 15 // starts must fall on a 15 minute boundary

interface RawFacility { timezone: string; courts: { courtNumber: number; lines: string[] }[]; hours: Record<string, { open: string; close: string }> }
interface RawActivity { code: string; label: string; length: number }
interface RawReservation { reservationId: number; courtNumber: number; activity: string; start: string; length: number; status: 'booked' | 'cancelled'; memberNumber?: number }
interface RawMember { memberNumber: number; firstName: string; lastName: string; phone: string; email: string | null; dateOfBirth: string | null; updatedAt: string }

// Riverside activities carry no sport field; infer it from the code/label.
function sportOf(a: RawActivity): Sport | null {
  const s = `${a.code} ${a.label}`.toLowerCase()
  if (s.includes('pickle') || /^pb/.test(a.code.toLowerCase())) return 'pickleball'
  if (s.includes('tennis') || /^tn/.test(a.code.toLowerCase())) return 'tennis'
  return null
}

const toMember = (m: RawMember): Member => ({
  id: String(m.memberNumber), firstName: m.firstName, lastName: m.lastName,
  phone: digits(m.phone), email: m.email, birthDate: m.dateOfBirth,
  updatedAt: new Date(m.updatedAt).toISOString(),
})

let facility: Promise<RawFacility> | undefined
const getFacility = () => (facility ??= api<RawFacility>('/facility'))

let activities: Promise<RawActivity[]> | undefined
const getActivities = () => (activities ??= api<{ activities: RawActivity[] }>('/activities').then((r) => r.activities))

// No search endpoint: mirror the member list and pull deltas via updatedSince.
const members = new Map<string, Member>()
let cursor: string | undefined
async function syncMembers() {
  for (let page = 1; ; page++) {
    const qs = new URLSearchParams({ page: String(page), pageSize: '100' })
    if (cursor) qs.set('updatedSince', cursor)
    const res = await api<{ members: RawMember[]; hasMore: boolean }>(`/members?${qs}`)
    for (const m of res.members) {
      members.set(String(m.memberNumber), toMember(m))
      if (!cursor || m.updatedAt > cursor) cursor = m.updatedAt
    }
    if (!res.hasMore) break
  }
}

function toBooking(r: RawReservation): Booking {
  const start = new Date(r.start)
  return {
    id: String(r.reservationId), clubId: 'riverside', courtId: String(r.courtNumber), typeId: r.activity,
    start: start.toISOString(), end: new Date(start.getTime() + r.length * 60000).toISOString(),
    memberId: String(r.memberNumber ?? ''), status: r.status === 'booked' ? 'confirmed' : 'cancelled',
  }
}

export const riverside: ClubAdapter = {
  id: 'riverside',
  name: 'Riverside Sports Center',

  async listReservationTypes() {
    const acts = await getActivities()
    return acts.flatMap((a): ReservationType[] => {
      const sport = sportOf(a)
      return sport ? [{ id: a.code, sport, label: a.label, durationMinutes: a.length }] : []
    })
  },

  async listCourts() {
    const f = await getFacility()
    return f.courts.map((c): Court => ({
      id: String(c.courtNumber), name: `Court ${c.courtNumber}`,
      sports: c.lines.filter((l): l is Sport => l === 'tennis' || l === 'pickleball'),
    }))
  },

  // No availability endpoint: derive it from opening hours minus the day's schedule.
  async getAvailability(date, typeId) {
    const [f, acts, { reservations }] = await Promise.all([
      getFacility(), getActivities(), api<{ reservations: RawReservation[] }>(`/schedule?date=${date}`),
    ])
    const act = acts.find((a) => a.code === typeId)
    const sport = act && sportOf(act)
    if (!act || !sport) return []
    const weekday = new Date(`${date}T12:00:00Z`).toLocaleDateString('en-US', { weekday: 'long', timeZone: 'UTC' }).toLowerCase()
    const hours = f.hours[weekday]
    if (!hours) return []

    const open = zonedToUtc(date, hours.open, f.timezone).getTime()
    const close = zonedToUtc(date, hours.close, f.timezone).getTime()
    const len = act.length * 60000
    const now = Date.now()
    const busy = reservations
      .filter((r) => r.status === 'booked')
      .map((r) => ({ court: r.courtNumber, start: new Date(r.start).getTime(), end: new Date(r.start).getTime() + r.length * 60000 }))

    const slots: Slot[] = []
    for (const court of f.courts) {
      if (!court.lines.includes(sport)) continue
      for (let t = open; t + len <= close; t += GRID_MINUTES * 60000) {
        if (t < now) continue
        if (busy.some((b) => b.court === court.courtNumber && b.start < t + len && t < b.end)) continue
        slots.push({ clubId: 'riverside', courtId: String(court.courtNumber), typeId, start: new Date(t).toISOString(), end: new Date(t + len).toISOString() })
      }
    }
    return slots
  },

  async findMembers({ phone, firstName, lastName }) {
    await syncMembers()
    const p = digits(phone)
    const eq = (a: string, b?: string) => !b || a.trim().toLowerCase() === b.trim().toLowerCase()
    return [...members.values()].filter((m) => m.phone === p && eq(m.firstName, firstName) && eq(m.lastName, lastName))
  },

  async getMember(id) {
    if (!/^\d+$/.test(id)) return null // member numbers are integers
    try {
      return toMember(await api<RawMember>(`/members/${encodeURIComponent(id)}`))
    } catch (e) {
      if (e instanceof HttpError && e.status === 404) return null
      throw e
    }
  },

  async createMember(m) {
    const created = toMember(await api<RawMember>('/members', { method: 'POST', body: JSON.stringify(m) }))
    members.set(created.id, created)
    return created
  },

  async book(req) {
    const [f, acts] = await Promise.all([getFacility(), getActivities()])
    const act = acts.find((a) => a.code === req.typeId)
    if (!act) throw new Error(`Unknown activity ${req.typeId}`)
    let r: RawReservation
    try {
      r = await api<RawReservation>('/reservations', {
        method: 'POST',
        body: JSON.stringify({
          courtNumber: Number(req.courtId), activity: req.typeId, length: act.length,
          start: toZonedIso(new Date(req.start), f.timezone), memberNumber: Number(req.memberId),
        }),
      })
    } catch (e) {
      if (e instanceof HttpError && e.status === 409) throw new SlotTakenError('Court already booked')
      throw e
    }
    // Riverside accepts overlapping reservations on the same court (verified: two identical
    // POSTs both return 201). So we check the schedule after booking. The rule is that the
    // earliest reservation (lowest id) keeps the court. Two racing clients reach the same
    // verdict without talking to each other, and the loser cancels its own reservation.
    const date = toZonedIso(new Date(req.start), f.timezone).slice(0, 10)
    const { reservations } = await api<{ reservations: RawReservation[] }>(`/schedule?date=${date}`)
    const s0 = Date.parse(r.start), e0 = s0 + r.length * 60000
    const beaten = reservations.some((o) =>
      o.status === 'booked' && o.courtNumber === r.courtNumber && o.reservationId < r.reservationId &&
      Date.parse(o.start) < e0 && s0 < Date.parse(o.start) + o.length * 60000)
    if (beaten) {
      await this.cancel(String(r.reservationId))
      throw new SlotTakenError('Court already booked')
    }
    return toBooking(r)
  },

  async cancel(bookingId) {
    await api(`/reservations/${encodeURIComponent(bookingId)}/cancel`, { method: 'POST' })
  },

  // The schedule shows every reservation, but not who holds it.
  async getSchedule(date) {
    const { reservations } = await api<{ reservations: RawReservation[] }>(`/schedule?date=${date}`)
    return reservations.filter((r) => r.status === 'booked').map((r): CourtBlock => {
      const start = new Date(r.start)
      return {
        courtId: String(r.courtNumber), kind: 'booking', bookingId: String(r.reservationId), typeId: r.activity,
        start: start.toISOString(), end: new Date(start.getTime() + r.length * 60000).toISOString(),
      }
    })
  },
}
