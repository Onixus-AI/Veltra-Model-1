import {NextResponse} from 'next/server';
import type {NextRequest} from 'next/server';
import {SITES_WILDCARD_SUFFIX} from '@/lib/published-sites';
/**
 * Multi-tenant site hosting: a request to the published-sites wildcard domain, or to any host
 * this app doesn't otherwise recognize (a client's connected custom domain), is rewritten to
 * /site-render, which looks the host up in published_sites and 404s on no match. The app's own
 * known hosts (Workspace, Vercel preview/production domains, local dev) pass straight through.
 * API routes and static assets are excluded by the matcher, so they always reach their real
 * handler regardless of which host served the page that called them.
 */
const APP_HOSTS=new Set(['workspace.onixus.xyz']);
export const config={matcher:['/((?!_next/|api/|favicon.ico).*)']};
export function middleware(request:NextRequest){
 const host=(request.headers.get('host')??'').toLowerCase().split(':')[0];
 if(!host||APP_HOSTS.has(host)||host.endsWith('.vercel.app')||host==='localhost'||host==='127.0.0.1')return NextResponse.next();
 if(host.endsWith(SITES_WILDCARD_SUFFIX)||!host.endsWith('.onixus.xyz')){
  const url=request.nextUrl.clone();
  url.pathname='/site-render';
  url.search='';
  url.searchParams.set('host',host);
  return NextResponse.rewrite(url);
 }
 return NextResponse.next();
}
