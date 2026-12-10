import { SlotTakenError, clubById, clubs, type Booking, type ClubAdapter, type ClubId, type Member, type Slot } from './clubs'
import { digits } from './clubs/util'

export interface Person { name: string; phone: string; memberId?: string }

export type MatchHow = 'member-id' | 'name-and-phone' | 'created'

/** A booking as we record it: the club's booking plus who it was for. */
export interface BookingRecord extends Booking { memberName: string; phone: string; groupId: string }

// ── Local record of bookings we made ──────────────────────────────────────
// Riverside can't list "my" bookings, so we keep our own log. Browser-only for now;
// this moves server-side when we add the backend.
const KEY = 'court-scheduler.bookings'
export const loadBookings = (): BookingRecord[] => JSON.parse(localStorage.getItem(KEY) ?? '[]')
const saveBookings = (b: BookingRecord[]) => localStorage.setItem(KEY, JSON.stringify(b))
const record = (b: BookingRecord[]) => saveBookings([...loadBookings(), ...b])
export const markCancelled = (clubId: ClubId, id: string) =>
  saveBookings(loadBookings().map((b) => (b.clubId === clubId && b.id === id ? { ...b, status: 'cancelled' } : b)))

// ── Identity ──────────────────────────────────────────────────────────────
function splitName(name: string) {
  const parts = name.trim().split(/\s+/)
  return { firstName: parts.slice(0, -1).join(' ') || parts[0], lastName: parts.length > 1 ? parts.at(-1)! : '' }
}
const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()

/**
 * Find this person at `club`, creating them only when nobody plausible exists.
 * Order: a member id that works at this club and whose phone agrees → exact name + phone
 * → same phone + last name (catches "Bob" vs "Robert") → create.
 */
export async function resolveMember(club: ClubAdapter, person: Person): Promise<{ member: Member; how: MatchHow }> {
  let { firstName, lastName } = splitName(person.name)
  const phone = digits(person.phone)

  if (person.memberId) {
    const id = person.memberId.trim()
    const here = await club.getMember(id)
    if (here && here.phone === phone) return { member: here, how: 'member-id' }
    // An id from the other club tells us their canonical name.
    for (const other of clubs.filter((c) => c.id !== club.id)) {
      const there = await other.getMember(id)
      if (there && there.phone === phone) ({ firstName, lastName } = there)
    }
  }

  const byPhone = await club.findMembers({ phone })
  const exact = byPhone.filter((m) => same(m.firstName, firstName) && same(m.lastName, lastName))
  if (exact.length) return { member: exact[0], how: 'name-and-phone' }
  const family = byPhone.filter((m) => same(m.lastName, lastName))
  if (family.length === 1) return { member: family[0], how: 'name-and-phone' }

  return { member: await club.createMember({ firstName, lastName, phone }), how: 'created' }
}

// ── Booking ───────────────────────────────────────────────────────────────
export interface BookResult { bookings: BookingRecord[]; member: Member; how: MatchHow; retried: number }

export class NotEnoughCourtsError extends Error {}

/**
 * Book `count` courts at one club for one start time. Tries candidate courts in order,
 * skipping any the club turns down; if it can't get `count`, it cancels what it got (all or nothing).
 */
export async function bookCourts(clubId: ClubId, candidates: Slot[], count: number, person: Person): Promise<BookResult> {
  const club = clubById[clubId]
  const { member, how } = await resolveMember(club, person)
  const got: Booking[] = []
  let retried = 0
  for (const slot of candidates) {
    if (got.length === count) break
    try {
      got.push(await club.book({ courtId: slot.courtId, typeId: slot.typeId, start: slot.start, memberId: member.id }))
    } catch (e) {
      if (!(e instanceof SlotTakenError)) { await rollback(club, got); throw e }
      retried++
    }
  }
  if (got.length < count) {
    await rollback(club, got)
    throw new NotEnoughCourtsError(`Only ${got.length} of ${count} courts were still free`)
  }
  const groupId = crypto.randomUUID()
  const records = got.map((b) => ({ ...b, memberId: member.id, memberName: `${member.firstName} ${member.lastName}`, phone: member.phone, groupId }))
  record(records)
  return { bookings: records, member, how, retried }
}

async function rollback(club: ClubAdapter, got: Booking[]) {
  await Promise.allSettled(got.map((b) => club.cancel(b.id)))
}

// ── Choosing a club ───────────────────────────────────────────────────────
/** One club's way of offering a given start time and length. */
export interface ClubOption { clubId: ClubId; candidates: Slot[] }

/**
 * Order clubs for a merged slot. Prefer the club whose courts serve only this sport:
 * Riverside's courts take either sport, so filling Northside first keeps Riverside's
 * shared courts open for whoever comes next. Then prefer more free courts (less contention).
 */
export function rankOptions(options: ClubOption[], flexibility: Record<ClubId, number>): ClubOption[] {
  return [...options].sort((a, b) => flexibility[a.clubId] - flexibility[b.clubId] || b.candidates.length - a.candidates.length)
}

export interface BookAnywhereResult extends BookResult { clubId: ClubId; fellBack: boolean }

/** Try clubs in order; if the first one turns us down, quietly book the next. */
export async function bookAnywhere(options: ClubOption[], count: number, person: Person): Promise<BookAnywhereResult> {
  let last: unknown
  for (const [i, o] of options.entries()) {
    try {
      return { ...(await bookCourts(o.clubId, o.candidates, count, person)), clubId: o.clubId, fellBack: i > 0 }
    } catch (e) {
      if (!(e instanceof NotEnoughCourtsError)) throw e
      last = e
    }
  }
  throw last
}
