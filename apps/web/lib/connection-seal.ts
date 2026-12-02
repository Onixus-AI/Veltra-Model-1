import {createCipheriv,createDecipheriv,createHash,createHmac,randomBytes,timingSafeEqual} from 'node:crypto';

// Third-party grants are sealed with AES-256-GCM before they are stored, and the short-lived
// state carried through an OAuth redirect is signed with HMAC. One secret, keyed per use.
const key=(secret:string,use:string)=>createHash('sha256').update(`workspace:${use}:${secret}`).digest();

export function connectionSecret():string{
 const secret=process.env.WORKSPACE_CONNECTION_SECRET;
 if(!secret||secret.length<32)throw Error('503:Connection storage is not configured.');
 return secret;
}

export function seal(secret:string,data:unknown):string{
 const iv=randomBytes(12),c=createCipheriv('aes-256-gcm',key(secret,'seal'),iv);
 const body=Buffer.concat([c.update(JSON.stringify(data),'utf8'),c.final()]);
 return [iv,c.getAuthTag(),body].map(b=>b.toString('base64url')).join('.');
}

export function unseal<T>(secret:string,sealed:string):T{
 const [iv,tag,body]=sealed.split('.').map(p=>Buffer.from(p,'base64url'));
 if(!iv||!tag||!body)throw Error('Sealed value is malformed.');
 const d=createDecipheriv('aes-256-gcm',key(secret,'seal'),iv);
 d.setAuthTag(tag);
 return JSON.parse(Buffer.concat([d.update(body),d.final()]).toString('utf8')) as T;
}

/** A tamper-proof value that expires (`exp`, ms since epoch). Used for the OAuth redirect state. */
export function sign(secret:string,payload:Record<string,unknown>&{exp:number}):string{
 const body=Buffer.from(JSON.stringify(payload)).toString('base64url');
 return `${body}.${createHmac('sha256',key(secret,'sign')).update(body).digest('base64url')}`;
}

export function verify<T extends {exp:number}>(secret:string,token:string):T|null{
 const [body,sig]=(token??'').split('.');
 if(!body||!sig)return null;
 const want=createHmac('sha256',key(secret,'sign')).update(body).digest(),got=Buffer.from(sig,'base64url');
 if(got.length!==want.length||!timingSafeEqual(got,want))return null;
 try{
  const payload=JSON.parse(Buffer.from(body,'base64url').toString('utf8')) as T;
  return typeof payload.exp==='number'&&payload.exp>Date.now()?payload:null;
 }catch{return null;}
}

export type Grant={access_token:string;refresh_token?:string;expires_at?:number};

/** The grant is sealed with its owner, so ciphertext copied onto another user's row will not open. */
export function sealGrant(secret:string,user:string,provider:string,grant:Grant):string{
 return seal(secret,{user,provider,grant});
}

export function openGrant(secret:string,user:string,provider:string,sealed:string):Grant{
 const held=unseal<{user:string;provider:string;grant:Grant}>(secret,sealed);
 if(held.user!==user||held.provider!==provider)throw Error('409:Reconnect this account.');
 return held.grant;
}
