# Agent rules

Run `npm run check` before you commit (CI runs the same command). Lint messages tell you where code belongs; follow them, never disable a rule inline.

Layout: `server/` (Node backend, SQLite, club adapters), `src/` (React frontend), `shared/` (types and pure helpers used by both).

| Rule | Enforced by |
| --- | --- |
| No `useEffect` / `useLayoutEffect` / `useInsertionEffect` | `no-restricted-imports`, `annie/no-effect-member` |
| No comments | `annie/no-comments` |
| Frontend network calls go only to our backend: `fetch('/api/...')` inside `src/api.ts` | `annie/backend-only-fetch`, `no-restricted-globals` |
| `src/` never imports `server/`; `server/` never imports `src/`; `shared/` imports neither | `no-restricted-imports` |
| React Query only inside `src/queries.ts` (`main.tsx` may import `QueryClientProvider`) | `annie/react-query-owner` |
| Date/time formatting, math and ms constants in `src/` only in `src/time.ts` | `annie/time-owner` |
| No `localStorage` / `sessionStorage` in `src/`; state lives in the backend | `annie/storage-owner` |
| Dropdowns use `<Select>` from `src/controls.tsx` | `annie/use-controls` |
| Phone normalization happens in the backend (`digits()` in `server/clubs/util.ts`) | `annie/phone-via-digits` |
| Every `ClubId` has an adapter | types: `clubById satisfies Record<ClubId, …>` in `server/clubs/index.ts` |
