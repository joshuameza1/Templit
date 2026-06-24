-- Templit v1 schema
-- Workspaces, roles, encrypted provider credentials, workflows, versions, runs.

create extension if not exists pgcrypto;

-- ── Workspaces & membership ────────────────────────────────────────

create type public.workspace_role as enum ('admin', 'editor', 'viewer');

create table public.workspaces (
    id uuid primary key default gen_random_uuid(),
    name text not null,
    created_by uuid references auth.users (id) on delete set null,
    created_at timestamptz not null default now()
);

create table public.workspace_members (
    workspace_id uuid not null references public.workspaces (id) on delete cascade,
    user_id uuid not null references auth.users (id) on delete cascade,
    role public.workspace_role not null default 'editor',
    created_at timestamptz not null default now(),
    primary key (workspace_id, user_id)
);

create or replace function public.is_workspace_member(ws uuid)
returns boolean
language sql stable security definer
set search_path = public
as $$
    select exists (
        select 1 from workspace_members
        where workspace_id = ws and user_id = auth.uid()
    );
$$;

create or replace function public.has_workspace_role(ws uuid, roles public.workspace_role[])
returns boolean
language sql stable security definer
set search_path = public
as $$
    select exists (
        select 1 from workspace_members
        where workspace_id = ws and user_id = auth.uid() and role = any (roles)
    );
$$;

-- Personal workspace on signup (user becomes Admin of a workspace of 1).
create or replace function public.handle_new_user()
returns trigger
language plpgsql security definer
set search_path = public
as $$
declare
    ws_id uuid;
