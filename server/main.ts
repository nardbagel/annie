import { timingSafeEqual } from 'node:crypto'
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { NotEnoughCourtsError, SlotInPastError, bookAnywhere, cancelGroup, linkMember, type AskIdentity, type Booker, type IdentityAnswer as ServerAnswer, type IdentityQuestion as ServerQuestion, type LinkRefusal } from './booking.ts'
import { clubById } from './clubs/index.ts'
import { openTimes, optionsFor } from './openings.ts'
import { digits } from './clubs/util.ts'
import * as db from './db.ts'
import { sendStatic } from './static.ts'
import type { ApiErrorCode, BookRequest, BookResponse, IdentityAnswer, IdentityQuestion, LinkRequest, MemberName, Person, User } from '../shared/api.ts'
import type { ClubId, Member, Sport } from '../shared/types.ts'

class Fail extends Error {
  readonly status: number
  readonly code: ApiErrorCode
  constructor(status: number, code: ApiErrorCode, message: string) {
    super(message)
    this.status = status
    this.code = code
  }
}

const nameOf = (m: Member): MemberName => ({ id: m.id, firstName: m.firstName, lastName: m.lastName })

const memberMismatch = () => new Fail(409, 'member-mismatch', 'That member id is registered under a different name and phone number')

class NeedsAnswer extends Error {
  readonly question: IdentityQuestion
  constructor(q: ServerQuestion) {
    super('needs identity answer')
    this.question = { clubId: q.club.id, tried: { name: q.tried.name, phone: q.tried.phone }, candidates: q.candidates.map(nameOf), close: q.close.map(nameOf) }
  }
}

interface Ctx { req: IncomingMessage; res: ServerResponse; url: URL; params: string[]; token?: string; user: User | null }
type Handler = (ctx: Ctx) => unknown

const SESSION = 'annie_session'
const QUARTER_HOUR = 15 * 60 * 1000
const isClub = (s: string): s is ClubId => s in clubById
const isSport = (s: unknown): s is Sport => s === 'tennis' || s === 'pickleball'
const isDate = (s: unknown): s is string => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s))
const isCount = (n: unknown): n is number => Number.isInteger(n) && (n as number) >= 1

const clubList = (ids: unknown): ClubId[] => {
  if (ids === undefined) return Object.keys(clubById) as ClubId[]
  if (!Array.isArray(ids) || !ids.length || !ids.every((id) => typeof id === 'string' && isClub(id))) throw new Fail(400, 'bad-request', 'Unknown club')
  return [...new Set(ids)]
}

function availability(ctx: Ctx) {
  const dates = param(ctx, 'dates').split(',')
  if (dates.length > 14 || !dates.every(isDate)) throw new Fail(400, 'bad-request', 'dates must be 1 to 14 YYYY-MM-DD dates')
  const sport = ctx.url.searchParams.get('sport')
  if (!isSport(sport)) throw new Fail(400, 'bad-request', 'Unknown sport')
  const courtsParam = ctx.url.searchParams.get('courts')
  const courts = courtsParam === null ? 1 : Number(courtsParam)
  if (!isCount(courts)) throw new Fail(400, 'bad-request', 'courts must be a whole number of at least 1')
  const clubsParam = ctx.url.searchParams.get('clubs')
  return openTimes(dates, sport, clubList(clubsParam === null ? undefined : clubsParam.split(',')), courts)
}

const cookie = (req: IncomingMessage, name: string) =>
  req.headers.cookie?.split(';').map((c) => c.trim().split('=')).find(([k]) => k === name)?.[1]

async function body<T>(req: IncomingMessage): Promise<T> {
  let text = ''
  for await (const chunk of req) text += chunk
  try { return JSON.parse(text || '{}') } catch { throw new Fail(400, 'bad-request', 'Body must be JSON') }
}

const needAdmin = (ctx: Ctx) => {
  const token = Buffer.from(process.env.ADMIN_TOKEN ?? '')
  const given = Buffer.from(ctx.req.headers.authorization?.replace(/^Bearer /, '') ?? '')
  if (!token.length || given.length !== token.length || !timingSafeEqual(given, token)) throw new Fail(401, 'unauthorized', 'Admin token required')
}

const need = (ctx: Ctx): User => {
  if (!ctx.user) throw new Fail(401, 'unauthorized', 'Log in first')
  return ctx.user
}

const club = (ctx: Ctx) => {
  const id = ctx.params[0]
  if (!isClub(id)) throw new Fail(404, 'not-found', `No club ${id}`)
  return clubById[id]
}

