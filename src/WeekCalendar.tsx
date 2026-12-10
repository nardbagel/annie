import type { ClubId, ReservationType, Slot } from './clubs'
import type { ClubOption } from './booking'
import { TZ, clock, minutesOfDay, useNow } from './time'

const STEP = 15
const DAY_START = 7 * 60
const DAY_END = 22 * 60

/** One open time in the merged list: a day, a start, a length, and every club that can host it. */
export interface MergedSlot { date: string; start: string; minutes: number; options: ClubOption[] }

export interface DayData { date: string; slots: Slot[] }

/** Merge every club's open slots into one list keyed by (start, length). */
export function mergeSlots(days: DayData[], types: Map<string, ReservationType>, courts: number): MergedSlot[] {
  const out: MergedSlot[] = []
  for (const { date, slots } of days) {
    const groups = new Map<string, Map<ClubId, Slot[]>>()
    for (const s of slots) {
      const minutes = types.get(`${s.clubId}:${s.typeId}`)!.durationMinutes
      const key = `${s.start}|${minutes}`
      const g = groups.get(key) ?? new Map<ClubId, Slot[]>()
      g.set(s.clubId, [...(g.get(s.clubId) ?? []), s])
      groups.set(key, g)
    }
    for (const [key, g] of groups) {
      const [start, minutes] = key.split('|')
      const options = [...g].filter(([, c]) => c.length >= courts).map(([clubId, candidates]) => ({ clubId, candidates }))
      if (options.length) out.push({ date, start, minutes: Number(minutes), options })
    }
  }
  return out
}

const dayLabel = (date: string) => {
  const d = new Date(`${date}T12:00:00Z`)
  return { dow: d.toLocaleDateString('en-US', { weekday: 'short', timeZone: 'UTC' }), dom: d.getUTCDate() }
}

export function WeekCalendar({ dates, slots, onPick }: { dates: string[]; slots: MergedSlot[]; onPick: (s: MergedSlot[]) => void }) {
  const rows: number[] = []
  for (let t = DAY_START; t < DAY_END; t += STEP) rows.push(t)

  const starts = new Map<string, MergedSlot[]>() // `${date}|${minute}` → lengths available
  const covered = new Set<string>()
  for (const s of slots) {
    const t = minutesOfDay(s.start)
    const k = `${s.date}|${t}`
    starts.set(k, [...(starts.get(k) ?? []), s].sort((a, b) => a.minutes - b.minutes))
    for (let x = t; x < t + s.minutes; x += STEP) covered.add(`${s.date}|${x}`)
  }
  const now = useNow()
  const todayStr = new Date(now).toLocaleDateString('en-CA', { timeZone: TZ })
  const nowMin = minutesOfDay(new Date(now).toISOString())

  return (
    <section className="overflow-x-auto rounded-xl border border-stone-200 bg-white shadow-sm">
      <div className="grid min-w-[44rem] text-xs" style={{ gridTemplateColumns: `3.5rem repeat(${dates.length}, minmax(0,1fr))` }}>
        <div className="sticky top-0 z-[1] bg-white" />
        {dates.map((d) => {
          const { dow, dom } = dayLabel(d)
          return (
            <div key={d} className="sticky top-0 z-[1] border-b border-stone-200 bg-white py-2 text-center">
              <div className="text-stone-500">{dow}</div>
              <div className={`mx-auto mt-0.5 flex size-7 items-center justify-center rounded-full text-sm font-semibold ${d === todayStr ? 'bg-stone-900 text-white' : ''}`}>{dom}</div>
            </div>
          )
        })}
        {rows.map((t) => {
          const onHour = t % 60 === 0
          return (
            <div key={t} className="contents">
              <div className={`pr-2 text-right text-[10px] leading-4 text-stone-400 ${onHour ? 'border-t border-stone-200' : ''}`}>{onHour ? clock(t) : ''}</div>
              {dates.map((d) => {
                // Drop anything that has started since the page loaded.
                const here = starts.get(`${d}|${t}`)?.filter((s) => Date.parse(s.start) > now)
                const past = d < todayStr || (d === todayStr && t + STEP <= nowMin)
                const nowLine = d === todayStr && nowMin >= t && nowMin < t + STEP
                const cls = `mx-px my-px h-4 rounded-sm ${onHour ? 'mt-0.5' : ''}`
                const cell = here?.length ? (
                  <button onClick={() => onPick(here)} title={`${clock(t)} · ${here.map((s) => s.minutes).join(' or ')} min`}
                    className={`${cls} block w-[calc(100%-2px)] truncate bg-emerald-400 px-1 text-left text-[10px] leading-4 text-emerald-950 hover:bg-emerald-600 hover:text-white`}>
                    {clock(t)}
                  </button>
                ) : (
                  <div className={`${cls} ${past ? 'bg-stone-50' : covered.has(`${d}|${t}`) ? 'bg-emerald-100' : 'bg-stone-100'}`} />
                )
                return (
                  <div key={d} className="relative">
                    {cell}
                    {nowLine && (
                      <div className="pointer-events-none absolute inset-x-0 z-[1] flex items-center" style={{ top: `${((nowMin - t) / STEP) * 100}%` }}>
                        <span className="-ml-1 size-2 rounded-full bg-rose-500" />
                        <span className="h-0.5 flex-1 bg-rose-500" />
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          )
        })}
      </div>
    </section>
  )
}
