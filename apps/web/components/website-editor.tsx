'use client';
import Link from 'next/link';
import {useWorkspaceBusiness} from '@/lib/workspace-business';
import {workspaceHref} from '@/lib/workspace-navigation';
import WorkspaceAppearance from '@/components/workspace-appearance';
import {useEffect,useRef,useState} from 'react';
import WebsiteOnyx from '@/components/website-onyx';
import WebsiteCanvas from '@/components/website-canvas';
import WebsiteProjects from '@/components/website-projects';
import WebsiteLaunch from '@/components/website-launch';
import WebsitePublish from '@/components/website-publish';
import {readWebsiteProject,serializeWebsiteProject,WEBSITE_PROJECT_LIMIT,type WebsiteProject} from '@/lib/website-project';
import {HTML_IMPORT_LIMIT,importedHtmlPreview,readHtmlFile} from '@/lib/website-html';
import {exportSite,readSiteDocument,starterSite,type SiteDocument} from '@/lib/website-site';
import {siteGenerationTask,sectionRegenerationTask,siteFromArtifacts,sectionFromArtifacts} from '@/lib/website-generation';
import {useAgentTask} from '@/lib/use-agent-task';
import './website-editor.css';
function download(name:string,content:string,type:string){const url=URL.createObjectURL(new Blob([content],{type}));const a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
export default function WebsiteEditor(){
 const business=useWorkspaceBusiness();
 const [site,setSite]=useState<SiteDocument>(starterSite),[preview,setPreview]=useState(false),[notice,setNotice]=useState(''),[error,setError]=useState('');
 const canvas=useRef<HTMLDivElement>(null),showImported=useRef(false);
 const [interactive,setInteractive]=useState(false),[device,setDevice]=useState<'desktop'|'tablet'|'mobile'>('desktop');
 const [startPrompt,setStartPrompt]=useState(''),[regenerating,setRegenerating]=useState<string|null>(null);
 const input=useRef<HTMLInputElement>(null),htmlInput=useRef<HTMLInputElement>(null);
 const [htmlSource,setHtmlSource]=useState<string|null>(null),[htmlName,setHtmlName]=useState('website.html'),[onyxBusy,setOnyxBusy]=useState(false),[previousSource,setPreviousSource]=useState<string|null>(null);
 const [onyxOpen,setOnyxOpen]=useState(true);
 const siteTask=useAgentTask<SiteDocument>(siteFromArtifacts);
 const sectionTask=useAgentTask<ReturnType<typeof readSiteDocument>['sections'][number]>(sectionFromArtifacts);
 const currentSource=htmlSource??exportSite(site);
 const htmlPreview=htmlSource===null?'':importedHtmlPreview(htmlSource,undefined,interactive);
 const hasScripts=htmlSource!==null&&/<script(?:\s|>)/i.test(htmlSource);
 const busy=onyxBusy||siteTask.busy||sectionTask.busy;
 useEffect(()=>{if(showImported.current&&htmlSource!==null&&preview){showImported.current=false;canvas.current?.scrollIntoView({block:'start'});canvas.current?.focus({preventScroll:true});}},[htmlSource,preview]);
 function viewWebsite(){setPreview(true);canvas.current?.scrollIntoView({block:'start'});canvas.current?.focus({preventScroll:true});}
 function acceptOnyx(html:string){setInteractive(false);showImported.current=true;setPreviousSource(currentSource);setHtmlSource(html);setHtmlName('website.html');setPreview(true);setNotice('Onyx returned a full HTML revision. Review it below - this leaves the editable section view (Undo Onyx revision restores it). Your previous version is available either way.');}
 async function importHtml(file?:File){if(!file)return;try{if(file.size>HTML_IMPORT_LIMIT)throw Error('Choose an HTML file smaller than 250 KB.');const html=readHtmlFile(file.name,await file.text());setInteractive(false);showImported.current=true;setHtmlSource(html);setHtmlName(file.name);setPreviousSource(null);setPreview(true);setError('');setNotice('HTML opened locally. Edit the source or ask Onyx for changes. Download it to keep your work.');}catch(e){setError(e instanceof Error?e.message:'HTML could not be opened.');}finally{if(htmlInput.current)htmlInput.current.value='';}}
 function currentProject():WebsiteProject{return readWebsiteProject({format:'onixus-website',version:1,name:(htmlSource!==null?htmlName:site.name).replace(/[\\/\x00-\x1f]/g,'-').slice(0,120)||'My website',document:htmlSource!==null?{type:'html',source:htmlSource}:{type:'site',data:site}});}
 function openProject(project:WebsiteProject){setInteractive(false);setPreviousSource(null);setError('');if(project.document.type==='html'){showImported.current=true;setHtmlSource(project.document.source);setHtmlName(/\.html?$/i.test(project.name)?project.name:project.name+'.html');setPreview(true);}else{setSite(project.document.data);setHtmlSource(null);setPreview(false);}setNotice('Website project opened. Save or download your changes to keep them.');}
 function exportFile(format:'html'|'json'){
  try{if(format==='json'){download('website.onixus.json',serializeWebsiteProject(currentProject()),'application/json');setNotice('Project download prepared. Use Open project to continue later.');setError('');return;}if(htmlSource!==null){download(htmlName,htmlSource,'text/html');setNotice('HTML download prepared. Your original scripts and references are preserved in the exported file.');setError('');return;}download('website.html',exportSite(site),'text/html');setError('');setNotice('Download prepared. This does not publish or save the website to Workspace.');}catch(e){setError(e instanceof Error?e.message:'Website export failed.');}
 }
 async function importFile(file?:File){
  if(!file)return;
  try{if(file.size>WEBSITE_PROJECT_LIMIT)throw Error('Choose a project smaller than 1 MB.');openProject(readWebsiteProject(JSON.parse(await file.text())));}catch(e){setError(e instanceof Error?e.message:'Project could not be opened.');}finally{if(input.current)input.current.value='';}
 }
 function editField(sectionId:string,field:'headline'|'body',value:string){setSite(s=>({...s,sections:s.sections.map(sec=>sec.id===sectionId?{...sec,[field]:value}:sec)}));setNotice('');}
 function moveSection(sectionId:string,direction:-1|1){setSite(s=>{const i=s.sections.findIndex(sec=>sec.id===sectionId),j=i+direction;if(i<0||j<0||j>=s.sections.length)return s;const sections=[...s.sections];[sections[i],sections[j]]=[sections[j],sections[i]];return {...s,sections};});}
 function deleteSection(sectionId:string){if(site.sections.length<=1){setError('A website needs at least one section.');return;}setSite(s=>({...s,sections:s.sections.filter(sec=>sec.id!==sectionId)}));}
 async function regenerateSection(sectionId:string,instruction:string){
  const section=site.sections.find(sec=>sec.id===sectionId);if(!section)return;
  setRegenerating(sectionId);setError('');
  const result=await sectionTask.run(sectionRegenerationTask(section,site.theme,instruction));
  setRegenerating(null);
  if(result)setSite(s=>({...s,sections:s.sections.map(sec=>sec.id===sectionId?{...result,id:sectionId}:sec)}));
  else if(sectionTask.error)setError(sectionTask.error);
 }
 async function generateSite(){
  if(!startPrompt.trim())return;setError('');
  const result=await siteTask.run(siteGenerationTask(startPrompt.trim()),20000);
  if(result){setSite(result);setHtmlSource(null);setPreview(false);setStartPrompt('');setNotice('Onyx generated a new site from your brief. Hover any section to edit, regenerate, reorder or delete it.');}
  else if(siteTask.error)setError(siteTask.error);
 }
 return <main className="website-studio">
  <header className="website-toolbar"><Link href={workspaceHref('overview',business)}>Onixus Workspace</Link><h1><img src="/brands/onixus-websites-icon-v1.png" alt="" width={32} height={32}/>Website builder</h1><nav aria-label="Website actions"><button onClick={()=>setPreview(v=>!v)}>{preview?(htmlSource!==null?'Edit HTML':'Edit website'):(htmlSource!==null?'View website':'Preview')}</button><button disabled={busy} onClick={()=>input.current?.click()}>Open project</button>{htmlSource!==null&&preview&&<button onClick={viewWebsite}>View website</button>}<button disabled={busy} onClick={()=>htmlInput.current?.click()}>Import HTML</button><button onClick={()=>exportFile('json')}>Download project</button><WorkspaceAppearance/><button aria-expanded={onyxOpen} aria-controls="website-onyx-panel" onClick={()=>setOnyxOpen(v=>!v)}>{onyxOpen?'Hide Onyx':'Show Onyx'}</button><button onClick={()=>exportFile('html')}>Export HTML</button></nav></header>
  <input ref={input} type="file" accept="application/json,.json" hidden onChange={e=>void importFile(e.target.files?.[0])}/>
  <input ref={htmlInput} type="file" accept=".html,.htm,text/html" hidden onChange={e=>void importHtml(e.target.files?.[0])}/>
  <details className="website-notice"><summary>Save to Workspace or download to keep your work</summary><p>Available in all plans. AI generation uses wallet credits. Save a private project copy, then review code and deployment through your connected tools. Hosting and domains use your chosen provider.</p></details>
  {notice&&<p className="website-message" role="status">{notice}</p>}{error&&<p className="website-message" role="alert">{error}</p>}
  <WebsiteProjects project={currentProject} onOpen={openProject} disabled={busy}/>{htmlSource===null&&<WebsitePublish site={site} workspaceId={business} disabled={busy}/>}<WebsiteLaunch source={currentSource} business={business} disabled={busy}/>
  <div className={`website-workbench${onyxOpen?'':' website-workbench-wide'}`}><aside id="website-onyx-panel" hidden={!onyxOpen} className="website-onyx-sidebar" aria-label="Onyx website assistant"><WebsiteOnyx source={currentSource} onResult={acceptOnyx} onBusy={setOnyxBusy}/></aside>
  <div ref={canvas} id="website-preview" tabIndex={-1} className="website-workbench-canvas">
  {htmlSource!==null?<section className="website-html-editor" aria-label="Imported HTML website"><header><h2>{htmlName}</h2><p>{interactive?'Interactive preview runs this file’s inline scripts in isolation. Workspace access, external assets, network requests, forms and popups remain blocked.':'Static preview does not run scripts or load external files. Export preserves your original HTML.'}</p>{hasScripts&&<><button disabled={onyxBusy} aria-pressed={interactive} onClick={()=>{setInteractive(value=>!value);setPreview(true);}}>{interactive?'Use static preview':'Enable interactive preview'}</button>{!interactive&&<p role="status">This file contains scripts. If the page is blank, enable interactive preview to render its app. This does not use AI credits.</p>}</>}{previousSource!==null&&<button disabled={onyxBusy} onClick={()=>{setHtmlSource(previousSource);setPreviousSource(null);setNotice('Previous HTML restored in this editor.');}}>Undo Onyx revision</button>}</header>{preview?<iframe title="Imported HTML preview" sandbox={interactive?'allow-scripts':''} referrerPolicy="no-referrer" srcDoc={htmlPreview}/>:<textarea aria-label="Website HTML source" value={htmlSource} maxLength={250000} spellCheck={false} disabled={onyxBusy} onChange={e=>setHtmlSource(e.target.value)}/>}</section>:
  <section className="website-site-editor" aria-label="Website editor">
   <div className="website-site-toolbar">
    <div className="website-device-toggle" role="group" aria-label="Preview size">{(['desktop','tablet','mobile'] as const).map(d=><button key={d} aria-pressed={device===d} onClick={()=>setDevice(d)}>{d[0].toUpperCase()+d.slice(1)}</button>)}</div>
    <form className="website-generate" onSubmit={e=>{e.preventDefault();void generateSite();}}><input value={startPrompt} disabled={siteTask.busy} maxLength={2000} placeholder="Describe the business and site to generate a fresh start (replaces current sections)…" onChange={e=>setStartPrompt(e.target.value)}/><button type="submit" disabled={siteTask.busy||!startPrompt.trim()}>{siteTask.busy?'Generating…':'Generate'}</button></form>
   </div>
   <p className="website-site-hint">Hover a section to regenerate, reorder or delete it. Click any headline or body text to edit it directly.</p>
   <WebsiteCanvas site={site} busy={busy} regenerating={regenerating} device={device} onEditField={editField} onRegenerate={regenerateSection} onMove={moveSection} onDelete={deleteSection}/>
  </section>}
  </div></div>
 </main>;
}
