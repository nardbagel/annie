import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import type { BookingRecord, MemberBookings, User } from '../shared/api.ts'
import type { ClubId, Member } from '../shared/types.ts'

const path = process.env.DB_PATH ?? 'data/annie.db'
mkdirSync(dirname(path), { recursive: true })
const db = new DatabaseSync(path)

db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY,
    name TEXT NOT NULL,
    phone TEXT NOT NULL UNIQUE,
    member_ids TEXT NOT NULL DEFAULT '{}',
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );
  CREATE TABLE IF NOT EXISTS sessions (
    token TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );
  CREATE TABLE IF NOT EXISTS bookings (
    club_id TEXT NOT NULL,
    id TEXT NOT NULL,
    user_id INTEGER NOT NULL REFERENCES users(id),
    group_id TEXT NOT NULL,
    court_id TEXT NOT NULL,
    type_id TEXT NOT NULL,
    start TEXT NOT NULL,
    end TEXT NOT NULL,
    member_id TEXT NOT NULL,
    member_name TEXT NOT NULL,
    phone TEXT NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('confirmed', 'cancelled')),
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (club_id, id)
  );
  CREATE INDEX IF NOT EXISTS bookings_user ON bookings (user_id, start);
  CREATE INDEX IF NOT EXISTS bookings_group ON bookings (group_id);
  CREATE TABLE IF NOT EXISTS club_members (
    club_id TEXT NOT NULL,
    id TEXT NOT NULL,
    first_name TEXT NOT NULL,
    last_name TEXT NOT NULL,
    phone TEXT NOT NULL,
    email TEXT,
    birth_date TEXT,
    updated_at TEXT NOT NULL,
    PRIMARY KEY (club_id, id)
  );
  CREATE INDEX IF NOT EXISTS club_members_phone ON club_members (club_id, phone);
