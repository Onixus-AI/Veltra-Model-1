import {type Grant} from './connection-seal';

export const STATE_COOKIE='uw_oauth';
// Confirmed first-party: Upwork's own OpenAPI description (apis.io/apis/upwork/upwork-authentication-api)
// lists these exact authorizationUrl/tokenUrl values for its oauth2AuthCode security scheme.
export const UPWORK_AUTHORIZE='https://www.upwork.com/ab/account-security/oauth2/authorize';
export const UPWORK_TOKEN='https://www.upwork.com/api/v3/oauth2/token';
export const UPWORK_GRAPHQL='https://api.upwork.com/graphql';

// Upwork ties the actual permissions to the checkboxes chosen on the API key's own application
// (the "Permissions" step in upwork.com/developer), not to a scope string in the authorize request.
// offline_access is requested so the grant can be refreshed; override only if Upwork starts
// requiring named scopes here too.
export const UPWORK_SCOPES='offline_access';
export const upworkScopes=()=>(process.env.WORKSPACE_UPWORK_SCOPES??'').trim()||UPWORK_SCOPES;
export const upworkClient=()=>({id:process.env.WORKSPACE_UPWORK_CLIENT_ID??'',secret:process.env.WORKSPACE_UPWORK_CLIENT_SECRET??''});
export const upworkConfigured=()=>{const c=upworkClient();return Boolean(c.id&&c.secret);};

type GraphQLEnvelope<T>={data?:T;errors?:{message?:string}[]};

/**
 * A thin, generic executor only — it does not assume any particular query shape or field names.
 * Upwork's GraphQL schema (marketplaceJobPostingsSearch, organization, etc.) has not been
 * introspected against a live token yet, so no business query is hard-coded here. Build the
 * actual chat-facing tools once a real access token exists to confirm field names against,
 * the same discipline used for the Shopify connector.
 */
export async function upworkGraphQL<T=unknown>(grant:Grant,query:string,variables?:Record<string,unknown>,tenantId?:string):Promise<T>{
 const headers:Record<string,string>={Authorization:`Bearer ${grant.access_token}`,'Content-Type':'application/json'};
 if(tenantId)headers['X-Upwork-API-TenantId']=tenantId;
 const response=await fetch(UPWORK_GRAPHQL,{method:'POST',headers,body:JSON.stringify({query,variables}),cache:'no-store'});
 if(response.status===401||response.status===403)throw Error('409:Reconnect Upwork and allow access again.');
 const payload=await response.json().catch(()=>({})) as GraphQLEnvelope<T>;
 if(payload.errors?.length){
  const detail=payload.errors[0]?.message;
  throw Error(`502:Upwork rejected that request.${detail?` ${detail}`:''}`);
 }
 if(!response.ok||!payload.data)throw Error('502:Upwork did not return a result.');
 return payload.data;
}

/** The signed-in Upwork user's own identity, by Upwork's own documented companySelector query. */
export const companySelector=(grant:Grant)=>
 upworkGraphQL<{companySelector:{items:{title:string;organizationId:string}[]}}>(grant,'query{companySelector{items{title organizationId}}}');

/** Exchange an authorization code, or refresh an expiring grant. client_secret_post, RFC 6749. */
export async function upworkToken(form:Record<string,string>):Promise<Grant>{
 const {id,secret}=upworkClient();
 const response=await fetch(UPWORK_TOKEN,{
  method:'POST',
  headers:{'Content-Type':'application/x-www-form-urlencoded',Accept:'application/json'},
  body:new URLSearchParams({...form,client_id:id,client_secret:secret}),
  cache:'no-store',
 });
 const body=await response.json().catch(()=>({})) as Record<string,unknown>;
 if(!response.ok||typeof body.access_token!=='string')throw Error('502:Upwork would not complete the connection. Try again.');
 return {
  access_token:body.access_token,
  refresh_token:typeof body.refresh_token==='string'?body.refresh_token:undefined,
  // Upwork's access tokens do not expire on their own (support.upwork.com/.../API-authentication-and-security),
  // but refresh_token rotates on a ~2-week cadence, so refresh proactively rather than waiting on a 401.
  expires_at:typeof body.expires_in==='number'?Date.now()+(body.expires_in-60)*1000:Date.now()+12*24*60*60*1000,
 };
}

/** Refresh a little before the assumed expiry; returns the same grant when it is still good. */
export async function freshGrant(grant:Grant):Promise<{grant:Grant;refreshed:boolean}>{
 if(!grant.expires_at||grant.expires_at>Date.now()||!grant.refresh_token)return {grant,refreshed:false};
 const next=await upworkToken({grant_type:'refresh_token',refresh_token:grant.refresh_token});
 return {grant:{...next,refresh_token:next.refresh_token??grant.refresh_token},refreshed:true};
}
