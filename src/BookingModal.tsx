import { useState } from 'react'
import { ProfileForm, type Profile } from './ProfileMenu'
import type { BookResult, BookingRecord, ClubOption, IdentityAnswer, IdentityQuestion, Person } from '../shared/api'
import type { ClubId } from '../shared/types'
import type { MergedSlot } from './WeekCalendar'
import { ApiError, clubName, rankOptions, useBook, useMyBookings } from './queries'
import { dayOf, timeOf } from './time'

const HOW = {
  'member-id': 'Matched your member id',
  'name-and-phone': 'Found your existing membership by name and phone',
  confirmed: 'Using the membership you picked',
  created: "You're new to this club, so we created a membership",
} as const

export function BookingModal({ slots, courts, flexibility, profile, onLogin, onClose }: {
  slots: MergedSlot[]; courts: number; flexibility: Record<string, number>
  profile: Profile | null; onLogin: (p: Person) => Promise<unknown>
  onClose: () => void
}) {
  const [choice, setChoice] = useState(0)
  const bookMut = useBook()
  const { data: mine = [] } = useMyBookings(!!profile)
  const busy = bookMut.isPending
  const response = bookMut.data
  const done: BookResult | undefined = response && 'booked' in response ? response.booked : undefined
  const question: IdentityQuestion | undefined = response && 'question' in response && !busy ? response.question : undefined
  const err = bookMut.error
  const error = !err ? undefined
    : err instanceof ApiError && err.code === 'slot-in-past' ? 'That time has already started. Pick a later one.'
    : err instanceof ApiError && err.code === 'not-enough-courts' ? 'Someone just beat you to that time at both clubs. Pick another?'
    : err.message
  const slot = slots[choice]
  const [answers, setAnswers] = useState<Partial<Record<ClubId, IdentityAnswer>>>({})

  const [conflict, setConflict] = useState<BookingRecord[][]>()
  const [replacing, setReplacing] = useState<BookingRecord[][]>()
  const slotStart = Date.parse(slot.start)
  const slotEnd = slotStart + slot.minutes * 60000
  const overlapping = mine.filter((g) => Date.parse(g[0].start) < slotEnd && slotStart < Date.parse(g[0].end))

  const send = (options: ClubOption[], replace: BookingRecord[][] | undefined, given: typeof answers) =>
    bookMut.mutate({ options, courts, replaceGroupIds: replace?.map((g) => g[0].groupId), answers: given })

  const book = (replace?: BookingRecord[][]) => {
    if (overlapping.length && !replace) return setConflict(overlapping)
    setConflict(undefined)
    setReplacing(replace)
    setAnswers({})
    send(rankOptions(slot.options, flexibility), replace, {})
  }

  const answer = (clubId: ClubId, a: IdentityAnswer) => {
    const next = { ...answers, [clubId]: a }
    setAnswers(next)
    send(bookMut.variables!.options, replacing, next)
  }

  return (
    <div className="fixed inset-0 z-10 flex items-center justify-center bg-stone-900/40 p-4" onClick={onClose}>
      <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl" onClick={(e) => e.stopPropagation()}>
        {conflict && !busy && !done ? (
          <div>
            <h2 className="text-xl font-semibold">You already have a court then</h2>
            <p className="mt-1 text-sm text-stone-500">This overlaps with:</p>
            <ul className="mt-3 space-y-2">
              {conflict.map((g) => (
                <li key={g[0].groupId} className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm">
                  <b>{dayOf(g[0].start)}, {timeOf(g[0].start)} – {timeOf(g[0].end)}</b>
                  <div className="text-stone-600">{clubName(g[0].clubId)} · {g.length > 1 ? `${g.length} courts` : `court ${g[0].courtId}`}</div>
                </li>
              ))}
            </ul>
            <p className="mt-3 text-sm text-stone-600">
              Swap it for {timeOf(slot.start)} – {timeOf(new Date(slotEnd).toISOString())}? We'll book the new time first and only cancel the old one if that works.
            </p>
            <div className="mt-6 flex flex-col gap-2">
              <button onClick={() => book(conflict)} className="rounded-lg bg-emerald-600 py-2.5 font-medium text-white">Cancel old booking and book this one</button>
              <button onClick={onClose} className="rounded-lg border border-stone-300 py-2.5">Keep my old booking</button>
            </div>
          </div>
        ) : question ? <WhoAreYou key={`${question.clubId}:${question.tried.name}:${question.tried.phone}`} q={question} answer={(a) => answer(question.clubId, a)} /> : done ? (
          <>
            <h2 className="text-xl font-semibold">You're booked</h2>
            <p className="mt-2 text-stone-700">
              <b>{clubName(done.clubId)}</b>, {dayOf(slot.start)} at {timeOf(slot.start)} for {slot.minutes} min.
            </p>
            <p className="mt-1 text-sm text-stone-500">
              {done.bookings.length > 1 ? `Courts ${done.bookings.map((b) => b.courtId).join(', ')}` : `Court ${done.bookings[0].courtId}`}
            </p>
            <p className="mt-4 rounded-lg bg-stone-100 p-3 text-sm text-stone-600">
              {HOW[done.how]}: {done.member.firstName} {done.member.lastName}, member #{done.member.id}.
              {bookMut.variables?.replaceGroupIds?.length ? ' Your overlapping booking was cancelled.' : ''}
              {done.skipped === 'full' && ' The other club filled up while we were booking, so we got you in here.'}
              {done.skipped === 'not-a-member' && ' Both clubs had this time; you\'re already a member here, so we booked you here.'}
              {!done.skipped && done.retried > 0 && ' A court was taken while we booked, so we used another.'}
            </p>
            <button onClick={onClose} className="mt-6 w-full rounded-lg bg-stone-900 py-2.5 text-white">Done</button>
          </>
        ) : (
          <div>
            <p className="text-sm text-stone-500">{dayOf(slot.start)}</p>
            <h2 className="text-xl font-semibold">
              {timeOf(slot.start)} – {timeOf(new Date(Date.parse(slot.start) + slot.minutes * 60000).toISOString())}
            </h2>
            <div className="mt-2 flex flex-wrap gap-1.5 text-xs">
              <span className="rounded-full bg-emerald-100 px-2.5 py-1 font-medium text-emerald-900">{slot.minutes} min</span>
              <span className="rounded-full bg-stone-100 px-2.5 py-1 text-stone-600">{courts > 1 ? `${courts} courts` : '1 court'}</span>
              <span className="rounded-full bg-stone-100 px-2.5 py-1 text-stone-600">
                {slot.options.length === 1 ? clubName(slot.options[0].clubId) : "we'll pick the club"}
              </span>
            </div>

            {slots.length > 1 && (
              <div className="mt-4 flex gap-2">
                {slots.map((s, i) => (
                  <button type="button" key={s.minutes} onClick={() => setChoice(i)}
                    className={`flex-1 rounded-lg border px-3 py-2 text-sm ${i === choice ? 'border-stone-900 bg-stone-900 text-white' : 'border-stone-300'}`}>
                    {s.minutes} min
                  </button>
                ))}
              </div>
            )}

            {error && <p className="mt-4 text-sm text-red-600">{error}</p>}
            {profile ? (
              <>
                <p className="mt-4 rounded-lg bg-stone-100 px-3 py-2 text-sm text-stone-600">Booking as <b>{profile.name}</b> · {profile.phone}</p>
                <div className="mt-6 flex gap-2">
                  <button type="button" onClick={onClose} className="flex-1 rounded-lg border border-stone-300 py-2.5">Cancel</button>
                  <button type="button" disabled={busy} onClick={() => book()} className="flex-1 rounded-lg bg-emerald-600 py-2.5 font-medium text-white disabled:opacity-50">{busy ? 'Booking…' : 'Book'}</button>
                </div>
              </>
            ) : (
              <div className="mt-4">
                <ProfileForm initial={null} onCancel={onClose} submitLabel={busy ? 'Booking…' : 'Book'} onSave={(p) => onLogin(p).then(() => book())} />
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  )
}

const masked = (m: { firstName: string; lastName: string }) => `${m.firstName} ${m.lastName[0] ?? ''}.`

function WhoAreYou({ q, answer }: { q: IdentityQuestion; answer: (a: IdentityAnswer) => void }) {
  const [retrying, setRetrying] = useState(false)
  const [notThem, setNotThem] = useState(false)
  const [name, setName] = useState(q.tried.name)
  const [phone, setPhone] = useState(q.tried.phone)
  const club = clubName(q.clubId)

  if (retrying) {
    return (
      <form onSubmit={(e) => { e.preventDefault(); answer({ retry: { ...q.tried, name, phone } }) }}>
        <h2 className="text-xl font-semibold">Try other details</h2>
        <p className="mt-1 text-sm text-stone-500">Maybe {club} has you under a nickname or an old number.</p>
        <label className="mt-4 block text-sm font-medium">Name
          <input required value={name} onChange={(e) => setName(e.target.value)} className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 font-normal" />
        </label>
        <label className="mt-3 block text-sm font-medium">Phone
          <input required type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 font-normal" />
        </label>
        <div className="mt-6 flex gap-2">
          <button type="button" onClick={() => setRetrying(false)} className="flex-1 rounded-lg border border-stone-300 py-2.5">Back</button>
          <button className="flex-1 rounded-lg bg-stone-900 py-2.5 font-medium text-white">Look again</button>
        </div>
      </form>
    )
  }

  if (q.close.length === 1 && !notThem) {
    const m = q.close[0]
    return (
      <div>
        <h2 className="text-xl font-semibold">Did you mean {m.firstName} {m.lastName}?</h2>
        <p className="mt-1 text-sm text-stone-500">
          {club} has <b>{m.firstName} {m.lastName}</b> with that phone number. You typed <b>{q.tried.name}</b>.
        </p>
        <div className="mt-6 flex flex-col gap-2">
          <button onClick={() => answer({ use: m.id })} className="rounded-lg bg-emerald-600 py-2.5 font-medium text-white">Yes, that's me</button>
          <button onClick={() => setNotThem(true)} className="rounded-lg border border-stone-300 py-2.5">No, that's someone else</button>
        </div>
      </div>
    )
  }

  return (
    <div>
      {q.candidates.length ? (
        <>
          <h2 className="text-xl font-semibold">Is one of these you?</h2>
          <p className="mt-1 text-sm text-stone-500">{club} has {q.candidates.length > 1 ? 'members' : 'a member'} with that phone number under a different name.</p>
          <div className="mt-4 space-y-2">
            {q.candidates.map((m) => (
              <button key={m.id} onClick={() => answer({ use: m.id })} className="w-full rounded-lg border border-stone-300 px-4 py-3 text-left hover:border-emerald-600 hover:bg-emerald-50">
                <span className="font-medium">{masked(m)}</span> <span className="text-sm text-stone-500">· member #{m.id}</span>
              </button>
            ))}
          </div>
        </>
      ) : (
        <>
          <h2 className="text-xl font-semibold">We couldn't find you at {club}</h2>
          <p className="mt-1 text-sm text-stone-500">No member there has the phone number {q.tried.phone}.</p>
        </>
      )}
      <div className="mt-6 flex flex-col gap-2">
        <button onClick={() => setRetrying(true)} className="rounded-lg border border-stone-300 py-2.5">Try a different name or phone</button>
        <button onClick={() => answer({ create: q.tried })} className="rounded-lg bg-emerald-600 py-2.5 font-medium text-white">
          {q.candidates.length ? "None of these, I'm new here" : `I'm new to ${club}, sign me up`}
        </button>
      </div>
    </div>
  )
}
