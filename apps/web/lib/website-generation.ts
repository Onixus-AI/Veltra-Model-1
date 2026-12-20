import {readSiteDocument,readSiteSection,siteSectionTypes,type SiteDocument,type SiteSection} from './website-site';
/**
 * Tasks sent to the existing Onyx agent-run gateway (the same generic
 * task+context+budget runner the whole Workspace app already uses - see
 * app/api/agent-runs and lib/gateway.ts). Nothing here calls a model
 * directly; these only shape the request and validate the response.
 */
const SHARED_RULES='Return exactly one JSON file and nothing else. No markdown fences, no prose outside the JSON file. No imports, remote fonts, external images, scripts, iframes or network requests - everything must render from inline data. Respect the given brand theme (colors, fonts) rather than inventing a new one unless explicitly asked to change it. Use the user\'s requested visual direction and business specifics; do not force Onixus branding into their content. Avoid generic placeholder copy - write for the actual business described. Never invent live payments, bookings or server-confirmed submissions.';

export function siteGenerationTask(brief:string):string{
 return `Design a small business website from the brief below. Return one JSON file named site.json matching this shape exactly: {"name":string,"theme":{"bg":"#hex","surface":"#hex","primary":"#hex","text":"#hex","headingFont":string,"bodyFont":string},"seo":{"title":string,"description":string},"sections":[{"id":string,"type":one of ${JSON.stringify(siteSectionTypes)},"variant":string,"headline":string,"body":string,"items":[{"title":string,"body":string}],"cta":{"label":string,"href":string}|null,"links":[{"label":string,"href":string}]}]}. Pick a theme (colors + two font labels) that fits the business's tone - do not default to generic blue/white. Include a hero, at least one services or trust section, a contact section and a footer, 4-7 sections total. ${SHARED_RULES}\n\nBrief:\n${brief}`.slice(0,4000);
}
export function sectionRegenerationTask(section:SiteSection,theme:SiteDocument['theme'],instruction:string):string{
 return `Revise ONLY the single website section JSON below per the instruction. Return one JSON file named section.json containing just the updated section, in this exact shape: {"id":string,"type":one of ${JSON.stringify(siteSectionTypes)},"variant":string,"headline":string,"body":string,"items":[{"title":string,"body":string}],"cta":{"label":string,"href":string}|null,"links":[{"label":string,"href":string}]}. Keep the same "id" and "type" unless the instruction explicitly asks to change the section's purpose. The site's brand theme (for tone/consistency only, do not return it): ${JSON.stringify(theme)}. ${SHARED_RULES}\n\nCurrent section:\n${JSON.stringify(section)}\n\nInstruction: ${instruction}`.slice(0,4000);
}
function findJsonFile(files:unknown,name:string):unknown{
 if(!Array.isArray(files))return null;
 const file=files.find(f=>f&&typeof f==='object'&&(f as {path?:unknown}).path===name&&typeof (f as {content?:unknown}).content==='string');
 if(!file)return null;
 try{return JSON.parse((file as {content:string}).content);}catch{return null;}
}
/** Parses and validates a whole-site generation result. Returns null rather than throwing on bad output - callers should treat that as "no usable site", same as the existing designHtml() contract. */
export function siteFromArtifacts(files:unknown):SiteDocument|null{
 const raw=findJsonFile(files,'site.json');
 if(raw===null)return null;
 try{return readSiteDocument(raw);}catch{return null;}
}
/** Parses and validates a single-section regeneration result. */
export function sectionFromArtifacts(files:unknown):SiteSection|null{
 const raw=findJsonFile(files,'section.json');
 if(raw===null)return null;
 try{return readSiteSection(raw);}catch{return null;}
}
