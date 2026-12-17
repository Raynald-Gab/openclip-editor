import {useEffect,useRef,useState} from 'react';
import {Save,Trash2,Download,Upload,Plus,X,Cpu,RotateCcw,Loader2,Minus} from 'lucide-react';
import type {Settings,EditTemplate,Range,CaptionLook,HookLook} from './types';
import {Slide} from './LayerEditor';
import {LAYER_FONTS,styledCaptions,toTemplateLayers} from './layers.mjs';
import captionStyles from '../../presets/captions.json';

type Value=Partial<Settings>;
export const CAPTION_STYLES=captionStyles as unknown as Record<string,Record<string,unknown>>;
/** ASS colour (&H00BBGGRR&) to #rrggbb. */
export const cssColor=(ass:unknown,fallback='#ffffff')=>{const m=/&H[0-9A-F]{2}([0-9A-F]{2})([0-9A-F]{2})([0-9A-F]{2})&/i.exec(String(ass||''));return m?`#${m[3]}${m[2]}${m[1]}`.toLowerCase():fallback;};
/** Hook title defaults per caption style (server/captions.mjs TITLE_FONTS). */
export const hookDefaults=(style:string)=>({'comic-word':{font:'luckiest',size:118,upper:true},'meme-phrase':{font:'montserrat-black',size:88,upper:true},impact:{font:'anton',size:156,upper:true},gaming:{font:'anton',size:156,upper:true}}[style]||{font:'montserrat-black',size:122,upper:false});
const Field=({label,children}:React.PropsWithChildren<{label:string}>)=><label><span className="field-label">{label}</span>{children}</label>;
const Pick=({label,value,options,onChange}:{label:string;value:string;options:[string,string][];onChange:(v:string)=>void})=><Field label={label}><select aria-label={label} value={value} onChange={e=>onChange(e.target.value)}>{options.map(([id,name])=><option key={id} value={id}>{name}</option>)}</select></Field>;
const Colour=({label,value,onChange}:{label:string;value:string;onChange:(v:string)=>void})=><Field label={label}><input type="color" aria-label={label} value={value} onChange={e=>onChange(e.target.value)}/></Field>;
const Check=({label,on,onChange}:{label:string;on:boolean;onChange:(v:boolean)=>void})=><label className="check-option"><input type="checkbox" checked={on} onChange={e=>onChange(e.target.checked)}/>{label}</label>;

