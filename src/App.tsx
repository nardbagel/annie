import { useEffect, useMemo, useState } from 'react'
import { clubs, type ClubId, type ReservationType, type Sport } from './clubs'
import { ClubFilter } from './ClubFilter'
import { MyBookings, upcomingFor } from './MyBookings'
import { ProfileMenu } from './ProfileMenu'
import { useProfile } from './profile'
import { Admin } from './Admin'
import { BookingModal } from './BookingModal'
import { WeekCalendar, mergeSlots, type DayData, type MergedSlot } from './WeekCalendar'
import { today } from './time'

const isAdmin = new URLSearchParams(location.search).has('admin')

const addDays = (date: string, n: number) => {
  const d = new Date(`${date}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}

interface Week {
  days: DayData[]
  types: Map<string, ReservationType> // `${clubId}:${typeId}`
  courtsBySport: Record<string, number> // max courts at any single club
  flexibility: Record<string, number> // how many sports each club's courts serve
}

async function loadWeek(dates: string[], sport: Sport, only: ClubId[]): Promise<Week> {
  const perClub = await Promise.all(clubs.filter((c) => only.includes(c.id)).map(async (club) => {
    const [courts, allTypes] = await Promise.all([club.listCourts(), club.listReservationTypes()])
    const types = allTypes.filter((t) => t.sport === sport)
    const mine = courts.filter((c) => c.sports.includes(sport))
    const byDay = await Promise.all(dates.map(async (date) =>
      (await Promise.all(types.map((t) => club.getAvailability(date, t.id)))).flat()))
    return { club, types, count: mine.length, flex: Math.max(...mine.map((c) => c.sports.length)), byDay }
  }))
  return {
    days: dates.map((date, i) => ({ date, slots: perClub.flatMap((c) => c.byDay[i]) })),
    types: new Map(perClub.flatMap((c) => c.types.map((t) => [`${c.club.id}:${t.id}`, t] as const))),
    courtsBySport: { [sport]: Math.max(...perClub.map((c) => c.count)) },
    flexibility: Object.fromEntries(perClub.map((c) => [c.club.id, c.flex])),
  }
}

export default function App() {
  const [weekStart, setWeekStart] = useState(today())
  const [sport, setSport] = useState<Sport>('tennis')
  const [courts, setCourts] = useState(1)
  const [length, setLength] = useState<number | 'any'>('any')
  const [week, setWeek] = useState<Week>()
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string>()
  const [picked, setPicked] = useState<MergedSlot[]>()
  const [tick, setTick] = useState(0)
  const [selectedClubs, setSelectedClubs] = useState<ClubId[]>(clubs.map((c) => c.id))
  const [showMine, setShowMine] = useState(false)
  const { profile, setProfile, learnMemberId } = useProfile()

  useEffect(() => {
    const refresh = () => document.visibilityState === 'visible' && setTick((t) => t + 1)
    document.addEventListener('visibilitychange', refresh)
    return () => document.removeEventListener('visibilitychange', refresh)
  }, [])

  const dates = useMemo(() => Array.from({ length: 7 }, (_, i) => addDays(weekStart, i)), [weekStart])

  useEffect(() => {
    if (isAdmin) return
    let live = true
    setLoading(true)
    setError(undefined)
    loadWeek(dates, sport, selectedClubs)
      .then((w) => live && setWeek(w), (e) => live && setError(String(e)))
      .finally(() => live && setLoading(false))
    return () => { live = false }
  }, [dates, sport, selectedClubs, tick])

  const maxCourts = week?.courtsBySport[sport] ?? 1
  const effCourts = Math.min(courts, maxCourts) // filtering clubs can lower the ceiling
  // Lengths come from the clubs, not from us: tennis is 60 at both; pickleball is 45 at both
  // plus a 90 that only Riverside sells. Label lengths that not every club offers.
  const lengths = useMemo(() => {
    const byMin = new Map<number, Set<string>>()
    for (const [key, t] of week?.types ?? []) {
      const club = clubs.find((c) => c.id === key.split(':')[0])!
      byMin.set(t.durationMinutes, (byMin.get(t.durationMinutes) ?? new Set()).add(club.name.split(' ')[0]))
    }
    const all = new Set([...(week?.types.keys() ?? [])].map((k) => k.split(':')[0])).size
    return [...byMin].sort(([a], [b]) => a - b).map(([min, cs]) => ({ min, only: cs.size < all ? [...cs].join(', ') : undefined }))
  }, [week])
  const effLength = length !== 'any' && lengths.some((l) => l.min === length) ? length : 'any'
  const merged = useMemo(() => {
    const all = week ? mergeSlots(week.days, week.types, effCourts) : []
    return effLength === 'any' ? all : all.filter((s) => s.minutes === effLength)
  }, [week, effCourts, effLength])
  const canGoBack = weekStart > today()
  const upcoming = useMemo(() => (profile ? upcomingFor(profile.phone).length : 0), [profile, tick])

  return (
    <main className="mx-auto max-w-6xl p-6 font-sans text-stone-900">
      <div className="flex items-center justify-between gap-4">
        <h1 className="text-3xl font-semibold tracking-tight">Court Scheduler{isAdmin && <span className="ml-2 text-base font-normal text-stone-400">admin</span>}</h1>
        {!isAdmin && (
          <div className="flex items-center gap-2">
            {profile && (
              <button onClick={() => setShowMine(true)} className="rounded-full border border-stone-300 px-3 py-1.5 text-sm">
                My bookings{upcoming > 0 && <span className="ml-1.5 rounded-full bg-emerald-600 px-1.5 text-xs text-white">{upcoming}</span>}
              </button>
            )}
            <ProfileMenu profile={profile} onChange={setProfile} />
          </div>
        )}
      </div>
      <header className="mt-6 flex flex-wrap items-end justify-end gap-4">
        <div className="flex flex-wrap items-center gap-2">
          {isAdmin ? (
            <input type="date" value={weekStart} onChange={(e) => setWeekStart(e.target.value)} className="rounded-lg border border-stone-300 px-3 py-2" />
          ) : (
            <>
              <div className="flex items-center rounded-lg border border-stone-300">
                <button disabled={!canGoBack} onClick={() => setWeekStart(addDays(weekStart, -7) < today() ? today() : addDays(weekStart, -7))} className="px-3 py-2 disabled:opacity-30">‹</button>
                <button onClick={() => setWeekStart(today())} className="px-2 py-2 text-sm">Today</button>
                <button onClick={() => setWeekStart(addDays(weekStart, 7))} className="px-3 py-2">›</button>
              </div>
              <div className="flex rounded-lg border border-stone-300 p-0.5">
                {(['tennis', 'pickleball'] as const).map((s) => (
                  <button key={s} onClick={() => setSport(s)} className={`rounded-md px-4 py-1.5 capitalize ${s === sport ? 'bg-stone-900 text-white' : ''}`}>{s}</button>
                ))}
              </div>
              {lengths.length > 0 && (
                <select disabled={lengths.length === 1} value={lengths.length === 1 ? lengths[0].min : effLength} onChange={(e) => setLength(e.target.value === 'any' ? 'any' : Number(e.target.value))} className="rounded-lg border border-stone-300 px-3 py-2 disabled:text-stone-500">
                  {lengths.length > 1 && <option value="any">Any length</option>}
                  {lengths.map((l) => (
                    <option key={l.min} value={l.min}>{l.min} min{l.only ? ` · ${l.only} only` : ''}</option>
                  ))}
                </select>
              )}
              <ClubFilter selected={selectedClubs} onChange={setSelectedClubs} />
              <select value={effCourts} onChange={(e) => setCourts(Number(e.target.value))} className="rounded-lg border border-stone-300 px-3 py-2">
                {Array.from({ length: maxCourts }, (_, i) => i + 1).map((n) => (
                  <option key={n} value={n}>{n} court{n > 1 ? 's' : ''}</option>
                ))}
              </select>
            </>
          )}
        </div>
      </header>

      {isAdmin ? <Admin date={weekStart} /> : (
        <>
          <div className="mt-4 flex gap-4 text-xs text-stone-600">
            <span className="flex items-center gap-1.5"><i className="size-3 rounded-sm bg-emerald-400" /> click to book</span>
            <span className="flex items-center gap-1.5"><i className="size-3 rounded-sm bg-emerald-100" /> open</span>
            <span className="flex items-center gap-1.5"><i className="size-3 rounded-sm bg-stone-100" /> unavailable</span>
            <span className="ml-auto text-stone-400">Both clubs, one calendar. We pick the court.</span>
          </div>
          {error && <p className="mt-4 text-red-600">{error}</p>}
          <div className={`mt-4 transition-opacity ${loading ? 'opacity-50' : ''}`}>
            <WeekCalendar dates={dates} slots={merged} onPick={setPicked} />
          </div>
        </>
      )}

      {picked && week && (
        <BookingModal slots={picked} courts={effCourts} flexibility={week.flexibility} profile={profile} onProfile={setProfile}
          onClose={() => setPicked(undefined)} onBooked={(clubId, id) => { learnMemberId(clubId, id); setTick((t) => t + 1) }} />
      )}
      {showMine && profile && <MyBookings phone={profile.phone} onClose={() => setShowMine(false)} onChanged={() => setTick((t) => t + 1)} />}
    </main>
  )
}
