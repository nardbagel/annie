# Court Scheduler

Two parts:

- `server/`: Node backend (no framework, `node:http` + built-in `node:sqlite`). It owns the club adapters, the API key, member matching, and our own tables: `users`, `sessions`, `bookings`. The DB lives at `data/annie.db` (override with `DB_PATH`).
- `src/`: React frontend. It only talks to our backend at `/api/*`, through `src/api.ts`. Lint enforces this (`annie/backend-only-fetch`, plus import bans between `src/`, `server/` and `shared/`).
- `shared/`: types and pure helpers both sides use.

## Run

```sh
echo CLUB_API_KEY=... > .env
npm install
npm run dev        # api on :8787, vite on :5173 (proxies /api)
```

"Log in" is name + phone: it finds or creates the user by phone and sets an HttpOnly session cookie. There is no password yet.
