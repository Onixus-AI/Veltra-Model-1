import {workspaceTools,workspaceHref,type WorkspaceToolId} from './workspace-navigation';
export type ClientPathway='build'|'growth';
// Each step can eventually report real completion (website published, brand
// assets uploaded, CRM leads recorded, etc.). That needs one verified call
// against each backend service's actual response shape (brand/studio/
// connections/crm are thin proxies to another service — their shapes aren't
// visible from this repo alone). Until that's wired, every step reports
// 'todo' and shows its specific "not started" copy rather than claiming a
// completion state we can't verify. See pathwaySteps() below.
export type PathwayStepStatus='complete'|'current'|'todo';
export const clientPathways={
 build:{title:'Build your business foundation',description:'Set up a place for customers to find you, contact you and become customers.',steps:[
  {title:'Create your business website',description:'No website published yet. Add your services and a contact form so customers can reach you.',tool:'websites'},
  {title:'Organize your brand',description:'No brand assets uploaded yet. Add your logo, images, and business details in one place.',tool:'brand'},
  {title:'Set up customer intake',description:'No CRM workspace connected yet. Create or join one to capture inquiries and follow-ups.',tool:'crm'},
  {title:'Connect your tools',description:'Email and business tools aren\u2019t connected yet. Link them to unlock follow-ups and updates.',tool:'connections'},
 ]},
 growth:{title:'Grow your business',description:'Work on new opportunities and follow-ups using the business foundation you already have.',steps:[
  {title:'Review leads and opportunities',description:'Open CRM to see new inquiries and decide who needs a follow-up today.',tool:'crm'},
  {title:'Follow up with customers',description:'Connect Mail to read incoming customer messages and review draft replies.',tool:'mail'},
  {title:'Plan your campaigns',description:'Link your Signal business to start planning content and outreach campaigns.',tool:'signal'},
  {title:'Review business results',description:'Open your overview to check revenue, pipeline, and today\u2019s top priorities.',tool:'overview'},
 ]},
} satisfies Record<ClientPathway,{title:string;description:string;steps:{title:string;description:string;tool:WorkspaceToolId}[]}>;
export function pathwayHref(pathway:ClientPathway,business=''){
 const query=new URLSearchParams();if(business)query.set('workspace',business);
 return '/workspace/'+pathway+(query.size?'?'+query:'');
}
export function pathwaySteps(pathway:ClientPathway,business:string){
 // TODO: replace this placeholder with real per-step status once the brand/
 // studio/connections/crm response shapes are confirmed against a live
 // workspace; see the PathwayStepStatus comment above. Until then, nothing is
 // asserted as 'complete' (we don't know that), but the first step is marked
 // 'current' as a plain "start here" pointer rather than leaving every step
 // visually identical.
 return clientPathways[pathway].steps.map((step,index)=>({...step,status:(index===0?'current':'todo') as PathwayStepStatus,label:workspaceTools.find(tool=>tool.id===step.tool)!.label,href:workspaceHref(step.tool,business)}));
}