/** Caption size as a share of the template's own size: 50–250%. The export and the preview apply it the same way. */
export function CaptionSize({value,onChange}:{value:number;onChange:(v:number)=>void}){
 const to=(v:number)=>onChange(Math.round(Math.min(2.5,Math.max(.5,v))*100)/100);
 return <div className="caption-size"><Slide label="Caption size" value={value} min={.5} max={2.5} step={.05} show={v=>`${Math.round(v*100)}%`} onChange={to}/>
  <span className="caption-size-steps"><button type="button" className="icon-button small" aria-label="Smaller captions" disabled={value<=.5} onClick={()=>to(value-.1)}><Minus size={14}/></button><button type="button" className="icon-button small" aria-label="Bigger captions" disabled={value>=2.5} onClick={()=>to(value+.1)}><Plus size={14}/></button>{Math.abs(value-1)>.001&&<button type="button" className="text-button" onClick={()=>onChange(1)}><RotateCcw size={13}/>100%</button>}</span></div>;
}
/** Every look setting a template has: captions, hook, layout, colour and meme effects. */
/** Caption size, colors, outline, shadow, box and highlight: in the editor's Captions tab and under Templates → Customize. */
export function CaptionLookControls({value,style,onChange}:{value:Value;style:string;onChange:(v:Value)=>void}){
 const cap=(value.captionLook||{}) as CaptionLook,now=styledCaptions(CAPTION_STYLES[style]||CAPTION_STYLES.clean,value.captionLook) as Record<string,unknown>;
 const setCap=(p:CaptionLook)=>onChange({...value,captionLook:{...cap,...p}}),set=(p:Value)=>onChange({...value,...p}),n=(k:string,d=0)=>Number(now[k]??d),rule=String(now.colorRule||'active');
 const palette=(cap.palette||((now.palette as string[])||[now.active as string]).map(c=>cssColor(c))) as string[],caseNow=String(now.case||(now.uppercase?'upper':'none'));
 return <><div className="layer-grid">
   <CaptionSize value={Number(value.captionScale)||1} onChange={captionScale=>set({captionScale})}/>
   <Slide label="Words at a time" value={n('maxWords',3)} min={1} max={8} step={1} onChange={maxWords=>setCap({maxWords})}/>
   <Pick label="Lines" value={String(n('lines',1))} options={[['1','One line'],['2','Two lines']]} onChange={v=>setCap({lines:Number(v)})}/>
   <Pick label="Letters" value={caseNow} options={[['none','As spoken'],['upper','ALL CAPS'],['lower','all lowercase']]} onChange={v=>setCap({case:v as CaptionLook['case']})}/>
   <Colour label="Caption color" value={cssColor(now.inactive)} onChange={color=>setCap({color})}/>
   <Pick label="Highlight" value={['active','alternate','cycle','keywords'].includes(rule)?rule:'active'} options={[['active','The word being said'],['keywords','Key words'],['alternate','Alternate colors'],['cycle','Random colors']]} onChange={v=>setCap({colorRule:v as CaptionLook['colorRule']})}/>
   <Slide label="Outline" value={n('outline')} min={0} max={24} step={1} onChange={outline=>setCap({outline})}/>
   <Colour label="Outline color" value={cssColor(now.outlineColor,'#000000')} onChange={outlineColor=>setCap({outlineColor})}/>
   <Slide label="Shadow" value={n('shadow')} min={0} max={24} step={1} onChange={shadow=>setCap({shadow})}/>
   <Colour label="Shadow color" value={cssColor(now.shadowColor,'#000000')} onChange={shadowColor=>setCap({shadowColor})}/>
   <Slide label="Glow" value={n('glow')} min={0} max={30} step={1} onChange={glow=>setCap({glow})}/>
   <Slide label="Letter spacing" value={n('spacing')} min={-6} max={30} step={1} onChange={spacing=>setCap({spacing})}/>
   <Check label="Box behind captions" on={now.boxStyle==='solid'} onChange={v=>setCap({boxStyle:v?'solid':'none'})}/>
   {now.boxStyle==='solid'&&<><Colour label="Box color" value={cssColor(now.boxColor,'#000000')} onChange={boxColor=>setCap({boxColor})}/><Slide label="Box padding" value={n('boxPad',12)} min={0} max={50} step={1} onChange={boxPad=>setCap({boxPad})}/></>}
  </div>
  {rule!=='active'&&<div className="palette"><span className="field-label">Colors</span>{palette.map((c,i)=><span key={i}><input type="color" aria-label={`Color ${i+1}`} value={c} onChange={e=>setCap({palette:palette.map((x,k)=>k===i?e.target.value:x)})}/>{palette.length>1&&<button type="button" aria-label={`Remove color ${i+1}`} onClick={()=>setCap({palette:palette.filter((_,k)=>k!==i)})}><X size={11}/></button>}</span>)}{palette.length<8&&<button type="button" className="icon-button small" aria-label="Add a color" onClick={()=>setCap({palette:[...palette,'#ffffff']})}><Plus size={14}/></button>}</div>}
  {!!value.captionLook&&<button type="button" className="text-button" onClick={()=>set({captionLook:null})}><RotateCcw size={14}/>Back to the caption style’s look</button>}</>;
}

