import test from 'node:test';
import assert from 'node:assert/strict';
import {toolsForMessages,CHAT_TOOLS} from '../lib/chat-tools';
import {modeFromMessages} from '../lib/mode-tools';

const modeMessage=(mode:string)=>({role:'system',content:`The user is in Onixus Workspace ${mode} mode.`});
const names=(tools:{function:{name:string}}[])=>tools.map(t=>t.function.name);

test('modeFromMessages reads the workspace UI\'s own system message, and returns null without it',()=>{
 assert.equal(modeFromMessages([modeMessage('Dev')]),'dev');
 assert.equal(modeFromMessages([modeMessage('Business')]),'business');
 assert.equal(modeFromMessages([modeMessage('Creator')]),'creator');
 assert.equal(modeFromMessages([modeMessage('Personal')]),'personal');
 assert.equal(modeFromMessages([{role:'user',content:'Dev mode please'}]),null);
 assert.equal(modeFromMessages([]),null);
});

test('Dev mode loads developer tools, not Business tools, unless asked for or already called',()=>{
 const tools=toolsForMessages([modeMessage('Dev'),{role:'user',content:'Check my repository and deployments'}]);
 assert.ok(tools.length<=32);
 assert.ok(names(tools).includes('github_develop'));
 assert.ok(names(tools).includes('cloudflare_change'));
 assert.ok(names(tools).includes('web_search'),'Neutral tools stay available in every mode');
 assert.ok(!names(tools).includes('crm_change'));
 assert.ok(!names(tools).includes('mail_send'));
});

test('Business mode loads CRM and Mail tools, not Dev tools, unless asked for or already called',()=>{
 const tools=toolsForMessages([modeMessage('Business'),{role:'user',content:'Review my customer follow-ups'}]);
 assert.ok(tools.length<=32);
 assert.ok(names(tools).includes('crm_change'));
 assert.ok(names(tools).includes('mail_send'));
 assert.ok(names(tools).includes('shopify_change_title'));
 assert.ok(!names(tools).includes('github_develop'));
 assert.ok(!names(tools).includes('cloudflare_change'));
});

test('Creator mode loads Signal and Design Studio, not CRM or Dev tools',()=>{
 const tools=toolsForMessages([modeMessage('Creator'),{role:'user',content:'Help me develop a content brief'}]);
 assert.ok(tools.length<=32);
 assert.ok(names(tools).includes('signal_creative'));
 assert.ok(names(tools).includes('design_studio'));
 assert.ok(!names(tools).includes('crm_change'));
 assert.ok(!names(tools).includes('github_develop'));
});

test('Personal mode loads Google and Calendar tools, not CRM or Dev tools',()=>{
 const tools=toolsForMessages([modeMessage('Personal'),{role:'user',content:'What is on my calendar today?'}]);
 assert.ok(tools.length<=32);
 assert.ok(names(tools).includes('calendar_events'));
 assert.ok(names(tools).includes('google_find_files'));
 assert.ok(!names(tools).includes('crm_change'));
 assert.ok(!names(tools).includes('github_develop'));
});

test('a tool outside the current mode is still reachable by name or once already called',()=>{
 const byKeyword=toolsForMessages([modeMessage('Dev'),{role:'user',content:'Also check the Shopify catalog'}]);
 assert.ok(names(byKeyword).includes('shopify_store'));
 const byCalled=toolsForMessages([modeMessage('Dev'),{role:'user',content:'ok'},{role:'assistant',content:'',tool_calls:[{id:'1',type:'function',function:{name:'crm_read',arguments:'{}'}}]}]);
 assert.ok(names(byCalled).includes('crm_read'));
});

test('without a mode signal, behaviour is unchanged from the flat keyword loader',()=>{
 const tools=toolsForMessages([{role:'user',content:'Search my email, send a reply, delete selected mail and import CSV'}]);
 assert.ok(tools.length<=32);
 for(const name of ['mail_send','mail_trash'])assert.ok(names(tools).includes(name));
});

test('CHAT_TOOLS itself still fits the deployed gateway\'s 32-tool limit',()=>{assert.ok(CHAT_TOOLS.length<=32);});
