import { SlotTakenError, clubById, clubs, type Booking, type ClubAdapter, type ClubId, type Member, type Slot } from './clubs'
import { digits } from './clubs/util'

export interface Person { name: string; phone: string; memberIds?: Partial<Record<ClubId, string>> }

export type MatchHow = 'member-id' | 'name-and-phone' | 'confirmed' | 'created'

export interface BookingRecord extends Booking {
  memberName: string
  phone: string
  groupId: string
}

const KEY = 'court-scheduler.bookings'
export const loadBookings = (): BookingRecord[] => JSON.parse(localStorage.getItem(KEY) ?? '[]')
const saveBookings = (b: BookingRecord[]) => localStorage.setItem(KEY, JSON.stringify(b))
const record = (b: BookingRecord[]) => saveBookings([...loadBookings(), ...b])
export const markCancelled = (clubId: ClubId, id: string) =>
  saveBookings(loadBookings().map((b) => (b.clubId === clubId && b.id === id ? { ...b, status: 'cancelled' } : b)))

function splitName(name: string) {
  const parts = name.trim().split(/\s+/)
  return { firstName: parts.slice(0, -1).join(' ') || parts[0], lastName: parts.length > 1 ? parts.at(-1)! : '' }
}
const norm = (s: string) => s.toLowerCase().replace(/[^\p{L}]/gu, '')
const same = (a: string, b: string) => norm(a) === norm(b)

export function mostRecent(members: Member[], clubId: ClubId): Member[] {
  const lastBooked = new Map<string, string>()
  for (const b of loadBookings()) {
    if (b.clubId === clubId && b.start > (lastBooked.get(b.memberId) ?? '')) lastBooked.set(b.memberId, b.start)
  }
  const key = (m: Member) => [lastBooked.get(m.id) ?? '', m.updatedAt ?? ''] as const
  return [...members].sort((a, b) => {
    const [ab, au] = key(a), [bb, bu] = key(b)
    return bb.localeCompare(ab) || bu.localeCompare(au)
  })
}

export interface IdentityQuestion {
  club: ClubAdapter
  tried: Person
  candidates: Member[]
  close: Member[]
}
export type IdentityAnswer = { use: Member } | { create: true } | { retry: Person }
export type AskIdentity = (q: IdentityQuestion) => Promise<IdentityAnswer>

export async function resolveMember(club: ClubAdapter, person: Person, ask: AskIdentity): Promise<{ member: Member; how: MatchHow }> {
  let tried = person
  for (;;) {
    let { firstName, lastName } = splitName(tried.name)
    const phone = digits(tried.phone)
    const ids = person.memberIds ?? {}

    const own = ids[club.id]?.trim()
    const here = own ? await club.getMember(own) : null
    if (here && here.phone === phone) return { member: here, how: 'member-id' }
    for (const other of clubs.filter((c) => c.id !== club.id)) {
      const id = ids[other.id]?.trim()
      const there = id ? await other.getMember(id) : null
      if (there && there.phone === phone) ({ firstName, lastName } = there)
    }

    const byPhone = mostRecent(await club.findMembers({ phone }), club.id)
    const exact = byPhone.find((m) => same(m.firstName, firstName) && same(m.lastName, lastName))
    if (exact) return { member: exact, how: 'name-and-phone' }

    const typed = norm(`${firstName}${lastName}`)
    const close = byPhone.filter((m) => editDistance(norm(`${m.firstName}${m.lastName}`), typed) <= 2)
    const answer = await ask({ club, tried, candidates: byPhone, close })
    if ('use' in answer) return { member: answer.use, how: 'confirmed' }
    if ('create' in answer) {
      const n = splitName(tried.name)
      return { member: await club.createMember({ ...n, phone: digits(tried.phone) }), how: 'created' }
    }
    tried = answer.retry
  }
}

export function editDistance(a: string, b: string): number {
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j)
  for (let i = 1; i <= a.length; i++) {
    const cur = [i]
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
    }
    prev = cur
  }
  return prev[b.length]
}

export interface BookResult { bookings: BookingRecord[]; member: Member; how: MatchHow; retried: number }

export class NotEnoughCourtsError extends Error {}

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

export interface ClubOption { clubId: ClubId; candidates: Slot[] }

export function rankOptions(options: ClubOption[], flexibility: Record<ClubId, number>): ClubOption[] {
  return [...options].sort((a, b) => flexibility[a.clubId] - flexibility[b.clubId] || b.candidates.length - a.candidates.length)
}

export interface BookAnywhereResult extends BookResult {
  clubId: ClubId
  skipped?: 'full' | 'not-a-member'
}

class NeedsIdentity extends Error {}
export class SlotInPastError extends Error {}
const dontAsk: AskIdentity = () => Promise.reject(new NeedsIdentity())

export async function bookAnywhere(options: ClubOption[], count: number, person: Person, ask: AskIdentity): Promise<BookAnywhereResult> {
  if (options.some((o) => o.candidates.some((c) => Date.parse(c.start) <= Date.now()))) {
    throw new SlotInPastError('That time has already started')
  }
  let last: unknown
  let firstSkip: BookAnywhereResult['skipped']
  const attempt = async (o: ClubOption, i: number, asker: AskIdentity) => {
    try {
      const r = await bookCourts(o.clubId, o.candidates, count, person, asker)
      return { ...r, clubId: o.clubId, skipped: i > 0 ? firstSkip : undefined }
    } catch (e) {
      if (!(e instanceof NotEnoughCourtsError) && !(e instanceof NeedsIdentity)) throw e
      last = e
      if (i === 0 && !firstSkip) firstSkip = e instanceof NeedsIdentity ? 'not-a-member' : 'full'
      return null
    }
  }
  const unknownAt: [ClubOption, number][] = []
  for (const [i, o] of options.entries()) {
    const r = await attempt(o, i, dontAsk)
    if (r) return r
    if (last instanceof NeedsIdentity) unknownAt.push([o, i])
  }
  for (const [o, i] of unknownAt) {
    const r = await attempt(o, i, ask)
    if (r) return r
  }
  throw last instanceof NeedsIdentity ? new NotEnoughCourtsError('No courts left') : last
}

export async function cancelGroup(clubId: ClubId, ids: string[]) {
  const club = clubById[clubId]
  await Promise.all(ids.map((id) => club.cancel(id)))
  ids.forEach((id) => markCancelled(clubId, id))
}
