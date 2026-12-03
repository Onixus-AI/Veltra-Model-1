import {createClient} from '@supabase/supabase-js';
import {crmUser} from './crm/server';
import {connectionSecret,openGrant,sealGrant,type Grant} from './connection-seal';
import {freshGrant} from './cloudflare';

const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export const PROVIDER='cloudflare';

export function serviceDb(){
 const url=process.env.NEXT_PUBLIC_SUPABASE_URL,key=process.env.SUPABASE_SERVICE_ROLE_KEY;
 if(!url||!key)throw Error('503:Connection storage is not configured.');
 return createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}});
}

/** Every connection is keyed to the verified user and their organization. */
export async function connectionContext(request:Request){
 const {user}=await crmUser(request);
 const organizationId=user.app_metadata?.org_id??user.app_metadata?.organization_id;
 if(typeof organizationId!=='string'||!UUID.test(organizationId))throw Error('403:This account has no verified organization.');
 return {db:serviceDb(),organizationId,userId:user.id};
}

export type ConnectionRow={sealed:string|null;account:Record<string,unknown>;selection:Record<string,string>};

export async function loadConnection(db:ReturnType<typeof serviceDb>,userId:string):Promise<ConnectionRow|null>{
 const {data,error}=await db.from('workspace_connections').select('sealed,account,selection')
  .eq('user_id',userId).eq('provider',PROVIDER).maybeSingle();
 if(error)throw Error('503:Could not read your connections.');
 return (data as ConnectionRow|null)??null;
}

export async function saveConnection(db:ReturnType<typeof serviceDb>,organizationId:string,userId:string,
 patch:{sealed?:string|null;account?:Record<string,unknown>;selection?:Record<string,string>}){
 const {error}=await db.from('workspace_connections')
  .upsert({organization_id:organizationId,user_id:userId,provider:PROVIDER,updated_at:new Date().toISOString(),...patch},
          {onConflict:'user_id,provider'});
 if(error)throw Error('503:Could not save your connection.');
}

/** The grant for this user, refreshed and written back when it has expired. */
export async function activeGrant(db:ReturnType<typeof serviceDb>,organizationId:string,userId:string){
 const row=await loadConnection(db,userId);
 if(!row?.sealed)throw Error('409:Connect Cloudflare first.');
 const secret=connectionSecret();
 const opened=openGrant(secret,userId,PROVIDER,row.sealed);
 const {grant,refreshed}=await freshGrant(opened);
 if(refreshed)await saveConnection(db,organizationId,userId,{sealed:sealGrant(secret,userId,PROVIDER,grant)});
 return {grant,row};
}

export function chosenZone(row:ConnectionRow){
 const id=row.selection?.id,name=row.selection?.name;
 if(!id||!name)throw Error('409:Choose which domain to use first.');
 return {id,name};
}

export const storeGrant=(userId:string,grant:Grant)=>sealGrant(connectionSecret(),userId,PROVIDER,grant);
