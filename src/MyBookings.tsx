import { useState } from 'react'
import { clubById } from './clubs'
import { digits } from './clubs/util'
import { loadBookings, markCancelled, type BookingRecord } from './booking'
import { dayOf, timeOf } from './time'

/** Upcoming, still-confirmed bookings for this phone number, grouped (multi-court bookings stay together). */
export function upcomingFor(phone: string): BookingRecord[][] {
  const p = digits(phone)
  const now = Date.now()
  const groups = new Map<string, BookingRecord[]>()
  for (const b of loadBookings()) {
    if (b.status !== 'confirmed' || b.phone !== p || Date.parse(b.end) < now) continue
    groups.set(b.groupId, [...(groups.get(b.groupId) ?? []), b])
  }
  return [...groups.values()].sort((a, b) => a[0].start.localeCompare(b[0].start))
}

export function MyBookings({ phone, onClose, onChanged }: { phone: string; onClose: () => void; onChanged: () => void }) {
  const [groups, setGroups] = useState(() => upcomingFor(phone))
  const [busy, setBusy] = useState<string>()

  async function cancel(group: BookingRecord[]) {
    setBusy(group[0].groupId)
    const club = clubById[group[0].clubId]
    await Promise.all(group.map((b) => club.cancel(b.id)))
    group.forEach((b) => markCancelled(b.clubId, b.id))
    setGroups(upcomingFor(phone))
    setBusy(undefined)
    onChanged()
  }

  return (
    <div className="fixed inset-0 z-10 flex justify-end bg-stone-900/30" onClick={onClose}>
      <aside className="h-full w-full max-w-sm overflow-y-auto bg-white p-6 shadow-xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between">
          <h2 className="text-xl font-semibold">Upcoming</h2>
          <button onClick={onClose} className="text-stone-400 hover:text-stone-900">✕</button>
        </div>
        {groups.length === 0 && <p className="mt-6 text-sm text-stone-500">Nothing booked yet. Pick a green time to get on court.</p>}
        <ul className="mt-4 space-y-3">
          {groups.map((g) => {
            const b = g[0]
            const mins = (Date.parse(b.end) - Date.parse(b.start)) / 60000
            return (
              <li key={b.groupId} className="rounded-xl border border-stone-200 p-4">
                <div className="text-sm text-stone-500">{dayOf(b.start)}</div>
                <div className="text-lg font-semibold">{timeOf(b.start)} <span className="text-sm font-normal text-stone-500">· {mins} min</span></div>
                <div className="mt-1 text-sm">{clubById[b.clubId].name}</div>
                <div className="text-xs text-stone-500">{g.length > 1 ? `${g.length} courts: ${g.map((x) => x.courtId).join(', ')}` : `Court ${b.courtId}`}</div>
                <button disabled={busy === b.groupId} onClick={() => cancel(g)} className="mt-3 text-sm text-red-600 hover:underline disabled:opacity-50">
                  {busy === b.groupId ? 'Cancelling…' : 'Cancel booking'}
                </button>
              </li>
            )
          })}
        </ul>
      </aside>
    </div>
  )
}
