import { clubById } from './clubs'
import type { BookingRecord } from './booking'
import { useCancel, useMyBookings } from './queries'
import { dayOf, timeOf } from './time'

export function MyBookings({ phone, onClose }: { phone: string; onClose: () => void }) {
  const { data: groups = [], isPending } = useMyBookings(phone)
  const cancel = useCancel()
  const cancelling = (g: BookingRecord[]) => cancel.isPending && cancel.variables?.bookingIds[0] === g[0].id

  return (
    <div className="fixed inset-0 z-10 flex justify-end bg-stone-900/30" onClick={onClose}>
      <aside className="h-full w-full max-w-sm overflow-y-auto bg-white p-6 shadow-xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between">
          <h2 className="text-xl font-semibold">Upcoming</h2>
          <button onClick={onClose} className="text-stone-400 hover:text-stone-900">✕</button>
        </div>
        {!isPending && groups.length === 0 && <p className="mt-6 text-sm text-stone-500">Nothing booked yet. Pick a green time to get on court.</p>}
        {cancel.error && <p className="mt-4 text-sm text-red-600">{String(cancel.error)}</p>}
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
                <button disabled={cancelling(g)} onClick={() => cancel.mutate({ clubId: b.clubId, bookingIds: g.map((x) => x.id) })}
                  className="mt-3 text-sm text-red-600 hover:underline disabled:opacity-50">
                  {cancelling(g) ? 'Cancelling…' : 'Cancel booking'}
                </button>
              </li>
            )
          })}
        </ul>
      </aside>
    </div>
  )
}
