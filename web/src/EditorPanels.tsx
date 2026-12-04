import {useEffect,useRef,useState,type CSSProperties,type PointerEvent as RPE,type RefObject} from 'react';
import {Upload,Trash2,Plus,Film,Music2,Maximize2,RotateCw,X,RotateCcw,Loader2,Check} from 'lucide-react';
import type {Settings,MediaLayer,MediaItem,Piece,Range,Job,CampaignRules} from './types';
import type {Segment} from './EditorTimeline';
import {Slide} from './LayerEditor';
import {layerSpan,CANVAS_DEFAULT,adjustLine} from './layers.mjs';
import {toOutput,clock} from './logic.mjs';

type Value=Partial<Settings>;
export type Canvas={x:number;y:number;w:number;bg:string};
export type Adjust={brightness:number;contrast:number;saturation:number};
const clamp=(v:number,a:number,b:number)=>Math.max(a,Math.min(b,v)),r4=(v:number)=>+v.toFixed(4),percent=(v:number)=>`${Math.round(v*100)}%`;
const mediaUrl=(file:string)=>`/api/media/${encodeURIComponent(file)}`;
export const ACCEPT='.png,.jpg,.jpeg,.webp,.gif,.mp4,.mov,.webm,.mkv,.m4v,.mp3,.wav,.m4a,.ogg,.flac,.aac';
export async function uploadMedia(file:File):Promise<MediaItem>{const f=new FormData();f.append('media',file);const r=await fetch('/api/media',{method:'POST',body:f}),d=await r.json().catch(()=>({}));if(!r.ok)throw new Error(d.error||`“${file.name}” could not be added`);return d;}

/** The media library: drop files here, then click one or drag it onto the timeline or the preview. */
export function MediaPanel({items,kinds,busy,onFiles,onUse,onRemove,children}:React.PropsWithChildren<{items:MediaItem[];kinds:string[];busy:boolean;onFiles:(f:File[])=>void;onUse:(m:MediaItem)=>void;onRemove:(m:MediaItem)=>void}>){
 const input=useRef<HTMLInputElement>(null),[over,setOver]=useState(false),shown=items.filter(m=>kinds.includes(m.kind)),sound=kinds[0]==='audio';
 return <div className="media-panel"><button type="button" className={`media-drop ${over?'over':''}`} disabled={busy} onClick={()=>input.current?.click()} onDragOver={e=>{e.preventDefault();setOver(true);}} onDragLeave={()=>setOver(false)} onDrop={e=>{e.preventDefault();e.stopPropagation();setOver(false);onFiles([...e.dataTransfer.files]);}}>{busy?<Loader2 className="spin" size={20}/>:<Upload size={20}/>}<strong>{busy?'Adding…':sound?'Drop sounds here, or browse':'Drop videos and pictures here, or browse'}</strong></button>
  <input ref={input} type="file" hidden multiple accept={ACCEPT} aria-label="Add media" onChange={e=>{onFiles([...(e.target.files||[])]);e.target.value='';}}/>
  {shown.length>0?<ul className={`media-grid ${sound?'sounds':''}`}>{shown.map(m=><li key={m.file} draggable onDragStart={e=>e.dataTransfer.setData('application/x-openclip-media',m.file)}>
   <button type="button" className="media-item" title={`Add ${m.name} at the playhead`} onClick={()=>onUse(m)}><span className="media-art">{m.kind==='image'?<img src={mediaUrl(m.file)} alt="" draggable={false} loading="lazy"/>:m.kind==='video'?<video src={`${mediaUrl(m.file)}#t=0.5`} muted preload="metadata"/>:<Music2 size={18}/>}{m.duration?<em>{clock(m.duration)}</em>:null}<i><Plus size={14}/></i></span><small>{m.name}</small></button>
   <button type="button" className="media-remove" aria-label={`Delete ${m.name} from your media`} onClick={()=>{if(window.confirm(`Delete “${m.name}” from your media? The copy in Clipster is removed; your original file stays.`))onRemove(m);}}><Trash2 size={12}/></button></li>)}</ul>:<p className="panel-note">{sound?'Your own music and sound effects show up here.':'B-roll, memes, logos and screenshots show up here for every project.'}</p>}{children}</div>;
}

