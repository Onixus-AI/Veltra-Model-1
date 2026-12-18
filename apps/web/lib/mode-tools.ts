/**
 * Which Onyx Chat tools belong to which Workspace mode.
 *
 * Mode is read from the fixed system message the workspace UI always sends first
 * ("The user is in Onixus Workspace <Mode> mode." — see components/veltra-workspace.tsx).
 * A connector can still be connected from any mode (Connections has no mode gating — see
 * connector-status.ts); this file only decides which chat TOOLS load for a given mode, so
 * the model isn't carrying every business's and every developer's tools into one 32-tool
 * gateway budget at once. A tool can appear in more than one mode's list.
 */
export type WorkspaceModeId='personal'|'dev'|'creator'|'business';

/** Available in every mode: general assistant capability, not tied to one kind of work. */
export const NEUTRAL_TOOLS=['onyx_capabilities','current_time','web_search','browser_inspect','brain_search','brain_change'];

export const MODE_TOOLS:Record<WorkspaceModeId,string[]>={
 personal:['google_status','google_find_files','google_read_file','google_read_editor','google_create_file','google_edit_file','calendar_status','calendar_list','calendar_events','calendar_change','brand_read_text','brand_list_files'],
 dev:['github_list_files','github_read_file','github_develop','github_pr_checks','vercel_list_deployments','supabase_project','n8n_project','cloudflare_dns','cloudflare_change'],
 creator:['signal_creative','design_studio','brand_read_text','brand_list_files','google_status','google_find_files','google_read_file'],
 business:['crm_read','crm_change','crm_bulk_import','mail_health','mail_work','mail_reply','mail_archive','mail_send','mail_trash','mail_search','mail_read_thread','mail_find_followups','mail_prepare_followups','zee_events','shopify_store','shopify_change_title','business_team','calendar_status','calendar_list','calendar_events','calendar_change'],
};

const MODE_PATTERN=/\bOnixus Workspace (Dev|Business|Creator|Personal) mode\b/;
/** Reads the mode from the workspace's own system message. Returns null when none is present
 *  (a caller that predates mode-aware loading, or a test exercising tools directly). */
export function modeFromMessages(messages:{role:string;content?:unknown}[]):WorkspaceModeId|null{
 for(const m of messages){
  if(m.role!=='system'||typeof m.content!=='string')continue;
  const match=MODE_PATTERN.exec(m.content);
  if(match)return match[1].toLowerCase() as WorkspaceModeId;
 }
 return null;
}
