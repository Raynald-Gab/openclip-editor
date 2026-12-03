// Your own edit templates: every setting of an edit (captions, hook, framing, effects, text layers) saved under a name.
// Kept in work/my-templates.json and added to EDIT_TEMPLATES, so everything that takes a template takes these too.
import fs from 'node:fs';import path from 'node:path';import {randomUUID} from 'node:crypto';
import {EDIT_TEMPLATES,captionFont} from './templates.mjs';import {validateOptions} from './options.mjs';import {writeJsonAtomic} from './atomic.mjs';import {LAYER_KEYS} from '../web/src/layers.mjs';
/** What a template remembers. Left out: the words and spots of one particular clip (hook text, context, crops, camera boxes). */
export const TEMPLATE_KEYS=['style','font','accentColor','captionPosition','captionX','captionY','captionLook','hookLook','motionIntensity','punchIn','punchInterval','punchZoom','progressBar','hookEnabled','hookDuration','titleMode','seriesLabel','framing','faceTrack','threshold','captionsEnabled','captionReveal','captionOffsetMs','vfx','soundEffects','soundVolume','autoEffects','coldOpen','coldOpenSeconds','loopEnding','profanityAudio','letterboxAspect','watermark','watermarkY','flashColor','grade','revealFx','cutFlash','tintFlashes','skullEnding','actionLabels','hookReveal','hookPosition','keepPauses','stackSplit','camTakeover','stackStyle','rawClip','canvas','adjust',...LAYER_KEYS];
const fail=(message,status=400)=>Object.assign(new Error(message),{status});
export class MyTemplates{
 constructor(root){this.file=path.join(root,'my-templates.json');this.reload();}
 list(){return EDIT_TEMPLATES.filter(t=>t.custom);}
 /** Swap this computer's own templates into the shared list; one that no longer validates is skipped, not fatal. */
 reload(){
  let saved=[];try{saved=JSON.parse(fs.readFileSync(this.file,'utf8'));}catch{/* none yet */}
  for(let i=EDIT_TEMPLATES.length-1;i>=0;i--)if(EDIT_TEMPLATES[i].custom)EDIT_TEMPLATES.splice(i,1);
  for(const t of Array.isArray(saved)?saved:[])try{EDIT_TEMPLATES.push(this.build(t,t.id));}catch(e){console.warn(`My templates: skipped ${t?.name}: ${e.message}`);}
 }
 build(input,id){
  const name=String(input?.name||'').trim();if(!name||name.length>40)throw fail('Give the template a name of 1–40 characters');if(!/^my-[\w-]{1,40}$/.test(String(id)))throw fail('Invalid template');
  if(!input.settings||typeof input.settings!=='object'||Array.isArray(input.settings))throw fail('The template has no settings');
  let all;const base=EDIT_TEMPLATES.find(t=>t.id===input.base&&!t.custom)||null;try{all=validateOptions({...base?.settings,...input.settings,editTemplate:'custom'});}catch(e){throw fail(e.message);}
  const settings=Object.fromEntries(TEMPLATE_KEYS.map(k=>[k,all[k]]));for(const k of LAYER_KEYS)settings[k]=settings[k].filter(l=>l.rel);
  return {id,name,custom:true,category:'My template',description:String(input.description||'').trim().slice(0,200)||(base?`Your own version of ${base.name}.`:'Your own edit.'),sample:base?.sample||'MY OWN EDIT',accent:settings.accentColor==='auto'?base?.accent||'#ffe36c':settings.accentColor,fontFamily:captionFont(settings.font)||base?.fontFamily||'Montserrat Black',base:base?.id||null,requiresCompilation:false,...(base?.group?{group:base.group}:{}),...(base?.moment?{moment:base.moment}:{}),...(base?.metadata?{metadata:base.metadata}:{}),settings};
 }
 write(list){writeJsonAtomic(this.file,list.map(({id,name,description,base,settings})=>({id,name,description,base,settings})));this.reload();}
 save(input,id=null){
  const list=this.list(),old=list.find(t=>t.id===id);if(id&&!old)throw fail('Template not found',404);if(!id&&list.length>=60)throw fail('Keep up to 60 templates of your own; delete one first');
  const next=this.build({...(old?{name:old.name,description:old.description,base:old.base,settings:old.settings}:{}),...input},id||`my-${randomUUID().slice(0,8)}`);
  this.write(old?list.map(t=>t.id===id?next:t):[...list,next]);return next;
 }
 remove(id){const list=this.list();if(!list.some(t=>t.id===id))throw fail('Template not found',404);this.write(list.filter(t=>t.id!==id));}
}
export function registerMyTemplates(app,root){
 const mine=new MyTemplates(root);
 app.get('/api/my-templates',(req,res)=>res.json(mine.list()));
 app.post('/api/my-templates',(req,res)=>res.status(201).json(mine.save(req.body)));
 app.put('/api/my-templates/:id',(req,res)=>res.json(mine.save(req.body,req.params.id)));
 app.delete('/api/my-templates/:id',(req,res)=>{mine.remove(req.params.id);res.json({deleted:true});});
 return mine;
}
