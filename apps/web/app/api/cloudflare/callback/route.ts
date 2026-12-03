import {connectionSecret,verify} from '@/lib/connection-seal';
import {cloudflareToken,listZones,STATE_COOKIE} from '@/lib/cloudflare';
import {saveConnection,serviceDb,storeGrant} from '@/lib/cloudflare-connection';

export const runtime='nodejs';

const back=(request:Request,result:string)=>Response.redirect(new URL(`/workspace/studio?cloudflare=${result}`,request.url),303);
const clear=`${STATE_COOKIE}=; HttpOnly; Secure; SameSite=Lax; Path=/api/cloudflare; Max-Age=0`;

export async function GET(request:Request){
 const url=new URL(request.url);
 const ticket=/(?:^|; )cf_oauth=([^;]+)/.exec(request.headers.get('cookie')??'')?.[1];
 const held=ticket?verify<{user:string;org:string;state:string;verifier:string;exp:number}>(connectionSecret(),ticket):null;
 // A code only counts when it answers the request this browser started.
 if(!held||!url.searchParams.get('state')||url.searchParams.get('state')!==held.state)
  return back(request,'expired');
 const code=url.searchParams.get('code');
 if(!code)return back(request,url.searchParams.get('error')==='access_denied'?'declined':'failed');
 try{
  const grant=await cloudflareToken({
   grant_type:'authorization_code',code,
   redirect_uri:new URL('/api/cloudflare/callback',request.url).toString(),
   code_verifier:held.verifier,
  });
  // Prove the grant works and name the account from the zones it can actually see.
  const zones=await listZones(grant).catch(()=>[]);
  const account=zones?.[0]?.account;
  const db=serviceDb();
  await saveConnection(db,held.org,held.user,{
   sealed:storeGrant(held.user,grant),
   account:{id:account?.id??'cloudflare',name:account?.name??'Cloudflare account'},
   selection:{},
  });
  const done=back(request,'connected');
  return new Response(null,{status:303,headers:{Location:done.headers.get('Location')!,'Set-Cookie':clear}});
 }catch{
  return new Response(null,{status:303,headers:{Location:new URL('/workspace/studio?cloudflare=failed',request.url).toString(),'Set-Cookie':clear}});
 }
}
