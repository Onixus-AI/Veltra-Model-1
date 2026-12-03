import {crmError} from '@/lib/crm/server';
import {connectionContext,loadConnection,PROVIDER} from '@/lib/cloudflare-connection';
import {cloudflareConfigured} from '@/lib/cloudflare';

export const runtime='nodejs';

export async function GET(request:Request){
 try{
  const {db,userId}=await connectionContext(request);
  const row=await loadConnection(db,userId);
  // The sealed grant itself is never returned, only whether one is held.
  return Response.json({provider:PROVIDER,configured:cloudflareConfigured(),
   connected:Boolean(row?.sealed),account:row?.account??{},selection:row?.selection??{}});
 }catch(error){return crmError(error);}
}

export async function DELETE(request:Request){
 try{
  const {db,organizationId,userId}=await connectionContext(request);
  const {error}=await db.from('workspace_connections').delete().eq('user_id',userId).eq('provider',PROVIDER);
  if(error)throw Error('503:Could not disconnect Cloudflare.');
  void organizationId;
  return Response.json({disconnected:true});
 }catch(error){return crmError(error);}
}
