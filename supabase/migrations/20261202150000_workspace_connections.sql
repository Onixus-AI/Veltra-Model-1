-- Client-owned third-party connections held in Workspace. Cloudflare lands here first; the
-- other providers move over from the standalone mail service one at a time, which is why the
-- provider check already names them -- moving one needs no schema change, only a data move.
-- Grants are sealed before they are written, so the row never holds a usable token.
-- Reads and writes go through the Workspace server with the service role.
create table if not exists public.workspace_connections (
    id uuid primary key default gen_random_uuid(),
    organization_id uuid not null,
    user_id uuid not null,
    provider text not null check (provider in ('cloudflare','github','vercel','supabase','n8n')),
    sealed text,
    account jsonb not null default '{}'::jsonb,
    selection jsonb not null default '{}'::jsonb,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    unique (user_id, provider)
);

create index if not exists workspace_connections_org_idx on public.workspace_connections (organization_id, provider);

alter table public.workspace_connections enable row level security;
-- No policies: anon and authenticated roles get no access. Only the service role reads or writes.
