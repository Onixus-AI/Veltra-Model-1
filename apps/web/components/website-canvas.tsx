'use client';
import {useEffect,useRef,useState} from 'react';
import {exportSite,type SiteDocument} from '@/lib/website-site';
import './website-canvas.css';
const deviceWidth={desktop:'100%',tablet:'768px',mobile:'390px'} as const;
type Device=keyof typeof deviceWidth;
type Hover={id:string;top:number;left:number;width:number;height:number};
export default function WebsiteCanvas({site,busy,regenerating,device,onEditField,onRegenerate,onMove,onDelete}:{
 site:SiteDocument;busy:boolean;regenerating:string|null;device:Device;
 onEditField:(sectionId:string,field:'headline'|'body',value:string)=>void;
 onRegenerate:(sectionId:string,instruction:string)=>void;
 onMove:(sectionId:string,direction:-1|1)=>void;
 onDelete:(sectionId:string)=>void;
}){
 const frame=useRef<HTMLIFrameElement>(null),wrap=useRef<HTMLDivElement>(null);
 const [hover,setHover]=useState<Hover|null>(null),[prompting,setPrompting]=useState<string|null>(null),[instruction,setInstruction]=useState('');
 const html=exportSite(site);
 function place(id:string){
  const frameEl=frame.current,doc=frameEl?.contentDocument,wrapRect=wrap.current?.getBoundingClientRect();
  const el=doc?.getElementById(id);
  if(!el||!wrapRect||!frameEl){setHover(null);return;}
  const frameRect=frameEl.getBoundingClientRect(),r=el.getBoundingClientRect();
  setHover({id,top:frameRect.top-wrapRect.top+r.top,left:frameRect.left-wrapRect.left+r.left,width:r.width,height:r.height});
 }
 useEffect(()=>{
  const doc=frame.current?.contentDocument;
  if(!doc)return;
  const sections=Array.from(doc.querySelectorAll<HTMLElement>('[data-section-type]'));
  const enter=(id:string)=>()=>{if(!busy)place(id);};
  const leave=()=>setHover(null);
  const cleanups:(()=>void)[]=[];
  for(const el of sections){
   const id=el.id;if(!id)continue;
   const onEnter=enter(id);
   el.addEventListener('mouseenter',onEnter);el.addEventListener('mouseleave',leave);
   cleanups.push(()=>{el.removeEventListener('mouseenter',onEnter);el.removeEventListener('mouseleave',leave);});
  }
  for(const field of doc.querySelectorAll<HTMLElement>('[data-field]')){
   field.contentEditable=busy?'false':'true';
   field.spellcheck=false;
   const section=field.closest<HTMLElement>('[data-section-type]');
   const name=field.dataset.field as 'headline'|'body'|undefined;
   if(!section?.id||!name)continue;
   const onBlur=()=>onEditField(section.id,name,field.innerText.replace(/\n{3,}/g,'\n\n').trim());
   const onKeyDown=(e:KeyboardEvent)=>{if(name==='headline'&&e.key==='Enter'){e.preventDefault();field.blur();}};
   field.addEventListener('blur',onBlur);field.addEventListener('keydown',onKeyDown);
   cleanups.push(()=>{field.removeEventListener('blur',onBlur);field.removeEventListener('keydown',onKeyDown);});
  }
  return()=>cleanups.forEach(fn=>fn());
  // eslint-disable-next-line react-hooks/exhaustive-deps
 },[html,busy]);
 return <div className="website-canvas" ref={wrap} style={{maxWidth:deviceWidth[device]}}>
  <iframe ref={frame} key={site.sections.map(s=>s.id).join(',')+device} title="Website canvas" sandbox="allow-same-origin" srcDoc={html} onLoad={()=>hover&&place(hover.id)}/>
  {hover&&!busy&&<div className="website-canvas-overlay" style={{top:hover.top,left:hover.left,width:hover.width,height:hover.height}} onMouseLeave={()=>{if(prompting!==hover.id)setHover(null);}}>
   <div className="website-canvas-toolbar">
    <button disabled={regenerating===hover.id} onClick={()=>{setPrompting(hover.id);setInstruction('');}}>{regenerating===hover.id?'Regenerating…':'✨ Regenerate'}</button>
    <button onClick={()=>onMove(hover.id,-1)} aria-label="Move section up">↑</button>
    <button onClick={()=>onMove(hover.id,1)} aria-label="Move section down">↓</button>
    <button onClick={()=>{onDelete(hover.id);setHover(null);}} aria-label="Delete section">Delete</button>
   </div>
   {prompting===hover.id&&<form className="website-canvas-prompt" onSubmit={e=>{e.preventDefault();if(instruction.trim()){onRegenerate(hover.id,instruction.trim());setPrompting(null);}}}><input autoFocus value={instruction} maxLength={400} placeholder="Describe the change for just this section…" onChange={e=>setInstruction(e.target.value)}/><button type="submit" disabled={!instruction.trim()}>Go</button><button type="button" onClick={()=>setPrompting(null)}>Cancel</button></form>}
  </div>}
 </div>;
}
