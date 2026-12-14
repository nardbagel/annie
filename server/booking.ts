import { SlotTakenError, type ClubAdapter } from './clubs/adapter.ts'
import { clubById, clubs } from './clubs/index.ts'
import { digits } from './clubs/util.ts'
import { lastBookedByMember, markCancelled } from './db.ts'
import type { BookResult, BookingRecord, MatchHow, Person } from '../shared/api.ts'
import type { Booking, ClubId, Member, Slot } from '../shared/types.ts'

export interface ClubOption { clubId: ClubId; candidates: Slot[] }

export interface Booker extends Person {
  memberIds: Partial<Record<ClubId, string>>
  mustAsk: Set<ClubId>
  link(clubId: ClubId, memberId: string): void
  unlink(clubId: ClubId): void
}

function splitName(name: string) {
  const parts = name.trim().split(/\s+/)
  return { firstName: parts.slice(0, -1).join(' ') || parts[0], lastName: parts.length > 1 ? parts.at(-1)! : '' }
}
const norm = (s: string) => s.toLowerCase().replace(/[^\p{L}]/gu, '')
const same = (a: string, b: string) => norm(a) === norm(b)

export function mostRecent(members: Member[], clubId: ClubId): Member[] {
  const lastBooked = lastBookedByMember(clubId)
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
export type IdentityAnswer = { use: Member } | { create: Person } | { retry: Person }
export type AskIdentity = (q: IdentityQuestion) => Promise<IdentityAnswer>

export async function resolveMember(club: ClubAdapter, person: Booker, ask: AskIdentity): Promise<{ member: Member; how: MatchHow }> {
  let tried: Person = person
  for (;;) {
    let { firstName, lastName } = splitName(tried.name)
    const phone = digits(tried.phone)
    const ids = person.memberIds

    const own = ids[club.id]
    if (own) {
      const here = await club.getMember(own)
      if (here) return { member: here, how: 'member-id' }
      delete ids[club.id]
      person.unlink(club.id)
    }
    for (const other of clubs.filter((c) => c.id !== club.id)) {
      const id = ids[other.id]?.trim()
      const there = id ? await other.getMember(id) : null
      if (there) ({ firstName, lastName } = there)
    }

    const byPhone = mostRecent(await club.findMembers({ phone }), club.id)
    const exact = byPhone.find((m) => same(m.firstName, firstName) && same(m.lastName, lastName))
    const firstLook = tried === person
    if (exact && !(firstLook && person.mustAsk.has(club.id))) return { member: exact, how: 'name-and-phone' }

    const typed = norm(`${firstName}${lastName}`)
    const close = byPhone.filter((m) => editDistance(norm(`${m.firstName}${m.lastName}`), typed) <= 2)
    const answer = await ask({ club, tried, candidates: byPhone, close })
    if ('use' in answer) return { member: answer.use, how: 'confirmed' }
    if ('create' in answer) {
      const n = splitName(answer.create.name)
      const member = await club.createMember({ ...n, phone: digits(answer.create.phone) })
      ids[club.id] = member.id
      person.link(club.id, member.id)
      return { member, how: 'created' }
    }
    tried = answer.retry
  }
}

export type LinkRefusal = 'no-such-member' | 'different-person'
export type LinkOutcome = { member: Member } | { refused: LinkRefusal }

export async function linkMember(club: ClubAdapter, person: Person, memberId: string): Promise<LinkOutcome> {
  const id = memberId.trim().replace(/^#/, '')
  const member = await club.getMember(id)
  if (!member) return { refused: 'no-such-member' }
  const samePhone = member.phone === digits(person.phone)
  const sameName = norm(person.name) === norm(`${member.firstName}${member.lastName}`)
  return samePhone || sameName ? { member } : { refused: 'different-person' }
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

export interface Booked extends Omit<BookResult, 'member'> { member: Member }

type ClubBooked = Omit<Booked, 'clubId' | 'skipped'>

export class NotEnoughCourtsError extends Error {}

type Known = { member: Member; how: MatchHow }

export async function bookCourts(club: ClubAdapter, who: Known, candidates: Slot[], count: number, phone: string): Promise<ClubBooked> {
  const { member, how } = who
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
  const records: BookingRecord[] = got.map((b) => ({ ...b, memberId: member.id, memberName: `${member.firstName} ${member.lastName}`, phone: digits(phone), groupId }))
  return { bookings: records, member, how, retried }
}

async function rollback(club: ClubAdapter, got: Booking[]) {
  await Promise.allSettled(got.map((b) => club.cancel(b.id)))
}

class NeedsIdentity extends Error {}
export class SlotInPastError extends Error {}
const dontAsk: AskIdentity = () => Promise.reject(new NeedsIdentity())

const tierOf = (known: Known | null) => (known === null ? 2 : known.how === 'member-id' ? 0 : 1)

async function knownAt(club: ClubAdapter, person: Booker): Promise<Known | null> {
  try {
    return await resolveMember(club, person, dontAsk)
  } catch (e) {
    if (e instanceof NeedsIdentity) return null
    throw e
  }
}

export async function bookAnywhere(options: ClubOption[], count: number, person: Booker, ask: AskIdentity): Promise<Booked> {
  if (options.some((o) => o.candidates.some((c) => Date.parse(c.start) <= Date.now()))) {
    throw new SlotInPastError('That time has already started')
  }
  const looked = await Promise.all(options.map(async (option) => ({ option, known: await knownAt(clubById[option.clubId], person) })))
  const ranked = looked.toSorted((a, b) => tierOf(a.known) - tierOf(b.known))
  const first = looked[0]
  let firstWasFull = false
  for (const { option, known } of ranked) {
    const club = clubById[option.clubId]
    try {
      const who = known ?? (await resolveMember(club, person, ask))
      const booked = await bookCourts(club, who, option.candidates, count, person.phone)
      const skipped = option === first.option ? undefined : first.known === null ? 'not-a-member' : firstWasFull ? 'full' : undefined
      return { ...booked, clubId: option.clubId, skipped }
    } catch (e) {
      if (!(e instanceof NotEnoughCourtsError)) throw e
      if (option === first.option) firstWasFull = true
    }
  }
  throw new NotEnoughCourtsError('No courts left')
}

export async function cancelGroup(clubId: ClubId, ids: string[]) {
  const club = clubById[clubId]
  await Promise.all(ids.map((id) => club.cancel(id)))
  ids.forEach((id) => markCancelled(clubId, id))
}
