import {randomBytes} from 'node:crypto';
import {crmError} from '@/lib/crm/server';
import {connectionContext} from '@/lib/freelancer-connection';
import {connectionSecret,sign} from '@/lib/connection-seal';
import {FREELANCER_AUTHORIZE,freelancerAdvancedScopes,freelancerClient,freelancerConfigured,freelancerScope,STATE_COOKIE} from '@/lib/freelancer';

export const runtime='nodejs';

export async function POST(request:Request){
 try{
  const {organizationId,userId}=await connectionContext(request);
  if(!freelancerConfigured())throw Error('503:Onixus still needs to finish setting up Freelancer.');
  const state=randomBytes(24).toString('base64url');
  // The redirect comes back without a session, so the signed cookie carries who started it.
  const ticket=sign(connectionSecret(),{user:userId,org:organizationId,state,exp:Date.now()+600_000});
  const url=new URL(FREELANCER_AUTHORIZE);
  const params:Record<string,string>={
   client_id:freelancerClient().id,
   redirect_uri:new URL('/api/freelancer/callback',request.url).toString(),
   response_type:'code',
   scope:freelancerScope(),
   state,
  };
  const advanced=freelancerAdvancedScopes();
  if(advanced)params.advanced_scopes=advanced;
  url.search=new URLSearchParams(params).toString();
  return Response.json({url:url.toString()},{headers:{'Set-Cookie':
   `${STATE_COOKIE}=${ticket}; HttpOnly; Secure; SameSite=Lax; Path=/api/freelancer; Max-Age=600`}});
 }catch(error){return crmError(error);}
}
