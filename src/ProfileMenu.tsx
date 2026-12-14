import { useState } from 'react'
import { directory, useLinkMember } from './queries'
import type { ClubId } from '../shared/types'
import type { Person, User } from '../shared/api'

export type Profile = Omit<User, 'id'>

export function ProfileForm({ initial, onSave, onCancel, submitLabel = 'Save' }: {
  initial: Profile | null; onSave: (p: Person) => Promise<unknown>; onCancel?: () => void; submitLabel?: string
}) {
  const [name, setName] = useState(initial?.name ?? '')
  const [phone, setPhone] = useState(initial?.phone ?? '')
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const submit = async () => {
    setError(null)
    setPending(true)
    try {
      await onSave({ name: name.trim(), phone: phone.trim() })
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong')
    } finally {
      setPending(false)
    }
  }
  return (
    <form onSubmit={(e) => { e.preventDefault(); void submit() }}>
      <label className="block text-sm font-medium">Name
        <input required value={name} onChange={(e) => setName(e.target.value)} placeholder="Alex Rivera" className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 font-normal" />
      </label>
      <label className="mt-3 block text-sm font-medium">Phone
        <input required type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="(303) 555-0101" className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 font-normal" />
      </label>
      {error && <p className="mt-2 text-sm text-red-600">{error}</p>}
      <div className="mt-5 flex gap-2">
        {onCancel && <button type="button" onClick={onCancel} className="flex-1 rounded-lg border border-stone-300 py-2">Cancel</button>}
        <button type="submit" disabled={pending} className="flex-1 rounded-lg bg-stone-900 py-2 font-medium text-white disabled:opacity-50">{submitLabel}</button>
      </div>
    </form>
  )
}

function ClubLinkRow({ clubId, name, memberId }: { clubId: ClubId; name: string; memberId: string | undefined }) {
  const [value, setValue] = useState('')
  const link = useLinkMember()
  return (
    <li>
      <div className="flex items-center justify-between gap-3">
        <span className="min-w-0 truncate text-stone-600">{name}</span>
        {memberId ? (
          <span className="shrink-0 text-stone-900">member #{memberId}</span>
        ) : (
          <form className="flex shrink-0 gap-1" onSubmit={(e) => { e.preventDefault(); link.mutate({ clubId, memberId: value }) }}>
            <input required value={value} onChange={(e) => setValue(e.target.value)} placeholder="member id" className="w-32 rounded-lg border border-stone-300 px-2 py-1 text-sm" />
            <button type="submit" disabled={link.isPending} className="rounded-lg bg-emerald-600 px-2 py-1 text-sm font-medium text-white disabled:opacity-50">
              {link.isPending ? 'Linking…' : 'Link'}
            </button>
          </form>
        )}
      </div>
      {link.error && <p className="mt-1 text-xs text-red-600">{link.error.message}</p>}
    </li>
  )
}

function ClubLinks({ memberIds }: { memberIds: User['memberIds'] }) {
  return (
    <ul className="mt-4 space-y-2 border-t border-stone-200 pt-4 text-sm">
      {directory.map((c) => <ClubLinkRow key={c.id} clubId={c.id} name={c.name} memberId={memberIds[c.id]} />)}
    </ul>
  )
}

export function ProfileMenu({ profile, onChange }: { profile: Profile | null; onChange: (p: Person | null) => Promise<unknown> | void }) {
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
          <ProfileForm initial={profile} submitLabel={profile ? 'Save' : 'Log in'} onCancel={() => setOpen(false)} onSave={async (p) => { await onChange(p); setOpen(false) }} />
          {profile && <ClubLinks memberIds={profile.memberIds} />}
          {profile && (
            <button onClick={() => { onChange(null); setOpen(false) }} className="mt-3 w-full text-xs text-stone-500 hover:text-red-600">Log out</button>
          )}
        </div>
      )}
    </div>
  )
}
