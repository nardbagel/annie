import { useEffect, useState } from 'react'
import { clubs, type ClubAdapter, type Court, type CourtBlock } from './clubs'
import { loadBookings, markCancelled } from './booking'
import { clock, minutesOfDay, timeOf } from './time'

const DAY_START = 7 * 60
const DAY_END = 22 * 60
const PX_PER_MIN = 1.2

interface ClubSchedule { club: ClubAdapter; courts: Court[]; blocks: CourtBlock[] }

export function Admin({ date }: { date: string }) {
  const [data, setData] = useState<ClubSchedule[]>([])
  const [error, setError] = useState<string>()
  const [tick, setTick] = useState(0)

  useEffect(() => {
    let live = true
    Promise.all(clubs.map(async (club) => ({ club, courts: await club.listCourts(), blocks: await club.getSchedule(date) })))
      .then((d) => live && setData(d), (e) => live && setError(String(e)))
    return () => { live = false }
  }, [date, tick])

  // Fill in who holds bookings the club won't name (Riverside) from our own log.
  const ours = new Map(loadBookings().map((b) => [`${b.clubId}:${b.id}`, b]))

  async function cancel(club: ClubAdapter, id: string) {
    await club.cancel(id)
    markCancelled(club.id, id)
    setTick((t) => t + 1)
  }

  const hours: number[] = []
  for (let t = DAY_START; t < DAY_END; t += 60) hours.push(t)

  return (
    <div className="mt-6 space-y-6">
      {error && <p className="text-red-600">{error}</p>}
      {data.map(({ club, courts, blocks }) => (
        <section key={club.id} className="rounded-xl border border-stone-200 bg-white shadow-sm">
          <h2 className="border-b border-stone-200 px-4 py-3 font-semibold">{club.name}</h2>
          <div className="grid text-xs" style={{ gridTemplateColumns: `3.5rem repeat(${courts.length}, minmax(0,1fr))` }}>
            <div />
            {courts.map((c) => (
              <div key={c.id} className="px-2 py-2 text-center font-medium text-stone-600">{c.name}<div className="font-normal text-stone-400">{c.sports.join(' + ')}</div></div>
            ))}
            <div className="relative" style={{ height: (DAY_END - DAY_START) * PX_PER_MIN }}>
              {hours.map((h) => (
                <div key={h} className="absolute right-2 text-[10px] text-stone-400" style={{ top: (h - DAY_START) * PX_PER_MIN - 6 }}>{clock(h)}</div>
              ))}
            </div>
            {courts.map((c) => (
              <div key={c.id} className="relative border-l border-stone-100" style={{ height: (DAY_END - DAY_START) * PX_PER_MIN }}>
                {hours.map((h) => <div key={h} className="absolute inset-x-0 border-t border-stone-100" style={{ top: (h - DAY_START) * PX_PER_MIN }} />)}
                {blocks.filter((b) => b.courtId === c.id).map((b) => {
                  const top = Math.max(0, minutesOfDay(b.start) - DAY_START) * PX_PER_MIN
                  const height = (Date.parse(b.end) - Date.parse(b.start)) / 60000 * PX_PER_MIN
                  const mine = b.bookingId ? ours.get(`${club.id}:${b.bookingId}`) : undefined
                  const who = b.memberName ?? mine?.memberName
                  if (b.kind === 'unavailable') {
                    return <div key={b.start} className="absolute inset-x-1 rounded bg-[repeating-linear-gradient(45deg,#e7e5e4,#e7e5e4_4px,#f5f5f4_4px,#f5f5f4_8px)]" style={{ top, height }} title="Unavailable (club doesn't say why)" />
                  }
                  return (
                    <div key={b.bookingId} style={{ top, height }}
                      className={`group absolute inset-x-1 overflow-hidden rounded px-1.5 py-0.5 leading-tight ${who ? 'bg-emerald-500 text-white' : 'bg-stone-400 text-white'}`}>
                      <div className="font-medium">{who ?? 'Member (private)'}</div>
                      <div className="opacity-80">{timeOf(b.start)} · {b.typeId}</div>
                      {who && b.bookingId && (
                        <button onClick={() => cancel(club, b.bookingId!)} className="absolute top-0.5 right-1 hidden rounded bg-white/20 px-1 group-hover:block">cancel</button>
                      )}
                    </div>
                  )
                })}
              </div>
            ))}
          </div>
        </section>
      ))}
      <p className="text-xs text-stone-500">
        Green: bookings we made, with the member. Gray: other members' bookings (Riverside shows them but not who). Hatched: Northside won't sell that time and doesn't say why (closed or someone else's booking).
      </p>
    </div>
  )
}
