import {crmError} from '@/lib/crm/server';
import {activeGrant,connectionContext} from '@/lib/cloudflare-connection';
import {listZones} from '@/lib/cloudflare';

export const runtime='nodejs';

export async function GET(request:Request){
 try{
  const {db,organizationId,userId}=await connectionContext(request);
  const {grant}=await activeGrant(db,organizationId,userId);
  const zones=await listZones(grant);
  return Response.json({zones:(zones??[]).map(z=>({id:z.id,name:z.name}))});
 }catch(error){return crmError(error);}
}
