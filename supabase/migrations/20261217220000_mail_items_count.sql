-- Onyx's "Waiting for you" tool (lib/workspace-mail-review.ts) can only see the
-- first 200 pending mail items: mail_items_list caps its result at 200 with no
-- accompanying total, so once a workspace passes that many pending items Onyx
-- has no way to report how many there really are. mail_items_list's own
-- callers (the Mail inbox UI, app/api/mail/box) rely on it returning a bare
-- array of items, so its shape stays unchanged here. This adds a separate,
-- uncapped count function with the same authorization and filters, used only
-- by the chat tool to report a true total alongside the capped list.
create or replace function public.mail_items_count(p_workspace uuid, p_status text, p_account uuid default null) returns integer
language plpgsql security definer set search_path = '' as $$
begin
  perform revenue_private.require_role(p_workspace, 'owner');
  return (
    select count(*)::int from crm_private.mail_items
    where workspace_id = p_workspace
      and (p_status is null or status = p_status)
      and (p_account is null or account_id = p_account)
  );
end $$;

revoke execute on function public.mail_items_count(uuid, text, uuid) from public, anon;
grant execute on function public.mail_items_count(uuid, text, uuid) to authenticated;
