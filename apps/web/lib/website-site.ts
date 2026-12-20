import {safeSiteLink, type WebsiteData} from './website-document';
/**
 * Structured site schema (v2). Replaces the old 5-fixed-block model so a single
 * section can be regenerated or swapped without touching the rest of the site,
 * and so each generated site carries its own brand theme instead of one shared
 * hardcoded look. Security posture matches the old schema exactly: bounded
 * strings only, known types only, links sanitized, output always escaped -
 * this still has to survive AI-authored and imported content safely.
 */
export const siteSectionTypes=['hero','trust','services','story','contact','footer'] as const;
export type SiteSectionType=typeof siteSectionTypes[number];
const types=new Set<string>(siteSectionTypes);
export type SiteItem={title:string;body:string};
export type SiteLink={label:string;href:string};
export type SiteSection={
 id:string;
 type:SiteSectionType;
 variant:string;
 headline:string;
 body:string;
 items:SiteItem[];
 cta:{label:string;href:string}|null;
 links:SiteLink[];
};
export type SiteTheme={bg:string;surface:string;primary:string;text:string;headingFont:string;bodyFont:string};
export type SiteSeo={title:string;description:string};
export type SiteDocument={version:2;name:string;theme:SiteTheme;seo:SiteSeo;sections:SiteSection[]};

const MAX_SHORT=200,MAX_LONG=4000,MAX_SECTIONS=40,MAX_ITEMS=12,MAX_LINKS=12;
function str(value:unknown,max:number,field:string):string{
 if(typeof value!=='string'||value.length>max)throw Error(`Invalid ${field}.`);
 return value;
}
function optStr(value:unknown,max:number,field:string):string{
 if(value===undefined||value===null)return '';
 return str(value,max,field);
}
const hex=/^#[0-9a-f]{3,8}$/i;
function color(value:unknown,field:string):string{
 const text=str(value,16,field);
 if(!hex.test(text))throw Error(`Invalid ${field}: use a hex color.`);
 return text;
}
/** Font values are a display label only - rendered into a safe CSS font-stack, never loaded remotely. */
function fontLabel(value:unknown,field:string):string{
 const text=str(value,60,field);
 if(!/^[a-zA-Z0-9 _-]{1,60}$/.test(text))throw Error(`Invalid ${field}.`);
 return text;
}
function readItem(value:unknown):SiteItem{
 if(!value||typeof value!=='object')throw Error('Invalid item.');
 const v=value as Record<string,unknown>;
 return {title:str(v.title,120,'item title'),body:str(v.body,600,'item body')};
}
function readLink(value:unknown):SiteLink{
 if(!value||typeof value!=='object')throw Error('Invalid link.');
 const v=value as Record<string,unknown>;
 return {label:str(v.label,80,'link label'),href:safeSiteLink(optStr(v.href,500,'link href')||'#contact')};
}
function readCta(value:unknown):SiteSection['cta']{
 if(value===null||value===undefined)return null;
 if(typeof value!=='object')throw Error('Invalid call to action.');
 const v=value as Record<string,unknown>;
 const label=optStr(v.label,80,'cta label');
 if(!label)return null;
 return {label,href:safeSiteLink(optStr(v.href,500,'cta href')||'#contact')};
}
export function readSiteSection(value:unknown):SiteSection{
 if(!value||typeof value!=='object')throw Error('Invalid website section.');
 const v=value as Record<string,unknown>;
 if(typeof v.type!=='string'||!types.has(v.type))throw Error('Unsupported website section type.');
 if(typeof v.id!=='string'||!/^[a-zA-Z0-9_-]{1,100}$/.test(v.id))throw Error('Website sections need a valid unique ID.');
 const items=Array.isArray(v.items)?v.items.slice(0,MAX_ITEMS).map(readItem):[];
 const links=Array.isArray(v.links)?v.links.slice(0,MAX_LINKS).map(readLink):[];
 return {
  id:v.id,type:v.type as SiteSectionType,variant:optStr(v.variant,60,'section variant')||'default',
  headline:optStr(v.headline,200,'section headline'),body:optStr(v.body,MAX_LONG,'section body'),
  items,links,cta:readCta(v.cta),
 };
}
export function readSiteTheme(value:unknown):SiteTheme{
 const v=(value&&typeof value==='object'?value:{}) as Record<string,unknown>;
 return {
  bg:color(v.bg??'#F9F7F3','theme background'),surface:color(v.surface??'#FFFFFF','theme surface'),
  primary:color(v.primary??'#1E3A2F','theme primary'),text:color(v.text??'#1A1A1A','theme text'),
  headingFont:fontLabel(v.headingFont??'Georgia','heading font'),bodyFont:fontLabel(v.bodyFont??'Inter','body font'),
 };
}
export function readSiteSeo(value:unknown):SiteSeo{
 const v=(value&&typeof value==='object'?value:{}) as Record<string,unknown>;
 return {title:optStr(v.title,70,'SEO title').slice(0,70),description:optStr(v.description,160,'SEO description').slice(0,160)};
}
export function readSiteDocument(value:unknown):SiteDocument{
 if(!value||typeof value!=='object')throw Error('Choose an Onixus website project.');
 const v=value as Record<string,unknown>;
 if(!Array.isArray(v.sections)||v.sections.length>MAX_SECTIONS)throw Error(`A website supports up to ${MAX_SECTIONS} sections.`);
 const seen=new Set<string>();
 const sections=v.sections.map(readSiteSection).map(section=>{
  if(seen.has(section.id))throw Error('Website sections need unique IDs.');
  seen.add(section.id);return section;
 });
 return {version:2,name:str(v.name??'My website',120,'website name'),theme:readSiteTheme(v.theme),seo:readSiteSeo(v.seo),sections};
}
const escape=(text:string)=>text.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!));
/** siteId is only known once a site is published (lib/published-sites.ts); until then the
 * contact form stays a harmless no-op. A plain HTML form POST (no script) keeps the
 * "never emit scripts" security contract intact while still really submitting leads -
 * see app/api/sites/lead/route.ts, which resolves the owning workspace itself from siteId
 * rather than trusting anything the submitted form says. */
