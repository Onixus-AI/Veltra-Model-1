import {connectionSecret,verify} from '@/lib/connection-seal';
import {companySelector,upworkToken,STATE_COOKIE} from '@/lib/upwork';
import {saveConnection,serviceDb,storeGrant} from '@/lib/upwork-connection';

export const runtime='nodejs';

const back=(request:Request,result:string)=>Response.redirect(new URL(`/workspace/studio?upwork=${result}`,request.url),303);
const clear=`${STATE_COOKIE}=; HttpOnly; Secure; SameSite=Lax; Path=/api/upwork; Max-Age=0`;

export async function GET(request:Request){
 const url=new URL(request.url);
 const ticket=/(?:^|; )uw_oauth=([^;]+)/.exec(request.headers.get('cookie')??'')?.[1];
 const held=ticket?verify<{user:string;org:string;state:string;exp:number}>(connectionSecret(),ticket):null;
 // A code only counts when it answers the request this browser started.
 if(!held||!url.searchParams.get('state')||url.searchParams.get('state')!==held.state)
  return back(request,'expired');
 const code=url.searchParams.get('code');
 if(!code)return back(request,url.searchParams.get('error')==='access_denied'?'declined':'failed');
 try{
  const grant=await upworkToken({
   grant_type:'authorization_code',code,
   redirect_uri:new URL('/api/upwork/callback',request.url).toString(),
  });
  // Prove the grant works and name the account from who it actually belongs to.
  const selector=await companySelector(grant).catch(()=>null);
  const company=selector?.companySelector?.items?.[0];
  const db=serviceDb();
  await saveConnection(db,held.org,held.user,{
   sealed:storeGrant(held.user,grant),
   account:{id:company?.organizationId??'upwork',name:company?.title??'Upwork account'},
   selection:{},
  });
  const done=back(request,'connected');
  return new Response(null,{status:303,headers:{Location:done.headers.get('Location')!,'Set-Cookie':clear}});
 }catch{
  return new Response(null,{status:303,headers:{Location:new URL('/workspace/studio?upwork=failed',request.url).toString(),'Set-Cookie':clear}});
 }
}
