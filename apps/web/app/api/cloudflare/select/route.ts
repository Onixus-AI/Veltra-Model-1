import {crmError} from '@/lib/crm/server';
import {activeGrant,connectionContext,saveConnection} from '@/lib/cloudflare-connection';
import {listZones} from '@/lib/cloudflare';

export const runtime='nodejs';

export async function POST(request:Request){
 try{
  const {db,organizationId,userId}=await connectionContext(request);
  const {grant}=await activeGrant(db,organizationId,userId);
  const wanted=String(((await request.json().catch(()=>({}))) as Record<string,unknown>).id??'');
  // The zone must be one this grant can actually see, so an id cannot be guessed at.
  const zone=(await listZones(grant))?.find(z=>z.id===wanted);
  if(!zone)throw Error('404:That domain is not in the connected Cloudflare account.');
  await saveConnection(db,organizationId,userId,{selection:{id:zone.id,name:zone.name}});
  return Response.json({selection:{id:zone.id,name:zone.name}});
 }catch(error){return crmError(error);}
}
