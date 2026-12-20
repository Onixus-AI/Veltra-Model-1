import {crmUser,crmError} from '@/lib/crm/server';
import {readSiteDocument} from '@/lib/website-site';
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
/** Authorization here is entirely the published_sites RLS policies (tenant_update/tenant_delete):
 * a row outside the caller's membership simply matches nothing, which reads the same as "not found". */
export async function PATCH(request:Request,{params}:{params:Promise<{id:string}>}){
 try{
  const {id}=await params;
  if(!UUID.test(id))throw Error('404:Site not found.');
  const {client}=await crmUser(request);
  const body=await request.json();
  const site=readSiteDocument(body.site);
  const name=(site.name||'My website').slice(0,120);
  const {data,error}=await client.from('published_sites').update({name,site,updated_at:new Date().toISOString()}).eq('id',id).select('id').maybeSingle();
  if(error)throw error;
  if(!data)throw Error('404:Site not found.');
  return Response.json({ok:true});
 }catch(e){return crmError(e);}
}
export async function DELETE(request:Request,{params}:{params:Promise<{id:string}>}){
 try{
  const {id}=await params;
  if(!UUID.test(id))throw Error('404:Site not found.');
  const {client}=await crmUser(request);
  const {data,error}=await client.from('published_sites').delete().eq('id',id).select('id').maybeSingle();
  if(error)throw error;
  if(!data)throw Error('404:Site not found.');
  return Response.json({ok:true});
 }catch(e){return crmError(e);}
}
