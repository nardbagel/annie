import { useEffect, useState } from 'react'
import { clubs, type ReservationType, type Slot, type Sport } from './clubs'

const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Denver' })
const fmt = (iso: string) => new Date(iso).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: 'America/Denver' })

// Temporary smoke-test page: proves every adapter answers through the same interface.
export default function App() {
  const [date, setDate] = useState(today())
  const [sport, setSport] = useState<Sport>('tennis')
  const [rows, setRows] = useState<{ club: string; type: ReservationType; slots: Slot[] }[]>([])
  const [error, setError] = useState<string>()

  useEffect(() => {
    setError(undefined)
    Promise.all(
      clubs.map(async (club) => {
        const types = (await club.listReservationTypes()).filter((t) => t.sport === sport)
        return Promise.all(types.map(async (type) => ({ club: club.name, type, slots: await club.getAvailability(date, type.id) })))
      }),
    ).then((r) => setRows(r.flat()), (e) => setError(String(e)))
  }, [date, sport])

  return (
    <main className="mx-auto max-w-4xl p-8 font-sans">
      <h1 className="text-3xl font-semibold tracking-tight">Court Scheduler</h1>
      <div className="mt-6 flex gap-3">
        <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="rounded border px-3 py-2" />
        {(['tennis', 'pickleball'] as const).map((s) => (
          <button key={s} onClick={() => setSport(s)} className={`rounded px-4 py-2 capitalize ${s === sport ? 'bg-black text-white' : 'border'}`}>{s}</button>
        ))}
      </div>
      {error && <p className="mt-4 text-red-600">{error}</p>}
      {rows.map(({ club, type, slots }) => (
        <section key={club + type.id} className="mt-8">
          <h2 className="font-medium">{club} · {type.label} ({type.durationMinutes} min) · {slots.length} open</h2>
          <div className="mt-2 flex flex-wrap gap-1 text-sm">
            {slots.slice(0, 60).map((s) => (
              <span key={s.courtId + s.start} className="rounded bg-gray-100 px-2 py-1">{fmt(s.start)} · {s.courtId}</span>
            ))}
          </div>
        </section>
      ))}
    </main>
  )
}
