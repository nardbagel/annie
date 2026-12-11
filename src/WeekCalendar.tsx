import type { MergedSlot } from './slots'
import { clock, dateOf, dayLabel, minutesOfDay, useNow } from './time'

const STEP = 15
const DAY_START = 7 * 60
const DAY_END = 22 * 60

export function WeekCalendar({ dates, slots, onPick }: { dates: string[]; slots: MergedSlot[]; onPick: (s: MergedSlot[]) => void }) {
  const rows: number[] = []
  for (let t = DAY_START; t < DAY_END; t += STEP) rows.push(t)

  const starts = new Map<string, MergedSlot[]>()
  const covered = new Set<string>()
  for (const s of slots) {
    const t = minutesOfDay(s.start)
    const k = `${s.date}|${t}`
    starts.set(k, [...(starts.get(k) ?? []), s].sort((a, b) => a.minutes - b.minutes))
    for (let x = t; x < t + s.minutes; x += STEP) covered.add(`${s.date}|${x}`)
  }
  const now = useNow()
  const todayStr = dateOf(now)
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
