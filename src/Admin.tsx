import { clubName, directory, useAdminCancel, useAdminMembers, useClubSchedules, useOurBookings } from './queries'
import { clock, dateOf, dayOf, minutesBetween, minutesOfDay, timeOf, useNow } from './time'

const DAY_START = 7 * 60
const DAY_END = 22 * 60
const PX_PER_MIN = 1.2

export function Admin({ date, onDate }: { date: string; onDate: (d: string) => void }) {
  const { data, error } = useClubSchedules(date)
  const cancel = useAdminCancel()

  const ourBookings = useOurBookings().data ?? []
  const now = useNow()
  const ours = new Map(ourBookings.map((b) => [`${b.clubId}:${b.id}`, b]))

  const members = (useAdminMembers().data ?? []).map(({ user, bookings }) => ({
    user,
    upcoming: bookings.filter((b) => b.status === 'confirmed' && Date.parse(b.end) > now),
    others: bookings.filter((b) => b.status !== 'confirmed' || Date.parse(b.end) <= now).length,
  })).sort((a, b) => Number(b.upcoming.length > 0) - Number(a.upcoming.length > 0) || a.user.name.localeCompare(b.user.name))

  const hours: number[] = []
  for (let t = DAY_START; t < DAY_END; t += 60) hours.push(t)

  const upcoming = ourBookings
    .filter((b) => b.status === 'confirmed' && Date.parse(b.end) > now)
    .sort((a, b) => a.start.localeCompare(b.start))

  return (
    <div className="mt-6 space-y-6">
      {error && <p className="text-red-600">{String(error)}</p>}
      <section className="rounded-xl border border-stone-200 bg-white shadow-sm">
        <h2 className="border-b border-stone-200 px-4 py-3 font-semibold">Upcoming bookings made here <span className="font-normal text-stone-400">({upcoming.length})</span></h2>
        {upcoming.length === 0 ? <p className="p-4 text-sm text-stone-500">None yet.</p> : (
          <ul className="divide-y divide-stone-100 text-sm">
            {upcoming.map((b) => (
              <li key={`${b.clubId}:${b.id}`}>
                <button onClick={() => onDate(dateOf(b.start))}
                  className={`flex w-full items-center gap-4 px-4 py-2 text-left hover:bg-stone-50 ${dateOf(b.start) === date ? 'bg-emerald-50' : ''}`}>
                  <span className="w-28 text-stone-500">{dayOf(b.start)}</span>
                  <span className="w-20">{timeOf(b.start)}</span>
                  <span className="flex-1 font-medium">{b.memberName}</span>
                  <span className="text-stone-500">{clubName(b.clubId)} · {b.courtId}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
      <section className="rounded-xl border border-stone-200 bg-white shadow-sm">
        <h2 className="border-b border-stone-200 px-4 py-3 font-semibold">Members <span className="font-normal text-stone-400">({members.length})</span></h2>
        {members.length === 0 ? <p className="p-4 text-sm text-stone-500">Nobody has logged in yet.</p> : (
          <ul className="divide-y divide-stone-100 text-sm">
            {members.map(({ user, upcoming: mine, others }) => {
              const links = directory.filter((c) => user.memberIds[c.id])
              return (
                <li key={user.id} className="py-2">
                  <div className="flex items-baseline gap-3 px-4">
                    <span className="font-medium">{user.name}</span>
                    <span className="text-stone-500">{user.phone}</span>
                    <span className="ml-auto">
                      {links.length === 0
                        ? <span className="text-stone-400">no club link yet</span>
                        : links.map((c) => `${c.name.split(' ')[0]} #${user.memberIds[c.id]}`).join(' · ')}
                    </span>
                  </div>
                  {mine.length === 0 ? <p className="px-4 text-stone-400">No upcoming bookings</p> : (
                    <ul>
                      {mine.map((b) => (
                        <li key={`${b.clubId}:${b.id}`}>
                          <button onClick={() => onDate(dateOf(b.start))}
                            className={`flex w-full items-center gap-4 px-4 py-1 text-left hover:bg-stone-50 ${dateOf(b.start) === date ? 'bg-emerald-50' : ''}`}>
                            <span className="w-28 text-stone-500">{dayOf(b.start)}</span>
                            <span className="w-20">{timeOf(b.start)}</span>
                            <span className="text-stone-500">{clubName(b.clubId)} · {b.courtId}</span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                  {others > 0 && <p className="px-4 text-xs text-stone-400">{others} past or cancelled</p>}
                </li>
              )
            })}
          </ul>
        )}
      </section>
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
                  const height = minutesBetween(b.start, b.end) * PX_PER_MIN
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
                        <button onClick={() => cancel.mutate({ clubId: club.id, bookingId: b.bookingId! })} className="absolute top-0.5 right-1 hidden rounded bg-white/20 px-1 group-hover:block">cancel</button>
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
        Green: bookings made here, with the member. Gray: other bookings that the club reports, without the member. Hatched: time between a club's first and last open slot of the day that it will not sell, with no reason given.
      </p>
    </div>
  )
}
