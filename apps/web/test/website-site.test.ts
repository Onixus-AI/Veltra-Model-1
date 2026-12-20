import {test} from 'node:test';
import assert from 'node:assert/strict';
import {exportSite,readSiteDocument,readSiteSection,starterSite,fromLegacyWebsiteData} from '../lib/website-site';
import {starterWebsite} from '../lib/website-document';

test('site import rejects unknown section types, bad IDs and duplicate IDs',()=>{
 assert.throws(()=>readSiteSection({id:'x',type:'script'}));
 assert.throws(()=>readSiteDocument({...starterSite,sections:[{...starterSite.sections[0]},{...starterSite.sections[0]}]}));
 assert.throws(()=>readSiteDocument({...starterSite,sections:Array(41).fill(starterSite.sections[0])}));
 const clean=readSiteDocument({...starterSite,extra:{publish:true}});
 assert.equal('extra' in clean,false);
});

test('theme colors must be hex and fonts are bounded display labels, never remote URLs',()=>{
 assert.throws(()=>readSiteDocument({...starterSite,theme:{...starterSite.theme,primary:'javascript:alert(1)'}}));
 assert.throws(()=>readSiteDocument({...starterSite,theme:{...starterSite.theme,headingFont:'url(https://evil.example/font.css)'}}));
 const ok=readSiteDocument({...starterSite,theme:{...starterSite.theme,primary:'#ff00aa',headingFont:'Fraunces'}});
 assert.equal(ok.theme.primary,'#ff00aa');
});

test('export escapes content, sanitizes links, and never emits scripts or iframes',()=>{
 const site=structuredClone(starterSite);
 site.name='</title><script>alert(1)</script>';
 site.sections[0].headline='<img src=x onerror=alert(1)>';
 site.sections[0].cta={label:'Go',href:'javascript:alert(1)'};
 const html=exportSite(site);
 assert.ok(!html.includes('<script>'));
 assert.ok(!html.includes('javascript:'));
 assert.ok(html.includes('&lt;img'));
 assert.ok(!html.includes('<iframe'));
});

test('each site carries its own theme as CSS custom properties, not a shared hardcoded look',()=>{
 const a=exportSite({...starterSite,theme:{...starterSite.theme,primary:'#112233'}});
 const b=exportSite({...starterSite,theme:{...starterSite.theme,primary:'#eeddcc'}});
 assert.ok(a.includes('--site-primary:#112233'));
 assert.ok(b.includes('--site-primary:#eeddcc'));
 assert.notEqual(a,b);
});

test('starter site exports a responsive, self-contained, accessible document',()=>{
 const html=exportSite(starterSite);
 for(const text of ['<!doctype html>','name="viewport"','prefers-reduced-motion','aria-label="Main navigation"'])assert.ok(html.includes(text));
 assert.ok(!html.includes('<script'));
});

test('export marks headline/body nodes with data-field for click-to-edit targeting',()=>{
 const html=exportSite(starterSite);
 for(const section of starterSite.sections){
  assert.ok(html.includes(`id="${section.id}"`));
 }
 assert.ok((html.match(/data-field="headline"/g)??[]).length>=starterSite.sections.length-1);
});

test('legacy Puck-block saves migrate onto the new schema and still export cleanly',()=>{
 const migrated=fromLegacyWebsiteData(starterWebsite);
 assert.equal(migrated.version,2);
 assert.equal(migrated.sections.length,starterWebsite.content.length);
 const html=exportSite(migrated);
 assert.ok(html.includes('<!doctype html>'));
});
