# Templit

> An infinite node canvas for building post-production AI pipelines — run them in your NLE, on your desktop, or in the browser, with your own API keys and local GPU.

This is the v1 monorepo: web canvas + Supabase backend + execution worker.

## Layout

```
templit/
├── apps/
│   ├── web/        # Next.js 15 canvas app (auth, canvas editor, settings)
│   └── worker/     # Node worker — claims queued runs, executes graphs (Gemini)
├── packages/
│   ├── schema/     # Workflow document format, port types, built-in node defs
│   ├── engine/     # DAG ordering, strict validation, execution
│   └── crypto/     # AES-256-GCM helpers for the workspace key vault
└── supabase/
    └── migrations/ # Postgres schema + RLS (workspaces, roles, runs, vault)
```

## Setup

### 1. Supabase

1. Create a project at [supabase.com](https://supabase.com).
2. Open the SQL editor and run `supabase/migrations/0001_init.sql` (or use `supabase db push` with the CLI).
3. Auth → Providers: enable **Email** and (optionally) **Google**.

### 2. Environment

```bash
cd templit
npm install

# Web
cp .env.example apps/web/.env.local   # fill in the web + server vars

# Worker
cp .env.example apps/worker/.env      # fill in SUPABASE_URL, service role, encryption key
```

Generate the vault key once and use the same value in both env files:

```bash
openssl rand -base64 32
```

### 3. Run

```bash
npm run dev:web      # http://localhost:3000
npm run dev:worker   # in a second terminal — executes queued runs
```

### 4. First workflow (the hero flow)

1. Sign up → a personal workspace is created, you're Admin.
2. Settings → add your **Google Gemini** API key.
3. New workflow → add nodes:
   - **Workflow Input** (`Frame`, type `image`, test value = any image URL)
   - **Assistant** (Gemini) — wire `Frame → Image 1`, add a **Text** node ("Describe this frame as a one-sentence caption") wired to `Prompt`
   - **Workflow Output** (`Caption`, type `string`) wired from Assistant `Text`
4. Run workflow. The worker picks it up; node statuses stream back via Realtime (polling fallback).
5. Publish to create v1 — published workflows can be nested in other graphs and run by Viewers.

## Status

Scaffold for the locked v1 spec (see `ARCHITECTURE.md`). Next milestones: Image Generator + ComfyUI provider, then the Final Cut Pro plugin (cloud frame → caption).
