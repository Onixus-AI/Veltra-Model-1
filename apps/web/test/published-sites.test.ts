import test from 'node:test';
import assert from 'node:assert/strict';
import {readSlug,slugify,SITES_WILDCARD_SUFFIX} from '../lib/published-sites';
import {exportSite,starterSite} from '../lib/website-site';
test('slugs accept only lowercase letters, numbers and hyphens, bounded length',()=>{
 for(const value of ['janes-bakery','site2','a','a'.repeat(63)])assert.equal(readSlug(value),value);
 for(const value of ['Janes-Bakery','under_score','.leading','trailing-','a'.repeat(64),'',' ','../x','site.com'])assert.throws(()=>readSlug(value));
});
test('slugify derives a URL-safe default from the site name and never collides on repeat calls',()=>{
 const a=slugify("Jane's Bakery & Café"),b=slugify("Jane's Bakery & Café");
 assert.match(a,/^jane-s-bakery-caf-[a-z0-9]{5}$/);
 assert.notEqual(a,b,'two calls for the same name should not produce the same slug');
 assert.match(slugify('###'),/^site-[a-z0-9]{5}$/,'a name with no safe characters falls back to a generic base rather than throwing');
});
test('exportSite only wires a real, posting contact form once a siteId is given',()=>{
 const demo=exportSite(starterSite);
 assert.match(demo,/onsubmit="return false"/);
 assert.doesNotMatch(demo,/action="\/api\/sites\/lead/);
 assert.match(demo,/Demo form - not yet connected\./);
 const id='00000000-0000-4000-8000-000000000123';
 const published=exportSite(starterSite,{siteId:id});
 assert.match(published,new RegExp(`<form method="post" action="/api/sites/lead\\?site=${id}"`));
 assert.doesNotMatch(published,/onsubmit="return false"/);
 assert.doesNotMatch(published,/Demo form - not yet connected\./);
});
test('the wildcard site domain suffix is a real subdomain shape',()=>{
 assert.match(SITES_WILDCARD_SUFFIX,/^\.[a-z0-9.-]+$/);
});
