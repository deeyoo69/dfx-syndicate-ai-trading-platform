# Supabase + Vercel Setup

## Required Vercel Environment Variables

Set these for Production, Preview, and Development in the linked Vercel project:

```env
VITE_SUPABASE_URL=https://xjhnglpsteyuxdxcwoir.supabase.co
VITE_SUPABASE_ANON_KEY=<anon key from Supabase>
VITE_API_BASE_URL=http://127.0.0.1:8000
VITE_WS_BASE_URL=ws://127.0.0.1:8000
VITE_SITE_URL=https://dfx-syndicate.vercel.app
```

`VITE_API_BASE_URL` and `VITE_WS_BASE_URL` are optional for a read-only hosted frontend. Keep them set to `127.0.0.1:8000` only when the operator opens the Vercel frontend from the same machine that is running the FastAPI/MT5 backend.

## Required Supabase Auth URL Configuration

In Supabase Dashboard, open **Authentication -> URL Configuration**:

```txt
Site URL:
https://dfx-syndicate.vercel.app

Redirect URLs:
https://dfx-syndicate.vercel.app/**
https://*-deeyoo69.vercel.app/**
https://*-deeyoo-s-projects.vercel.app/**
http://localhost:5173/**
http://127.0.0.1:5173/**
```

Supabase requires the production URL to be allow-listed for password reset and auth redirects.