/** A picture under the free layout: the clip itself, small and blurred, like the export's fill. */
export function BlurFill({video,filter=''}:{video:RefObject<HTMLVideoElement|null>;filter?:string}){
 const c=useRef<HTMLCanvasElement>(null);useEffect(()=>{const id=window.setInterval(()=>{const v=video.current,x=c.current;if(v?.videoWidth&&x){const s=Math.max(x.width/v.videoWidth,x.height/v.videoHeight);try{x.getContext('2d')?.drawImage(v,(x.width-v.videoWidth*s)/2,(x.height-v.videoHeight*s)/2,v.videoWidth*s,v.videoHeight*s);}catch{/* not ready */}}},120);return()=>window.clearInterval(id);},[video]);
 return <canvas ref={c} className="blur-fill" style={{filter:`${filter} blur(14px)`}} width={90} height={160} aria-hidden="true"/>;
}
/** Brightness and contrast exactly as the export computes them (adjustLine). */
export function AdjustFilter({adjust}:{adjust:Adjust}){const {slope,shift}=adjustLine(adjust);return <svg width="0" height="0" style={{position:'absolute'}} aria-hidden="true"><filter id="clip-adjust" colorInterpolationFilters="sRGB"><feComponentTransfer>{[0,1,2].map(i=>{const F=['feFuncR','feFuncG','feFuncB'][i] as 'feFuncR';return <F key={i} type="linear" slope={slope} intercept={shift}/>;})}</feComponentTransfer></filter></svg>;}

type Drag={kind:'move'|'size'|'turn';sx:number;sy:number;x:number;y:number;w:number;rotate:number;rect:DOMRect};
/** Drag, resize and turn one box on the preview; shares of the frame. */
function useBox(stage:RefObject<HTMLElement|null>,change:(p:{x?:number;y?:number;w?:number;rotate?:number})=>void,max:number){
 const d=useRef<Drag|null>(null);
 const down=(e:RPE,kind:Drag['kind'],v:{x:number;y:number;w:number;rotate?:number})=>{if(e.button)return;e.preventDefault();e.stopPropagation();(e.currentTarget as Element).setPointerCapture(e.pointerId);d.current={kind,sx:e.clientX,sy:e.clientY,x:v.x,y:v.y,w:v.w,rotate:v.rotate||0,rect:stage.current!.getBoundingClientRect()};};
 const move=(e:RPE)=>{const s=d.current;if(!s||Math.hypot(e.clientX-s.sx,e.clientY-s.sy)<2)return;e.stopPropagation();const cx=s.rect.left+s.x*s.rect.width,cy=s.rect.top+s.y*s.rect.height;
  if(s.kind==='move'){let x=clamp(s.x+(e.clientX-s.sx)/s.rect.width,-.5,1.5),y=clamp(s.y+(e.clientY-s.sy)/s.rect.height,-.5,1.5);if(Math.abs(x-.5)<.018)x=.5;if(Math.abs(y-.5)<.012)y=.5;change({x:r4(x),y:r4(y)});}
  else if(s.kind==='size')change({w:r4(clamp(s.w*Math.hypot(e.clientX-cx,e.clientY-cy)/(Math.hypot(s.sx-cx,s.sy-cy)||1),max===5?.2:.03,max))});
  else{let a=Math.atan2(e.clientX-cx,cy-e.clientY)*180/Math.PI+180;if(a>180)a-=360;for(const t of [-180,-90,0,90,180])if(Math.abs(a-t)<4)a=t;change({rotate:Math.round(a)});}};
 return {down,move,up:()=>{d.current=null;}};
}
/** The clip's own picture in the free layout: drag to move, corner to resize. */
export function CanvasStage({canvas,aspect,onChange}:{canvas:Canvas;aspect:number;onChange:(c:Canvas)=>void}){
 const stage=useRef<HTMLDivElement>(null),b=useBox(stage,p=>onChange({...canvas,...p}),5);
 return <div ref={stage} className="box-stage"><div className="box canvas-box" style={{left:`${canvas.x*100}%`,top:`${canvas.y*100}%`,width:`${canvas.w*100}%`,aspectRatio:String(aspect),transform:'translate(-50%,-50%)'}} title="Drag to move the video, corner to resize" onPointerDown={e=>b.down(e,'move',canvas)} onPointerMove={b.move} onPointerUp={b.up}><span className="stage-handle size" onPointerDown={e=>b.down(e,'size',canvas)}><Maximize2/></span></div></div>;
}

