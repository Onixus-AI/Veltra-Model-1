'use client';
import Link from 'next/link';
import {workspaceHref} from '@/lib/workspace-navigation';
import {currentBusiness,rememberBusiness} from '@/lib/workspace-business';
import BusinessDailyReport from '@/components/business-daily-report';
import BusinessWorkQueues from '@/components/business-work-queues';
import TeamResponsibilities,{type AssignedResponsibility} from '@/components/team-responsibilities';
import PillTabs from '@/components/pill-tabs';
import {useEffect,useRef,useState} from 'react';
import {businessTeam,memberName,type PilotTask} from '@/lib/business-team/catalog';
import {gatewayAuthorizationHeaders} from '@/lib/client-session';
import {workStages,workStage,blockerText,type OperationalJob} from '@/lib/business-team/work-board';
import '../workspace.css';
import './team.css';

type Job={id:string;status:string;plan:PilotTask[]|null;failure:string|null;created_at:string;receipts:{member:string;action:string;status:string;at:string;engine?:string;model?:string;cost_usd?:number|null;detail?:string}[]};
type Data={responsibilities:AssignedResponsibility[];responsibilities_error:string|null;schedule:{enabled:boolean;last_day:string|null};schedule_error:string|null;work:OperationalJob[];work_error:string|null;attempts_error:string|null;checked_at:string;workspace:string;runtime:{hermes:string;recurring:boolean};can_run:boolean;jobs:Job[]};

// Plain-language replacements for the member status line. Keep this mapping
// here (not in catalog.ts) since it also depends on runtime state.
function memberStatus(id:string,hermesConfigured:boolean){
 if(id==='onyx')return 'Ready in Chat';
 if(id==='onixa')return 'Growth work uses linked CRM, Mail and Signal tools';
 return hermesConfigured?'Ready \u2014 waiting for first run':'Offline \u2014 connect to enable tasks';
}

type Tab='today'|'board'|'responsibilities'|'settings';
const TABS:{id:Tab;label:string}[]=[
 {id:'today',label:'Today'},
 {id:'board',label:'Work board'},
 {id:'responsibilities',label:'Responsibilities'},
 {id:'settings',label:'Settings & logs'},
];
const DEFAULT_LANE_OPEN:Record<string,boolean>={Scheduled:false,Working:true,Review:false,Blocked:true,Complete:false};

