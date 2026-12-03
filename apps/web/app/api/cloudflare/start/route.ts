import {createHash,randomBytes} from 'node:crypto';
import {crmError} from '@/lib/crm/server';
import {connectionContext} from '@/lib/cloudflare-connection';
import {connectionSecret,sign} from '@/lib/connection-seal';
import {CLOUDFLARE_AUTHORIZE,cloudflareClient,cloudflareConfigured,cloudflareScopes,STATE_COOKIE} from '@/lib/cloudflare';

export const runtime='nodejs';

export async function POST(request:Request){
 try{
  const {organizationId,userId}=await connectionContext(request);
  if(!cloudflareConfigured())throw Error('503:Onixus still needs to finish setting up Cloudflare.');
  const verifier=randomBytes(48).toString('base64url');
  const challenge=createHash('sha256').update(verifier).digest('base64url');
  const state=randomBytes(24).toString('base64url');
  // The redirect comes back without a session, so the signed cookie carries who started it.
  const ticket=sign(connectionSecret(),{user:userId,org:organizationId,state,verifier,exp:Date.now()+600_000});
  const url=new URL(CLOUDFLARE_AUTHORIZE);
  url.search=new URLSearchParams({
   client_id:cloudflareClient().id,
   redirect_uri:new URL('/api/cloudflare/callback',request.url).toString(),
   response_type:'code',
   // offline_access is what makes the grant refreshable; WORKSPACE_CLOUDFLARE_SCOPES replaces
   // the whole string, so a scope Cloudflare rejects is a config fix rather than a code change.
   scope:cloudflareScopes(),
   state,code_challenge:challenge,code_challenge_method:'S256',
  }).toString();
  return Response.json({url:url.toString()},{headers:{'Set-Cookie':
   `${STATE_COOKIE}=${ticket}; HttpOnly; Secure; SameSite=Lax; Path=/api/cloudflare; Max-Age=600`}});
 }catch(error){return crmError(error);}
}
