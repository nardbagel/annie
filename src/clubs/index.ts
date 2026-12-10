import { northside } from './northside'
import { riverside } from './riverside'
import type { ClubAdapter, ClubId } from './types'

export const clubs: ClubAdapter[] = [northside, riverside]
export const clubById = Object.fromEntries(clubs.map((c) => [c.id, c])) as Record<ClubId, ClubAdapter>
export * from './types'
