import {exportSite} from '@/lib/website-site';
import {sitesServiceClient,SITES_WILDCARD_SUFFIX} from '@/lib/published-sites';
/** Public, unauthenticated: middleware.ts rewrites any request whose Host header isn't a known
 * app domain here, passing the original host as ?host=. Looks the host up in published_sites
 * (by wildcard subdomain slug, or by an exact custom_domain match) and renders it. 404s for
 * anything that doesn't match - this is also what an unrecognized attacker-supplied Host gets. */
export async function GET(request:Request){
 const host=(new URL(request.url).searchParams.get('host')??'').toLowerCase();
 if(!host)return new Response('Not found.',{status:404});
 try{
  const db=sitesServiceClient();
  const query=host.endsWith(SITES_WILDCARD_SUFFIX)
   ?db.from('published_sites').select('id,site').eq('slug',host.slice(0,-SITES_WILDCARD_SUFFIX.length))
   :db.from('published_sites').select('id,site').eq('custom_domain',host);
  const {data,error}=await query.maybeSingle();
  if(error||!data)return new Response('Not found.',{status:404});
  const html=exportSite(data.site,{siteId:data.id});
  return new Response(html,{headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'public, max-age=60, stale-while-revalidate=600'}});
 }catch{
  return new Response('This website is temporarily unavailable.',{status:503});
 }
}
