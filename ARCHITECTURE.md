# Templit — Architecture & Locked Decisions

## Pitch

An infinite node canvas for building post-production AI pipelines — run them in your NLE, on your desktop, or in the browser, with your own API keys and local GPU.

**Primary users:** solo editors with repetitive AI tasks; small studio teams with shared workflows. Agencies secondary.

**Hero workflow:** NLE playhead frame → Assistant (Gemini) describes it → caption text returned to the timeline.

## Locked decisions

| Area | Decision |
|------|----------|
| v1 platform | Web app (canvas + runs in browser/backend) |
| Visual direction | Dark, pro + minimal, Flora-inspired node cards |
| Canvas | Infinite pan/zoom, minimap, port-drag wiring + proximity auto-connect |
| Node categories v1 | **Text** (utility), **Assistant** (LLM), Workflow In/Out; **Image Generator** designed, not wired |
| Models v1 | Google Gemini (Assistant). ComfyUI on a LAN PC planned for Image Generator |
| Port types | JS-style: `string`, `integer`, `boolean`, `image`, `video`, `audio` + arrays (`string[]`…) |
| Type matching | **Strict** — exact type only, no coercion |
| I/O contract | Every node & workflow declares inputs/outputs (required vs optional). Workflow I/O are node types on the canvas |
| Nested workflows | **v1 required** — published workflow drops in as a node with its declared ports |
| Run modes | Single node / selection / whole workflow; DAG-ordered |
| Missing inputs | **Hard block** — show which port is empty and which upstream node to run |
| Backend | Full backend: Supabase Auth + Postgres + RLS. Keys never reach the browser |
| Credentials | **Workspace keys** — Admin configures; encrypted at rest (AES-256-GCM, server-side secret) |
| Workspaces | Solo signup → personal workspace of 1, auto-Admin |
| Roles | Admin / Editor / Viewer |
| Publishing | Draft vs versioned publish; Viewers run latest published only |
| Execution | Enqueue (API) → **worker + queue** (table-based claim with `SKIP LOCKED`) |
| Progress | Supabase Realtime + polling fallback |
| Stack | Next.js 15, TypeScript, `@xyflow/react`, Tailwind, Supabase, Node worker |
| Auth | Email + Google |
| Business | Internal studio tool first — no billing in v1 |
| After v1 | **Final Cut Pro plugin** (cloud-only: upload frame → run published workflow → caption) |

## Data flow

```
Canvas (Next.js) ──POST /api/runs──▶ runs table (status: queued)
                                        │
Worker (Node) ──claim_next_run()──▶ status: running
   │  loads workflow document, plans DAG (strict validation)
   │  per node: node_runs row → executor (Gemini, text, sub-workflow…)
   │  decrypts workspace credential server-side
   ▼
runs.outputs / node_runs.output ──Realtime + polling──▶ Canvas node previews
```

## Workflow document (portable contract)

```jsonc
{
  "schemaVersion": 1,
  "nodes": [
    { "id": "in1",  "type": "workflow-input",  "position": {"x":0,"y":0},
      "params": { "name": "Frame", "type": "image", "required": true } },
    { "id": "a1",   "type": "assistant",        "position": {"x":300,"y":0},
      "params": { "model": "gemini-2.0-flash", "imageInputs": 1 } },
    { "id": "out1", "type": "workflow-output",  "position": {"x":600,"y":0},
      "params": { "name": "Caption", "type": "string" } }
  ],
  "edges": [
    { "id": "e1", "source": "in1", "sourcePort": "value", "target": "a1",  "targetPort": "image_1" },
    { "id": "e2", "source": "a1",  "sourcePort": "text",  "target": "out1","targetPort": "value" }
  ]
}
```

Published versions snapshot the document **and** its derived interface (named, typed inputs/outputs). The FCP plugin will call published versions through the same run API with `workflowInputs` keyed by input name.

## Security model

- Provider keys are written via an Admin-only API route, encrypted with `CREDENTIALS_ENCRYPTION_KEY` (never stored in Supabase config or client code), and only decrypted inside the worker.
- The browser never receives raw keys; all model calls happen server-side.
- RLS scopes every table to workspace membership; role checks via `has_workspace_role()`.
