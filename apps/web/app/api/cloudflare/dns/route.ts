import {crmError} from '@/lib/crm/server';
import {activeGrant,chosenZone,connectionContext} from '@/lib/cloudflare-connection';
import {checkRecord,cloudflareApi,upsertRecord} from '@/lib/cloudflare';

export const runtime='nodejs';

/** The records already on the chosen domain, so a change can be previewed before it is made. */
export async function GET(request:Request){
 try{
  const {db,organizationId,userId}=await connectionContext(request);
  const {grant,row}=await activeGrant(db,organizationId,userId);
  const zone=chosenZone(row);
  const records=await cloudflareApi<Record<string,unknown>[]>(grant,`/zones/${encodeURIComponent(zone.id)}/dns_records?per_page=100`);
  return Response.json({zone:zone.name,records:(records??[]).map(r=>({
   id:r.id,name:r.name,type:r.type,content:r.content,proxied:r.proxied}))});
 }catch(error){return crmError(error);}
}

export async function POST(request:Request){
 try{
  const {db,organizationId,userId}=await connectionContext(request);
  const {grant,row}=await activeGrant(db,organizationId,userId);
  const zone=chosenZone(row);
  const record=checkRecord(await request.json().catch(()=>({})),zone.name);
  const saved=await upsertRecord(grant,zone.id,record);
  return Response.json(saved);
 }catch(error){return crmError(error);}
}