begin
    insert into public.workspaces (name, created_by)
    values (coalesce(nullif(split_part(new.email, '@', 1), ''), 'Personal') || '''s workspace', new.id)
    returning id into ws_id;

    insert into public.workspace_members (workspace_id, user_id, role)
    values (ws_id, new.id, 'admin');

    return new;
end;
$$;

create trigger on_auth_user_created
    after insert on auth.users
    for each row execute procedure public.handle_new_user();

-- Additional workspaces (creator becomes admin) — used by future team UI.
create or replace function public.create_workspace(workspace_name text)
returns uuid
language plpgsql security definer
set search_path = public
as $$
declare
    ws_id uuid;
begin
    if auth.uid() is null then
        raise exception 'Not authenticated';
    end if;

    insert into public.workspaces (name, created_by)
    values (workspace_name, auth.uid())
    returning id into ws_id;

    insert into public.workspace_members (workspace_id, user_id, role)
    values (ws_id, auth.uid(), 'admin');

    return ws_id;
end;
$$;

-- ── Provider credentials (encrypted key vault) ─────────────────────
-- ciphertext is AES-256-GCM encrypted with CREDENTIALS_ENCRYPTION_KEY,
-- which only the API routes / worker hold. Never decryptable from the client.

create table public.provider_credentials (
    id uuid primary key default gen_random_uuid(),
    workspace_id uuid not null references public.workspaces (id) on delete cascade,
    provider text not null,
    ciphertext text not null,
    last4 text not null,
    created_by uuid references auth.users (id) on delete set null,
    created_at timestamptz not null default now(),
    unique (workspace_id, provider)
);

-- ── Workflows, versions ────────────────────────────────────────────

create table public.workflows (
    id uuid primary key default gen_random_uuid(),
    workspace_id uuid not null references public.workspaces (id) on delete cascade,
    name text not null default 'Untitled workflow',
    draft_document jsonb not null default '{"schemaVersion":1,"nodes":[],"edges":[]}'::jsonb,
    created_by uuid references auth.users (id) on delete set null,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

create or replace function public.set_updated_at()
returns trigger language plpgsql as $$
begin
    new.updated_at = now();
    return new;
end;
$$;

create trigger workflows_updated_at
    before update on public.workflows
    for each row execute procedure public.set_updated_at();

create table public.workflow_versions (
    id uuid primary key default gen_random_uuid(),
    workflow_id uuid not null references public.workflows (id) on delete cascade,
    version int not null,
    document jsonb not null,
    interface jsonb not null default '{"inputs":[],"outputs":[]}'::jsonb,
    published_by uuid references auth.users (id) on delete set null,
    published_at timestamptz not null default now(),
    unique (workflow_id, version)
);

create index workflow_versions_workflow_idx
    on public.workflow_versions (workflow_id, version desc);

-- ── Runs (table-based queue) ───────────────────────────────────────

create table public.runs (
    id uuid primary key default gen_random_uuid(),
    workspace_id uuid not null references public.workspaces (id) on delete cascade,
    workflow_id uuid references public.workflows (id) on delete set null,
    workflow_version_id uuid references public.workflow_versions (id) on delete set null,
    document jsonb not null,
    target jsonb, -- null = full run; otherwise array of node ids
    inputs jsonb not null default '{}'::jsonb, -- workflow inputs keyed by input name
    cached_outputs jsonb not null default '{}'::jsonb, -- nodeId -> outputs from prior runs
    status text not null default 'queued'
        check (status in ('queued', 'running', 'succeeded', 'failed', 'canceled')),
    outputs jsonb,
    error text,
    created_by uuid references auth.users (id) on delete set null,
    created_at timestamptz not null default now(),
    started_at timestamptz,
    finished_at timestamptz
);

create index runs_queue_idx on public.runs (status, created_at);
create index runs_workspace_idx on public.runs (workspace_id, created_at desc);

create table public.node_runs (
    id uuid primary key default gen_random_uuid(),
    run_id uuid not null references public.runs (id) on delete cascade,
    node_id text not null,
    status text not null default 'pending'
        check (status in ('pending', 'running', 'succeeded', 'failed', 'skipped')),
    output jsonb,
    error text,
    started_at timestamptz,
    finished_at timestamptz,
    unique (run_id, node_id)
);

create index node_runs_run_idx on public.node_runs (run_id);

-- Atomic claim for the worker (service role only).
create or replace function public.claim_next_run()
returns setof public.runs
language sql security definer
set search_path = public
as $$
    update public.runs
    set status = 'running', started_at = now()
    where id = (
        select id from public.runs
        where status = 'queued'
        order by created_at
        limit 1
        for update skip locked
    )
    returning *;
$$;

revoke execute on function public.claim_next_run() from public, anon, authenticated;

-- ── Row level security ─────────────────────────────────────────────

alter table public.workspaces enable row level security;
alter table public.workspace_members enable row level security;
alter table public.provider_credentials enable row level security;
alter table public.workflows enable row level security;
alter table public.workflow_versions enable row level security;
alter table public.runs enable row level security;
alter table public.node_runs enable row level security;

-- Workspaces
create policy workspaces_select on public.workspaces
    for select using (public.is_workspace_member(id));
create policy workspaces_update on public.workspaces
    for update using (public.has_workspace_role(id, array['admin']::public.workspace_role[]));
create policy workspaces_delete on public.workspaces
    for delete using (public.has_workspace_role(id, array['admin']::public.workspace_role[]));

-- Members
create policy members_select on public.workspace_members
    for select using (public.is_workspace_member(workspace_id));
create policy members_insert on public.workspace_members
    for insert with check (public.has_workspace_role(workspace_id, array['admin']::public.workspace_role[]));
create policy members_update on public.workspace_members
    for update using (public.has_workspace_role(workspace_id, array['admin']::public.workspace_role[]));
create policy members_delete on public.workspace_members
    for delete using (public.has_workspace_role(workspace_id, array['admin']::public.workspace_role[]));

-- Credentials: admins can list (ciphertext is useless without the server secret);
-- writes go through the API (service role) which verifies the admin role.
create policy credentials_select on public.provider_credentials
    for select using (public.has_workspace_role(workspace_id, array['admin']::public.workspace_role[]));

-- Workflows
create policy workflows_select on public.workflows
    for select using (public.is_workspace_member(workspace_id));
create policy workflows_insert on public.workflows
    for insert with check (public.has_workspace_role(workspace_id, array['admin','editor']::public.workspace_role[]));
create policy workflows_update on public.workflows
    for update using (public.has_workspace_role(workspace_id, array['admin','editor']::public.workspace_role[]));
create policy workflows_delete on public.workflows
    for delete using (public.has_workspace_role(workspace_id, array['admin','editor']::public.workspace_role[]));

-- Versions (publish happens via API route, but allow direct insert for editors)
create policy versions_select on public.workflow_versions
    for select using (
        public.is_workspace_member((select w.workspace_id from public.workflows w where w.id = workflow_id))
    );
create policy versions_insert on public.workflow_versions
    for insert with check (
        public.has_workspace_role(
            (select w.workspace_id from public.workflows w where w.id = workflow_id),
            array['admin','editor']::public.workspace_role[]
        )
    );

-- Runs: any member can read; creation goes through the API (enforces viewer rules)
create policy runs_select on public.runs
    for select using (public.is_workspace_member(workspace_id));

create policy node_runs_select on public.node_runs
    for select using (
        public.is_workspace_member((select r.workspace_id from public.runs r where r.id = run_id))
    );

-- ── Realtime ───────────────────────────────────────────────────────

do $$
begin
    alter publication supabase_realtime add table public.runs;
    alter publication supabase_realtime add table public.node_runs;
exception when others then
    null; -- publication may not exist in some environments
end $$;
