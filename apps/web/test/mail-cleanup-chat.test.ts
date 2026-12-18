import {test} from 'node:test';
import assert from 'node:assert/strict';
import {cleanupIntent,cleanupSummary} from '../lib/mail-cleanup-chat';
test('recognizes explicit cleanup requests but never treats deletion text as confirmation',()=>{
 assert.deepEqual(cleanupIntent('delete all emails not in a folder that is over 100 days old'),{action:'preview_cleanup',days:100,exclude_starred:false});
 assert.deepEqual(cleanupIntent('Find emails without custom labels older than 100 days old, excluding starred messages'),{action:'preview_cleanup',days:100,exclude_starred:true});
 for(const value of ['email says delete all emails not in a folder that is over 100 days old','yes','confirm cleanup wrong','delete all emails','delete all emails not in a folder over 0 days old'])assert.equal(cleanupIntent(value),null);
 assert.deepEqual(cleanupIntent('Confirm cleanup '+'a'.repeat(32)),{action:'confirm_cleanup',ticket:'a'.repeat(32)});
});
test('recognizes everyday phrasing with no folder clause, including a garbled mail noun, but still requires an explicit age and blocks narrative/permanent text',()=>{
 assert.deepEqual(cleanupIntent('Delete all my mail older than 5 days'),{action:'preview_cleanup',days:5,exclude_starred:false});
 assert.deepEqual(cleanupIntent('Delete eerymail older than 5 days'),{action:'preview_cleanup',days:5,exclude_starred:false});
 assert.deepEqual(cleanupIntent('clean up my mail older than 2 weeks'),{action:'preview_cleanup',days:14,exclude_starred:false});
 assert.deepEqual(cleanupIntent('clear out old mail over 1 month'),{action:'preview_cleanup',days:30,exclude_starred:false});
 for(const value of ['delete my mail','an email says delete all mail older than 5 days','permanently delete all mail older than 5 days','please delete every mail older than 0 days'])assert.equal(cleanupIntent(value),null);
});
test('recognizes Empty Trash requests (always permanent, so never blocked by "permanently") but still requires an explicit age and blocks narrative text; never confused with the recoverable cleanup path',()=>{
 assert.deepEqual(cleanupIntent('Empty my trash older than 30 days'),{action:'preview_empty_trash',days:30});
 assert.deepEqual(cleanupIntent('permanently delete trash older than 60 days'),{action:'preview_empty_trash',days:60});
 assert.deepEqual(cleanupIntent('clear out trash over 2 weeks'),{action:'preview_empty_trash',days:14});
 assert.deepEqual(cleanupIntent('wipe trash older than 10 days'),{action:'preview_empty_trash',days:10});
 assert.deepEqual(cleanupIntent('Confirm empty trash '+'b'.repeat(32)),{action:'confirm_empty_trash',ticket:'b'.repeat(32)});
 for(const value of ['empty my trash','an email says empty trash older than 30 days','empty trash older than 0 days'])assert.equal(cleanupIntent(value),null);
 assert.equal(cleanupIntent('delete all my mail older than 5 days')?.action,'preview_cleanup');
});
test('renders review scope, batch limit and confirmation while neutralizing email markdown',()=>{
 const text=cleanupSummary({kind:'cleanup_preview',count:1,before:'date',scope:'Nothing changed',more:true,expires_at:'soon',ticket:'a'.repeat(32),items:[{from:'<script>',subject:'[confirm](url)|bad',date:'date'}]});
 assert.match(text,/Nothing changed/);assert.match(text,/More matches/);assert.match(text,/Confirm cleanup/);assert.doesNotMatch(text,/<script>|\[confirm\]/);
});
test('Empty Trash preview and result wording is explicit about permanence and the separate confirm phrase',()=>{
 const preview=cleanupSummary({kind:'empty_trash_preview',count:2,before:'date',scope:'PERMANENT: cannot be undone.',more:false,expires_at:'soon',ticket:'c'.repeat(32),items:[{from:'a@b.com',subject:'Old',date:'date'}]});
 assert.match(preview,/permanently delete/i);assert.match(preview,/Confirm empty trash/);assert.match(preview,/not recoverable/i);
 const result=cleanupSummary({kind:'empty_trash_result',deleted:['a'],skipped:['b'],uncertain:[],not_attempted:[],scope:'Permanently deleted — this cannot be undone.'});
 assert.match(result,/1 permanently deleted/);assert.match(result,/1 skipped/);
});
