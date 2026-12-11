# Agent rules

Run `npm run check` before you commit (CI runs the same command). Lint messages tell you where code belongs; follow them, never disable a rule inline.

| Rule | Enforced by |
| --- | --- |
| No `useEffect` / `useLayoutEffect` / `useInsertionEffect` | `no-restricted-imports`, `annie/no-effect-member` |
| No comments | `annie/no-comments` |
| UI never imports club adapters or `booking.ts` (types OK) | `no-restricted-imports` |
| UI never calls `fetch` / `XMLHttpRequest` / `WebSocket` | `no-restricted-globals` |
| React Query only inside `src/queries.ts` (`main.tsx` may import `QueryClientProvider`) | `annie/react-query-owner` |
| Date/time formatting, math and ms constants only in `src/time.ts` (adapters in `src/clubs/` do their own zone conversion) | `annie/time-owner` |
| `localStorage` only in `src/booking.ts` and `src/profile.ts` | `annie/storage-owner` |
| Dropdowns use `<Select>` from `src/controls.tsx` | `annie/use-controls` |
| Phone numbers normalized with `digits()` | `annie/phone-via-digits` |
| Every `ClubId` has an adapter | types: `clubById satisfies Record<ClubId, …>` in `src/clubs/index.ts` |