function MediaPlayer({l,o,span,playing,style}:{l:MediaLayer;o:number|null;span:{a:number;b:number}|null;playing:boolean;style?:CSSProperties}){
 const el=useRef<HTMLVideoElement&HTMLAudioElement>(null),inside=o!==null&&!!span&&o>=span.a-.02&&o<span.b,want=inside?Math.max(0,o!-span!.a)+l.from:0;
 useEffect(()=>{const m=el.current;if(!m)return;m.volume=Math.min(1,l.volume);const over=Number.isFinite(m.duration)&&want>=m.duration;if(inside&&playing&&!over){if(Math.abs(m.currentTime-want)>.25)m.currentTime=want;if(m.paused)m.play().catch(()=>{});}else{if(!m.paused)m.pause();if(inside&&Math.abs(m.currentTime-want)>.04)m.currentTime=want;}});
 return l.kind==='audio'?<audio ref={el} src={mediaUrl(l.file)} preload="auto"/>:<video ref={el} src={mediaUrl(l.file)} preload="auto" playsInline style={style}/>;
}
/** Added pictures, videos and sounds on the preview, in time with it. */
export function MediaStage({media,time,segments,clip,selected,playing,onSelect,onChange}:{media:MediaLayer[];time:number;segments:Segment[];clip:Range;selected:string|null;playing:boolean;onSelect:(id:string|null)=>void;onChange:(m:MediaLayer[],key?:string)=>void}){
 const stage=useRef<HTMLDivElement>(null),active=useRef(''),b=useBox(stage,p=>onChange(media.map(m=>m.id===active.current?{...m,...p}:m),`media-${active.current}`),3),o=toOutput(time,segments);
 return <div ref={stage} className="box-stage media-stage">{media.map(l=>{const span=layerSpan(l,segments,clip) as {a:number;b:number}|null,r=l.start===null?-1:l.start,inside=o!==null&&!!span&&o>=span.a-.02&&o<span.b&&(l.wrap||l.rel||l.end===null||(time>=r-.01&&time<l.end)),on=selected===l.id,start=(e:RPE,k:Drag['kind'])=>{active.current=l.id;onSelect(l.id);b.down(e,k,l);};
  if(l.kind==='audio')return <MediaPlayer key={l.id} l={l} o={o} span={span} playing={playing}/>;
  return <div key={l.id} className={`box ${on?'selected':''}`} hidden={!inside} style={{left:`${l.x*100}%`,top:`${l.y*100}%`,width:`${l.w*100}%`,aspectRatio:String(l.aspect),transform:`translate(-50%,-50%) rotate(${l.rotate}deg)`}} role="button" tabIndex={inside?0:-1} aria-label={`${l.name}. Drag to move`} onPointerDown={e=>start(e,'move')} onPointerMove={b.move} onPointerUp={b.up}>
   {l.kind==='image'?<img src={mediaUrl(l.file)} alt="" draggable={false} style={{opacity:l.opacity}}/>:<MediaPlayer l={l} o={o} span={span} playing={playing} style={{opacity:l.opacity}}/>}
   {on&&<><span className="stage-handle size" title="Drag to resize" onPointerDown={e=>start(e,'size')}><Maximize2/></span><span className="stage-handle turn" title="Drag to turn" onPointerDown={e=>start(e,'turn')}><RotateCw/></span><button type="button" className="stage-handle remove" aria-label="Remove" onPointerDown={e=>e.stopPropagation()} onClick={()=>{onChange(media.filter(m=>m.id!==l.id));onSelect(null);}}><X/></button></>}</div>;})}</div>;
}