export default function BusinessTeam(){
 const [spaces,setSpaces]=useState<{id:string;name:string}[]>([]),[workspace,setWorkspace]=useState(''),[data,setData]=useState<Data|null>(null),[error,setError]=useState(''),[busy,setBusy]=useState(false),[loading,setLoading]=useState(true);
 const [tab,setTab]=useState<Tab>('today');
 const [laneOpen,setLaneOpen]=useState<Record<string,boolean>>(DEFAULT_LANE_OPEN);
 const requestKey=useRef<string|null>(null),generation=useRef(0);

 useEffect(()=>{let live=true;void gatewayAuthorizationHeaders().then(headers=>fetch('/api/crm/workspaces',{headers,cache:'no-store'})).then(async r=>{if(!r.ok)throw Error('Business list could not be loaded.');return r.json();}).then(result=>{if(!live)return;const list=Array.isArray(result)?result:result.workspaces??[];setSpaces(list);const supplied=currentBusiness();setWorkspace(list.some((s:{id:string})=>s.id===supplied)?supplied:list[0]?.id||'');setLoading(false);}).catch(()=>{if(live){setError('Could not load your businesses. Refresh to retry.');setLoading(false);}});return()=>{live=false;};},[]);

 useEffect(()=>{const version=++generation.current;requestKey.current=null;setData(null);setError('');if(!workspace)return;let live=true;const controller=new AbortController();
 async function load(){try{const r=await fetch('/api/workspace/team?workspace='+encodeURIComponent(workspace),{headers:await gatewayAuthorizationHeaders(),cache:'no-store',signal:AbortSignal.any([controller.signal,AbortSignal.timeout(15000)])});const next=await r.json();if(!r.ok)throw Error(next.error);if(live&&version===generation.current&&next.workspace===workspace){setData(next);setError('');}}catch(e){if(live&&!controller.signal.aborted)setError(e instanceof Error?e.message:'Team unavailable.');}}
 void load();const timer=setInterval(()=>{if(!document.hidden)void load();},10000);return()=>{live=false;controller.abort();clearInterval(timer);};},[workspace]);

 async function assign(){setBusy(true);setError('');try{const headers=await gatewayAuthorizationHeaders();const response=await fetch('/api/workspace/team',{method:'POST',headers:{'Content-Type':'application/json',...headers},body:JSON.stringify({workspace,action:'assign'}),signal:AbortSignal.timeout(15000)});const result=await response.json();if(!response.ok)throw Error(result.error);const latest=await fetch('/api/workspace/team?workspace='+encodeURIComponent(workspace),{headers,cache:'no-store'});if(!latest.ok)throw Error('Assignments saved. Refresh to load them.');setData(await latest.json());}catch(e){setError(e instanceof Error?e.message:'Assignments could not be saved.');}finally{setBusy(false);}}
 async function schedule(){setBusy(true);setError('');try{const response=await fetch('/api/workspace/team',{method:'POST',headers:{'Content-Type':'application/json',...await gatewayAuthorizationHeaders()},body:JSON.stringify({workspace,action:'schedule',enabled:!data?.schedule.enabled})});const result=await response.json();if(!response.ok)throw Error(result.error);setData(previous=>previous?{...previous,schedule:{...previous.schedule,enabled:result.enabled}}:previous);}catch(e){setError(e instanceof Error?e.message:'Schedule could not be saved.');}finally{setBusy(false);}}
 async function run(){const version=generation.current;setBusy(true);setError('');requestKey.current??=crypto.randomUUID();try{const response=await fetch('/api/workspace/team',{method:'POST',headers:{'Content-Type':'application/json',...await gatewayAuthorizationHeaders()},body:JSON.stringify({workspace,request_key:requestKey.current}),signal:AbortSignal.timeout(55000)});const result=await response.json();if(!response.ok)throw Error(result.error);if(version===generation.current){setData(previous=>previous?{...previous,jobs:[result.job,...previous.jobs.filter(j=>j.id!==result.job.id)]}:previous);requestKey.current=null;}}catch(e){if(version===generation.current)setError(e instanceof Error?e.message:'Check the run before retrying.');}finally{setBusy(false);}}
 useEffect(()=>{if(workspace)rememberBusiness(workspace);},[workspace]);

 const byStage=(stage:typeof workStages[number])=>data?.work.filter(j=>workStage(j)===stage)??[];
 const blockedCount=byStage('Blocked').length;
 const completedToday=byStage('Complete').filter(j=>j.finished_at&&new Date(j.finished_at).toDateString()===new Date().toDateString()).length;
 const needsAttention=[...byStage('Blocked'),...byStage('Review')];

 return <main className="suite-home team-home">
  <section className="suite-intro">
   <div><h1>Your business team.</h1><p>Build. Grow. Automate. One accountable owner for every result.</p></div>
   <label className="suite-business">Working in<select aria-label="Business workspace" disabled={busy||loading} value={workspace} onChange={e=>{setWorkspace(e.target.value);}}><option value="">Choose a business</option>{spaces.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
  </section>

  <div className="team-roster">{businessTeam.map(m=><section key={m.id} className={'team-person '+m.id}><img className="team-mascot" src={"/team/"+m.id+"-v1.png"} alt={m.name+" mascot"}/><h2>{m.name}</h2><strong>{m.role}</strong><p>{m.description}</p><small>{memberStatus(m.id,data?.runtime.hermes==='configured')}</small></section>)}</div>

  <PillTabs
   ariaLabel="Business team sections"
   value={tab}
   onChange={(id)=>setTab(id as Tab)}
   options={TABS.map(t=>t.id==='board'&&blockedCount>0?{...t,count:blockedCount}:t)}
  />
  <div className="team-tabs">

  {tab==='today'&&<>
   <div className="team-attention" role="group" aria-label="Work at a glance">
    <div className="is-working"><span>Working</span><strong>{byStage('Working').length}</strong></div>
    <div className="is-review"><span>Waiting on review</span><strong>{byStage('Review').length}</strong></div>
    <div className="is-blocked"><span>Blocked</span><strong>{blockedCount}</strong></div>
    <div className="is-complete"><span>Completed today</span><strong>{completedToday}</strong></div>
   </div>
   <section className="team-needs-attention"><h2>Needs attention</h2>
    {needsAttention.length?<ul>{needsAttention.map(job=><li key={job.id}><span>{job.kind.replaceAll('.',' \u00b7 ')} — {workStage(job)}{blockerText(job)?': '+blockerText(job):''}</span><Link href={'/revenue?view=automation&w='+encodeURIComponent(workspace)+'&job='+job.id}>Open →</Link></li>)}</ul>
    :<p className="team-empty">Nothing is blocked right now.</p>}
   </section>
   <BusinessDailyReport key={workspace+':report'} workspace={workspace}/>
  </>}

  {tab==='board'&&<>
   <BusinessWorkQueues key={workspace} workspace={workspace}/>
   <section className="team-work"><header><div><h2>Work in motion</h2><p>The latest 100 business jobs, from scheduling to a recorded outcome.</p></div><small role="status">{data?'Updates every 10 seconds \u00b7 Checked '+new Date(data.checked_at).toLocaleTimeString():'Connecting\u2026'}</small></header>
    {data?.work_error&&<p role="alert">{data.work_error}</p>}{data?.attempts_error&&<p role="alert">{data.attempts_error}</p>}
    {!!data?.work.length&&<div className="team-board">{workStages.map(stage=>{
     const jobs=byStage(stage),open=laneOpen[stage];
     return <section className={'team-lane lane-'+stage.toLowerCase()} key={stage}>
      <button type="button" className="team-lane-toggle" aria-expanded={open} onClick={()=>setLaneOpen(prev=>({...prev,[stage]:!prev[stage]}))}>
       <span>{stage}</span><span>{jobs.length}</span>
      </button>
      <div className="team-lane-body" data-expanded={open}><div>{jobs.map(job=><article key={job.id}><strong>{job.kind.replaceAll('.',' \u00b7 ')}</strong><p>{stage==='Complete'?'Source job succeeded. Check its receipt for the specific result.':stage==='Working'?'Worker is processing this job.':'Attempt '+job.attempts+' of '+job.max_attempts}</p>{blockerText(job)&&<p role="note">{blockerText(job)}</p>}<time>{new Date(job.finished_at||job.run_at||job.updated_at).toLocaleString()}</time><small>Handled automatically{job.runs?.[0]?.worker?' \u00b7 '+job.runs[0].worker:''}</small><details><summary>Process and receipts</summary><ol><li>Scheduled \u00b7 {new Date(job.run_at).toLocaleString()}</li>{job.runs?.slice().reverse().map(receipt=><li key={receipt.attempt}>Attempt {receipt.attempt} · {receipt.worker}<br/><time>{new Date(receipt.started_at).toLocaleString()}</time>{receipt.finished_at&&<time>{new Date(receipt.finished_at).toLocaleString()} · {receipt.outcome||'Outcome not recorded'}</time>}</li>)}{!job.runs?.length&&<li>No worker attempt receipt recorded.</li>}{job.finished_at&&<li>Source status: {job.status} · {new Date(job.finished_at).toLocaleString()}</li>}</ol><code>Technical details: revenue_jobs:{job.id}</code></details><Link href={'/revenue?view=automation&w='+encodeURIComponent(workspace)+'&job='+job.id}>Inspect job and attempts →</Link></article>)}{!jobs.length&&<p className="team-empty">No {stage.toLowerCase()} jobs</p>}</div></div>
     </section>;
    })}</div>}
    {data?.work.length===0&&!data.work_error&&<p>No active tasks yet. Turn on automatic planning or start a task in Chat.</p>}
   </section>
  </>}

  {tab==='responsibilities'&&<TeamResponsibilities workspace={workspace} assigned={data?.responsibilities??[]} canAssign={!!data?.can_run} busy={busy} error={data?.responsibilities_error??null} onAssign={()=>void assign()}/>}

  {tab==='settings'&&<>
   <section className="team-daily"><h2>Automatic planning</h2><p>{data?.schedule.enabled?'Daily review enabled \u00b7 Once per UTC day':'Daily review paused'}</p><button disabled={busy||!data?.can_run||!!data.schedule_error||(!data.schedule.enabled&&(data.runtime.hermes!=='configured'||!data.responsibilities.length))} onClick={()=>void schedule()}>{data?.schedule.enabled?'Pause daily reviews':'Enable daily reviews'}</button>{data?.schedule_error&&<p>{data.schedule_error}</p>}<p>{data?.runtime.hermes!=='configured'?'Next step: connect and verify Onixelia\u2019s execution runtime.':!data?.responsibilities.length?'Next step: assign this business\u2019s daily responsibilities.':'Daily planning can be enabled by the business owner.'}</p><p>Daily execution needs a connected worker, a schedule and business-specific permissions. Industry improvements remain proposals until reviewed.</p></section>
   <details className="team-pilot"><summary>Advanced: manual planning run</summary><div><h2>Daily planning pilot</h2><p>Read business figures and propose up to eight assignments. This pilot does not send email, publish content or change your calendar.</p><small>Owner only · Up to three planning runs per day including daily reviews</small></div><button disabled={busy||!data?.can_run||data.runtime.hermes!=='configured'} onClick={()=>void run()}>{busy?'Planning\u2026':'Run planning pilot'}</button></details>
   {!!data?.jobs.length&&<section className="team-jobs"><h2>Planning history</h2>{data.jobs.map(job=><article key={job.id}><header><strong>Daily business plan</strong><span>{job.status}</span><time>{new Date(job.created_at).toLocaleString()}</time></header>{job.failure&&<p>{job.failure}</p>}{job.plan?.map((task,i)=><div className="team-assignment" key={i}><strong>{task.title}</strong><span>{memberName(task.owner)}</span><p>{task.reason}</p><small>Source: {task.source} \u00b7 Proposed assignment</small></div>)}<details><summary>Execution receipts</summary>{job.receipts.map((receipt,i)=><p key={i}><strong>{memberName(receipt.member)}</strong> \u00b7 {receipt.action} · {receipt.status}<br/><small>{new Date(receipt.at).toLocaleString()}{receipt.engine?' \u00b7 '+receipt.engine:''}{receipt.model?' \u00b7 '+receipt.model:''}</small>{receipt.engine&&<><br/><small>{receipt.cost_usd!=null?'Provider cost: $'+receipt.cost_usd.toFixed(6):'Cost not returned; check provider usage.'}</small></>}{receipt.detail&&<><br/>{receipt.detail}</>}</p>)}<code>Technical details: workspace_team_jobs:{job.id}</code></details></article>)}</section>}
   {!data?.jobs.length&&<p className="team-empty">No planning runs yet. Results will appear here after the first daily review.</p>}
  </>}

  </div>

  {error&&<p role="alert">{error}</p>}{!data&&!error&&workspace&&<p role="status">Checking team and job receipts…</p>}
  <footer><Link href={'/?view=chat&mode=business&crm_workspace='+encodeURIComponent(workspace)}>Open Onyx Chat</Link><span>Execution follows your business permissions.</span></footer>
 </main>;
}
