import { SlotTakenError, clubById, clubs, type Booking, type ClubAdapter, type ClubId, type Member, type Slot } from './clubs'
import { digits } from './clubs/util'

/** Who is booking. memberIds are optional, per club. */
export interface Person { name: string; phone: string; memberIds?: Partial<Record<ClubId, string>> }

export type MatchHow = 'member-id' | 'name-and-phone' | 'confirmed' | 'created'

/** A booking as we record it: the club's booking plus who it was for. */
export interface BookingRecord extends Booking {
  memberName: string
  /** The booker's phone (from their profile), so "my bookings" survives matching a member with another number. */
  phone: string
  groupId: string
}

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

/** What we ask the player when we can't match them for sure. */
export interface IdentityQuestion {
  club: ClubAdapter
  tried: Person
  /** Members with the same phone but a different name; empty when the phone is unknown here. */
  candidates: Member[]
}
export type IdentityAnswer = { use: Member } | { create: true } | { retry: Person }
export type AskIdentity = (q: IdentityQuestion) => Promise<IdentityAnswer>

/**
 * Find this person at `club`. We take a member id (when the phone agrees) or an exact
 * name + phone match on our own. Anything fuzzier goes to the player: same phone with
 * a different name ("is this you?"), or no match at all (try other details, or create).
 * We never create a member without asking, so we don't make duplicate people.
 */
export async function resolveMember(club: ClubAdapter, person: Person, ask: AskIdentity): Promise<{ member: Member; how: MatchHow }> {
  let tried = person
  for (;;) {
    let { firstName, lastName } = splitName(tried.name)
    const phone = digits(tried.phone)
    const ids = person.memberIds ?? {}

    const own = ids[club.id]?.trim()
    const here = own ? await club.getMember(own) : null
    if (here && here.phone === phone) return { member: here, how: 'member-id' }
    // An id from another club tells us their name as that club has it.
    for (const other of clubs.filter((c) => c.id !== club.id)) {
      const id = ids[other.id]?.trim()
      const there = id ? await other.getMember(id) : null
      if (there && there.phone === phone) ({ firstName, lastName } = there)
    }

    const byPhone = await club.findMembers({ phone })
    const exact = byPhone.find((m) => same(m.firstName, firstName) && same(m.lastName, lastName))
    if (exact) return { member: exact, how: 'name-and-phone' }

    const answer = await ask({ club, tried, candidates: byPhone })
    if ('use' in answer) return { member: answer.use, how: 'confirmed' }
    if ('create' in answer) {
      const n = splitName(tried.name)
      return { member: await club.createMember({ ...n, phone: digits(tried.phone) }), how: 'created' }
    }
    tried = answer.retry
  }
}

// ── Booking ───────────────────────────────────────────────────────────────
export interface BookResult { bookings: BookingRecord[]; member: Member; how: MatchHow; retried: number }

export class NotEnoughCourtsError extends Error {}

/**
 * Book `count` courts at one club for one start time. Tries candidate courts in order,
 * skipping any the club turns down; if it can't get `count`, it cancels what it got (all or nothing).
 */
export async function bookCourts(clubId: ClubId, candidates: Slot[], count: number, person: Person, ask: AskIdentity): Promise<BookResult> {
  const club = clubById[clubId]
  const { member, how } = await resolveMember(club, person, ask)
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
  const records = got.map((b) => ({ ...b, memberId: member.id, memberName: `${member.firstName} ${member.lastName}`, phone: digits(person.phone), groupId }))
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
export async function bookAnywhere(options: ClubOption[], count: number, person: Person, ask: AskIdentity): Promise<BookAnywhereResult> {
  let last: unknown
  for (const [i, o] of options.entries()) {
    try {
      return { ...(await bookCourts(o.clubId, o.candidates, count, person, ask)), clubId: o.clubId, fellBack: i > 0 }
    } catch (e) {
      if (!(e instanceof NotEnoughCourtsError)) throw e
      last = e
    }
  }
  throw last
}