export function MediaInspector({l,wide,onChange,onOrder}:{l:MediaLayer;wide:boolean;onChange:(p:Partial<MediaLayer>)=>void;onOrder:(by:1|-1)=>void}){
 const cover=Math.max(1,l.aspect/(wide?16/9:9/16));
 return <div className="layer-inspector"><h3>{l.kind==='audio'?<Music2 size={16}/>:<Film size={16}/>}{l.name}</h3>
  {l.kind!=='audio'&&<><div className="layers-add"><button type="button" className="secondary small" onClick={()=>onChange({x:.5,y:.5,w:r4(Math.min(3,cover)),rotate:0})}>Fill the screen</button><button type="button" className="secondary small" onClick={()=>onChange({x:.5,y:.5,w:r4(Math.min(1,l.aspect/(wide?16/9:9/16))),rotate:0})}>Fit</button><button type="button" className="secondary small" onClick={()=>onOrder(1)}>Bring forward</button><button type="button" className="secondary small" onClick={()=>onOrder(-1)}>Send back</button></div>
  <Slide label="Size" value={l.w} min={.03} max={3} step={.01} show={percent} onChange={w=>onChange({w})}/><Slide label="Turn" value={l.rotate} min={-180} max={180} step={1} show={v=>`${v}°`} onChange={rotate=>onChange({rotate})}/><Slide label="Opacity" value={l.opacity} min={.05} max={1} step={.05} show={percent} onChange={opacity=>onChange({opacity})}/></>}
  {l.kind!=='image'&&<><Slide label="Volume" value={l.volume} min={0} max={2} step={.05} show={percent} onChange={volume=>onChange({volume})}/><Slide label="Skip at the start" value={l.from} min={0} max={Math.max(30,l.from)} step={.1} show={v=>`${v.toFixed(1)} s`} onChange={from=>onChange({from})}/></>}
 </div>;
}
export function PieceInspector({piece,index,count,onChange,onMove}:{piece:Piece;index:number;count:number;onChange:(p:Partial<Piece>)=>void;onMove:(by:1|-1)=>void}){
 return <div className="layer-inspector"><h3><Film size={16}/>Piece {index+1} of {count}</h3><Slide label="Speed" value={piece.speed} min={.25} max={4} step={.05} show={v=>`${v.toFixed(2)}×`} onChange={speed=>onChange({speed})}/><div className="layers-add">{[.5,1,1.5,2].map(v=><button type="button" key={v} className={piece.speed===v?'primary small':'secondary small'} onClick={()=>onChange({speed:v})}>{v}×</button>)}</div><div className="layers-add"><button type="button" className="secondary small" disabled={index===0} onClick={()=>onMove(-1)}>Move earlier</button><button type="button" className="secondary small" disabled={index===count-1} onClick={()=>onMove(1)}>Move later</button></div><p className="panel-note">{((piece.end-piece.start)/piece.speed).toFixed(1)} s on screen.</p></div>;
}

const LAYOUTS:[string,string][]=[['free','Free: move it yourself'],['center','Fill the screen'],['face','Follow the face'],['fit','Whole video, blurred fill'],['letterbox','Black bars'],['editorial','White canvas'],['stack','Facecam + gameplay']];
export function LayoutPanel({value,wide,sourceAspect,onChange}:{value:Value;wide:boolean;sourceAspect:number;onChange:(v:Value)=>void}){
 const canvas=(value.canvas||CANVAS_DEFAULT) as Canvas,framing=String(value.framing||'center'),frame=wide?16/9:9/16,set=(p:Partial<Canvas>)=>onChange({...value,framing:'free',faceTrack:false,canvas:{...canvas,...p}});
 return <div className="layers-panel"><div className="layout-grid" role="radiogroup" aria-label="Layout">{LAYOUTS.filter(([id])=>!wide||['free','fit'].includes(id)).map(([id,name])=><button type="button" role="radio" key={id} aria-checked={framing===id} className={framing===id?'chosen':''} onClick={()=>onChange({...value,framing:id,faceTrack:id==='face',...(id==='free'?{canvas}:{})})}><i className={`layout-art is-${id}`}><b/></i>{name}</button>)}</div>
  {framing==='free'&&<><p className="panel-note">Drag the video on the preview to move it; pull its corner to resize.</p><Slide label="Video size" value={canvas.w} min={.2} max={5} step={.01} show={percent} onChange={w=>set({w})}/><div className="layers-add"><button type="button" className="secondary small" onClick={()=>set({x:.5,y:.5,w:r4(Math.min(1,sourceAspect/frame))})}>Fit</button><button type="button" className="secondary small" onClick={()=>set({x:.5,y:.5,w:r4(Math.min(5,Math.max(1,sourceAspect/frame)))})}>Fill</button><button type="button" className="secondary small" onClick={()=>set({x:.5,y:r4(Math.min(1,frame/sourceAspect)/2)})}>Top</button><button type="button" className="secondary small" onClick={()=>set({x:.5,y:r4(1-Math.min(1,frame/sourceAspect)/2)})}>Bottom</button></div>
   <div className="layer-grid"><label><span className="field-label">Background</span><select aria-label="Background" value={canvas.bg==='blur'?'blur':'color'} onChange={e=>set({bg:e.target.value==='blur'?'blur':'#000000'})}><option value="blur">Blurred video</option><option value="color">Color</option></select></label>{canvas.bg!=='blur'&&<label><span className="field-label">Background color</span><input type="color" aria-label="Background color" value={canvas.bg} onChange={e=>set({bg:e.target.value})}/></label>}</div></>}</div>;
}
export function AdjustPanel({value,onChange}:{value:Value;onChange:(v:Value)=>void}){
 const a=(value.adjust||{brightness:0,contrast:0,saturation:0}) as Adjust,set=(p:Partial<Adjust>)=>onChange({...value,adjust:{...a,...p}}),show=(v:number)=>String(Math.round(v*100));
 return <div className="layers-panel"><Slide label="Brightness" value={a.brightness} min={-1} max={1} step={.02} show={show} onChange={brightness=>set({brightness})}/><Slide label="Contrast" value={a.contrast} min={-1} max={1} step={.02} show={show} onChange={contrast=>set({contrast})}/><Slide label="Saturation" value={a.saturation} min={-1} max={1} step={.02} show={show} onChange={saturation=>set({saturation})}/><Slide label="Clip sound" value={Number(value.clipVolume??1)} min={0} max={2} step={.05} show={percent} onChange={clipVolume=>onChange({...value,clipVolume})}/>{!!value.adjust&&<button type="button" className="text-button" onClick={()=>onChange({...value,adjust:null})}><RotateCcw size={14}/>Reset colors</button>}</div>;
}

