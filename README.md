# Court Scheduler

One place to book a tennis or pickleball court at Northside Racquet Club or Riverside Sports Center. A member picks a time. The app picks the club and the court.

**Live app:** https://annie-production-2d14da85.up.railway.app/

## What a member can do

- See one week of open times for a sport and a length. Each time appears once, however many clubs and courts have it.
- Book a time with a name and a phone number. The confirmation names the club, the court, and how the app matched the member.
- Enter a member id they already hold at either club, from the profile menu.
- See upcoming bookings with the club for each, and cancel one.
- Book two or more courts for the same time at one club.
- Swap a booking that overlaps the new time. The app books the new time first and cancels the old booking only after that succeeds.

Add `?admin` to the URL to see every court at both clubs for one day, and a list of everyone who has used the app with their club member ids and bookings.

## Run it

The backend runs TypeScript directly and uses the built-in `node:sqlite`, so it needs a recent Node. I tested on Node 26.

```sh
echo CLUB_API_KEY=... > .env
npm install
npm run dev
```

`npm run dev` starts the API on port 8787 and Vite on port 5173. Vite proxies `/api` to the API.

| Command | What it does |
| --- | --- |
| `npm run check` | Type check and lint. Run it before every commit. |
| `npm run race` | Sends two bookings for one court at the same moment, at each club, and checks that exactly one wins. |

The database is one SQLite file at `data/annie.db`. Set `DB_PATH` to move it.

## Deploy it

The app deploys as one Node process. `npm run build` writes the frontend to `dist`, and `npm start` runs the backend, which serves both `/api` and the files in `dist`.

On Railway, `railway.json` starts the backend with `node server/main.ts`. It also gives a deployment that is being replaced 10 seconds to finish the requests it has in flight, so a redeploy does not cut a booking off half way.

Set two variables on the service and attach a volume so that the database survives a redeploy.

| Variable | Value |
| --- | --- |
| `CLUB_API_KEY` | The key for the club APIs |
| `DB_PATH` | A path on the volume, such as `/data/annie.db` |
| `ADMIN_TOKEN` | Optional. A secret that allows `DELETE /api/admin/users/:id`, which removes a user and their booking history. Without it that route refuses every request. |

## How the code is laid out

- `server/` is a Node backend with no framework: `node:http` for routes and `node:sqlite` for storage. It holds the club adapters, the API key, member matching, and four tables: `users`, `sessions`, `bookings`, and `club_members`.
- `src/` is the React frontend. It talks only to our backend at `/api`.
- `shared/` holds the types and pure helpers that both sides use.

Lint enforces those boundaries and a few ownership rules, such as one file for date math and one for React Query. `CLAUDE.md` lists each rule and the lint rule that enforces it. I use lint for this because a rule in a document gets broken and a failed build does not.

## What the database holds

The database is one SQLite file with four tables. `server/db.ts` creates them on start and is the only file that runs SQL.

The clubs stay the source of truth for courts, reservation types, and open times. The app reads those live and stores none of them. It stores only what neither club can tell it.

### `users`

One row per person who has logged in. Neither club knows that its member and the other club's member are the same person, so this row is where that link lives.

| Column | What it holds |
| --- | --- |
| `id` | Our own id for the person |
| `name` | The name as last typed at login |
| `phone` | Ten digits, unique. Login finds the user by this value. |
| `member_ids` | A JSON object from club id to that club's member id, such as `{"northside":"mb_1a7r4v","riverside":"20010"}`. A club is added when the person first books there or links an id. |
| `created_at` | When the row was created, in UTC |

### `sessions`

One row per login. The session cookie carries only a random token, and this table says which user the token belongs to. The frontend keeps nothing in browser storage, so this table is how a person stays logged in.

| Column | What it holds |
| --- | --- |
| `token` | The random value in the `annie_session` cookie |
| `user_id` | The user that the token logs in. Logging out deletes the row. |
| `created_at` | When the session started, in UTC |

### `bookings`

One row per court booked through the app. The clubs cannot answer "what has this person booked". Northside lists bookings by day, not by member, and Riverside's schedule does not say who holds a reservation. So the app records each booking when the club accepts it.

