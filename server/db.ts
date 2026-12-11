import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import type { BookingRecord, User } from '../shared/api.ts'
import type { ClubId } from '../shared/types.ts'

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

export function findBooking(clubId: ClubId, id: string): BookingRecord | null {
  const row = db.prepare('SELECT * FROM bookings WHERE club_id = ? AND id = ?').get(clubId, id) as BookingRow | undefined
  return row ? toBooking(row) : null
}

export function lastBookedByMember(clubId: ClubId): Map<string, string> {
  const rows = db.prepare('SELECT member_id, MAX(start) AS last FROM bookings WHERE club_id = ? GROUP BY member_id').all(clubId) as { member_id: string; last: string }[]
  return new Map(rows.map((r) => [r.member_id, r.last]))
}
