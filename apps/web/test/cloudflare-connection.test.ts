import {test} from 'node:test';
import assert from 'node:assert/strict';
import {openGrant,seal,sealGrant,sign,unseal,verify} from '../lib/connection-seal';
import {checkRecord,cloudflareScopes,CLOUDFLARE_SCOPES,DNS_TYPES} from '../lib/cloudflare';

const SECRET='local-test-only-01234567890123456789';
const USER='eaed1256-1a5d-41f5-b9ca-c603af47ed40';
const OTHER='4d8502c1-5a97-4880-a2f6-e68094d0a7a3';

test('a sealed grant is unreadable at rest and opens only for its own owner',()=>{
 const sealed=sealGrant(SECRET,USER,'cloudflare',{access_token:'secret-cf-token',refresh_token:'secret-refresh'});
 assert.ok(!sealed.includes('secret-cf-token'),'the token must not survive in the stored text');
 assert.equal(openGrant(SECRET,USER,'cloudflare',sealed).access_token,'secret-cf-token');
 // The three ways a stolen row could be replayed.
 assert.throws(()=>openGrant(SECRET,OTHER,'cloudflare',sealed),/Reconnect/,'copied onto another user');
 assert.throws(()=>openGrant(SECRET,USER,'github',sealed),/Reconnect/,'copied onto another provider');
 assert.throws(()=>openGrant('a-different-secret-0123456789abcdef',USER,'cloudflare',sealed));
});

test('tampering with a sealed value is detected rather than ignored',()=>{
 const sealed=seal(SECRET,{hello:'world'});
 const [iv,tag,body]=sealed.split('.');
 assert.deepEqual(unseal(SECRET,sealed),{hello:'world'});
 assert.throws(()=>unseal(SECRET,`${iv}.${tag}.${Buffer.from('tampered').toString('base64url')}`));
 assert.throws(()=>unseal(SECRET,'not-a-sealed-value'));
 void body;
});

test('the OAuth state survives a round trip, but not expiry or edits',()=>{
 const ticket=sign(SECRET,{user:USER,state:'abc',exp:Date.now()+60_000});
 assert.equal(verify<{user:string;exp:number}>(SECRET,ticket)?.user,USER);
 assert.equal(verify(SECRET,sign(SECRET,{user:USER,exp:Date.now()-1})),null,'an expired ticket is refused');
 assert.equal(verify(SECRET,ticket.slice(0,-2)+'xy'),null,'an edited signature is refused');
 assert.equal(verify('another-secret-0123456789abcdefgh',ticket),null,'a ticket signed elsewhere is refused');
 assert.equal(verify(SECRET,''),null);
});

test('only records that point a domain at a host are accepted',()=>{
 const ok=checkRecord({name:'Pinestreetbarber.com',type:'CNAME',content:'cname.vercel-dns.com'},'pinestreetbarber.com');
 assert.equal(ok.name,'pinestreetbarber.com','the hostname is normalised');
 assert.equal(ok.proxied,false,'the proxy stays off so an external host can still certify the domain');
 assert.equal(checkRecord({name:'www.pinestreetbarber.com',type:'A',content:'203.0.113.10'},'pinestreetbarber.com').type,'A');
 assert.deepEqual([...DNS_TYPES],['CNAME','A','AAAA','TXT']);
});

test('a DNS write cannot escape the chosen domain or touch records that are not site targets',()=>{
 const zone='pinestreetbarber.com';
 assert.throws(()=>checkRecord({name:'pinestreetbarber.com.evil.test',type:'CNAME',content:'attacker.example'},zone),/outside pinestreetbarber\.com/);
 assert.throws(()=>checkRecord({name:'other.test',type:'CNAME',content:'x'},zone),/outside/);
 for(const type of ['NS','MX','SRV','CAA'])
  assert.throws(()=>checkRecord({name:zone,type,content:'ns1.attacker.example'},zone),/cannot be set here/,`${type} must be refused`);
 assert.throws(()=>checkRecord({name:'bad host!',type:'CNAME',content:'x'},zone),/hostname/);
 assert.throws(()=>checkRecord({name:zone,type:'CNAME',content:''},zone),/point to/);
});

test('a TXT record is never proxied, even when asked for',()=>{
 assert.equal(checkRecord({name:'pinestreetbarber.com',type:'TXT',content:'v=spf1 -all',proxied:true},'pinestreetbarber.com').proxied,false);
 assert.equal(checkRecord({name:'pinestreetbarber.com',type:'CNAME',content:'h.example',proxied:true},'pinestreetbarber.com').proxied,true);
});

test('the default scopes are the two Cloudflare needs, and can be overridden',()=>{
 delete process.env.WORKSPACE_CLOUDFLARE_SCOPES;
 assert.equal(cloudflareScopes(),'zone.read dns.write offline_access');
 assert.equal(CLOUDFLARE_SCOPES,'zone.read dns.write offline_access','offline_access makes the grant refreshable');
 // The override replaces the whole string, so a scope Cloudflare rejects can be dropped in config.
 process.env.WORKSPACE_CLOUDFLARE_SCOPES='zone.read dns.write';
 assert.equal(cloudflareScopes(),'zone.read dns.write');
 delete process.env.WORKSPACE_CLOUDFLARE_SCOPES;
});
