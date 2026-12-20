'use client';
import {useCallback,useRef,useState} from 'react';
import {gatewayAuthorizationHeaders} from '@/lib/client-session';
type Run={id:string;status:string;error?:string;state?:{artifacts?:{files:{path:string;content:string}[]}}};
async function call(path:string,method:'GET'|'POST',body?:unknown):Promise<Run>{
 const response=await fetch('/api/agent-runs'+path,{method,headers:{...await gatewayAuthorizationHeaders(),'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body),cache:'no-store',signal:AbortSignal.timeout(15000)});
 const value=await response.json();if(!response.ok)throw Error(value.detail??'Onyx could not complete this request.');return value;
}
/**
 * Runs one scoped agent task to completion (submit, poll, resolve) without the
 * full credit-breakdown UI website-onyx.tsx shows for whole-site generation -
 * for short, bounded jobs like a single section's regeneration. Shares the
 * same /api/agent-runs gateway and budget-reservation contract.
 */
export function useAgentTask<T>(parse:(files:unknown)=>T|null){
 const [busy,setBusy]=useState(false),[error,setError]=useState('');
 const live=useRef(true);
 const run=useCallback(async(task:string,budget=4000):Promise<T|null>=>{
  setBusy(true);setError('');
  try{
   const headers=await gatewayAuthorizationHeaders();
   const account=await fetch('/api/account',{headers,cache:'no-store',signal:AbortSignal.timeout(15000)}).then(r=>r.json());
   if(!Number.isSafeInteger(account.credits_remaining))throw Error('Your wallet balance could not be verified. Try again.');
   if(account.credits_remaining<budget)throw Error(`This needs a reservation of up to ${budget.toLocaleString()} credits; ${account.credits_remaining.toLocaleString()} are available.`);
   let current=await call('','POST',{id:crypto.randomUUID(),task,context:'',budget,mode:'design',create_image:false});
   while(live.current&&['queued','running'].includes(current.status)){
    await new Promise(resolve=>setTimeout(resolve,1500));
    current=await call('/'+current.id,'GET');
   }
   if(current.status!=='completed')throw Error(current.error||`Task ${current.status}.`);
   const result=parse(current.state?.artifacts?.files);
   if(result===null)throw Error('Onyx returned no usable result. Nothing was changed.');
   return result;
  }catch(e){if(live.current)setError(e instanceof Error?e.message:'Task failed.');return null;}
  finally{if(live.current)setBusy(false);}
 },[parse]);
 return {run,busy,error,clearError:()=>setError('')};
}
