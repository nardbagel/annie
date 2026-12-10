import { useState } from 'react'
import { directory } from './queries'
import type { User } from '../shared/api'

export type Profile = Omit<User, 'id'>

export function ProfileForm({ initial, onSave, onCancel, submitLabel = 'Save' }: {
  initial: Profile | null; onSave: (p: Profile) => void; onCancel?: () => void; submitLabel?: string
}) {
  const [name, setName] = useState(initial?.name ?? '')
  const [phone, setPhone] = useState(initial?.phone ?? '')
  const [ids, setIds] = useState(initial?.memberIds ?? {})
  return (
    <form onSubmit={(e) => { e.preventDefault(); onSave({ name: name.trim(), phone: phone.trim(), memberIds: ids }) }}>
      <label className="block text-sm font-medium">Name
        <input required value={name} onChange={(e) => setName(e.target.value)} placeholder="Alex Rivera" className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 font-normal" />
      </label>
      <label className="mt-3 block text-sm font-medium">Phone
        <input required type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="(303) 555-0101" className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 font-normal" />
      </label>
      <p className="mt-4 text-sm font-medium">Member ids <span className="font-normal text-stone-400">(optional; we'll fill these in as you book)</span></p>
      {directory.map((c) => (
        <label key={c.id} className="mt-2 flex items-center gap-3 text-sm">
          <span className="w-44 shrink-0 text-stone-600">{c.name}</span>
          <input value={ids[c.id] ?? ''} onChange={(e) => setIds({ ...ids, [c.id]: e.target.value || undefined })} className="w-full rounded-lg border border-stone-300 px-3 py-1.5" />
        </label>
      ))}
      <div className="mt-5 flex gap-2">
        {onCancel && <button type="button" onClick={onCancel} className="flex-1 rounded-lg border border-stone-300 py-2">Cancel</button>}
        <button type="submit" className="flex-1 rounded-lg bg-stone-900 py-2 font-medium text-white">{submitLabel}</button>
      </div>
    </form>
  )
}

export function ProfileMenu({ profile, onChange }: { profile: Profile | null; onChange: (p: Profile | null) => void }) {
  const [open, setOpen] = useState(false)
  const initials = profile?.name.split(/\s+/).map((w) => w[0]).slice(0, 2).join('').toUpperCase()
  return (
    <div className="relative">
      <button onClick={() => setOpen(!open)} className="flex items-center gap-2 rounded-full border border-stone-300 py-1 pr-3 pl-1 text-sm">
        <span className="flex size-7 items-center justify-center rounded-full bg-emerald-600 text-xs font-semibold text-white">{initials ?? '?'}</span>
        {profile ? profile.name.split(/\s+/)[0] : 'Log in'}
      </button>
      {open && (
        <div className="absolute right-0 z-20 mt-2 w-96 rounded-xl border border-stone-200 bg-white p-4 shadow-xl">
          <ProfileForm initial={profile} submitLabel={profile ? 'Save' : 'Log in'} onCancel={() => setOpen(false)} onSave={(p) => { onChange(p); setOpen(false) }} />
          {profile && (
            <button onClick={() => { onChange(null); setOpen(false) }} className="mt-3 w-full text-xs text-stone-500 hover:text-red-600">Log out</button>
          )}
        </div>
      )}
    </div>
  )
}
