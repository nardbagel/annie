import { useMemo, useState } from 'react'
import { Select, control } from './controls'
import type { ClubId, Sport } from '../shared/types'
import { ClubFilter } from './ClubFilter'
import { MyBookings } from './MyBookings'
import { directory, useAccount, useMe, useMyBookings, useWeek } from './queries'
import { ProfileMenu, type Profile } from './ProfileMenu'
import { Admin } from './Admin'
import { BookingModal } from './BookingModal'
import { WeekCalendar, mergeSlots, type MergedSlot } from './WeekCalendar'
import { today } from './time'

const isAdmin = new URLSearchParams(location.search).has('admin')

const addDays = (date: string, n: number) => {
  const d = new Date(`${date}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}

export default function App() {
  const [weekStart, setWeekStart] = useState(today())
  const [sport, setSport] = useState<Sport>('tennis')
  const [courts, setCourts] = useState(1)
  const [length, setLength] = useState<number>()
  const [picked, setPicked] = useState<MergedSlot[]>()
  const [selectedClubs, setSelectedClubs] = useState<ClubId[]>(directory.map((c) => c.id))
  const [showMine, setShowMine] = useState(false)
  const { data: me } = useMe()
  const profile = me ?? null
  const account = useAccount()
  const saveProfile = async (p: Profile | null) => {
    if (!p) return account.logout.mutate()
    if (me) return account.update.mutate(p)
    await account.login.mutateAsync(p)
    if (Object.keys(p.memberIds).length) await account.update.mutateAsync(p)
  }

  const dates = useMemo(() => Array.from({ length: 7 }, (_, i) => addDays(weekStart, i)), [weekStart])

  const { week, loading, fetching, error } = useWeek(dates, sport, selectedClubs)
  const { data: mine } = useMyBookings(!!me)

  const maxCourts = week?.maxCourts ?? 1
  const effCourts = Math.min(courts, maxCourts)
  const lengths = useMemo(
    () => [...new Set([...(week?.types.values() ?? [])].map((t) => t.durationMinutes))].sort((a, b) => a - b).map((min) => ({ min })),
    [week],
  )
  const effLength = lengths.some((l) => l.min === length) ? length! : lengths[0]?.min
  const merged = useMemo(() => {
    const all = week ? mergeSlots(week.days, week.types, effCourts) : []
    return all.filter((s) => s.minutes === effLength)
  }, [week, effCourts, effLength])
  const canGoBack = weekStart > today()
  const upcoming = mine?.length ?? 0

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
            <ProfileMenu profile={profile} onChange={saveProfile} />
          </div>
        )}
      </div>
      <header className="mt-6 flex flex-wrap items-end justify-end gap-4">
        <div className="flex flex-wrap items-center gap-2">
          {isAdmin ? (
            <>
              <div className={control}>
                <button onClick={() => setWeekStart(addDays(weekStart, -1))} className="h-full px-3">‹</button>
                <button onClick={() => setWeekStart(today())} className="h-full px-2">Today</button>
                <button onClick={() => setWeekStart(addDays(weekStart, 1))} className="h-full px-3">›</button>
              </div>
              <input type="date" value={weekStart} onChange={(e) => setWeekStart(e.target.value)} className={`${control} px-3`} />
            </>
          ) : (
            <>
              <div className={control}>
                <button disabled={!canGoBack} onClick={() => setWeekStart(addDays(weekStart, -7) < today() ? today() : addDays(weekStart, -7))} className="h-full px-3 disabled:opacity-30">‹</button>
                <button onClick={() => setWeekStart(today())} className="h-full px-2">Today</button>
                <button onClick={() => setWeekStart(addDays(weekStart, 7))} className="h-full px-3">›</button>
              </div>
              <div className={`${control} p-0.5`}>
                {(['tennis', 'pickleball'] as const).map((s) => (
                  <button key={s} onClick={() => setSport(s)} className={`h-full rounded-md px-4 capitalize ${s === sport ? 'bg-stone-900 text-white' : ''}`}>{s}</button>
                ))}
              </div>
              {lengths.length > 0 && (
                <Select disabled={lengths.length === 1} value={effLength} onChange={(e) => setLength(Number(e.target.value))}>
                  {lengths.map((l) => (
                    <option key={l.min} value={l.min}>{l.min} min</option>
                  ))}
                </Select>
              )}
              <ClubFilter selected={selectedClubs} onChange={setSelectedClubs} />
              <Select value={effCourts} onChange={(e) => setCourts(Number(e.target.value))}>
                {Array.from({ length: maxCourts }, (_, i) => i + 1).map((n) => (
                  <option key={n} value={n}>{n} court{n > 1 ? 's' : ''}</option>
                ))}
              </Select>
            </>
          )}
        </div>
      </header>

      {isAdmin ? <Admin date={weekStart} onDate={setWeekStart} /> : (
        <>
          <div className="mt-4 flex gap-4 text-xs text-stone-600">
            <span className="flex items-center gap-1.5"><i className="size-3 rounded-sm bg-emerald-400" /> click to book</span>
            <span className="flex items-center gap-1.5"><i className="size-3 rounded-sm bg-emerald-100" /> open</span>
            <span className="flex items-center gap-1.5"><i className="size-3 rounded-sm bg-stone-100" /> unavailable</span>
            <span className="ml-auto text-stone-400">Both clubs, one calendar. We pick the court.</span>
          </div>
          {error && <p className="mt-4 text-red-600">{String(error)}</p>}
          <div className={`mt-4 transition-opacity ${loading ? 'opacity-50' : ''}`}>
            {fetching && !loading && <p className="mb-1 text-right text-[11px] text-stone-400">refreshing…</p>}
            <WeekCalendar dates={dates} slots={merged} onPick={setPicked} />
          </div>
        </>
      )}

      {picked && week && (
        <BookingModal slots={picked} courts={effCourts} flexibility={week.flexibility} profile={profile} onLogin={saveProfile}
          onClose={() => setPicked(undefined)} />
      )}
      {showMine && profile && <MyBookings onClose={() => setShowMine(false)} />}
    </main>
  )
}
