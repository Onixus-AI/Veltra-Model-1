/** Fixed tool identifiers shared with Radiant's authenticated embed; never arbitrary URLs. */
export const signalTools={
 'signal':'Signal', 'client-services':'Client services', 'roadmap':'90-day roadmap',
 'design-studio':'Design Studio', 'brand-kit':'Brand Kit', 'ad-studio':'Ad Studio',
 'calendar':'Publishing calendar', 'content-library':'Content library',
 'website-studio':'Website projects', 'website-tools':'Website tools',
 'communications':'Communications', 'reviews':'Reviews', 'brand-setup':'Brand setup',
} as const;
export type SignalTool=keyof typeof signalTools;
export function signalTool(value:unknown):SignalTool{return typeof value==='string'&&Object.hasOwn(signalTools,value)?value as SignalTool:'signal';}
export function signalCanvasHref(params:Record<string,string|undefined>){
 const query=new URLSearchParams({canvas:'signal',mode:'business'}),tool=signalTool(params.open);
 if(params.workspace&&/^[0-9a-f-]{36}$/i.test(params.workspace))query.set('crm_workspace',params.workspace);
 if(tool!=='signal')query.set('signal_open',tool);
 if(tool==='client-services')for(const [key,allowed] of Object.entries({focus:['project','tasks','files'],packages:['open'],setup:['signal']})){const value=params[key];if(value&&allowed.includes(value))query.set(key,value);}
 return '/?'+query;
}
export function signalEmbedPath(tool:SignalTool,search=''){
 const query=new URLSearchParams();if(tool!=='signal')query.set('open',tool);
 if(tool==='client-services'){const params=new URLSearchParams(search);for(const [key,allowed] of Object.entries({focus:['project','tasks','files'],packages:['open'],setup:['signal']})){const value=params.get(key);if(value&&allowed.includes(value))query.set(key,value);}}
 return '/workspace/embedded'+(query.size?'?'+query:'');
}
