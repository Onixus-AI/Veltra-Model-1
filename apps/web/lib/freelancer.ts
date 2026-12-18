import {type Grant} from './connection-seal';

export const STATE_COOKIE='fl_oauth';

// Confirmed first-party: Freelancer.com's own OAuth demo app
// (github.com/freelancer/freelancer-oauth-demo-app, owned by the freelancer org), client.py + config.py.
// Production host follows the same pattern as the sandbox host that repo targets
// (accounts.freelancer-sandbox.com) and matches the app-registration URL a separate client library
// names (accounts.freelancer.com/settings/create_app).
export const FREELANCER_OAUTH_BASE='https://accounts.freelancer.com/oauth';
export const FREELANCER_AUTHORIZE=`${FREELANCER_OAUTH_BASE}/authorise`; // British spelling, confirmed in the official source
export const FREELANCER_TOKEN=`${FREELANCER_OAUTH_BASE}/token`;
export const FREELANCER_API='https://www.freelancer.com/api';

// The official demo app requests scope="basic" by default, with an optional space-separated
// "advanced_scopes" string of numeric permission codes for anything beyond that. Only "basic" is
// set here until a real project/bid scope is confirmed against a live token.
export const FREELANCER_SCOPE='basic';
export const freelancerScope=()=>(process.env.WORKSPACE_FREELANCER_SCOPE??'').trim()||FREELANCER_SCOPE;
export const freelancerAdvancedScopes=()=>(process.env.WORKSPACE_FREELANCER_ADVANCED_SCOPES??'').trim();
export const freelancerClient=()=>({id:process.env.WORKSPACE_FREELANCER_CLIENT_ID??'',secret:process.env.WORKSPACE_FREELANCER_CLIENT_SECRET??''});
export const freelancerConfigured=()=>{const c=freelancerClient();return Boolean(c.id&&c.secret);};

/**
 * Freelancer's API sends the access token in a custom header, not Authorization: Bearer —
 * confirmed directly in the official demo app's get_freelancer_user_info() (Freelancer-OAuth-V1).
 * This is a thin, generic fetch wrapper only; no project-search or bid query shape is hard-coded
 * here, since that has not been confirmed against a live token. Same discipline as lib/upwork.ts.
 */
export async function freelancerApi<T=unknown>(grant:Grant,path:string,init?:RequestInit):Promise<T>{
 const response=await fetch(`${FREELANCER_API}${path}`,{
  ...init,
  headers:{'Freelancer-OAuth-V1':grant.access_token,Accept:'application/json',...(init?.headers as Record<string,string>|undefined)},
  cache:'no-store',
 });
 if(response.status===401||response.status===403)throw Error('409:Reconnect Freelancer and allow access again.');
 const payload=await response.json().catch(()=>({})) as {status?:string;result?:T;error?:string};
 if(payload.status==='error'||!response.ok)throw Error(`502:Freelancer rejected that request.${payload.error?` ${payload.error}`:''}`);
 if(payload.result===undefined)throw Error('502:Freelancer did not return a result.');
 return payload.result;
}

/** The signed-in Freelancer user's own identity — confirmed endpoint from the official demo app. */
export const freelancerSelf=(grant:Grant)=>
 freelancerApi<{id:number;username:string;display_name?:string}>(grant,'/users/0.1/self');

/**
 * Exchange an authorization code, or refresh an expiring grant.
 * Token exchange uses client_secret_post (RFC 6749 default), matching every other connector in
 * this app (Cloudflare, Upwork). NOTE: the official demo app's own /refresh route sends the
 * refresh request as a GET with only client_id (no client_secret) in the query string, relying on
 * flask_oauthlib's remote_app to attach the secret itself — the exact wire shape for a from-scratch
 * client has not been confirmed. This needs a live-token test once real credentials exist, the same
 * open item Upwork's GraphQL schema has.
 */
export async function freelancerToken(form:Record<string,string>):Promise<Grant>{
 const {id,secret}=freelancerClient();
 const response=await fetch(FREELANCER_TOKEN,{
  method:'POST',
  headers:{'Content-Type':'application/x-www-form-urlencoded',Accept:'application/json'},
  body:new URLSearchParams({...form,client_id:id,client_secret:secret}),
  cache:'no-store',
 });
 const body=await response.json().catch(()=>({})) as Record<string,unknown>;
 if(!response.ok||typeof body.access_token!=='string')throw Error('502:Freelancer would not complete the connection. Try again.');
 return {
  access_token:body.access_token,
  refresh_token:typeof body.refresh_token==='string'?body.refresh_token:undefined,
  expires_at:typeof body.expires_in==='number'?Date.now()+(body.expires_in-60)*1000:undefined,
 };
}

/** Refresh a little before the assumed expiry; returns the same grant when it is still good or has no expiry. */
export async function freshGrant(grant:Grant):Promise<{grant:Grant;refreshed:boolean}>{
 if(!grant.expires_at||grant.expires_at>Date.now()||!grant.refresh_token)return {grant,refreshed:false};
 const next=await freelancerToken({grant_type:'refresh_token',refresh_token:grant.refresh_token,scope:freelancerScope()});
 return {grant:{...next,refresh_token:next.refresh_token??grant.refresh_token},refreshed:true};
}
