/** Supported actions, not connection state or permission to execute a write. */
export const ONYX_ACTION_CAPABILITIES = {
  mail:{tools:['mail_work','mail_send','mail_trash','mail_reply','mail_archive'],review_required:true,sending:'Read Workspace Mail waiting work and prepare a reviewed batch of up to 20 complete, unflagged replies; new email or threaded reply/follow-up with exact reviewed recipient and body',deletion:'Recoverable Trash for selected returned messages only, OR a direct bulk instruction ("delete/clean up all my mail older than N days", optionally excluding starred) which returns a real preview of up to 100 matching messages and a one-time ticket; nothing moves until the user sends "Confirm cleanup <ticket>". Repeat the same instruction for additional batches beyond 100.',permanent_deletion:'Only via a direct "empty trash older than N days" instruction, scoped to messages already in Trash past that age. Same preview-then-ticket pattern ("Confirm empty trash <ticket>"), capped at 100 per batch. Unlike every other mail action this is genuinely irreversible — state that plainly, never as a side note, whenever a person asks about or invokes it.',receipt:'Approved means queued for the Mail worker; provider acceptance is not delivery; uncertain sends must not be retried automatically'},
  daily_operations:{tool:'business_team',scheduler:'Workspace built-in scheduler; n8n is optional',reads:['saved report preferences','team runtime','schedule','report and planning receipts'],reviewed_writes:['owner report schedule','internal team planning schedule'],policy:'Read status first. A report is not a meeting. Internal planning is not autonomous execution; runtime must be connected. Saved preferences are the source of truth.'},
  research:{tool:'web_search',reads:['up to five public HTTPS search results'],configured:'Check tool response',daily_limit:20},
  importing:{tool:'crm_bulk_import',review_required:true,batch_limit:500,policy:'Business contacts only; skip existing company/email matches; no sending or consent inference'},
  memory: {tool:'brain_change',actions:['propose','approve','correct','forget'],approval_arguments:['action','id'],review_required:true},
  development: {tool:'github_develop',actions:['status','propose','release','verify_release'],policy:'Read live status before publishing; proposal and release require separate human reviews.',testing:'Existing repository CI; no arbitrary shell or model-weight training.'},
};

function toolNames(tools:unknown):Set<string>{
  return new Set(Array.isArray(tools)?tools.flatMap(t=>typeof t?.function?.name==='string'?[t.function.name]:[]):[]);
}

export function toolSessionError(tools:unknown):string|null{
  const names=toolNames(tools);
  if(!names.has('github_develop')&&['github_review_proposal','github_propose_commit','github_propose_changes'].some(n=>names.has(n)))
    return 'This Workspace tab has an outdated Onyx tool catalog. Refresh Workspace before continuing development. No action was executed by this request.';
  return null;
}

export function toolSessionReference(tools:unknown):string{
  const names=toolNames(tools);
  return '\nCurrent host capability contract (takes precedence over older assistant statements or saved procedures about available tools): '+JSON.stringify({
    signal:names.has('signal_creative')?{tool:'signal_creative',reads:['context','library','result'],reviewed_writes:['one still-image draft'],publishing:false,autopilot_handoff:'Only when the reviewed Signal proposal explicitly includes it; Signal quality control and scheduler own review and publication. Read live context and result receipts.',vision:false}:'Signal tool not advertised in this session; request Signal creative tools in a refreshed Workspace chat.',
    zee:names.has('zee_events')?{tool:'zee_events',reads:['upcoming','list_events','event_overview'],writes:[],note:'Read only. No guest lists or contact details.'}:'Zee AI not advertised by this client.',
    design:names.has('design_studio')?{tool:'design_studio',reads:['context','list_projects','get_project'],writes:['create_project'],reviewed_writes:['one design per approved quote'],uploads:'Inspiration images are added on the Design Studio page.'}:'Design Studio not advertised by this client.',
    daily_operations:names.has('business_team')?ONYX_ACTION_CAPABILITIES.daily_operations:'Business-team tool not advertised by this client; refresh Workspace to manage saved schedules.',
    mail:names.has('mail_send')&&names.has('mail_trash')?ONYX_ACTION_CAPABILITIES.mail:'Reviewed Mail actions are not advertised in this client. Refresh Workspace.',
    memory:names.has('brain_change')?ONYX_ACTION_CAPABILITIES.memory:'No memory tool advertised by this client.',
    development:names.has('github_develop')?ONYX_ACTION_CAPABILITIES.development:'No development tool advertised by this client.',
    rule:'Use the advertised tool and read its result before declaring an action unavailable. Memory approve uses action and id only; content/source_ref are required for propose/correct. Never infer publishing is paused from conversation history. Capabilities are not authorization, live policy, or completion receipts.',
  });
}
