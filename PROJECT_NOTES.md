# Asha Sethu — Mission 0 Project Notes

## Stack
- **Frontend:** React 18 + Vite (two separate apps: root app + web/ scaffold)
- **Backend:** Python + Vercel Functions (api/)
- **Database:** Supabase (PostgreSQL) — optional smoke test
- **Auth/Secrets:** Environment variables only; never hardcoded or console-printed
- **Package Manager:** npm

## Safety & Secrets Rules
1. **No hardcoded secrets** in any file
2. **No console.log() of sensitive data** (API keys, tokens, URLs, user data)
3. **No browser-to-database access** — all Supabase queries via backend API
4. **.env files never committed** — use .env.example as template
5. **Vercel Functions** handle all external integrations (Supabase, Groq, Doctor Inbox)
6. **No email/phone/PII logged** in frontend or function logs
7. **CORS/origin validation** on API routes

## Mission 0 Scope
Build a minimal smoke-test scaffold to validate full-stack setup:
- **Frontend:** web/ React+Vite page with "hello" UI + button to call api/hello
- **Backend:** api/hello.py Vercel function returning hello response
- **Database:** When SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY present, insert & read one smoke row (validates Supabase connectivity)
- **No deploy/commit/push** until credentials provided
- **No service signups** required at this stage
- **Existing root app** remains functional; web/ is separate scaffold

## Current Files
- **Root app:** src/, index.html, package.json (Home screen + theme tokens + components)
- **Mission 0:** web/ (React scaffold), api/ (Python function), .env.example, .gitignore, PROJECT_NOTES.md

## Project Context
- **Project:** Asha Sethu (Hackathon: Code for a Billion)
- **Built in:** AgentFoundry
- **Web Frontend:** React 18 + Vite in plain JavaScript (NO TypeScript)
- **Backend:** Python (FastAPI) agent using LangGraph, deployed as Vercel Python functions
- **Database:** Supabase (PostgreSQL)
- **AI Model:** Groq API (called only from Python backend, never from browser)
- **Deploy Target:** Vercel

## Safety & Danger Level Rules
- **Danger-level floor** is computed in plain Python; agent can raise it but never lower it
- **Levels:** RED, AMBER, UNSURE, GREEN
- **UNSURE Display:** shown in amber style with the word "Unsure"
- **GREEN Display:** only when worker finished the checklist and nothing was found or unclear
- **Data Saving:** nothing is saved or sent without the worker's tap
- **Patient Identity:** no patient names, no initials — use a random patient code. ONE exception: the referral card may carry a name, only when the family agrees (consent recorded) and only for the referral; it is erased N days after the case closes. A no-name referral is always available. Names are never stored anywhere else on the server.
- **Demo Data Tag:** any made-up data must be tagged "DEMO DATA"
- **API Keys:** only in `.env` and Vercel env vars; `.env` in `.gitignore`
- **Browser Security:** browser never talks to Supabase directly (all via backend API)

## Design Rules
- Follow DESIGN.md exactly before any screen work
- Current mission: 0 (smoke test scaffold)

## Next Steps (when credentials available)
1. Populate .env with Supabase credentials + Groq API key + Doctor Inbox code
2. Set up Supabase table via provided SQL
3. Deploy api/ to Vercel (function)
4. Deploy web/ to Vercel (frontend)
5. Test smoke workflow end-to-end


## Care ecosystem (logins, houses, cases, referrals)
- One new Vercel function: `/api/app` (`api/app.py`), body `{action: 'x.y', ...}`. All logic is in `api/_lib/actions.py`.
- New env var: `AUTH_SECRET` (32+ characters). Without it nobody can sign in.
- Run `db/migrations/001_care_ecosystem.sql` in the Supabase SQL editor once.
- First admin: `python scripts/manage.py create-admin <username>`. Daily cleanup: `python scripts/manage.py sweep` (schedule it).
- Run `db/migrations/002_scheduled_visits.sql` too (birth date, delivery place, scheduled visits).
- Scheduled visits: HBNC days 3,7,14,21,28,42 (home delivery adds day 1) and HBYC months 3,6,9,12,15 come from the project's guideline PDFs. Product choices, not guidelines: a visit up to 2 days early counts, a missed visit moves once (max 7 days), a second miss keeps the date so it shows as late. Past slots are not created when a baby is added late.
- Run `db/migrations/003_houses_added_by.sql` too. Supervisor can add a house for her own ASHA and move a house (with its people, open cases, pending scheduled visits) to another of her ASHAs; both are logged. Supervisor sees house numbers and codes only.
- Supervisor coverage map (`supervisor.coverage`): one row per household of her own ASHAs with status red / amber / needs_visit / visited (visit in the last 30 days, a product choice) / not_visited. This is WIDER than the overdue-only view: she sees the level of open cases even before they are overdue. House number, code, ASHA, pin, status, last visit date, overdue flag. No names, no signs, no ranking. One log entry per ASHA per look. The ASHA screen "What my supervisor can see" lists both field lists (`SUPERVISOR_VIEW_FIELDS`, `SUPERVISOR_MAP_FIELDS`).
- ASHA map (`ZoomMap.jsx`, shared with the supervisor map): drag, wheel/buttons zoom, close dots grouped into one numbered dot above 60 houses, only on-screen dots drawn. "Due" is the default view above 20 houses; search jumps to a house number. Checked in a browser with 308 houses on the fake backend; NOT tested on a real phone or with real GPS data. Not a road map: dots only. After a visit at a house with no pin, a prompt offers "Mark this house".
- Referral status: sent / viewed (a doctor opened it; opening counts as viewing) / completed (a doctor recorded an outcome). Doctor care page: Open and Completed (last 30 days) tabs, "Scan a ticket" (camera, reads `REFERRAL <code>` from the ticket QR, or type the code). The ASHA sees the status on the case. Camera scan checked only with Chrome's fake camera, not with a real ticket on a real phone.
- Demo data: `python scripts/seed_demo.py seed | wipe`. All demo rows are flagged `demo`.
- Staff area is `#care`. The old shared-code page is `#care-legacy` (remove when no longer needed).
- Not real yet: road routing (demo map only), DigiLocker (tap is partial consent), doctor registration check (manual), app lock, scheduled HBNC/HBYC visits, Hindi text review, clinical check of follow-up intervals.