| Column | What it holds |
| --- | --- |
| `club_id`, `id` | The club and the club's own id for the booking. Together they are the key, and they are what a cancel sends back to the club. |
| `user_id` | The user who made the booking |
| `group_id` | One id per booking request. A request for two courts writes two rows with the same group, and a cancel acts on the whole group. |
| `court_id`, `type_id` | The club's ids for the court and the reservation type |
| `start`, `end` | UTC timestamps |
| `member_id`, `member_name` | The club member the booking was made under, copied at booking time so that lists do not need a call to the club |
| `phone` | The user's phone at booking time |
| `status` | `confirmed` or `cancelled`. A cancelled booking keeps its row. |
| `created_at` | When the row was created, in UTC |

The table also breaks a tie. When a club has two records for the same name and phone, the app picks the one it booked under most recently.

### `club_members`

A copy of a club's member list, for a club with no member search. Today that is Riverside only. Northside has a search endpoint and has no rows here.

| Column | What it holds |
| --- | --- |
| `club_id`, `id` | The club and the club's member id |
| `first_name`, `last_name` | The name on the club's record |
| `phone` | Digits only, indexed with `club_id`. Riverside stores phones as typed at the front desk, in six different formats, so the adapter strips them before saving. |
| `email`, `birth_date` | Kept as the club sends them. Matching does not use them yet. |
| `updated_at` | When the club last changed the record, in UTC. The newest value in the table is where the next sync starts. |

## Two clubs behind one interface

The two APIs disagree on almost everything.

| | Northside | Riverside |
| --- | --- | --- |
| Courts | One sport per court | Every court takes both sports |
| Open times | `GET /availability` returns open slots | No such endpoint. The adapter builds slots from opening hours and the day's schedule. |
| Start times | Whatever the API returns | Any 15 minute boundary |
| Timestamps | UTC | Local time with an offset |
| Reservation types | Each type names its sport | An activity has no sport. The adapter reads the sport from the code and the label. |
| Find a member | Search by phone | No search. The adapter syncs the list into a table and queries it. |
| Duplicate member | Refused, and the error names the existing member | Accepted as a second record |
| Court already taken | Refused with 409 | Accepted. Both reservations stand. |

Each club sits behind `ClubAdapter` in `server/clubs/adapter.ts`. The rest of the backend sees only `Court`, `ReservationType`, `Slot`, `Member`, and `Booking` from `shared/types.ts`. Every time inside the app is a UTC ISO string. Each adapter converts at its own edge.

Reservation types and their lengths come from each club's API. The length picker shows the lengths that exist for the chosen sport, so Riverside's 90 minute pickleball session appears without any code that knows about it.

### How openings merge

Two slots are the same time when their start and their length match. The calendar shows one cell for that time. Behind the cell is a list of clubs, and for each club the courts that are free.

The merge runs in the backend, in `server/openings.ts`. One request returns the merged times for the week. A club that fails to answer is left out, and the calendar names it to the member.

### How the app picks a club

When more than one club has the time, the backend picks the club by how well it already knows the member.

1. A club where the member has a stored member id that the club still recognizes goes first.
2. Next comes a club that matches the member by phone and exact name.
3. Last comes a club where the member is unknown. That club asks the identity question and may create a member.

A member is never asked to join a second club when a club they already belong to has the time.

Inside one tier, the clubs keep the order the backend ranked them in. The backend ranks them from fresh data at booking time.

1. The club whose courts serve fewer sports goes first. A Northside tennis court can only ever be a tennis court. A Riverside court could have been pickleball for someone else, so the app keeps it free when it can.
2. If that ties, the club with more free courts at that time goes first.

The backend books at the first club in that order that still has enough courts.

## Knowing who someone is

The app keeps its own `users` table, keyed by phone number. Each user holds one member id per club. That stored id is the link between a person and a club record.

Login finds the user by phone number, or creates one. The phone must be a 10 digit US number, which is the form both clubs accept.

To book at a club, the backend resolves the member in this order.

1. **Stored member id.** The backend reads the member from the club. If the club no longer has that id, the backend erases the link and continues.
2. **Phone and exact name.** The name comparison ignores case, spaces, and punctuation. If the user is linked at the other club, the backend uses the name on that club's record, so a nickname typed today does not hide a match.
3. **Ask.** Anything else is unclear, and the app does not guess.

When the match is unclear, the member sees one of three questions.