export function StudioControls({value,style,onChange}:{value:Value;style:string;onChange:(v:Value)=>void}){
 const hook=(value.hookLook||{}) as HookLook,now=styledCaptions(CAPTION_STYLES[style]||CAPTION_STYLES.clean,value.captionLook) as Record<string,unknown>,def=hookDefaults(style);
 const setHook=(p:HookLook)=>onChange({...value,hookLook:{...hook,...p}}),set=(p:Value)=>onChange({...value,...p});
 return <div className="studio">
  <details open><summary>Captions</summary><CaptionLookControls value={value} style={style} onChange={onChange}/></details>
  <details><summary>On-screen hook</summary><div className="layer-grid">
   <Pick label="Hook font" value={hook.font||def.font} options={LAYER_FONTS.map(f=>[f.id,f.name] as [string,string])} onChange={font=>setHook({font})}/>
   <Slide label="Hook size" value={hook.size||def.size} min={40} max={260} step={2} onChange={size=>setHook({size})}/>
   <Colour label="Hook color" value={hook.color||'#ffffff'} onChange={color=>setHook({color})}/>
   <Colour label="Accent word" value={hook.accentColor||(/^#/.test(String(value.accentColor))?String(value.accentColor):cssColor(now.active))} onChange={accentColor=>setHook({accentColor})}/>
   <Slide label="Hook outline" value={hook.outline??8} min={0} max={24} step={1} onChange={outline=>setHook({outline})}/>
   <Colour label="Hook outline color" value={hook.outlineColor||'#000000'} onChange={outlineColor=>setHook({outlineColor})}/>
   <Slide label="Hook shadow" value={hook.shadow??5} min={0} max={24} step={1} onChange={shadow=>setHook({shadow})}/>
   <Slide label="Height on screen" value={hook.y??.13} min={.02} max={.9} step={.01} show={v=>`${Math.round(v*100)}%`} onChange={y=>setHook({y})}/>
   <Pick label="Entrance" value={String(value.hookReveal||'pop')} options={[['pop','Pop'],['typewriter','Typewriter']]} onChange={hookReveal=>set({hookReveal})}/>
   <Check label="Hook in ALL CAPS" on={hook.upper??def.upper} onChange={upper=>setHook({upper})}/>
  </div>{!!value.hookLook&&<button type="button" className="text-button" onClick={()=>set({hookLook:null})}><RotateCcw size={14}/>Back to the template’s hook</button>}</details>
  <details><summary>Layout, color and watermark</summary><div className="layer-grid">
   <Pick label="Framing" value={String(value.framing||'center')} options={[['center','Center crop'],['face','Follow a face'],['fit','Whole picture, blurred fill'],['letterbox','Black bars'],['editorial','White canvas'],['stack','Facecam + gameplay']]} onChange={framing=>set({framing,faceTrack:framing==='face'})}/>
   {value.framing==='letterbox'&&<Pick label="Black bars shape" value={String(value.letterboxAspect||'3:4')} options={[['3:4','3:4 · thin bars'],['4:5','4:5 · thick bars']]} onChange={letterboxAspect=>set({letterboxAspect})}/>}
   {value.framing==='stack'&&<><Pick label="Facecam layout" value={String(value.stackStyle||'panels')} options={[['panels','Two panels'],['card','Glowing card']]} onChange={v=>set({stackStyle:v as 'panels'|'card'})}/><Pick label="Reaction zooms" value={String(value.camTakeover||'off')} options={[['off','Off'],['zoom','Zoom on the face']]} onChange={camTakeover=>set({camTakeover})}/></>}
   <Pick label="Color grade" value={String(value.grade||'none')} options={[['none','None'],['vivid','Vivid'],['mono-peaks','Black and white on peaks']]} onChange={grade=>set({grade})}/>
   <Colour label="Flash color" value={/^#/.test(String(value.flashColor))?String(value.flashColor):'#ffffff'} onChange={v=>set({flashColor:v as `#${string}`})}/>
   <Field label="Watermark"><input aria-label="Watermark" maxLength={32} placeholder="@yourname" value={String(value.watermark||'')} onChange={e=>set({watermark:e.target.value.replace(/[{}\\]/g,'')})}/></Field>
   <Slide label="Watermark height" value={Number(value.watermarkY??.82)} min={.5} max={.95} step={.01} show={v=>`${Math.round(v*100)}%`} onChange={watermarkY=>set({watermarkY})}/>
  </div></details>
  <details><summary>Meme effects</summary><div className="layer-grid">{([['revealFx','Freeze and boom at the payoff'],['cutFlash','Flash on jump cuts'],['tintFlashes','Color tints on shouted words'],['actionLabels','*ACTION* labels'],['skullEnding','Skull ending'],['autoEffects','Automatic zooms and accents']] as const).map(([k,label])=><Check key={k} label={label} on={k==='autoEffects'?value[k]!==false:!!value[k]} onChange={v=>set({[k]:v})}/>)}</div></details>
 </div>;
}

async function call(url:string,method:string,body?:unknown){const r=await fetch(url,{method,headers:{'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined}),d=await r.json().catch(()=>({}));if(!r.ok)throw new Error(d.error||`Request failed (${r.status})`);return d;}
/** Keep the current edit as a template of your own; update, rename, delete, export or import one. */
export function TemplateManager({value,style,templates,clip,onChange,onTemplates}:{value:Value;style:string;templates:EditTemplate[];clip?:Range;onChange:(v:Value)=>void;onTemplates:()=>Promise<void>}){
 const current=templates.find(t=>t.id===value.editTemplate),mine=current?.custom?current:null,[name,setName]=useState(''),[busy,setBusy]=useState(false),[note,setNote]=useState(''),file=useRef<HTMLInputElement>(null);
 useEffect(()=>setName(mine?.name||''),[mine?.id]);
 const layers=(k:'textLayers'|'momentFrames')=>clip?toTemplateLayers((value[k]||[]) as unknown[],clip.start,clip.end):(value[k]||[]);
 const body=()=>({name:name.trim(),base:mine?mine.base:current?.id,settings:{...value,style,textLayers:layers('textLayers'),momentFrames:layers('momentFrames')}});
 async function act(work:()=>Promise<string>){setBusy(true);setNote('');try{setNote(await work());}catch(e){setNote((e as Error).message);}finally{setBusy(false);}}
 const save=(id?:string)=>act(async()=>{const t=await call(id?`/api/my-templates/${id}`:'/api/my-templates',id?'PUT':'POST',body()) as EditTemplate;await onTemplates();onChange({...value,style,editTemplate:t.id});return id?`Updated “${t.name}”.`:`Saved “${t.name}”. Find it under My templates.`;});
 const remove=()=>{if(!mine||!window.confirm(`Delete the template “${mine.name}”? Clips already made with it keep their look.`))return;act(async()=>{await call(`/api/my-templates/${mine.id}`,'DELETE');onChange({...value,editTemplate:'custom'});await onTemplates();return 'Template deleted.';});};
 const download=()=>{const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify({openclipTemplate:1,...body(),name:name.trim()||current?.name||'My template'},null,2)],{type:'application/json'}));a.download=`${(name.trim()||current?.name||'template').replace(/[^\w-]+/g,'-').toLowerCase()}.json`;a.click();URL.revokeObjectURL(a.href);};
 const load=(f?:File)=>{if(f)act(async()=>{let d;try{d=JSON.parse(await f.text());}catch{throw new Error('That file isn’t a template.');}if(!d?.openclipTemplate)throw new Error('That file isn’t an Clipster template.');const t=await call('/api/my-templates','POST',{name:d.name,base:d.base,settings:d.settings});await onTemplates();return `Imported “${t.name}”. Choose it under My templates.`;});};
 return <section className="template-manager" aria-label="My templates"><label><span className="field-label">Template name</span><input aria-label="Template name" maxLength={40} value={name} placeholder="e.g. My Roblox edit" onChange={e=>setName(e.target.value)}/></label>
  <div className="layers-add">{mine&&<button type="button" className="primary" disabled={busy||!name.trim()} onClick={()=>save(mine.id)}>{busy?<Loader2 className="spin" size={15}/>:<Save size={15}/>}Update template</button>}<button type="button" className={mine?'secondary':'primary'} disabled={busy||!name.trim()} onClick={()=>save()}><Plus size={15}/>Save as new template</button><button type="button" className="secondary" onClick={download}><Download size={15}/>Export</button><button type="button" className="secondary" disabled={busy} onClick={()=>file.current?.click()}><Upload size={15}/>Import</button>{mine&&<button type="button" className="secondary" disabled={busy} onClick={remove}><Trash2 size={15}/>Delete</button>}</div>
  <input ref={file} type="file" accept=".json,application/json" hidden aria-label="Template file" onChange={e=>{load(e.target.files?.[0]);e.target.value='';}}/>
  {note?<p role="status">{note}</p>:<small>Saves every setting here, plus your text layers and framing moments.</small>}</section>;
}

type Hardware={mode:'auto'|'cpu';load?:'light'|'full';locked:boolean;cores:number;encoder:string|null;speech:{cuda:boolean;libraries:boolean};slots:number};
/** Top bar: what does the work, the CPU alone or CPU and GPU together. */
export function HardwareSwitch(){
 const [hw,setHw]=useState<Hardware|null>(null),[error,setError]=useState('');
 useEffect(()=>{call('/api/hardware','GET').then(setHw).catch(()=>{});},[]);if(!hw)return null;
 const gpu=!!hw.encoder||hw.speech.cuda,speech=hw.mode==='cpu'||!hw.speech.cuda?'CPU':hw.speech.libraries?'GPU (NVIDIA)':'CPU. Run npm run setup:gpu to use your NVIDIA card';
 const title=error||`Video encoding: ${hw.mode==='auto'&&hw.encoder?hw.encoder:'CPU'}\nSpeech recognition: ${speech}\nClips edited at once: ${hw.slots}\nLoad: ${hw.load==='full'?'full speed':'easy on the computer (low priority)'}${hw.locked?'\nSet by OPENCLIP_DEVICE in .env':''}`;
 return <label className="hardware-switch" title={title}><Cpu size={15}/><select aria-label="Processing" value={hw.mode} disabled={hw.locked||!gpu} onChange={e=>call('/api/hardware','PUT',{mode:e.target.value}).then(d=>{setHw(d);setError('');}).catch(x=>setError(x.message))}><option value="auto">{gpu?'CPU + GPU':'CPU (no GPU found)'}</option><option value="cpu">CPU only</option></select>
  <select aria-label="Computer load" title={hw.load==='full'?'Full speed: all cores, two clips at once. The computer can feel slow while it works.':'Easy on my computer: one clip at a time at low priority, so games and the browser stay smooth. A little slower.'} value={hw.load||'light'} onChange={e=>call('/api/hardware','PUT',{load:e.target.value}).then(d=>{setHw(d);setError('');}).catch(x=>setError(x.message))}><option value="light">Easy on my computer</option><option value="full">Full speed</option></select></label>;
}
