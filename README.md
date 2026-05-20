# DFX Syndicate AI Trading Platform

Portfolio project for a semi-autonomous trading dashboard that combines a Vite/React terminal, FastAPI backend, Supabase persistence, and MetaTrader bridge tooling for MT4/MT5 workflows.

> This project is a technical portfolio showcase. It is not financial advice and should not be used with live funds without independent security, risk, and execution review.

## Highlights

- Institutional-style trading dashboard with signal cards, MT5 diagnostics, portfolio analytics, risk controls, journal, leaderboard, and admin surfaces.
- FastAPI backend for live signal endpoints, MT5 account diagnostics, trade execution hooks, websocket updates, and local SQLite/Supabase-compatible persistence.
- Supabase-ready schema and client integration for auth, profiles, broker account verification, trades, and signal storage.
- Vercel-ready Vite frontend with runtime API override support for local MT5 bridge usage.
- MT4/MT5 Expert Advisor receivers included as sanitized source templates.
- Windows launcher script for running the local MT5 bridge and opening the hosted dashboard.

## Tech Stack

- Frontend: React 19, TypeScript, Vite, Tailwind CSS, Recharts, Lucide icons
- Backend: FastAPI, SQLAlchemy async, SQLite local fallback, asyncpg-ready Supabase Postgres
- Trading bridge: MetaTrader5 Python package, MT4/MT5 EA templates
- Platform: Supabase, Vercel

## Project Structure

```txt
src/                 React dashboard source
backend/             FastAPI backend and trading services
supabase/            Supabase config and migrations
mt4_ea/              MT4 Expert Advisor receiver template
mt5_ea/              MT5 Expert Advisor receiver template
public/              Static frontend assets
docs/                Product notes, setup references, and architecture notes
START_AI_TRADER.bat  Windows local bridge launcher
```

## Local Setup

```bash
npm install
python -m venv venv
venv\Scripts\pip install -r backend\requirements.txt
```

Create local env files from the examples:

```bash
copy .env.local.example .env.local
copy backend\.env.example backend\.env
```

Required local frontend values:

```env
VITE_SUPABASE_URL=https://your-project.supabase.co
VITE_SUPABASE_ANON_KEY=your-supabase-anon-key
VITE_API_BASE_URL=http://127.0.0.1:8000
VITE_WS_BASE_URL=ws://127.0.0.1:8000
VITE_SITE_URL=http://localhost:5173
```

Required backend MT5 values:

```env
MT5_LOGIN=0
MT5_PASSWORD=replace-with-your-mt5-password
MT5_SERVER=replace-with-your-broker-server
```

## Run Locally

Start the backend:

```bash
cd backend
..\venv\Scripts\python -m uvicorn main:app --host 127.0.0.1 --port 8000
```

Start the frontend:

```bash
npm run dev
```

Or on Windows, run:

```bat
START_AI_TRADER.bat
```

## Validation

```bash
npx tsc --noEmit
npm run build
venv\Scripts\python -c "import sys; sys.path.insert(0, 'backend'); import main; print('BACKEND_IMPORT_OK')"
```

## Deployment Notes

The frontend can be deployed to Vercel as a static Vite app. For a browser on the same Windows machine as the MT5 terminal, set:

```env
VITE_API_BASE_URL=http://127.0.0.1:8000
VITE_WS_BASE_URL=ws://127.0.0.1:8000
```

For remote users or mobile devices, expose the backend through a stable HTTPS endpoint and set the Vercel environment variables to that endpoint.

## Security Notes

- Do not commit `.env`, `.env.local`, database files, logs, broker credentials, service role keys, or live trading account passwords.
- EA files in this repository use placeholder Supabase values by default.
- Keep autopilot disabled unless the execution engine, broker credentials, and risk rules have been independently reviewed.
