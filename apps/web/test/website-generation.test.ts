import {test} from 'node:test';
import assert from 'node:assert/strict';
import {siteGenerationTask,sectionRegenerationTask,siteFromArtifacts,sectionFromArtifacts} from '../lib/website-generation';
import {starterSite} from '../lib/website-site';

test('generation tasks ask for exactly one named JSON file and forbid remote assets',()=>{
 const whole=siteGenerationTask('A boutique dental studio in Miami.');
 assert.ok(whole.includes('site.json'));
 assert.ok(whole.includes('No imports, remote fonts'));
 assert.ok(whole.includes('A boutique dental studio in Miami.'));
 const section=sectionRegenerationTask(starterSite.sections[0],starterSite.theme,'Make the headline punchier');
 assert.ok(section.includes('section.json'));
 assert.ok(section.includes('Make the headline punchier'));
 assert.ok(section.includes(starterSite.sections[0].id));
});

test('siteFromArtifacts returns null (never throws) for missing or malformed output',()=>{
 assert.equal(siteFromArtifacts(undefined),null);
 assert.equal(siteFromArtifacts([]),null);
 assert.equal(siteFromArtifacts([{path:'site.json',content:'not json'}]),null);
 assert.equal(siteFromArtifacts([{path:'site.json',content:JSON.stringify({sections:[{type:'script'}]})}]),null);
});

test('siteFromArtifacts accepts a well-formed site.json artifact',()=>{
 const site=siteFromArtifacts([{path:'site.json',content:JSON.stringify(starterSite)}]);
 assert.ok(site);
 assert.equal(site!.sections.length,starterSite.sections.length);
});

test('sectionFromArtifacts validates a single returned section and rejects bad ones',()=>{
 const good=sectionFromArtifacts([{path:'section.json',content:JSON.stringify(starterSite.sections[0])}]);
 assert.ok(good);
 assert.equal(good!.id,starterSite.sections[0].id);
 assert.equal(sectionFromArtifacts([{path:'section.json',content:JSON.stringify({type:'script'})}]),null);
 assert.equal(sectionFromArtifacts([{path:'wrong-name.json',content:JSON.stringify(starterSite.sections[0])}]),null);
});
