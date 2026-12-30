# CareSlot Decisions

- Supabase is only the managed PostgreSQL host. SQLAlchemy connects from FastAPI; the frontend never uses Supabase credentials, SDKs, Auth, or generated APIs. Row level security is on for every table with no policies, so Supabase's public `anon` and `authenticated` roles can read nothing; FastAPI connects as the table owner and is not restricted. New tables must enable it in their migration.
- `Asia/Karachi` is the single clinic timezone. Weekly rules are local wall-clock `time` values; appointment and time-off instants use timezone-aware UTC timestamps. Slot responses and inputs use ISO 8601 instants.
- New patient bookings start as `pending`; doctors or admins can confirm them. Only `pending` and `confirmed` appointments reserve a time range.
- PostgreSQL enforces provider overlap with `btree_gist` plus a partial GiST exclusion constraint over `[starts_at, ends_at)`. Adjacent appointments may touch at an endpoint without conflicting. The API also checks current availability for a clear conflict response and translates database integrity conflicts to HTTP 409.
- A patient may cancel or reschedule only when the existing appointment is more than two hours away. Rescheduling cancels the existing reservation and books the replacement in one transaction.
- Admin-created doctor accounts receive a password supplied at creation; the system does not implement email delivery or password-reset workflows because messaging is outside scope. Admin deactivation is a soft disable to preserve appointment history, and is refused while the doctor still has upcoming visits.
- Refresh tokens are signed JWTs with unique `jti` claims; only their SHA-256 hashes and expiry/revocation state are stored. Access and refresh tokens are exposed to the browser only as HttpOnly cookies by the Next.js BFF.
- Development and automated tests use SQLite only for the test suite. Production migrations require PostgreSQL, and Docker Compose expects the configured external Supabase database instead of starting a local database.
- API list endpoints use bounded page/page-size parameters and support text/specialty or status filtering where relevant. Visit lists also accept `starts_from`, `starts_before` and `order`; the UI loads coming visits soonest first (up to 500) and the 100 most recent earlier ones.
- The sample seed password is intentionally public demo data for local setup. It must not be reused for a public deployment.
- A visit can be marked completed or no-show only once it has started.
- Slots can be viewed and booked up to 365 days ahead.
- Time off hides open slots but never cancels booked visits; the API returns how many it overlaps so the doctor can act on them.
- `GET /doctors/openings` returns open slots for many doctors in one request, so the home page and directory do not make one call per doctor.
