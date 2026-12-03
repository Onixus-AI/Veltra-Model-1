-- Remembers where a built site was last published to the client's own host. The site itself is
-- rendered from the saved spec on request, so no copy of it is stored here.
alter table public.studio_projects add column if not exists site_url text;
