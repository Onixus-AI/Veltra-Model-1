import {createClient} from '@supabase/supabase-js';
/** Shared helpers for the multi-tenant site host: one Vercel project, every
 * published site resolved per-request from Supabase by hostname, instead of
 * a deployment per site. See migration published_sites + middleware.ts. */
export const SITES_WILDCARD_SUFFIX='.sites.onixus.xyz';
const SLUG=/^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/;
export function readSlug(value:unknown):string{
 if(typeof value!=='string'||!SLUG.test(value))throw Error('400:Choose a web address using only lowercase letters, numbers and hyphens.');
 return value;
}
/** A short, URL-safe default address derived from the site's own name, with a random suffix to dodge collisions. */
export function slugify(name:string):string{
 const base=name.toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'').slice(0,50)||'site';
 return base+'-'+Math.random().toString(36).slice(2,7);
}
/** Service-role client for the two unauthenticated public routes (site render, lead intake) that
 * must look up a site and its workspace with no signed-in user. Never exposed to the client. */
export function sitesServiceClient(){
 const url=process.env.NEXT_PUBLIC_SUPABASE_URL,key=process.env.SUPABASE_SERVICE_ROLE_KEY;
 if(!url||!key)throw Error('503:Site publishing is not configured.');
 return createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}});
}
