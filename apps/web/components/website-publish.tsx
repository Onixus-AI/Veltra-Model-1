'use client';
import {useEffect,useState} from 'react';
import {gatewayAuthorizationHeaders} from '@/lib/client-session';
import type {SiteDocument} from '@/lib/website-site';
type Site={id:string;slug:string;custom_domain:string|null;name:string;updated_at:string};
async function call<T>(path:string,method:string,body?:unknown):Promise<T>{
 const response=await fetch(path,{method,headers:{...await gatewayAuthorizationHeaders(),'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body),cache:'no-store',signal:AbortSignal.timeout(20000)});
 const value=await response.json().catch(()=>({}));
 if(!response.ok)throw Error(value.error??'Request failed.');
 return value as T;
}
export default function WebsitePublish({site,workspaceId,disabled}:{site:SiteDocument;workspaceId:string;disabled:boolean}){
 const [sites,setSites]=useState<Site[]|null>(null),[domain,setDomain]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('');
 async function refresh(){const value=await call<{sites:Site[];domain:string}>(`/api/sites?workspace=${encodeURIComponent(workspaceId)}`,'GET');setSites(value.sites);setDomain(value.domain);}
 useEffect(()=>{setSites(null);setError('');setNotice('');if(!workspaceId)return;void refresh().catch(e=>setError(e instanceof Error?e.message:'Could not load published sites.'));
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[workspaceId]);
 async function publish(existing?:Site){
  if(!workspaceId){setError('Choose a business first.');return;}
  setBusy(true);setError('');setNotice('');
  try{
   if(existing){await call(`/api/sites/${existing.id}`,'PATCH',{site});setNotice(`Updated. Live at https://${existing.slug}${domain}`);}
   else{const result=await call<{url:string}>('/api/sites','POST',{workspace_id:workspaceId,site});setNotice(`Published at ${result.url}`);}
   await refresh();
  }catch(e){setError(e instanceof Error?e.message:'Publish failed.');}
  finally{setBusy(false);}
 }
 async function unpublish(existing:Site){
  setBusy(true);setError('');setNotice('');
  try{await call(`/api/sites/${existing.id}`,'DELETE');setSites(current=>current?.filter(s=>s.id!==existing.id)??null);setNotice('Site unpublished.');}
  catch(e){setError(e instanceof Error?e.message:'Could not unpublish.');}
  finally{setBusy(false);}
 }
 return <details className="website-projects"><summary>Publish to Onixus hosting</summary>
  <p>Publishes this site to a free, instant Onixus web address — no GitHub or hosting setup required. The contact form really creates a CRM lead once published. A custom domain can be connected per site afterward.</p>
  {!workspaceId&&<p role="status">Choose a business above to publish.</p>}
  {error&&<p role="alert">{error}</p>}{notice&&<p role="status">{notice}</p>}
  {sites&&sites.length>0&&<ul>{sites.map(s=><li key={s.id}>{s.name} — <a href={`https://${s.custom_domain??s.slug+domain}`} target="_blank" rel="noreferrer">{s.custom_domain??s.slug+domain}</a> <button disabled={busy||disabled} onClick={()=>void publish(s)}>Push latest changes</button> <button disabled={busy||disabled} onClick={()=>void unpublish(s)}>Unpublish</button></li>)}</ul>}
  <button disabled={busy||disabled||!workspaceId} onClick={()=>void publish()}>Publish as a new site</button>
 </details>;
}
