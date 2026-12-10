import { useEffect, useState } from 'react'
import type { ClubId } from './clubs'
import type { Person } from './booking'

// The player's details, remembered in this browser so booking is one click.
const KEY = 'court-scheduler.profile'
type Profile = Required<Person>

const read = (): Profile | null => {
  try { return JSON.parse(localStorage.getItem(KEY) ?? 'null') } catch { return null }
}

export function useProfile() {
  const [profile, setProfile] = useState<Profile | null>(read)
  useEffect(() => {
    if (profile) localStorage.setItem(KEY, JSON.stringify(profile))
    else localStorage.removeItem(KEY)
  }, [profile])
  /** Remember the member id a club gave us so next time we skip the lookup. */
  const learnMemberId = (clubId: ClubId, id: string) =>
    setProfile((p) => (p ? { ...p, memberIds: { ...p.memberIds, [clubId]: id } } : p))
  return { profile, setProfile, learnMemberId }
}
