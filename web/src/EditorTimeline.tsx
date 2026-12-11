import {useEffect,useLayoutEffect,useMemo,useRef,useState,type PointerEvent as RPE,type RefObject} from 'react';
import {Scissors,Trash2,ZoomIn,ZoomOut,Type,Crop,Image as ImageIcon,Film,Music2,SkipBack,Play,Pause} from 'lucide-react';
import type {Range,TextLayer,FrameMoment,MediaLayer,Piece,Effect} from './types';
import {clock,toOutput,toSource,outputLength} from './logic.mjs';
import {layerSpan} from './layers.mjs';
import {EFFECT_INFO} from './EffectsLane';

export type Segment=Range&{outStart:number;part?:boolean;piece?:number;speed?:number};
type Layer=TextLayer|FrameMoment|MediaLayer;
export type Pick={type:'layer'|'fx'|'piece';id:string}|null;
const clamp=(v:number,a:number,b:number)=>Math.max(a,Math.min(b,v)),r2=(v:number)=>+v.toFixed(2),r3=(v:number)=>+v.toFixed(3);
const lengthOf=(s:Segment)=>(s.end-s.start)/(s.speed||1);
export const isMedia=(l:Layer):l is MediaLayer=>'file' in l;
/** The clip's own footage as editable pieces, in play order. */
export const piecesOf=(segments:Segment[]):Piece[]=>segments.filter(s=>!s.part).map(s=>({start:r3(s.start),end:r3(s.end),speed:s.speed||1}));
/** Go to an output time. A hair inside the piece, so a shared edge never points at the piece before it. */
export function seekOutput(video:HTMLVideoElement|null,o:number,segments:Segment[]){if(video&&segments.length)video.currentTime=toSource(clamp(o,0,outputLength(segments)-.01),segments)+.002;}
/** A bar's output range as layer times. Across reordered footage the end can lie earlier in the source than the start (`wrap`). */
export function timesFor(l:Layer,a:number,b:number,segments:Segment[]){
 const start=r3(toSource(a+1e-4,segments)),end=r3(toSource(b-1e-4,segments)),i=segments.findIndex(s=>a<s.outStart+lengthOf(s)-.001),j=segments.findIndex(s=>b-.001<s.outStart+lengthOf(s));
 const between=segments.slice(Math.max(0,i),(j<0?segments.length:j+1)),mixed=between.some((s,k)=>k>0&&s.start<between[k-1].end-.01);
 if(!mixed)return {rel:undefined,wrap:undefined,start,end:Math.max(end,r2(start+.1))};
 return 'layout' in l?{rel:undefined,start,end:Math.max(r2(between[0].end),r2(start+.1))}:{rel:undefined,wrap:true,start,end};
}

/** Small pictures of the source for the main track, read from a second copy of the video. */
function useFilm(src:string,segments:Segment[],aspect:number){
 const [shots,setShots]=useState<Record<number,string>>({}),have=useRef<Record<number,string>>({}),first=Math.floor(Math.min(...segments.map(s=>s.start))),last=Math.ceil(Math.max(...segments.map(s=>s.end))),step=Math.max(1,Math.ceil((last-first)/45));
 useEffect(()=>{
  if(!src||!Number.isFinite(first))return;const v=document.createElement('video'),c=document.createElement('canvas');c.height=54;c.width=Math.max(20,Math.round(54*aspect));v.muted=true;v.preload='auto';v.src=src;
  const want:number[]=[];for(let t=Math.floor(first/step)*step;t<=last;t+=step)if(!have.current[t])want.push(t);let stop=false;
  const next=()=>{const t=want.shift();if(stop||t===undefined)return;v.onseeked=()=>{if(stop)return;try{c.getContext('2d')!.drawImage(v,0,0,c.width,c.height);have.current[t]=c.toDataURL('image/jpeg',.6);setShots({...have.current});}catch{/* frame not ready */}next();};v.currentTime=Math.max(.01,Math.min(t+.1,(v.duration||t+1)-.05));};
  v.onloadedmetadata=next;return()=>{stop=true;v.onseeked=null;v.removeAttribute('src');v.load();};
 },[src,first,last,step]);
 return (t:number)=>shots[Math.floor(t/step)*step];
}

