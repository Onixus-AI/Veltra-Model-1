import {crmUser,crmError} from '@/lib/crm/server';
import {readSiteDocument} from '@/lib/website-site';
import {readSlug,slugify,SITES_WILDCARD_SUFFIX} from '@/lib/published-sites';
async function membership(client:Awaited<ReturnType<typeof crmUser>>['client'],workspaceId:string,userId:string){
 const {data}=await client.from('crm_memberships').select('role').eq('workspace_id',workspaceId).eq('user_id',userId).maybeSingle();
 if(!data)throw Error('403:Not a member of this business.');
 return data.role as string;
}
export async function GET(request:Request){
 try{
  const {client,user}=await crmUser(request);
  const workspaceId=new URL(request.url).searchParams.get('workspace');
  if(!workspaceId)throw Error('400:Choose a business.');
  await membership(client,workspaceId,user.id);
  const {data,error}=await client.from('published_sites').select('id,slug,custom_domain,name,updated_at').eq('workspace_id',workspaceId).order('updated_at',{ascending:false});
  if(error)throw error;
  return Response.json({sites:data,domain:SITES_WILDCARD_SUFFIX},{headers:{'Cache-Control':'no-store'}});
 }catch(e){return crmError(e);}
}
export async function POST(request:Request){
 try{
  const {client,user}=await crmUser(request);
  const body=await request.json();
  const workspaceId=body.workspace_id;
  if(typeof workspaceId!=='string')throw Error('400:Choose a business.');
  const role=await membership(client,workspaceId,user.id);
  if(!['owner','member'].includes(role))throw Error('403:Not authorized to publish for this business.');
  const site=readSiteDocument(body.site);
  const name=(site.name||'My website').slice(0,120);
  let slug=body.slug?readSlug(body.slug):slugify(site.name);
  for(let attempt=0;attempt<5;attempt++){
   const {data,error}=await client.from('published_sites').insert({workspace_id:workspaceId,slug,name,site,published_by:user.id}).select('id,slug').single();
   if(!error)return Response.json({id:data.id,slug:data.slug,domain:SITES_WILDCARD_SUFFIX,url:`https://${data.slug}${SITES_WILDCARD_SUFFIX}`});
   if(error.code==='23505'&&!body.slug){slug=slugify(site.name);continue;}
   if(error.code==='23505')throw Error('409:That web address is already taken. Choose another.');
   throw error;
  }
  throw Error('409:Could not find a free web address. Choose one yourself.');
 }catch(e){return crmError(e);}
}
