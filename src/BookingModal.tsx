import { useRef, useState } from 'react'
import { clubById, type ClubId } from './clubs'
import { ProfileForm } from './ProfileMenu'
import { NotEnoughCourtsError, SlotInPastError, rankOptions, type BookAnywhereResult, type IdentityAnswer, type IdentityQuestion, type Person, type BookingRecord } from './booking'
import type { MergedSlot } from './WeekCalendar'
import { upcomingFor, useBook } from './queries'
import { dayOf, timeOf } from './time'

const HOW = {
  'member-id': 'Matched your member id',
  'name-and-phone': 'Found your existing membership by name and phone',
  confirmed: 'Using the membership you picked',
  created: "You're new to this club, so we created a membership",
} as const

export function BookingModal({ slots, courts, flexibility, profile, onProfile, onClose, onBooked }: {
  slots: MergedSlot[]; courts: number; flexibility: Record<string, number>
  profile: Required<Person> | null; onProfile: (p: Required<Person>) => void
  onClose: () => void; onBooked: (clubId: ClubId, memberId: string) => void
}) {
  const [choice, setChoice] = useState(0)
  const bookMut = useBook()
  const busy = bookMut.isPending
  const done: BookAnywhereResult | undefined = bookMut.data
  const err = bookMut.error
  const error = !err ? undefined : err instanceof SlotInPastError ? 'That time has already started. Pick a later one.' : err instanceof NotEnoughCourtsError ? 'Someone just beat you to that time at both clubs. Pick another?' : String(err)
  const slot = slots[choice]
  const [question, setQuestion] = useState<IdentityQuestion>()
  const answerRef = useRef<(a: IdentityAnswer) => void>(undefined)
  // Booking pauses here until the player answers; the modal is the UI for that promise.
  const ask = (q: IdentityQuestion) => new Promise<IdentityAnswer>((resolve) => {
    setQuestion(q)
    answerRef.current = (a) => { setQuestion(undefined); resolve(a) }
  })

  const [conflict, setConflict] = useState<{ person: Person; groups: BookingRecord[][] }>()
  const slotStart = Date.parse(slot.start)
  const slotEnd = slotStart + slot.minutes * 60000
  const overlapping = (phone: string) =>
    upcomingFor(phone).filter((g) => Date.parse(g[0].start) < slotEnd && slotStart < Date.parse(g[0].end))

  // One person can't be in two places: an overlapping booking must be swapped, not doubled.
  const book = (person: Person, replace?: BookingRecord[][]) => {
    const groups = overlapping(person.phone)
    if (groups.length && !replace) return setConflict({ person, groups })
    setConflict(undefined)
    bookMut.mutate(
      { options: rankOptions(slot.options, flexibility), courts, person, ask, replace },
      { onSuccess: (r) => onBooked(r.clubId, r.member.id) },
    )
  }

  return (
    <div className="fixed inset-0 z-10 flex items-center justify-center bg-stone-900/40 p-4" onClick={onClose}>
      <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl" onClick={(e) => e.stopPropagation()}>
        {conflict && !busy && !done ? (
          <div>
            <h2 className="text-xl font-semibold">You already have a court then</h2>
            <p className="mt-1 text-sm text-stone-500">This overlaps with:</p>
            <ul className="mt-3 space-y-2">
              {conflict.groups.map((g) => (
                <li key={g[0].groupId} className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm">
                  <b>{dayOf(g[0].start)}, {timeOf(g[0].start)} – {timeOf(g[0].end)}</b>
                  <div className="text-stone-600">{clubById[g[0].clubId].name} · {g.length > 1 ? `${g.length} courts` : `court ${g[0].courtId}`}</div>
                </li>
              ))}
            </ul>
            <p className="mt-3 text-sm text-stone-600">
              Swap it for {timeOf(slot.start)} – {timeOf(new Date(slotEnd).toISOString())}? We'll book the new time first and only cancel the old one if that works.
            </p>
            <div className="mt-6 flex flex-col gap-2">
              <button onClick={() => book(conflict.person, conflict.groups)} className="rounded-lg bg-emerald-600 py-2.5 font-medium text-white">Cancel old booking and book this one</button>
              <button onClick={onClose} className="rounded-lg border border-stone-300 py-2.5">Keep my old booking</button>
            </div>
          </div>
        ) : question ? <WhoAreYou q={question} answer={(a) => answerRef.current!(a)} /> : done ? (
          <>
            <h2 className="text-xl font-semibold">You're booked</h2>
            <p className="mt-2 text-stone-700">
              <b>{clubById[done.clubId].name}</b>, {dayOf(slot.start)} at {timeOf(slot.start)} for {slot.minutes} min.
            </p>
            <p className="mt-1 text-sm text-stone-500">
              {done.bookings.length > 1 ? `Courts ${done.bookings.map((b) => b.courtId).join(', ')}` : `Court ${done.bookings[0].courtId}`}
            </p>
            <p className="mt-4 rounded-lg bg-stone-100 p-3 text-sm text-stone-600">
              {HOW[done.how]}: {done.member.firstName} {done.member.lastName}, member #{done.member.id}.
              {bookMut.variables?.replace?.length ? ' Your overlapping booking was cancelled.' : ''}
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
                {slot.options.length === 1 ? clubById[slot.options[0].clubId].name : "we'll pick the club"}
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
                  <button type="button" disabled={busy} onClick={() => book(profile)} className="flex-1 rounded-lg bg-emerald-600 py-2.5 font-medium text-white disabled:opacity-50">{busy ? 'Booking…' : 'Book'}</button>
                </div>
              </>
            ) : (
              <div className="mt-4">
                <ProfileForm initial={null} onCancel={onClose} submitLabel={busy ? 'Booking…' : 'Book'} onSave={(p) => { onProfile(p); book(p) }} />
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
  const club = q.club.name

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

  // A near-identical name on the same phone is almost certainly a typo: ask that first, plainly.
  if (q.close.length === 1 && !notThem) {
    const m = q.close[0]
    return (
      <div>
        <h2 className="text-xl font-semibold">Did you mean {m.firstName} {m.lastName}?</h2>
        <p className="mt-1 text-sm text-stone-500">
          {q.club.name} has <b>{m.firstName} {m.lastName}</b> with that phone number. You typed <b>{q.tried.name}</b>.
        </p>
        <div className="mt-6 flex flex-col gap-2">
          <button onClick={() => answer({ use: m })} className="rounded-lg bg-emerald-600 py-2.5 font-medium text-white">Yes, that's me</button>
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
              <button key={m.id} onClick={() => answer({ use: m })} className="w-full rounded-lg border border-stone-300 px-4 py-3 text-left hover:border-emerald-600 hover:bg-emerald-50">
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
        <button onClick={() => answer({ create: true })} className="rounded-lg bg-emerald-600 py-2.5 font-medium text-white">
          {q.candidates.length ? "None of these, I'm new here" : `I'm new to ${club}, sign me up`}
        </button>
      </div>
    </div>
  )
}
