import {sitesServiceClient} from '@/lib/published-sites';
/**
 * Public, unauthenticated: a published site's contact form posts straight here (no script -
 * see website-site.ts renderSection). The owning workspace is resolved from the siteId looked
 * up server-side, never from anything the submitted form says, so a visitor to site A can never
 * write a lead into workspace B by editing the form.
 */
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const EMAIL=/^[^\s@]+@[^\s@]+\.[^\s@]+$/;
function page(title:string,body:string,status=200){
 return new Response(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title><style>body{font:16px/1.6 system-ui,sans-serif;max-width:480px;margin:15vh auto 0;padding:0 24px;text-align:center;color:#1a1a1a}a{color:#1E3A2F}</style></head><body>${body}</body></html>`,{status,headers:{'Content-Type':'text/html; charset=utf-8'}});
}
export async function POST(request:Request){
 const siteId=new URL(request.url).searchParams.get('site')??'';
 if(!UUID.test(siteId))return page('Not found','<p>This form is not connected to a website.</p>',404);
 let form:FormData;
 try{form=await request.formData();}catch{return page('Invalid request','<p>Your message could not be read. Go back and try again.</p>',400);}
 const name=String(form.get('name')??'').trim().slice(0,160);
 const email=String(form.get('email')??'').trim().toLowerCase().slice(0,254);
 const message=String(form.get('message')??'').trim().slice(0,4000);
 if(!name||!EMAIL.test(email))return page('Missing details','<p>Please go back and provide your name and a valid email address.</p>',400);
 try{
  const db=sitesServiceClient();
  const {data:site,error:siteError}=await db.from('published_sites').select('id,workspace_id').eq('id',siteId).maybeSingle();
  if(siteError||!site)return page('Not found','<p>This form is not connected to a website.</p>',404);
  const {data:customer,error:customerError}=await db.from('crm_customers').insert({workspace_id:site.workspace_id,company:name,name,email,record_type:'person',source:'website',source_detail:{message,site_id:site.id}}).select('id').single();
  if(customerError)throw customerError;
  const {error:dealError}=await db.from('crm_deals').insert({workspace_id:site.workspace_id,customer_id:customer.id,title:`Website inquiry — ${name}`.slice(0,300),stage:'new',value_cents:0,currency:'USD',source:'website'});
  if(dealError)throw dealError;
  return page('Message sent','<h1>Thank you</h1><p>Your message has been sent. We\u2019ll be in touch soon.</p><p><a href="/">Back to the site</a></p>');
 }catch{
  return page('Something went wrong','<p>Your message could not be sent right now. Please try again shortly, or contact us another way.</p>',502);
 }
}
