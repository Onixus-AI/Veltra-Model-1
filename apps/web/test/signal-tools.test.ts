import assert from 'node:assert/strict';
import test from 'node:test';
import {signalTools,signalTool,signalCanvasHref,signalEmbedPath} from '../lib/signal-tools';
test('only known Radiant tools open in the canonical Workspace',()=>{
 for(const id of Object.keys(signalTools))assert.equal(signalTool(id),id);
 for(const value of ['https://evil.test','../admin','constructor','__proto__',null])assert.equal(signalTool(value),'signal');
});

test('legacy service links preserve intent without forwarding secrets or arbitrary targets',()=>{
 const url=new URL(signalCanvasHref({open:'client-services',focus:'tasks',access_token:'secret',next:'https://evil.test'}),'https://workspace.test');
 assert.equal(url.searchParams.get('focus'),'tasks');assert.equal(url.searchParams.has('access_token'),false);assert.equal(url.searchParams.has('next'),false);
 assert.equal(signalEmbedPath('client-services',url.search),'/workspace/embedded?open=client-services&focus=tasks');
});
