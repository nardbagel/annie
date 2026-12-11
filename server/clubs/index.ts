import { northside } from './northside.ts'
import { riverside } from './riverside.ts'
import type { ClubAdapter } from './adapter.ts'
import type { ClubId } from '../../shared/types.ts'

export const clubById = { northside, riverside } satisfies Record<ClubId, ClubAdapter> as Record<ClubId, ClubAdapter>
export const clubs: ClubAdapter[] = Object.values(clubById)