type Drag={kind:'move'|'start'|'end';x:number;a:number;b:number;l:Layer}|null;
type PieceDrag={i:number;kind:'move'|'start'|'end';x:number;from:Piece[];moved:boolean;to:number}|null;
/** CapCut-style timeline: ruler and playhead on top, one row per layer, the clip's own footage, then sounds. */
export default function EditorTimeline(p:{video:RefObject<HTMLVideoElement|null>;src:string;sourceAspect:number;duration:number;segments:Segment[];clip:Range;texts:TextLayer[];frames:FrameMoment[];media:MediaLayer[];effects:Effect[];picked:Pick;onPick:(p:Pick)=>void;onLayer:(l:Layer,patch:Partial<Layer>,key?:string)=>void;onEffects:(e:Effect[],key?:string)=>void;onPieces:(p:Piece[],key?:string)=>void;onSplit:()=>void;onDelete:()=>void;onDropFiles:(files:File[],at:number)=>void;onDropMedia:(file:string,at:number)=>void}){
 const {segments,video}=p,total=Math.max(.1,outputLength(segments)),box=useRef<HTMLDivElement>(null),lane=useRef<HTMLDivElement>(null),drag=useRef<Drag>(null),[zoom,setZoom]=useState(1),[wide,setWide]=useState(900),[pieceDrag,setPieceDrag]=useState<PieceDrag>(null),[head,setHead]=useState(0),[playing,setPlaying]=useState(false),[over,setOver]=useState(false);
 const px=Math.max(4,(wide-24)/total*zoom),film=useFilm(p.src,segments,p.sourceAspect),live=useRef(segments);live.current=segments;
 // Zooming keeps one moment still on screen: the mouse for Ctrl+wheel, else the playhead (or the middle when it is off screen).
 const scroller=useRef<HTMLDivElement>(null),pin=useRef<{t:number;x:number}|null>(null),now=useRef({px,head:0});now.current={px,head};
 const zoomTo=(next:(z:number)=>number,mouseX?:number)=>{const s=scroller.current,l=lane.current;
  if(s&&l){const view=s.getBoundingClientRect(),left=l.getBoundingClientRect().left,headX=left+now.current.head*now.current.px,lo=view.left+72,inside=headX>=lo&&headX<=view.right;
   const x=mouseX??(inside?headX:(lo+view.right)/2);pin.current={t:(x-left)/now.current.px,x};}
  setZoom(z=>clamp(next(z),1,20));};
 useLayoutEffect(()=>{const a=pin.current,s=scroller.current,l=lane.current;pin.current=null;if(!a||!s||!l)return;s.scrollLeft+=l.getBoundingClientRect().left+a.t*px-a.x;},[px]);
 useEffect(()=>{const el=box.current;if(!el)return;const o=new ResizeObserver(()=>setWide(el.clientWidth-92));o.observe(el);return()=>o.disconnect();},[]);
 useEffect(()=>{const v=video.current;if(!v)return;let raf=0;const read=()=>{const o=toOutput(v.currentTime,live.current);if(o!==null)setHead(o);},tick=()=>{read();raf=requestAnimationFrame(tick);},play=()=>{setPlaying(true);cancelAnimationFrame(raf);raf=requestAnimationFrame(tick);},stop=()=>{setPlaying(false);cancelAnimationFrame(raf);read();};v.addEventListener('play',play);v.addEventListener('pause',stop);v.addEventListener('seeked',read);v.addEventListener('loadedmetadata',read);read();return()=>{cancelAnimationFrame(raf);v.removeEventListener('play',play);v.removeEventListener('pause',stop);v.removeEventListener('seeked',read);v.removeEventListener('loadedmetadata',read);};},[video]);
 const zoomRef=useRef(zoomTo);zoomRef.current=zoomTo;
 useEffect(()=>{const el=box.current;if(!el)return;const wheel=(e:WheelEvent)=>{if(!e.ctrlKey)return;e.preventDefault();zoomRef.current(z=>z*(e.deltaY<0?1.15:1/1.15),e.clientX);};el.addEventListener('wheel',wheel,{passive:false});return()=>el.removeEventListener('wheel',wheel);},[]);
 const at=(x:number)=>clamp((x-lane.current!.getBoundingClientRect().left)/px,0,total);
 // Edges stick to the playhead, to piece edges and to the ends.
 const stick=(o:number)=>{let best=o,d=7/px;for(const t of [0,total,head,...segments.map(s=>s.outStart)])if(Math.abs(t-o)<d){d=Math.abs(t-o);best=t;}return best;};
 const step=[.5,1,2,5,10,30].find(s=>s*px>=62)||60,marks=useMemo(()=>Array.from({length:Math.floor(total/step)+1},(_,i)=>i*step),[total,step]);
 function scrub(e:RPE){if(e.button)return;e.preventDefault();const el=e.currentTarget as HTMLElement;el.setPointerCapture(e.pointerId);video.current?.pause();seekOutput(video.current,at(e.clientX),segments);const move=(m:PointerEvent)=>seekOutput(video.current,at(m.clientX),live.current),up=()=>{el.removeEventListener('pointermove',move);el.removeEventListener('pointerup',up);};el.addEventListener('pointermove',move);el.addEventListener('pointerup',up);}
 function down(e:RPE,l:Layer,kind:'move'|'start'|'end'){const o=layerSpan(l,segments,p.clip) as {a:number;b:number}|null;if(!o||e.button)return;e.preventDefault();e.stopPropagation();(e.currentTarget as Element).setPointerCapture(e.pointerId);p.onPick({type:'layer',id:l.id});drag.current={kind,x:e.clientX,l,...o};}
 function move(e:RPE){const d=drag.current;if(!d||Math.abs(e.clientX-d.x)<3)return;const by=(e.clientX-d.x)/px;let a=d.a,b=d.b;
  if(d.kind==='move'){const len=b-a;a=clamp(stick(a+by),0,Math.max(0,total-len));b=a+len;}else if(d.kind==='start')a=clamp(stick(a+by),0,b-.2);else b=clamp(stick(b+by),a+.2,total);
  // Trimming the front of a video or sound also skips that much of it, so the rest stays in place.
  const extra=isMedia(d.l)&&d.l.kind!=='image'&&d.kind==='start'?{from:r3(Math.max(0,d.l.from+a-d.a))}:{};p.onLayer(d.l,{...timesFor(d.l,a,b,segments),...extra} as Partial<Layer>,`bar-${d.l.id}`);}
 const pieces=piecesOf(segments);
 function pieceDown(e:RPE,i:number,kind:'move'|'start'|'end'){if(e.button)return;e.preventDefault();e.stopPropagation();(e.currentTarget as Element).setPointerCapture(e.pointerId);p.onPick({type:'piece',id:String(i)});setPieceDrag({i,kind,x:e.clientX,from:pieces,moved:false,to:i});}
 function pieceMove(e:RPE){const d=pieceDrag;if(!d||(!d.moved&&Math.abs(e.clientX-d.x)<5))return;
  if(d.kind==='move'){const o=at(e.clientX),mains=segments.filter(s=>!s.part);let to=mains.findIndex(s=>o<s.outStart+lengthOf(s)/2);if(to<0)to=mains.length;setPieceDrag({...d,moved:true,to});return;}
  const me=d.from[d.i],by=(e.clientX-d.x)/px*me.speed,others=d.from.filter((_,k)=>k!==d.i),floor=Math.max(0,...others.filter(o=>o.end<=me.start+.01).map(o=>o.end)),ceil=Math.min(p.duration,...others.filter(o=>o.start>=me.end-.01).map(o=>o.start));
  const next=d.kind==='start'?{...me,start:r3(clamp(me.start+by,floor,me.end-.2))}:{...me,end:r3(clamp(me.end+by,me.start+.2,ceil))};setPieceDrag({...d,moved:true});p.onPieces(d.from.map((x,k)=>k===d.i?next:x),`piece-${d.i}`);}
 function pieceUp(e:RPE){const d=pieceDrag;setPieceDrag(null);if(!d)return;if(!d.moved){seekOutput(video.current,at(e.clientX),segments);return;}if(d.kind==='move'&&d.to!==d.i&&d.to!==d.i+1){const list=[...d.from],[me]=list.splice(d.i,1),to=d.to>d.i?d.to-1:d.to;list.splice(to,0,me);p.onPieces(list);p.onPick({type:'piece',id:String(to)});}}
 const on=(type:string,id:string)=>p.picked?.type===type&&p.picked.id===id;
 const bar=(l:Layer)=>{const o=layerSpan(l,segments,p.clip) as {a:number;b:number}|null,kind=isMedia(l)?l.kind:'text' in l?'text':'frame',Icon={image:ImageIcon,video:Film,audio:Music2,text:Type,frame:Crop}[kind],name=isMedia(l)?l.name:'text' in l?l.text.replace(/\n/g,' '):l.layout==='fit'?'Whole picture':`Zoom ${l.zoom.toFixed(1)}×`;
  return <div className="tl-row" key={l.id}>{o&&<div className={`tl-bar is-${kind} ${on('layer',l.id)?'selected':''}`} style={{left:o.a*px,width:Math.max(12,(o.b-o.a)*px)}} role="button" tabIndex={0} aria-label={`${name}, ${clock(o.a)} to ${clock(o.b)}`} title={`${name} · ${clock(o.a)} – ${clock(o.b)}`} onPointerDown={e=>down(e,l,'move')} onPointerMove={move} onPointerUp={()=>{drag.current=null;}} onFocus={()=>p.onPick({type:'layer',id:l.id})} onDoubleClick={()=>seekOutput(video.current,o.a+.05,segments)}><i onPointerDown={e=>down(e,l,'start')}/><Icon size={12}/><span>{name}</span><i onPointerDown={e=>down(e,l,'end')}/></div>}</div>;};
 const drop=(e:React.DragEvent)=>{e.preventDefault();setOver(false);const o=at(e.clientX),file=e.dataTransfer.getData('application/x-openclip-media');if(file)p.onDropMedia(file,o);else if(e.dataTransfer.files.length)p.onDropFiles([...e.dataTransfer.files],o);};
 const toggle=()=>{const v=video.current;if(v){if(v.paused)v.play().catch(()=>{});else v.pause();}};
 const visuals=p.media.filter(m=>m.kind!=='audio'),sounds=p.media.filter(m=>m.kind==='audio');
 return <section className={`tl ${over?'is-over':''}`} aria-label="Timeline" ref={box} onDragOver={e=>{e.preventDefault();setOver(true);}} onDragLeave={()=>setOver(false)} onDrop={drop}>
  <div className="tl-tools"><button type="button" title="Split at the playhead (Ctrl+B)" onClick={p.onSplit}><Scissors size={15}/>Split</button><button type="button" title="Delete what is selected (Delete)" disabled={!p.picked} onClick={p.onDelete}><Trash2 size={15}/>Delete</button><span className="tl-play"><button type="button" aria-label="Back to the start" onClick={()=>seekOutput(video.current,0,segments)}><SkipBack size={15}/></button><button type="button" aria-label={playing?'Pause':'Play'} onClick={toggle}>{playing?<Pause size={17}/>:<Play size={17}/>}</button><b>{clock(head)}</b> / {clock(total)}</span><span className="tl-zoom"><button type="button" aria-label="Zoom out" onClick={()=>zoomTo(z=>z/1.4)}><ZoomOut size={15}/></button><input type="range" aria-label="Timeline zoom" min={0} max={1} step={.01} value={Math.log(zoom)/Math.log(20)} onChange={e=>{const v=20**e.target.valueAsNumber;zoomTo(()=>v);}}/><button type="button" aria-label="Zoom in" onClick={()=>zoomTo(z=>z*1.4)}><ZoomIn size={15}/></button></span></div>
  <div className="tl-scroll" ref={scroller}><div className="tl-names"><span className="tl-ruler"/>{p.effects.length>0&&<span>Effects</span>}{p.frames.map(f=><span key={f.id}>Framing</span>)}{p.texts.map(t=><span key={t.id}>Text</span>)}{[...visuals].reverse().map(m=><span key={m.id}>{m.kind==='image'?'Picture':'Video'}</span>)}<span className="main">Clip</span>{sounds.map(m=><span key={m.id}>Sound</span>)}</div>
   <div className="tl-lane" ref={lane} style={{width:total*px+20}} onPointerDown={e=>{if((e.target as Element).closest('.tl-bar,.tl-piece,.tl-fx'))return;p.onPick(null);scrub(e);}}>
    <div className="tl-ruler">{marks.map(m=><i key={m} style={{left:m*px}}>{step<1?m.toFixed(1):`${Math.floor(m/60)}:${String(m%60).padStart(2,'0')}`}</i>)}</div>
    {p.effects.length>0&&<div className="tl-row">{p.effects.map(e=>{const o=toOutput(e.at,segments);if(o===null)return null;const {Icon,label}=EFFECT_INFO[e.type];return <button type="button" key={e.id} className={`tl-fx fx-${e.type} ${on('fx',e.id)?'selected':''}`} style={{left:o*px}} title={`${label} · drag to move`} aria-label={`${label} at ${clock(o)}`} onPointerDown={ev=>{ev.stopPropagation();ev.currentTarget.setPointerCapture(ev.pointerId);p.onPick({type:'fx',id:e.id});}} onPointerMove={ev=>{if(ev.buttons&1)p.onEffects(p.effects.map(x=>x.id===e.id?{...x,at:r2(toSource(at(ev.clientX),segments))}:x),`drag-${e.id}`);}}><Icon size={12}/></button>;})}</div>}
    {p.frames.map(bar)}{p.texts.map(bar)}{[...visuals].reverse().map(bar)}
    <div className="tl-row main">{segments.map((s,i)=>{const w=lengthOf(s)*px,shot=54*p.sourceAspect,n=Math.max(1,Math.min(80,Math.ceil(w/shot))),me=pieceDrag?.kind==='move'&&pieceDrag.moved&&pieceDrag.i===i;
     return <div key={i} className={`tl-piece ${s.part?'is-part':''} ${on('piece',String(i))?'selected':''} ${me?'is-dragged':''}`} style={{left:s.outStart*px,width:Math.max(3,w-1)}} role="button" tabIndex={0} aria-label={`Piece ${i+1}, ${lengthOf(s).toFixed(1)} seconds`} title={s.part?'Extra part (change it under Captions)':'Drag to reorder, drag the ends to trim'} onFocus={()=>{if(!s.part)p.onPick({type:'piece',id:String(i)});}} onPointerDown={e=>{if(s.part){e.stopPropagation();seekOutput(video.current,at(e.clientX),segments);}else pieceDown(e,i,'move');}} onPointerMove={pieceMove} onPointerUp={pieceUp}>
      <span className="tl-film">{Array.from({length:n},(_,k)=>{const img=film(s.start+Math.min(1,(k+.5)*shot/w)*(s.end-s.start));return <span key={k} style={{backgroundImage:img?`url(${img})`:undefined}}/>;})}</span>
      {!s.part&&<i className="l" onPointerDown={e=>pieceDown(e,i,'start')}/>}{w>44&&<b>{lengthOf(s).toFixed(1)}s{s.speed&&s.speed!==1?` · ${s.speed}×`:''}</b>}{!s.part&&<i className="r" onPointerDown={e=>pieceDown(e,i,'end')}/>}</div>;})}
     {pieceDrag?.kind==='move'&&pieceDrag.moved&&<em className="tl-insert" style={{left:(segments.filter(s=>!s.part)[pieceDrag.to]?.outStart??pieces.reduce((n,x)=>n+(x.end-x.start)/x.speed,0))*px}}/>}</div>
    {sounds.map(bar)}
    <div className="tl-head" style={{left:head*px}}><i onPointerDown={e=>{e.stopPropagation();scrub(e);}}/></div>
   </div></div>
 </section>;
}
