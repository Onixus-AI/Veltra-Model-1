-- Website studio (2026-12): one row per website a Workspace organization is building.
-- Reads and writes happen only through the gateway (service role), which verifies the
-- person's session and their Creator or Dev plan before touching this table.
create table if not exists public.studio_projects (
    id uuid primary key default gen_random_uuid(),
    organization_id uuid not null,
    user_id uuid not null,
    name text not null check (char_length(name) between 2 and 80),
    brief jsonb not null default '{}'::jsonb,
    spec jsonb,
    status text not null default 'draft' check (status in ('draft', 'building', 'ready', 'published')),
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

create index if not exists studio_projects_org_idx on public.studio_projects (organization_id, updated_at desc);

alter table public.studio_projects enable row level security;
-- No policies: anon and authenticated roles get no access. Only the service role reads or writes.
