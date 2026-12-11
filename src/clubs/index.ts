import { northside } from './northside'
import { riverside } from './riverside'
import type { ClubAdapter, ClubId } from './types'

export const clubById = { northside, riverside } satisfies Record<ClubId, ClubAdapter & { id: ClubId }> as Record<ClubId, ClubAdapter>
export const clubs: ClubAdapter[] = Object.values(clubById)
export * from './types'