`)

interface UserRow { id: number; name: string; phone: string; member_ids: string }
const toUser = (r: UserRow): User => ({ id: r.id, name: r.name, phone: r.phone, memberIds: JSON.parse(r.member_ids) })

interface BookingRow {
  club_id: ClubId; id: string; group_id: string; court_id: string; type_id: string; start: string; end: string
  member_id: string; member_name: string; phone: string; status: BookingRecord['status']
}
const toBooking = (r: BookingRow): BookingRecord => ({
  clubId: r.club_id, id: r.id, groupId: r.group_id, courtId: r.court_id, typeId: r.type_id, start: r.start, end: r.end,
  memberId: r.member_id, memberName: r.member_name, phone: r.phone, status: r.status,
})

interface MemberRow {
  id: string; first_name: string; last_name: string; phone: string; email: string | null; birth_date: string | null; updated_at: string
}
const toMember = (r: MemberRow): Member => ({
  id: r.id, firstName: r.first_name, lastName: r.last_name, phone: r.phone,
  email: r.email, birthDate: r.birth_date, updatedAt: r.updated_at,
})

export function upsertUser(name: string, phone: string): User {
  const row = db.prepare(`
    INSERT INTO users (name, phone) VALUES (?, ?)
    ON CONFLICT (phone) DO UPDATE SET name = excluded.name
    RETURNING *
  `).get(name, phone) as unknown as UserRow
  return toUser(row)
}

export function userById(id: number): User {
  return toUser(db.prepare('SELECT * FROM users WHERE id = ?').get(id) as unknown as UserRow)
}

export function updateUser(id: number, u: Omit<User, 'id'>): User {
  const row = db.prepare('UPDATE users SET name = ?, phone = ?, member_ids = ? WHERE id = ? RETURNING *')
    .get(u.name, u.phone, JSON.stringify(u.memberIds), id) as unknown as UserRow
  return toUser(row)
}

export function setMemberId(userId: number, clubId: ClubId, memberId: string) {
  db.prepare(`UPDATE users SET member_ids = json_set(member_ids, '$.' || ?, ?) WHERE id = ?`).run(clubId, memberId, userId)
}

export function clearMemberId(userId: number, clubId: ClubId) {
  db.prepare(`UPDATE users SET member_ids = json_remove(member_ids, '$.' || ?) WHERE id = ?`).run(clubId, userId)
}

export function createSession(userId: number): string {
  const token = crypto.randomUUID()
  db.prepare('INSERT INTO sessions (token, user_id) VALUES (?, ?)').run(token, userId)
  return token
}

export function deleteSession(token: string) {
  db.prepare('DELETE FROM sessions WHERE token = ?').run(token)
}

export function userForSession(token: string): User | null {
  const row = db.prepare('SELECT users.* FROM sessions JOIN users ON users.id = sessions.user_id WHERE token = ?').get(token) as UserRow | undefined
  return row ? toUser(row) : null
}

export function recordBookings(userId: number, records: BookingRecord[]) {
  const insert = db.prepare(`
    INSERT INTO bookings (club_id, id, user_id, group_id, court_id, type_id, start, end, member_id, member_name, phone, status)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `)
  db.exec('BEGIN')
  try {
    for (const b of records) insert.run(b.clubId, b.id, userId, b.groupId, b.courtId, b.typeId, b.start, b.end, b.memberId, b.memberName, b.phone, b.status)
    db.exec('COMMIT')
  } catch (e) {
    db.exec('ROLLBACK')
    throw e
  }
}

export function markCancelled(clubId: ClubId, id: string) {
  db.prepare(`UPDATE bookings SET status = 'cancelled' WHERE club_id = ? AND id = ?`).run(clubId, id)
}

export function upcomingGroups(userId: number, now = new Date().toISOString()): BookingRecord[][] {
  const rows = db.prepare(`SELECT * FROM bookings WHERE user_id = ? AND status = 'confirmed' AND end >= ? ORDER BY start`)
    .all(userId, now) as unknown as BookingRow[]
  const groups = new Map<string, BookingRecord[]>()
  for (const b of rows.map(toBooking)) groups.set(b.groupId, [...(groups.get(b.groupId) ?? []), b])
  return [...groups.values()]
}

export function groupFor(userId: number, groupId: string): BookingRecord[] {
  return (db.prepare(`SELECT * FROM bookings WHERE user_id = ? AND group_id = ? AND status = 'confirmed'`)
    .all(userId, groupId) as unknown as BookingRow[]).map(toBooking)
}

export function allBookings(): BookingRecord[] {
  return (db.prepare('SELECT * FROM bookings ORDER BY start').all() as unknown as BookingRow[]).map(toBooking)
}

export function usersWithBookings(): MemberBookings[] {
  const users = (db.prepare('SELECT * FROM users ORDER BY id').all() as unknown as UserRow[]).map(toUser)
  const rows = db.prepare('SELECT * FROM bookings ORDER BY start').all() as unknown as (BookingRow & { user_id: number })[]
  const byUser = new Map<number, BookingRecord[]>(users.map((u) => [u.id, []]))
  for (const r of rows) byUser.get(r.user_id)?.push(toBooking(r))
  return users.map((user) => ({ user, bookings: byUser.get(user.id)! }))
}

export function findBooking(clubId: ClubId, id: string): BookingRecord | null {
  const row = db.prepare('SELECT * FROM bookings WHERE club_id = ? AND id = ?').get(clubId, id) as BookingRow | undefined
  return row ? toBooking(row) : null
}

export function lastBookedByMember(clubId: ClubId): Map<string, string> {
  const rows = db.prepare('SELECT member_id, MAX(start) AS last FROM bookings WHERE club_id = ? GROUP BY member_id').all(clubId) as { member_id: string; last: string }[]
  return new Map(rows.map((r) => [r.member_id, r.last]))
}

export function saveMembers(clubId: ClubId, members: (Member & { updatedAt: string })[]) {
  const upsert = db.prepare(`
    INSERT INTO club_members (club_id, id, first_name, last_name, phone, email, birth_date, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT (club_id, id) DO UPDATE SET
      first_name = excluded.first_name, last_name = excluded.last_name, phone = excluded.phone,
      email = excluded.email, birth_date = excluded.birth_date, updated_at = excluded.updated_at
  `)
  db.exec('BEGIN')
  try {
    for (const m of members) upsert.run(clubId, m.id, m.firstName, m.lastName, m.phone, m.email, m.birthDate, m.updatedAt)
    db.exec('COMMIT')
  } catch (e) {
    db.exec('ROLLBACK')
    throw e
  }
}

export function membersByPhone(clubId: ClubId, phone: string): Member[] {
  return (db.prepare('SELECT * FROM club_members WHERE club_id = ? AND phone = ?')
    .all(clubId, phone) as unknown as MemberRow[]).map(toMember)
}

export function newestMemberChange(clubId: ClubId): string | undefined {
  const row = db.prepare('SELECT MAX(updated_at) AS newest FROM club_members WHERE club_id = ?').get(clubId) as { newest: string | null }
  return row.newest ?? undefined
}

export function deleteUser(id: number) {
  db.exec('BEGIN')
  try {
    db.prepare('DELETE FROM bookings WHERE user_id = ?').run(id)
    db.prepare('DELETE FROM users WHERE id = ?').run(id)
    db.exec('COMMIT')
  } catch (e) {
    db.exec('ROLLBACK')
    throw e
  }
}
