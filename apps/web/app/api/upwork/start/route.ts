import {randomBytes} from 'node:crypto';
import {crmError} from '@/lib/crm/server';
import {connectionContext} from '@/lib/upwork-connection';
import {connectionSecret,sign} from '@/lib/connection-seal';
import {UPWORK_AUTHORIZE,upworkClient,upworkConfigured,upworkScopes,STATE_COOKIE} from '@/lib/upwork';

export const runtime='nodejs';

export async function POST(request:Request){
 try{
  const {organizationId,userId}=await connectionContext(request);
  if(!upworkConfigured())throw Error('503:Onixus still needs to finish setting up Upwork.');
  const state=randomBytes(24).toString('base64url');
  // The redirect comes back without a session, so the signed cookie carries who started it.
  const ticket=sign(connectionSecret(),{user:userId,org:organizationId,state,exp:Date.now()+600_000});
  const url=new URL(UPWORK_AUTHORIZE);
  url.search=new URLSearchParams({
   client_id:upworkClient().id,
   redirect_uri:new URL('/api/upwork/callback',request.url).toString(),
   response_type:'code',
   scope:upworkScopes(),
   state,
  }).toString();
  return Response.json({url:url.toString()},{headers:{'Set-Cookie':
   `${STATE_COOKIE}=${ticket}; HttpOnly; Secure; SameSite=Lax; Path=/api/upwork; Max-Age=600`}});
 }catch(error){return crmError(error);}
}