- One member has that phone and a name within two edits of the typed name: "Did you mean Jon Smith?"
- Members have that phone under other names: a list to pick from, with last names cut to an initial.
- Nobody has that phone: try other details, or join the club.

The app creates a member only when the person chooses to join. Northside refuses a duplicate and returns the existing member, and the adapter uses that member. Riverside does not refuse, so the question is the only guard there.

A member who knows their id can enter it in the profile menu. The backend accepts the id only when the club record shares the user's phone number or name. Riverside ids are sequential, so an id alone would let anyone book as someone else.

### Keeping members fresh

- **Northside** is asked on every lookup. Nothing is cached, so nothing goes stale.
- **Riverside** has no search, so the adapter keeps its members in the `club_members` table. Before each lookup it asks only for members changed since the newest change it has stored. The lookup is then an indexed query by phone. The table survives a restart, so only the first sync ever pages through everyone.
- **Stored links** are read back from the club at every booking. A link to a member that the club no longer has is erased, and the match starts again.

## Two people, one court

The clubs are the source of truth. The app holds no lock of its own, because a lock inside this service would not stop the front desk or another app from taking the court.

- **Northside** refuses the second booking with 409. The adapter turns that into `SlotTakenError`.
- **Riverside** accepts both. I confirmed it: two reservations for one court and one time both returned 201. So the adapter writes the reservation, reads the day's schedule back, and looks for an earlier reservation id that overlaps on that court. If one exists, the adapter cancels its own reservation and reports the court as taken. The lower id always wins, so exactly one of two racers keeps the court. The adapter does not read the schedule before it writes. The read after the write is the one that decides, and it also catches a court that was already taken. The cost is one reservation that is written and then cancelled.

When a club turns a booking down, the backend tries the next free court at that club, and then the next club. The member still gets the time they picked, and the confirmation says what happened: "A court was taken while we booked, so we used another." If no club has the time left, the member sees "Someone just beat you to that time at both clubs."

A booking for several courts is all or nothing. If the club cannot supply every court, the backend cancels the ones it got and moves to the next club.

`npm run race` proves the single-winner claim against both live clubs.

## Trade-offs

### What I chose

- **No lock, and the club decides.** One less thing that can disagree with reality, at the cost of a wasted request when two people collide.
- **Ask instead of guess.** A wrong automatic match books a court under a stranger. A question costs one tap.
- **A week calendar instead of a list.** A week shows where the open time is before the member commits to a day.
- **SQLite and one process.** Two clubs and one small service do not need more.
- **Name and phone as the login.** The brief asks for exactly those two fields. The session is an HttpOnly cookie.

### What I did not build

- **Automated tests.** `npm run race` is the only scripted proof. The merge, the matching order, and the fallback between clubs need tests with fake adapters.
- **Proof of identity.** Anyone who knows a phone number can log in as that user. The admin view and the routes it reads have no login. Only removing a user needs a secret.
- **A lock around find-then-create.** Two first bookings for one new person at the same moment can create two Riverside members.
- **Reconciliation.** If the process dies after a club accepts a booking and before our database records it, the booking exists at the club and not in the app. Nothing repairs that.
- **Timeouts and retries** on calls to the clubs.
- **A few constants that the clubs should supply.** The calendar draws 7 am to 10 pm on a 15 minute grid. Every time shows in `America/Denver`. The sports are tennis and pickleball. Today's data fits all of these, and none of them is read from a club.
- **Removed members.** The changed-since feed cannot report a member that the club removed, so a removed member stays in the table. A stored link to that member is still caught, because the backend reads the member from the club at every booking.

### What I would change at 50 clubs

- **Stop asking every club on every page view.** The backend reads each club on every request today. Keep a short-lived availability cache per club and day, and refresh it in the background.
- **Make clubs data, not types.** `ClubId` is a union of two strings today. It becomes a table of clubs, each with a vendor adapter and its settings.
- **A real member index.** The table exists now for Riverside. At 50 clubs every club syncs into it on a schedule instead of on demand, and matching runs against the table alone.
- **Isolate failures.** A timeout and a circuit breaker per club, so one slow vendor costs one club's times and nothing else.
- **A richer pick.** With 50 clubs, distance to the member and their usual club matter more than which courts are flexible.
