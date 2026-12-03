import {type Grant} from './connection-seal';

export const STATE_COOKIE='cf_oauth';
export const CLOUDFLARE_AUTHORIZE='https://dash.cloudflare.com/oauth2/auth';
export const CLOUDFLARE_TOKEN='https://dash.cloudflare.com/oauth2/token';
export const CLOUDFLARE_API='https://api.cloudflare.com/client/v4';

// Cloudflare's scope ids are dot-delimited and come from its live /oauth/scopes catalogue.
// zone.read lists the client's domains; dns.write is needed to read AND write records, because
// a dns.read-only grant cannot list a zone's DNS records. Override if Cloudflare renames them.
export const CLOUDFLARE_SCOPES='zone.read dns.write offline_access';
export const cloudflareScopes=()=>(process.env.WORKSPACE_CLOUDFLARE_SCOPES??'').trim()||CLOUDFLARE_SCOPES;
export const cloudflareClient=()=>({id:process.env.WORKSPACE_CLOUDFLARE_CLIENT_ID??'',secret:process.env.WORKSPACE_CLOUDFLARE_CLIENT_SECRET??''});
export const cloudflareConfigured=()=>{const c=cloudflareClient();return Boolean(c.id&&c.secret);};

/** Only records that point a domain at a host or prove ownership of it. Never NS or MX. */
export const DNS_TYPES=['CNAME','A','AAAA','TXT'] as const;
export type DnsType=typeof DNS_TYPES[number];
export type DnsRecord={name:string;type:DnsType;content:string;proxied?:boolean};

const HOSTNAME=/^[A-Za-z0-9_.-]{1,255}$/;

export function checkRecord(input:unknown,zone:string):DnsRecord{
 const r=(input??{}) as Record<string,unknown>;
 const name=String(r.name??'').trim().toLowerCase(),content=String(r.content??'').trim();
 const type=String(r.type??'') as DnsType;
 if(!HOSTNAME.test(name))throw Error('400:Enter a hostname.');
 if(!DNS_TYPES.includes(type))throw Error(`400:${type||'That'} records cannot be set here. Use CNAME, A, AAAA or TXT.`);
 if(!content||content.length>2048)throw Error('400:Enter what the record should point to.');
 if(!(name===zone||name.endsWith('.'+zone)))throw Error(`400:That hostname is outside ${zone}.`);
 // Cloudflare's proxy terminates TLS at Cloudflare, which breaks certificate issuance for most
 // external hosts, so it stays off unless the caller asks for it. TXT records are never proxied.
 return {name,type,content,proxied:type==='TXT'?false:r.proxied===true};
}

type Envelope={success?:boolean;result?:unknown;errors?:{message?:string}[]};

/** Cloudflare can report failure inside a 200 body, so success is checked, not just the status. */
export async function cloudflareApi<T>(grant:Grant,path:string,init?:{method?:string;body?:unknown}):Promise<T>{
 const response=await fetch(`${CLOUDFLARE_API}${path}`,{
  method:init?.method??'GET',
  headers:{Authorization:`Bearer ${grant.access_token}`,'Content-Type':'application/json'},
  body:init?.body===undefined?undefined:JSON.stringify(init.body),
  cache:'no-store',
 });
 if(response.status===401||response.status===403)throw Error('409:Reconnect Cloudflare and allow access to your domains and DNS.');
 const payload=await response.json().catch(()=>({})) as Envelope;
 if(payload.success===false||!response.ok){
  const detail=payload.errors?.[0]?.message;
  throw Error(`502:Cloudflare rejected that request.${detail?` ${detail}`:''}`);
 }
 return payload.result as T;
}

export type Zone={id:string;name:string;status?:string;account?:{id?:string;name?:string}};

export const listZones=(grant:Grant)=>cloudflareApi<Zone[]>(grant,'/zones?per_page=50&status=active');

export async function upsertRecord(grant:Grant,zoneId:string,record:DnsRecord){
 const path=`/zones/${encodeURIComponent(zoneId)}/dns_records`;
 const body={name:record.name,type:record.type,content:record.content,ttl:1,
  ...(record.type==='TXT'?{}:{proxied:record.proxied===true})};
 const found=await cloudflareApi<{id:string}[]>(grant,`${path}?per_page=5&type=${record.type}&name=${encodeURIComponent(record.name)}`);
 const existing=found?.[0];
 // Replace the record that is already there rather than adding a second one for the same name.
 const saved=existing
  ?await cloudflareApi<Record<string,unknown>>(grant,`${path}/${encodeURIComponent(existing.id)}`,{method:'PUT',body})
  :await cloudflareApi<Record<string,unknown>>(grant,path,{method:'POST',body});
 return {record:saved,replaced:Boolean(existing)};
}

/** Exchange an authorization code, or refresh an expiring grant. client_secret_post. */
export async function cloudflareToken(form:Record<string,string>):Promise<Grant>{
 const {id,secret}=cloudflareClient();
 const response=await fetch(CLOUDFLARE_TOKEN,{
  method:'POST',
  headers:{'Content-Type':'application/x-www-form-urlencoded',Accept:'application/json'},
  body:new URLSearchParams({...form,client_id:id,client_secret:secret}),
  cache:'no-store',
 });
 const body=await response.json().catch(()=>({})) as Record<string,unknown>;
 if(!response.ok||typeof body.access_token!=='string')throw Error('502:Cloudflare would not complete the connection. Try again.');
 return {
  access_token:body.access_token,
  refresh_token:typeof body.refresh_token==='string'?body.refresh_token:undefined,
  expires_at:typeof body.expires_in==='number'?Date.now()+(body.expires_in-60)*1000:undefined,
 };
}

/** Refresh a minute before expiry; returns the same grant when it is still good. */
export async function freshGrant(grant:Grant):Promise<{grant:Grant;refreshed:boolean}>{
 if(!grant.expires_at||grant.expires_at>Date.now()||!grant.refresh_token)return {grant,refreshed:false};
 const next=await cloudflareToken({grant_type:'refresh_token',refresh_token:grant.refresh_token});
 return {grant:{...next,refresh_token:next.refresh_token??grant.refresh_token},refreshed:true};
}
