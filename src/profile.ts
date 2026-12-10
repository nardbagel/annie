import { useState, type SetStateAction } from 'react'
import type { ClubId } from './clubs'
import type { Person } from './booking'

const KEY = 'court-scheduler.profile'
type Profile = Required<Person>

const read = (): Profile | null => {
  try { return JSON.parse(localStorage.getItem(KEY) ?? 'null') } catch { return null }
}

const write = (p: Profile | null) => {
  if (p) localStorage.setItem(KEY, JSON.stringify(p))
  else localStorage.removeItem(KEY)
}

export function useProfile() {
  const [profile, setProfileState] = useState<Profile | null>(read)
  const setProfile = (next: SetStateAction<Profile | null>) => setProfileState((prev) => {
    const value = typeof next === 'function' ? next(prev) : next
    write(value)
    return value
  })
  const learnMemberId = (clubId: ClubId, id: string) =>
    setProfile((p) => (p ? { ...p, memberIds: { ...p.memberIds, [clubId]: id } } : p))
  return { profile, setProfile, learnMemberId }
}
