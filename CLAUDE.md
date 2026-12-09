# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

FitWithYou is a mobile-first PWA for two people (a couple) to log gym workouts together: a weekly plan, per-set logging, and progress over time. All UI text and code comments are in **Thai**; keep new UI strings and comments in Thai to match.

Plain HTML + CSS + vanilla ES modules. There is **no build step, no package.json, no linter, and no tests**. Deployed as static files on GitHub Pages (from `main`, root).

## Running locally

ES modules need HTTP, not `file://`:

```
python3 -m http.server     # then open http://localhost:8000
```

If `SUPABASE_URL`/`SUPABASE_ANON_KEY` in `js/config.js` are empty, the app uses `localStorage` and skips the PIN screen. That is the easy way to test without touching the shared database. `config.js` currently points at the live Supabase project, so local runs with it filled in read and write real data.

## Architecture

**Boot and routing (`js/app.js`)**: hash router. `ROUTES` maps a regex to a view module, the tab to highlight (`null` hides the bottom tab bar), and a params extractor. Boot: if Supabase is configured and no PIN is saved, show `views/pin.js`; otherwise `store.init()` and start routing.

**View module contract**: each routed view in `js/views/` exports:
- `render(params)`: returns an HTML string; `app.js` assigns it to `#view.innerHTML` on every render (full re-render, no virtual DOM). The scroll position of an open `.sheet-body` is kept across renders when the sheet's `aria-label` stays the same.
- `enter(params)` (optional): called once when the hash changes; resets module-level state (`const st = {...}`).
- `actions` / `inputs` / `changes`: handler maps. `app.js` delegates events globally: `data-act="name"` → `actions.name(dataset, el, e)` on click; `data-input` → `inputs.name(value, dataset, el)`; `data-change` → `changes.name(value, dataset, el)`. Handlers may be async; errors become a toast.
- Views call `rerender()` / `go(hash)` from `js/core.js` (which avoids a circular import of `app.js`).
- Always escape user data with `esc()` from `js/ui.js` when building HTML. `ui.js` also has shared pieces (`sheet`, `stepper`, `avatar`, `thumb`, `dot`, `icon`, `toast`).

Only `schedule`, `workout`, `overview`, `library`, `settings` and `pin` are wired up. `login.js`, `plan.js`, `progress.js`, `week.js` and `shared.js` are leftovers from earlier versions. They are not imported, and some import names that `ui.js` no longer exports (e.g. `scheduleTabs`), so don't build on them.

**Data layer (`js/data/store.js`)**: the only way views and `domain.js` touch data.
- Loads **every table into an in-memory cache** at init (`store.all(table)` is synchronous). `TABLES` order matters: referenced tables come first (used for inserts in `replaceAll`, reversed for deletes).
- Writes are optimistic: update the cache, emit (re-render), then persist. On failure, `guard()` reports the error and reloads everything from the backend. Pass `{ silent: true }` for text inputs so the re-render doesn't steal focus.
- IDs are client-generated (`uid()` → `crypto.randomUUID`), stored as `text` primary keys.
- Three adapters share the same interface (`select`, `insert`, `update`, `remove`, `replaceAll`): `adapter-api.js` (our own FastAPI in `backend/`, used when `API_BASE_URL` in `js/config.js` is set; also has `selectAll`, which `loadAll` uses to fetch every table in one request, `uploadAvatar`/`removeAvatar`, and retries network failures twice), `adapter-supabase.js` (supabase-js from jsDelivr CDN, paginated 1000-row selects) and `adapter-local.js` (localStorage key `fitwithyou:v2`). Priority: API > Supabase > local.
- Backup export/import uses `{ app: 'fitwithyou', version: 2, tables }`. Bump the version if the table shape changes.

**Auth model**: no Supabase Auth. The PIN (an anniversary date) is saved in localStorage (`fitwithyou:pin`) and sent as an `x-app-pin` header on every request. Supabase RLS checks it with a `public.app_pin_ok()` function. A wrong PIN shows up as zero `profiles` rows (there are always exactly 2), which `store.init` turns into `PIN_INVALID`. The real setup SQL with the PIN (`supabase-setup.sql`) lives **outside this repo on purpose** and must never be committed. `supabase/schema.sql` in the repo is an older version: it has the table definitions but uses an `authenticated` RLS policy, not the PIN check.

**Backend (`backend/`)**: FastAPI + psycopg 3 over PostgreSQL, run with `docker compose` (see `backend/README.md`). Generic table endpoints mirror the adapter (`/api/all`, `/api/t/{table}`; inserts are `on conflict (id) do nothing` so retries are safe), plus `POST/DELETE /api/profiles/{id}/avatar`, which stores files in `backend/uploads/avatars/` (bind-mounted, gitignored, served at `/uploads/...`); allowed columns are read from `information_schema` at startup, so restart the API after a schema change. `backend/init.sql` is the schema without RLS; the PIN check is `APP_PIN` in `backend/.env` (never committed), checked in the `guard_api` middleware *before* the body is read (not with `Depends`, which runs after FastAPI parses the body); wrong PIN → 401 → `PIN_INVALID`, with a per-IP lockout (429 → `PIN_LOCKED`). `profiles.avatar_url` holds either a server path (`/uploads/...`, turned into a full URL by `mediaUrl()` in `ui.js`), an external link, or a data URL (local/Supabase fallback in `store.setAvatar`). Mobile UX roadmap: `docs/mobile-ux-plan.md`.

**Domain logic (`js/domain.js`)**: pure helpers over `store.all(...)`: dates (weekday 0 = Monday … 6 = Sunday; dates are `YYYY-MM-DD` strings), plan items per weekday, targets, sessions/results, history, comparisons, suggestions, and progress summaries.

Data model notes (see `supabase/schema.sql`):
- `plan_items` is a recurring weekly plan (`weekday`, `who[]` = profile ids).
- `sessions` has one row per real date. A session can play another weekday's plan (`plan_weekday`) and carries `extra_items` (exercises added just for that day) as JSONB. `D.workoutItems(date)` merges plan and extras and removes duplicates.
- `results` has one row per (session, exercise, profile): it records `sets_done` vs `target_sets`/`target_reps` and `weight`. Exercise `kind` is `weight` | `reps` | `time`, which changes how amounts are shown and compared (`metricOf`, `unitOf`).
- `targets` holds each person's current weight/sets/reps per exercise; `exercise_notes` holds a note per person per exercise.
- Seed (`js/data/seed.js`) creates only the two profiles `p-me` and `p-fan`. `store.reset` keeps profiles and clears everything else.