function renderSection(section:SiteSection,siteId?:string):string{
 const headline=escape(section.headline),body=escape(section.body),id=escape(section.id);
 const cta=section.cta?`<a class="site-cta" href="${escape(section.cta.href)}">${escape(section.cta.label)}</a>`:'';
 if(section.type==='footer'){
  const links=section.links.map(l=>`<a href="${escape(l.href)}">${escape(l.label)}</a>`).join('');
  return `<footer id="${id}" data-section-type="footer"><strong data-field="headline">${headline}</strong><p data-field="body">${body}</p><nav>${links}</nav></footer>`;
 }
 if(section.type==='trust'||section.type==='services'){
  const cards=section.items.map(item=>`<article><h3>${escape(item.title)}</h3><p>${escape(item.body)}</p></article>`).join('');
  return `<section class="site-${section.type}" id="${id}" data-section-type="${section.type}">${headline?`<h2 data-field="headline">${headline}</h2>`:''}<div class="site-card-grid">${cards}</div></section>`;
 }
 if(section.type==='contact'){
  const formAttrs=siteId?`method="post" action="/api/sites/lead?site=${escape(siteId)}"`:'onsubmit="return false"';
  return `<section class="site-contact" id="${id}" data-section-type="contact"><h2 data-field="headline">${headline}</h2><p data-field="body">${body}</p><form ${formAttrs} aria-label="Contact"><label>Name<input name="name" required/></label><label>Email<input name="email" type="email" required/></label><label>Message<textarea name="message" rows="4"></textarea></label><button type="submit">${cta?escape(section.cta!.label):'Send'}</button></form>${siteId?'':'<p class="site-form-note">Demo form - not yet connected.</p>'}</section>`;
 }
 return `<section class="site-${section.type}" id="${id}" data-section-type="${section.type}"><${section.type==='hero'?'h1':'h2'} data-field="headline">${headline}</${section.type==='hero'?'h1':'h2'}><div><p data-field="body">${body}</p>${cta}</div></section>`;
}
export function siteStyles(theme:SiteTheme):string{
 const bg=escape(theme.bg),surface=escape(theme.surface),primary=escape(theme.primary),text=escape(theme.text);
 const headingFont=escape(theme.headingFont),bodyFont=escape(theme.bodyFont);
 return `:root{--site-bg:${bg};--site-surface:${surface};--site-primary:${primary};--site-text:${text}}.onixus-site,.onixus-site *{box-sizing:border-box}.onixus-site{color-scheme:light;margin:0;background:var(--site-bg);color:var(--site-text);font-family:"${bodyFont}",ui-sans-serif,system-ui,sans-serif;font-size:18px;line-height:1.55}.onixus-site h1,.onixus-site h2,.onixus-site h3{font-family:"${headingFont}",ui-serif,Georgia,serif}.onixus-site .site-nav{position:sticky;top:0;z-index:10;background:var(--site-surface);display:flex;align-items:center;justify-content:space-between;padding:18px max(24px,calc((100% - 1080px)/2));gap:24px;font-size:13px;border-bottom:1px solid rgba(0,0,0,.08)}.onixus-site a{color:var(--site-primary);text-decoration:none}.onixus-site a:focus-visible,.onixus-site button:focus-visible,.onixus-site input:focus-visible{outline:3px solid var(--site-primary);outline-offset:3px}.onixus-site section{padding:88px 28px;scroll-margin-top:70px}.onixus-site h1{font-size:clamp(38px,6vw,72px);font-weight:650;line-height:1.08;letter-spacing:-.03em;max-width:900px;margin:0 auto 24px}.onixus-site h2{font-size:clamp(28px,4.5vw,44px);font-weight:600;line-height:1.14;margin:0 0 24px}.onixus-site p{color:var(--site-text);opacity:.78;max-width:680px;margin:0 auto 24px;white-space:pre-line}.onixus-site .site-hero,.onixus-site .site-contact{text-align:center;padding-top:120px;padding-bottom:120px}.onixus-site .site-cta{display:inline-block;border-radius:10px;padding:13px 22px;background:var(--site-primary);color:#fff;font-weight:600;transition:opacity 300ms ease}.onixus-site .site-cta:hover{opacity:.85}.onixus-site .site-trust,.onixus-site .site-services{background:var(--site-surface);text-align:center}.onixus-site .site-card-grid{max-width:1080px;display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:20px;margin:40px auto 0}.onixus-site .site-card-grid article{border-radius:18px;padding:32px 24px;background:var(--site-bg);text-align:left}.onixus-site .site-card-grid h3{font-size:18px;margin:0 0 8px}.onixus-site .site-card-grid p{margin:0;max-width:none;opacity:.75;font-size:15px}.onixus-site .site-story{max-width:1080px;margin:auto}.onixus-site .site-contact form{max-width:420px;margin:0 auto;display:grid;gap:14px;text-align:left}.onixus-site .site-contact label{display:grid;gap:6px;font-size:13px}.onixus-site .site-contact input,.onixus-site .site-contact textarea{font:inherit;padding:10px 12px;border-radius:8px;border:1px solid rgba(0,0,0,.15)}.onixus-site .site-contact button{justify-self:start;border:0;border-radius:10px;padding:12px 22px;background:var(--site-primary);color:#fff;font-weight:600}.onixus-site .site-form-note{font-size:11px;opacity:.55}.onixus-site footer{background:var(--site-surface);padding:40px max(24px,calc((100% - 1080px)/2));font-size:12px}.onixus-site footer nav{display:flex;gap:16px;margin-top:12px}@media(max-width:650px){.onixus-site section{padding:64px 24px}.onixus-site .site-hero,.onixus-site .site-contact{padding:80px 24px}.onixus-site .site-nav{padding:16px 24px}}@media(prefers-reduced-motion:reduce){.onixus-site *{transition:none!important;animation:none!important}}`;
}
export function exportSite(value:unknown,options?:{siteId?:string}):string{
 const site=readSiteDocument(value);
 const title=escape(site.seo.title||site.name),description=escape(site.seo.description);
 const sections=site.sections.map(section=>renderSection(section,options?.siteId)).join('');
 const contactId=escape(site.sections.find(s=>s.type==='contact')?.id??'contact');
 return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title>${description?`<meta name="description" content="${description}">`:''}<style>${siteStyles(site.theme)}</style></head><body class="onixus-site"><nav class="site-nav" aria-label="Main navigation"><strong>${escape(site.name)}</strong><a href="#${contactId}">Contact</a></nav><main>${sections}</main></body></html>`;
}
const legacyType:Record<string,SiteSectionType>={Hero:'hero',Features:'services',Story:'story',Offer:'contact',Footer:'footer'};
/** Old Puck-block saves (type:'onixus-website',document.type:'blocks') still open, mapped onto the new schema. */
export function fromLegacyWebsiteData(data:WebsiteData):SiteDocument{
 return {
  version:2,name:data.root.props.title||'My website',
  theme:readSiteTheme({}),seo:readSiteSeo({title:data.root.props.title}),
  sections:data.content.map(block=>{
   const type=legacyType[block.type]??'story';
   const items=type==='services'&&block.props.body?block.props.body.split('\n').filter(Boolean).slice(0,MAX_ITEMS).map(line=>({title:line.slice(0,120),body:''})):[];
   return {id:block.props.id,type,variant:'default',headline:block.props.title,body:type==='services'?'':block.props.body,items,
    links:type==='footer'&&block.props.href?[{label:'Contact',href:safeSiteLink(block.props.href)}]:[],
    cta:block.props.action?{label:block.props.action,href:safeSiteLink(block.props.href)}:null};
  }),
 };
}
export const starterSite:SiteDocument={
 version:2,name:'Your studio',
 theme:{bg:'#F9F7F3',surface:'#FFFFFF',primary:'#1E3A2F',text:'#1A1A1A',headingFont:'Georgia',bodyFont:'Inter'},
 seo:{title:'Your studio',description:'Introduce your business in one clear sentence.'},
 sections:[
  {id:'hero',type:'hero',variant:'split_photo_right',headline:'Good ideas deserve a clear home.',body:'Introduce your product or service with one simple promise.',items:[],links:[],cta:{label:'Explore the details',href:'#services'}},
  {id:'services',type:'services',variant:'three_col_clean',headline:'What we offer',body:'',items:[{title:'A clear offer',body:'Describe the first thing you help people with.'},{title:'A simpler experience',body:'Describe how you make it easy.'},{title:'A useful next step',body:'Tell people what to do next.'}],links:[],cta:null},
  {id:'story',type:'story',variant:'default',headline:'Built around what matters.',body:'Tell the story behind your work, using specific benefits and evidence you can stand behind.',items:[],links:[],cta:null},
  {id:'contact',type:'contact',variant:'simple_form',headline:'Let\u2019s make something worthwhile.',body:'Add your real booking or contact details before publishing.',items:[],links:[],cta:{label:'Get in touch',href:'#contact'}},
  {id:'footer',type:'footer',variant:'default',headline:'Your studio',body:'Add your contact details, support and legal links before publishing.',items:[],links:[{label:'Contact',href:'#contact'}],cta:null},
 ],
};
