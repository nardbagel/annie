import { useEffect, useState } from 'react'
import { clubs, type ClubAdapter, type Court, type ReservationType, type Slot, type Sport } from './clubs'

const TZ = 'America/Denver'
const STEP = 15 // minutes per row
const DAY_START = 7 * 60
const DAY_END = 22 * 60

const today = () => new Date().toLocaleDateString('en-CA', { timeZone: TZ })
const minutesOfDay = (iso: string) => {
  const [h, m] = new Date(iso).toLocaleTimeString('en-GB', { timeZone: TZ, hour12: false }).split(':').map(Number)
  return h * 60 + m
}
const label = (min: number) => {
  const h = Math.floor(min / 60), m = min % 60
  return `${((h + 11) % 12) + 1}${m ? `:${String(m).padStart(2, '0')}` : ''} ${h < 12 ? 'am' : 'pm'}`
}

interface ClubDay { club: ClubAdapter; courts: Court[]; types: ReservationType[]; slots: Slot[] }

async function loadClubDay(club: ClubAdapter, date: string, sport: Sport): Promise<ClubDay> {
  const [courts, allTypes] = await Promise.all([club.listCourts(), club.listReservationTypes()])
  const types = allTypes.filter((t) => t.sport === sport)
  const slots = (await Promise.all(types.map((t) => club.getAvailability(date, t.id)))).flat()
  return { club, courts: courts.filter((c) => c.sports.includes(sport)), types, slots }
}

export default function App() {
  const [date, setDate] = useState(today())
  const [sport, setSport] = useState<Sport>('tennis')
  const [days, setDays] = useState<ClubDay[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string>()

  useEffect(() => {
    let live = true
    setLoading(true)
    setError(undefined)
    Promise.all(clubs.map((c) => loadClubDay(c, date, sport)))
      .then((d) => live && setDays(d), (e) => live && setError(String(e)))
      .finally(() => live && setLoading(false))
    return () => { live = false }
  }, [date, sport])

  return (
    <main className="mx-auto max-w-6xl p-6 font-sans text-stone-900">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <h1 className="text-3xl font-semibold tracking-tight">Court Scheduler</h1>
        <div className="flex gap-2">
          <input type="date" value={date} min={today()} onChange={(e) => setDate(e.target.value)} className="rounded-lg border border-stone-300 px-3 py-2" />
          <div className="flex rounded-lg border border-stone-300 p-0.5">
            {(['tennis', 'pickleball'] as const).map((s) => (
              <button key={s} onClick={() => setSport(s)} className={`rounded-md px-4 py-1.5 capitalize ${s === sport ? 'bg-stone-900 text-white' : ''}`}>{s}</button>
            ))}
          </div>
        </div>
      </header>

      <Legend />
      {error && <p className="mt-4 text-red-600">{error}</p>}

      <div className={`mt-6 grid gap-6 md:grid-cols-2 ${loading ? 'opacity-50' : ''}`}>
        {days.map((d) => <ClubCalendar key={d.club.id} day={d} />)}
      </div>
    </main>
  )
}

function Legend() {
  return (
    <div className="mt-4 flex gap-4 text-xs text-stone-600">
      <span className="flex items-center gap-1.5"><i className="size-3 rounded-sm bg-emerald-400" /> can start here</span>
      <span className="flex items-center gap-1.5"><i className="size-3 rounded-sm bg-emerald-100" /> open</span>
      <span className="flex items-center gap-1.5"><i className="size-3 rounded-sm bg-stone-200" /> booked / closed</span>
    </div>
  )
}

function ClubCalendar({ day }: { day: ClubDay }) {
  const rows: number[] = []
  for (let t = DAY_START; t < DAY_END; t += STEP) rows.push(t)

  // Per court: which rows a slot starts on, and which rows any open slot covers.
  const starts = new Map<string, Map<number, Slot[]>>()
  const covered = new Map<string, Set<number>>()
  for (const s of day.slots) {
    const a = minutesOfDay(s.start), b = minutesOfDay(s.end)
    if (!starts.has(s.courtId)) starts.set(s.courtId, new Map())
    const m = starts.get(s.courtId)!
    m.set(a, [...(m.get(a) ?? []), s])
    if (!covered.has(s.courtId)) covered.set(s.courtId, new Set())
    for (let t = a; t < b; t += STEP) covered.get(s.courtId)!.add(t)
  }
  const typeLabel = (id: string) => day.types.find((t) => t.id === id)
  const cols = `3.5rem repeat(${day.courts.length}, minmax(0, 1fr))`

  return (
    <section className="rounded-xl border border-stone-200 bg-white shadow-sm">
      <div className="border-b border-stone-200 px-4 py-3">
        <h2 className="font-semibold">{day.club.name}</h2>
        <p className="text-xs text-stone-500">{day.types.map((t) => `${t.label} · ${t.durationMinutes} min`).join('  /  ')}</p>
      </div>
      <div className="grid text-xs" style={{ gridTemplateColumns: cols }}>
        <div />
        {day.courts.map((c) => <div key={c.id} className="truncate px-1 py-2 text-center font-medium text-stone-600">{c.name}</div>)}
        {rows.map((t) => (
          <Row key={t} t={t} courts={day.courts} starts={starts} covered={covered} typeLabel={typeLabel} />
        ))}
      </div>
    </section>
  )
}

function Row({ t, courts, starts, covered, typeLabel }: {
  t: number; courts: Court[]
  starts: Map<string, Map<number, Slot[]>>; covered: Map<string, Set<number>>
  typeLabel: (id: string) => ReservationType | undefined
}) {
  const onHour = t % 60 === 0
  return (
    <>
      <div className={`pr-2 text-right text-[10px] leading-4 text-stone-400 ${onHour ? 'border-t border-stone-200' : ''}`}>{onHour ? label(t) : ''}</div>
      {courts.map((c) => {
        const here = starts.get(c.id)?.get(t)
        const open = covered.get(c.id)?.has(t)
        const title = here
          ? `${label(t)} · ${here.map((s) => `${typeLabel(s.typeId)?.durationMinutes} min`).join(' or ')}`
          : open ? 'Open' : 'Booked / closed'
        return (
          <div key={c.id} title={title} className={`m-px h-4 rounded-sm ${onHour ? 'mt-0.5' : ''} ${here ? 'cursor-pointer bg-emerald-400 hover:bg-emerald-600' : open ? 'bg-emerald-100' : 'bg-stone-200'}`} />
        )
      })}
    </>
  )
}
