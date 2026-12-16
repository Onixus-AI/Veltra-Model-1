'use client';
import {useEffect,useRef,useState} from 'react';
import Link from 'next/link';
import SignalWorkspaceActions from './signal-workspace-actions';
import {gatewayAuthorizationHeaders} from '@/lib/client-session';
import {signalTools,signalTool,signalEmbedPath,type SignalTool} from '@/lib/signal-tools';
const SIGNAL='https://www.onixus.xyz';
export default function SignalCanvas({workspace:initial='',onClose,onOpen}:{workspace?:string;onClose?:()=>void;onOpen?:(tool:'mail'|'calendar')=>void}){
 const frame=useRef<HTMLIFrameElement>(null),[spaces,setSpaces]=useState<{id:string;name:string}[]>([]),[workspace,setWorkspace]=useState(initial),[error,setError]=useState(''),[attempt,setAttempt]=useState(0),[opening,setOpening]=useState(true);
 const [openTool,setOpenTool]=useState<SignalTool>(()=>signalTool(typeof window!=='undefined'?new URLSearchParams(window.location.search).get('signal_open'):''));
 useEffect(()=>{const selected=initial||new URLSearchParams(window.location.search).get('crm_workspace')||'';if(selected)setWorkspace(selected);},[initial]);
 useEffect(()=>{let live=true;void(async()=>{try{const r=await fetch('/api/crm/workspaces',{headers:await gatewayAuthorizationHeaders(),cache:'no-store'});const d=await r.json();if(!r.ok)throw Error('Businesses could not load.');if(live){setSpaces(d.workspaces??[]);setWorkspace(current=>d.workspaces?.some((s:{id:string})=>s.id===current)?current:d.workspaces?.length===1?d.workspaces[0].id:'');}}catch{if(live){setError('Businesses could not load. Check your Workspace sign-in.');setOpening(false);}}})();return()=>{live=false;};},[]);
 useEffect(()=>{if(!workspace)return;let active=true,requested=false;const controller=new AbortController();setError('');setOpening(true);
  const receive=async(event:MessageEvent)=>{
   if(event.origin!==SIGNAL||event.source!==frame.current?.contentWindow||event.data?.type!=='onixus.signal.ready'||typeof event.data.nonce!=='string'||event.data.nonce.length>64||requested)return;
   requested=true;
   try{const r=await fetch('/api/workspace/signal/launch',{method:'POST',headers:{...await gatewayAuthorizationHeaders(),'Content-Type':'application/json'},body:JSON.stringify({workspace}),cache:'no-store',signal:controller.signal});const d=await r.json();if(!r.ok)throw Error(d.error||'Signal could not open.');if(active){frame.current?.contentWindow?.postMessage({type:'onixus.signal.session',nonce:event.data.nonce,token_hash:d.token_hash,client_id:d.client_id},SIGNAL);setOpening(false);}}
   catch(e){if(active){setError(e instanceof Error?e.message:'Signal could not open.');setOpening(false);}}
  };
  window.addEventListener('message',receive);const timer=setTimeout(()=>{if(active&&!requested){setError('Signal did not respond. Reload Signal to try again.');setOpening(false);}},25000);
  return()=>{active=false;controller.abort();clearTimeout(timer);window.removeEventListener('message',receive);};
 },[workspace,attempt,openTool]);
 return <section className="mail-canvas"><SignalWorkspaceActions frame={frame} workspace={workspace} revision={attempt} onOpen={onOpen}/><header><div><img src="/brands/onixus-signal-icon-v2.png" width={24} height={24} alt=""/><strong>{signalTools[openTool]}</strong></div><div><label>Tool <select aria-label="Signal and client services tool" value={openTool} onChange={e=>{setOpenTool(signalTool(e.target.value));setAttempt(n=>n+1);const url=new URL(window.location.href);url.searchParams.set("signal_open",e.target.value);window.history.replaceState(null,"",url);}}>{Object.entries(signalTools).map(([id,label])=><option key={id} value={id}>{label}</option>)}</select></label><label>Business <select value={workspace} onChange={e=>setWorkspace(e.target.value)}><option value="">Choose a business</option>{spaces.map(s=><option value={s.id} key={s.id}>{s.name}</option>)}</select></label><Link href={'/crm?view=Connections'+(workspace?'&workspace='+encodeURIComponent(workspace):'')}>Connection settings</Link><button onClick={()=>setAttempt(n=>n+1)}>Reload Signal</button>{onClose&&<button onClick={onClose}>Back to canvas</button>}</div></header>
 {error?<div className="mail-canvas-state" role="alert"><h2>Open Signal</h2><p>{error}</p><Link href={'/crm?view=Connections'+(workspace?'&workspace='+encodeURIComponent(workspace):'')}>Manage Signal connection</Link></div>:workspace?<><p role="status" hidden={!opening}>Opening Signal…</p><iframe key={workspace+':'+attempt+':'+openTool} ref={frame} title={signalTools[openTool]} src={SIGNAL+signalEmbedPath(openTool,typeof window!=='undefined'?window.location.search:'')} referrerPolicy="no-referrer" sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox allow-downloads allow-modals"/></>:<div className="mail-canvas-state">Choose the business whose Signal account you want to open.</div>}</section>;
}