const param = (ctx: Ctx, name: string) => {
  const v = ctx.url.searchParams.get(name)
  if (!v) throw new Fail(400, 'bad-request', `Missing ${name}`)
  return v
}

const cleanPerson = (p: Partial<Person> | undefined): Person => {
  const name = p?.name?.trim(), phone = digits(p?.phone ?? '')
  if (!name) throw new Fail(400, 'bad-request', 'Enter your name')
  if (name.length > 80) throw new Fail(400, 'bad-request', 'That name is too long')
  if (!/^[\p{L}\p{M}' .-]+$/u.test(name)) throw new Fail(400, 'bad-request', 'Use only letters, spaces, hyphens and apostrophes in your name')
  if (phone.length !== 10) throw new Fail(400, 'bad-request', 'Enter a 10 digit US phone number')
  return { name, phone }
}

function askFrom(answers: BookRequest['answers'] = {}): AskIdentity {
  const used = new Set<ClubId>()
  return async (q) => {
    const a: IdentityAnswer | undefined = answers[q.club.id]
    if (!a || used.has(q.club.id)) throw new NeedsAnswer(q)
    used.add(q.club.id)
    if ('use' in a) {
      const m = q.candidates.find((c) => c.id === a.use)
      if (!m) throw memberMismatch()
      return { use: m } satisfies ServerAnswer
    }
    if ('create' in a) return { create: cleanPerson(a.create) }
    return { retry: cleanPerson(a.retry) }
  }
}

async function book(ctx: Ctx): Promise<BookResponse> {
  const user = need(ctx)
  const r = await body<BookRequest>(ctx.req)
  if (!isDate(r.date) || typeof r.start !== 'string' || Number.isNaN(Date.parse(r.start)) || !isCount(r.minutes) || !isSport(r.sport) || !isCount(r.courts)) {
    throw new Fail(400, 'bad-request', 'date, start, minutes, sport and courts are required')
  }
  if (Date.parse(r.start) % QUARTER_HOUR !== 0) throw new Fail(400, 'bad-request', 'Start must be on a 15 minute mark')
  const clubs = clubList(r.clubs)
  if (Date.parse(r.start) <= Date.now()) throw new Fail(409, 'slot-in-past', 'That time has already started')
  const { options, lengths, dates, down } = await optionsFor(r.start, r.minutes, r.sport, clubs, r.courts)
  if (down.length === clubs.length) throw new Fail(502, 'internal', 'The clubs are not responding')
  if (!lengths.includes(r.minutes)) throw new Fail(400, 'bad-request', `No ${r.minutes} minute ${r.sport} reservation exists at the selected clubs`)
  if (!dates.includes(r.date)) throw new Fail(400, 'bad-request', 'date does not match start')
  if (!options.length) throw new Fail(409, 'not-enough-courts', 'No courts left')
  const replace = (r.replaceGroupIds ?? []).map((g) => db.groupFor(user.id, g)).filter((g) => g.length)
  try {
    const booker: Booker = {
      ...user,
      memberIds: { ...user.memberIds },
      mustAsk: new Set(Object.keys(r.answers ?? {}).filter(isClub)),
      link: (clubId, memberId) => db.setMemberId(user.id, clubId, memberId),
      unlink: (clubId) => db.clearMemberId(user.id, clubId),
    }
    const booked = await bookAnywhere(options, r.courts, booker, askFrom(r.answers))
    db.recordBookings(user.id, booked.bookings)
    db.setMemberId(user.id, booked.clubId, booked.member.id)
    for (const g of replace) await cancelGroup(g[0].clubId, g.map((b) => b.id))
    return { booked: { ...booked, member: nameOf(booked.member) } }
  } catch (e) {
    if (e instanceof NeedsAnswer) return { question: e.question }
    if (e instanceof SlotInPastError) throw new Fail(409, 'slot-in-past', e.message)
    if (e instanceof NotEnoughCourtsError) throw new Fail(409, 'not-enough-courts', e.message)
    throw e
  }
}

const refusals: Record<LinkRefusal, (clubName: string, memberId: string) => Fail> = {
  'no-such-member': (clubName, memberId) => new Fail(404, 'not-found', `No member ${memberId} at ${clubName}`),
  'different-person': memberMismatch,
}

async function link(ctx: Ctx): Promise<User> {
  const user = need(ctx)
  const r = await body<LinkRequest>(ctx.req)
  if (typeof r.clubId !== 'string' || !isClub(r.clubId)) throw new Fail(400, 'bad-request', 'Unknown club')
  if (typeof r.memberId !== 'string' || !r.memberId.trim()) throw new Fail(400, 'bad-request', 'memberId is required')
  const club = clubById[r.clubId]
  const outcome = await linkMember(club, user, r.memberId)
  if ('refused' in outcome) throw refusals[outcome.refused](club.name, r.memberId)
  db.setMemberId(user.id, club.id, outcome.member.id)
  return db.userById(user.id)
}

const routes: [method: string, pattern: RegExp, handler: Handler][] = [
  ['GET', /^\/api\/clubs\/([\w-]+)\/courts$/, (c) => club(c).listCourts()],
  ['GET', /^\/api\/clubs\/([\w-]+)\/schedule$/, (c) => club(c).getSchedule(param(c, 'date'))],

  ['GET', /^\/api\/availability$/, availability],

  ['GET', /^\/api\/me$/, (c) => c.user],
  ['POST', /^\/api\/login$/, async (c) => {
    const p = cleanPerson(await body<Person>(c.req))
    const user = db.upsertUser(p.name, p.phone)
    const token = db.createSession(user.id)
    c.res.setHeader('Set-Cookie', `${SESSION}=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${60 * 60 * 24 * 365}`)
    return user
  }],
  ['POST', /^\/api\/logout$/, (c) => {
    if (c.token) db.deleteSession(c.token)
    c.res.setHeader('Set-Cookie', `${SESSION}=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0`)
    return null
  }],
  ['PUT', /^\/api\/me$/, async (c) => {
    const user = need(c)
    const p = cleanPerson(await body<Person>(c.req))
    try {
      return db.updateUser(user.id, { ...p, memberIds: user.memberIds })
    } catch {
      throw new Fail(409, 'bad-request', 'Another account already uses that phone number')
    }
  }],

  ['POST', /^\/api\/me\/links$/, link],

  ['GET', /^\/api\/bookings\/mine$/, (c) => db.upcomingGroups(need(c).id)],
  ['POST', /^\/api\/bookings$/, book],
  ['POST', /^\/api\/bookings\/cancel$/, async (c) => {
    const user = need(c)
    const { groupId } = await body<{ groupId: string }>(c.req)
    const g = db.groupFor(user.id, groupId)
    if (!g.length) throw new Fail(404, 'not-found', 'No such booking')
    await cancelGroup(g[0].clubId, g.map((b) => b.id))
    return null
  }],

  ['GET', /^\/api\/admin\/bookings$/, () => db.allBookings()],
  ['GET', /^\/api\/admin\/members$/, () => db.usersWithBookings()],
  ['DELETE', /^\/api\/admin\/users\/(\d+)$/, (c) => {
    needAdmin(c)
    const id = Number(c.params[0])
    if (!db.usersWithBookings().some((m) => m.user.id === id)) throw new Fail(404, 'not-found', 'No such user')
    if (db.upcomingGroups(id).length) throw new Fail(409, 'bad-request', 'Cancel their upcoming bookings first')
    db.deleteUser(id)
    return null
  }],
  ['POST', /^\/api\/admin\/cancel$/, async (c) => {
    const { clubId, bookingId } = await body<{ clubId: string; bookingId: string }>(c.req)
    if (!isClub(clubId) || !db.findBooking(clubId, bookingId)) throw new Fail(404, 'not-found', 'We did not make that booking')
    await cancelGroup(clubId, [bookingId])
    return null
  }],
]

const send = (res: ServerResponse, status: number, data: unknown) => {
  res.writeHead(status, { 'Content-Type': 'application/json' })
  res.end(JSON.stringify(data ?? null))
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', 'http://localhost')
  const token = cookie(req, SESSION)
  const user = token ? db.userForSession(token) : null
  try {
    for (const [method, pattern, handler] of routes) {
      const m = req.method === method && url.pathname.match(pattern)
      if (m) return send(res, 200, await handler({ req, res, url, params: m.slice(1), token, user }))
    }
    if (req.method === 'GET' && !url.pathname.startsWith('/api/') && await sendStatic(res, url.pathname)) return
    throw new Fail(404, 'not-found', `No route ${req.method} ${url.pathname}`)
  } catch (e) {
    if (e instanceof Fail) return send(res, e.status, { error: e.code, message: e.message })
    console.error(e)
    send(res, 500, { error: 'internal', message: e instanceof Error ? e.message : String(e) })
  }
})

const port = Number(process.env.PORT ?? 8787)
server.listen(port, () => console.log(`api listening on http://localhost:${port}`))
process.on('SIGTERM', () => server.close(() => process.exit(0)))
