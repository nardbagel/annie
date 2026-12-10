import { useState } from 'react'
import { clubById } from './clubs'
import { bookAnywhere, NotEnoughCourtsError, rankOptions, type BookAnywhereResult } from './booking'
import type { MergedSlot } from './WeekCalendar'
import { dayOf, timeOf } from './time'

const HOW = {
  'member-id': 'Matched your member id',
  'name-and-phone': 'Found your existing membership by name and phone',
  created: "You're new to this club, so we created a membership",
} as const

export function BookingModal({ slots, courts, flexibility, onClose, onBooked }: {
  slots: MergedSlot[]; courts: number; flexibility: Record<string, number>; onClose: () => void; onBooked: () => void
}) {
  const [choice, setChoice] = useState(0)
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [memberId, setMemberId] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string>()
  const [done, setDone] = useState<BookAnywhereResult>()
  const slot = slots[choice]

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError(undefined)
    try {
      setDone(await bookAnywhere(rankOptions(slot.options, flexibility), courts, { name, phone, memberId: memberId || undefined }))
      onBooked()
    } catch (err) {
      setError(err instanceof NotEnoughCourtsError ? 'Someone just beat you to that time at both clubs. Pick another?' : String(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="fixed inset-0 z-10 flex items-center justify-center bg-stone-900/40 p-4" onClick={onClose}>
      <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl" onClick={(e) => e.stopPropagation()}>
        {done ? (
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
              {done.fellBack && ' Your first-choice club filled up while we were booking, so we got you in at the other one.'}
              {!done.fellBack && done.retried > 0 && ' A court was taken while we booked, so we used another.'}
            </p>
            <button onClick={onClose} className="mt-6 w-full rounded-lg bg-stone-900 py-2.5 text-white">Done</button>
          </>
        ) : (
          <form onSubmit={submit}>
            <h2 className="text-xl font-semibold">{timeOf(slot.start)}, {dayOf(slot.start)}</h2>
            <p className="text-sm text-stone-500">{courts > 1 ? `${courts} courts` : '1 court'} · we'll pick the club</p>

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

            <label className="mt-4 block text-sm font-medium">Name
              <input required value={name} onChange={(e) => setName(e.target.value)} placeholder="Alex Rivera" className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 font-normal" />
            </label>
            <label className="mt-3 block text-sm font-medium">Phone
              <input required type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="(303) 555-0101" className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 font-normal" />
            </label>
            <label className="mt-3 block text-sm font-medium">Member id <span className="font-normal text-stone-400">(optional, either club)</span>
              <input value={memberId} onChange={(e) => setMemberId(e.target.value)} className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 font-normal" />
            </label>

            {error && <p className="mt-4 text-sm text-red-600">{error}</p>}
            <div className="mt-6 flex gap-2">
              <button type="button" onClick={onClose} className="flex-1 rounded-lg border border-stone-300 py-2.5">Cancel</button>
              <button type="submit" disabled={busy} className="flex-1 rounded-lg bg-emerald-600 py-2.5 font-medium text-white disabled:opacity-50">{busy ? 'Booking…' : 'Book'}</button>
            </div>
          </form>
        )}
      </div>
    </div>
  )
}
