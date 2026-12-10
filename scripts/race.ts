// Two members book the same court at the same instant, through the real adapters.
// Usage: npx tsx scripts/race.ts  (with `npm run dev` running)
const realFetch = globalThis.fetch
globalThis.fetch = (url, init) => realFetch(`http://localhost:5173${url}`, init)

const { northside } = await import('../src/clubs/northside')
const { riverside } = await import('../src/clubs/riverside')
const { SlotTakenError } = await import('../src/clubs/types')
type Club = typeof northside

async function race(club: Club, date: string, typeId: string, a: string, b: string) {
  const slot = (await club.getAvailability(date, typeId)).at(-1)!
  const results = await Promise.allSettled([a, b].map((memberId) => club.book({ ...slot, memberId })))
  const winners = results.filter((r) => r.status === 'fulfilled')
  console.log(`${club.name} ${slot.courtId} @ ${slot.start}`)
  results.forEach((r, i) => console.log(`  racer ${i + 1}:`, r.status === 'fulfilled' ? `booked ${r.value.id}` : r.reason instanceof SlotTakenError ? 'turned down (slot taken)' : String(r.reason)))
  const left = (await club.getSchedule(date)).filter((x) => x.kind === 'booking' && x.courtId === slot.courtId && x.start === slot.start)
  console.log(`  bookings left on that court/time: ${left.length}`)
  for (const w of winners) await club.cancel((w as PromiseFulfilledResult<{ id: string }>).value.id)
  return winners.length === 1 && left.length === 1
}

const date = process.argv[2] ?? '2026-12-21'
const [na, nb] = await Promise.all([
  northside.createMember({ firstName: 'Race', lastName: 'One', phone: '3035550901' }),
  northside.createMember({ firstName: 'Race', lastName: 'Two', phone: '3035550902' }),
])
const ok1 = await race(northside, date, 'tennis', na.id, nb.id)
const [ra, rb] = (await riverside.findMembers({ phone: '303-555-0101' })).concat(await riverside.findMembers({ phone: '720-555-0161' }))
const ok2 = await race(riverside, date, 'TN', ra.id, rb.id)
console.log(ok1 && ok2 ? 'PASS: exactly one winner at each club' : 'FAIL')
process.exit(ok1 && ok2 ? 0 : 1)
