import { northside } from './northside.ts'
import { riverside } from './riverside.ts'
import type { ClubAdapter } from './adapter.ts'
import type { ClubId } from '../../shared/types.ts'

export const clubs: ClubAdapter[] = [northside, riverside]
export const clubById = Object.fromEntries(clubs.map((c) => [c.id, c])) as Record<ClubId, ClubAdapter>
