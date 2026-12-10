import { useState } from 'react'
import type { ClubId } from '../shared/types'
import { directory } from './queries'
import { DropdownButton } from './controls'

export function ClubFilter({ selected, onChange }: { selected: ClubId[]; onChange: (c: ClubId[]) => void }) {
  const [open, setOpen] = useState(false)
  const label = selected.length === directory.length ? 'All clubs' : selected.map((id) => directory.find((c) => c.id === id)!.name.split(' ')[0]).join(', ')
  const toggle = (id: ClubId) => {
    const next = selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id]
    if (next.length) onChange(next)
  }
  return (
    <div className="relative">
      <DropdownButton onClick={() => setOpen(!open)}>{label}</DropdownButton>
      {open && (
        <>
          <div className="fixed inset-0 z-10" onClick={() => setOpen(false)} />
          <div className="absolute right-0 z-20 mt-2 w-60 rounded-xl border border-stone-200 bg-white p-2 shadow-xl">
            {directory.map((c) => (
              <label key={c.id} className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 hover:bg-stone-50">
                <input type="checkbox" checked={selected.includes(c.id)} onChange={() => toggle(c.id)} className="accent-emerald-600" />
                {c.name}
              </label>
            ))}
          </div>
        </>
      )}
    </div>
  )
}