/** Campaign rules for the project (optional), checked against this clip as far as a computer can; the rest is ticked by hand. */
export function RulesPanel({job,length,wide,description,checks,onChecks,onSaved}:{job:Job;length:number;wide:boolean;description:string;checks:string[];onChecks:(c:string[])=>void;onSaved:(j:Job)=>void}){
 const saved=String(job.options.campaign||''),[on,setOn]=useState(!!saved),[text,setText]=useState(saved),[busy,setBusy]=useState(false),[error,setError]=useState(''),rules=job.campaign?.rules as CampaignRules|undefined;
 async function save(next:string){setBusy(true);setError('');try{const r=await fetch(`/api/jobs/${job.id}/campaign`,{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({text:next})}),d=await r.json();if(!r.ok)throw new Error(d.error);onSaved(d);}catch(e){setError((e as Error).message);}finally{setBusy(false);}}
 const auto:[string,boolean][]=rules?[...(rules.minSeconds?[[`At least ${rules.minSeconds} s (now ${length.toFixed(0)} s)`,length>=rules.minSeconds-.5] as [string,boolean]]:[]),...(rules.maxSeconds?[[`At most ${rules.maxSeconds} s (now ${length.toFixed(0)} s)`,length<=rules.maxSeconds+.5] as [string,boolean]]:[]),...(rules.format!=='any'?[[rules.format==='vertical'?'Vertical 9:16':'Horizontal 16:9',wide===(rules.format==='horizontal')] as [string,boolean]]:[]),...[...rules.requiredHashtags,...rules.requiredMentions].map(t=>[`${t} in the description`,description.toLowerCase().includes(t.toLowerCase())] as [string,boolean])]:[];
 const manual=rules?[...rules.mustShow,...rules.avoid,...(rules.titleRules?[rules.titleRules]:[])]:[];
 return <div className="layers-panel rules-panel"><label className="check-option"><input type="checkbox" checked={on} disabled={busy} onChange={e=>{setOn(e.target.checked);if(!e.target.checked&&saved)save('');}}/>Use campaign rules (optional)</label>
  {on&&<><textarea aria-label="Campaign rules" rows={8} maxLength={6000} value={text} placeholder={'One rule per line, or paste the whole brief:\n20-45 seconds, vertical\nShow the new boss fight\nNo swearing\n#YourGame @yourgame'} onChange={e=>setText(e.target.value)}/><button type="button" className="primary" disabled={busy||!text.trim()||text.trim()===saved} onClick={()=>save(text)}>{busy?<Loader2 className="spin" size={15}/>:<Check size={15}/>}Save rules for this project</button></>}
  {error&&<p role="alert" className="trim-warning">{error}</p>}
  {on&&rules&&<><h3>{rules.name}</h3>{auto.length>0&&<ul className="rule-list">{auto.map(([t,ok])=><li key={t} className={ok?'ok':'no'}>{ok?<Check size={15}/>:<X size={15}/>}{t}</li>)}</ul>}{manual.length>0&&<><p className="panel-note">Tick these yourself after watching the clip:</p>{manual.map(t=><label className="check-option" key={t}><input type="checkbox" checked={checks.includes(t)} onChange={e=>onChecks(e.target.checked?[...checks,t]:checks.filter(c=>c!==t))}/>{t}</label>)}</>}</>}
 </div>;
}
