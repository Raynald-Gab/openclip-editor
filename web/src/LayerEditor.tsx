import {useEffect,useRef,useState,type CSSProperties,type PointerEvent as RPE,type RefObject} from 'react';
import {Type,Crop,Trash2,Copy,RotateCw,Maximize2,Plus,X} from 'lucide-react';
import type {Range,TextLayer,FrameMoment} from './types';
import {clock,toOutput} from './logic.mjs';
import {layerSpan,LAYER_FONTS,LINE,IN_TIME,OUT_TIME,TEXT_DEFAULT,FRAME_DEFAULT,layerFont,capShift,layerRange,typeTime,coverShare,keepInside} from './layers.mjs';

type Segment=Range&{outStart:number;part?:boolean;speed?:number};
type Layer=TextLayer|FrameMoment;
const clamp=(v:number,a:number,b:number)=>Math.max(a,Math.min(b,v)),r2=(v:number)=>+v.toFixed(2),r4=(v:number)=>+v.toFixed(4);
const newId=()=>crypto.randomUUID().slice(0,12);
/** A new layer starts at the playhead and lasts `length` seconds, inside the clip. */
const span=(at:number,clip:Range,length:number)=>{const start=r2(clamp(at,clip.start,Math.max(clip.start,clip.end-.5)));return {start,end:r2(Math.min(clip.end,start+length))};};
export const newText=(at:number,clip:Range,extra:Partial<TextLayer>={}):TextLayer=>({...(TEXT_DEFAULT as Omit<TextLayer,'id'|'start'|'end'>),id:newId(),...span(at,clip,3),...extra});
export const newFrame=(at:number,clip:Range,extra:Partial<FrameMoment>={}):FrameMoment=>({...(FRAME_DEFAULT as Omit<FrameMoment,'id'|'start'|'end'>),id:newId(),...span(at,clip,2.5),...extra});

/** Whether a text shows at source time t; an open end runs through extra parts until the edit is over. */
function shows(l:TextLayer,t:number,segments:Segment[],clip:Range){if(l.wrap){const s=layerSpan(l,segments,clip) as {a:number;b:number}|null,o=toOutput(t,segments);return !!s&&o!==null&&o>=s.a&&o<s.b;}const r=layerRange(l,clip.start,clip.end);if(!r.open)return t>=r.start&&t<r.end;const o=toOutput(t,segments),from=toOutput(r.start,segments)??0;return o!==null&&o>=from-.01;}

type Drag={id:string;kind:'move'|'size'|'turn';sx:number;sy:number;cx:number;cy:number;from:TextLayer;rect:DOMRect;moved:boolean};
/** The texts on the preview: click to select, drag to move, corner to resize, top handle to turn, double-click to type. */
export function TextStage({texts,time,segments,clip,selected,playing,onSelect,onChange}:{texts:TextLayer[];time:number;segments:Segment[];clip:Range;selected:string|null;playing:boolean;onSelect:(id:string|null)=>void;onChange:(texts:TextLayer[],key?:string)=>void}){
 const drag=useRef<Drag|null>(null),[editing,setEditing]=useState<string|null>(null),[guide,setGuide]=useState({x:false,y:false}),box=useRef<HTMLDivElement>(null);
 const patch=(id:string,p:Partial<TextLayer>,key='')=>onChange(texts.map(t=>t.id===id?{...t,...p}:t),key);
 function down(e:RPE,l:TextLayer,kind:Drag['kind']){if(editing===l.id)return;e.preventDefault();e.stopPropagation();onSelect(l.id);const rect=box.current!.getBoundingClientRect();(e.currentTarget as Element).setPointerCapture(e.pointerId);drag.current={id:l.id,kind,sx:e.clientX,sy:e.clientY,cx:rect.left+l.x*rect.width,cy:rect.top+l.y*rect.height,from:l,rect,moved:false};}
 function move(e:RPE){const d=drag.current;if(!d)return;if(!d.moved&&Math.hypot(e.clientX-d.sx,e.clientY-d.sy)<3)return;d.moved=true;
  if(d.kind==='move'){let x=clamp(d.from.x+(e.clientX-d.sx)/d.rect.width,0,1),y=clamp(d.from.y+(e.clientY-d.sy)/d.rect.height,0,1);const gx=Math.abs(x-.5)<.018,gy=Math.abs(y-.5)<.012;if(gx)x=.5;if(gy)y=.5;setGuide({x:gx,y:gy});patch(d.id,{x:r4(x),y:r4(y)},`text-${d.id}`);}
  else if(d.kind==='size'){const a=Math.hypot(d.sx-d.cx,d.sy-d.cy)||1,b=Math.hypot(e.clientX-d.cx,e.clientY-d.cy);patch(d.id,{size:r4(clamp(d.from.size*b/a,.015,.5))},`text-${d.id}`);}
  else{let a=Math.atan2(e.clientX-d.cx,d.cy-e.clientY)*180/Math.PI;for(const s of [-180,-90,0,90,180])if(Math.abs(a-s)<4)a=s;patch(d.id,{rotate:Math.round(a)},`text-${d.id}`);}}
 const up=()=>{drag.current=null;setGuide({x:false,y:false});};
 function commit(l:TextLayer,value:string){setEditing(null);const text=value.replace(/\n$/,'').slice(0,300);if(!text.trim()){onChange(texts.filter(t=>t.id!==l.id));onSelect(null);}else if(text!==l.text)patch(l.id,{text});}
 return <div ref={box} className="text-stage">
  {guide.x&&<i className="stage-guide v"/>}{guide.y&&<i className="stage-guide h"/>}
  {texts.filter(l=>l.id===editing||shows(l,time,segments,clip)).map(l=>{
   const f=layerFont(l.font),r=layerRange(l,clip.start,clip.end),on=selected===l.id,still=on&&!playing,wrapped=l.wrap?layerSpan(l,segments,clip) as {a:number;b:number}|null:null,now=wrapped?toOutput(time,segments)??wrapped.a:0,since=wrapped?now-wrapped.a:time-r.start,left=wrapped?wrapped.b-now:r.open?9:r.end-time,len=Math.max(.1,wrapped?wrapped.b-wrapped.a:r.end-r.start),inT=Math.min(IN_TIME,len/2),outT=Math.min(OUT_TIME,len/2);
   let opacity=l.opacity,scale=1,dy=0,typed=Infinity;
   if(!still&&editing!==l.id){const p=clamp(since/inT,0,1),q=clamp(left/outT,0,1);if(l.in==='fade')opacity*=p;else if(l.in==='pop'){scale=p<.6?.6+.48*p/.6:1.08-.08*(p-.6)/.4;opacity*=clamp(p*3,0,1);}else if(l.in==='slide'){dy=(1-p)*4;opacity*=clamp(p*3,0,1);}else if(l.in==='typewriter'){const all=l.text.replace(/\n/g,'');typed=Math.ceil([...all].length*since/typeTime(all));}
    if(l.out!=='none')opacity*=q;if(l.out==='pop'&&q<1)scale*=.6+.4*q;}
   const anchor=l.align==='left'?0:l.align==='right'?100:50,rows=(l.upper?l.text.toUpperCase():l.text).split('\n'),pad=(LINE-f.cap)/2-.28;let count=0;
   const style={left:`${l.x*100}%`,top:`${l.y*100+dy}%`,fontFamily:`'${f.family}'`,fontWeight:f.weight,fontSize:`${(l.size*100).toFixed(3)}cqw`,lineHeight:`${LINE}em`,letterSpacing:l.spacing?`${l.spacing}em`:undefined,color:l.color,textAlign:l.align,opacity,transformOrigin:`${anchor}% 50%`,transform:`translate(${-anchor}%,-50%) rotate(${l.rotate}deg) scale(${scale.toFixed(3)})`,WebkitTextStroke:l.outline?`${(l.outline*2).toFixed(3)}em ${l.outlineColor}`:undefined,paintOrder:'stroke fill',textShadow:l.shadow?`${l.shadow}em ${l.shadow}em 0 rgba(0,0,0,.7)`:undefined} as CSSProperties;
   return <div key={l.id} className={`stage-text ${on?'selected':''}`} style={style} role="button" tabIndex={0} aria-label={`Text: ${l.text}. Double-click to edit`} title="Drag to move, double-click to edit"
    onPointerDown={e=>down(e,l,'move')} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onDoubleClick={e=>{e.stopPropagation();setEditing(l.id);}}
    onKeyDown={e=>{if(editing===l.id)return;if(e.key==='Enter'){e.preventDefault();e.stopPropagation();setEditing(l.id);return;}const s=e.shiftKey?.05:.01,m={ArrowLeft:[-s,0],ArrowRight:[s,0],ArrowUp:[0,-s],ArrowDown:[0,s]}[e.key];if(m){e.preventDefault();e.stopPropagation();patch(l.id,{x:r4(clamp(l.x+m[0],0,1)),y:r4(clamp(l.y+m[1],0,1))},`text-${l.id}`);}}}>
    {l.box&&<i className="stage-box" style={{background:l.box,top:`${pad}em`,bottom:`${pad}em`}}/>}
    {editing===l.id?<div className="stage-edit" contentEditable="plaintext-only" suppressContentEditableWarning role="textbox" aria-label="Edit text" style={{transform:`translateY(${capShift(f)}em)`}} ref={el=>{if(el&&document.activeElement!==el){el.textContent=l.text;el.focus();document.getSelection()?.selectAllChildren(el);}}} onPointerDown={e=>e.stopPropagation()} onDoubleClick={e=>e.stopPropagation()} onKeyDown={e=>{e.stopPropagation();if(e.key==='Escape'){e.preventDefault();e.currentTarget.blur();}}} onBlur={e=>commit(l,e.currentTarget.innerText)}/>
     :rows.map((row,i)=>{const chars=[...row],from=count;count+=chars.length;const n=clamp(typed-from,0,chars.length);return <span key={i} className="stage-line" style={{transform:`translateY(${capShift(f)}em)`}}>{n>=chars.length?row||' ':<>{chars.slice(0,n).join('')}<span style={{visibility:'hidden'}}>{chars.slice(n).join('')}</span></>}</span>;})}
    {on&&editing!==l.id&&<><span className="stage-handle size" title="Drag to resize" onPointerDown={e=>down(e,l,'size')}><Maximize2/></span><span className="stage-handle turn" title="Drag to turn" onPointerDown={e=>down(e,l,'turn')}><RotateCw/></span><button type="button" className="stage-handle remove" aria-label="Delete text" onPointerDown={e=>e.stopPropagation()} onClick={e=>{e.stopPropagation();onChange(texts.filter(t=>t.id!==l.id));onSelect(null);}}><X/></button></>}
   </div>;})}
 </div>;
}

const Field=({label,children}:React.PropsWithChildren<{label:string}>)=><label><span className="field-label">{label}</span>{children}</label>;
/** A slider with its number. */
export function Slide({label,value,min,max,step,onChange,show}:{label:string;value:number;min:number;max:number;step:number;onChange:(v:number)=>void;show?:(v:number)=>string}){return <Field label={`${label} · ${show?show(value):value}`}><input type="range" aria-label={label} min={min} max={max} step={step} value={value} onChange={e=>onChange(e.target.valueAsNumber)}/></Field>;}
const percent=(v:number)=>`${Math.round(v*100)}%`;

function Timing<T extends Layer>({layer,clip,playhead,onChange}:{layer:T;clip:Range;playhead:()=>number;onChange:(p:Partial<T>)=>void}){
 const r=layerRange(layer,clip.start,clip.end),put=(start:number|null,end:number|null)=>onChange({rel:undefined,wrap:undefined,start,end} as unknown as Partial<T>);
 return <div className="layer-timing"><button type="button" className="secondary small" onClick={()=>{const t=r2(playhead());put(t,r.open?null:Math.max(r.end,r2(t+.5)));}}>Start at playhead</button><button type="button" className="secondary small" onClick={()=>{const t=r2(playhead());put(Math.min(r.start,r2(Math.max(0,t-.5))),t);}}>End at playhead</button><button type="button" className="secondary small" onClick={()=>put(null,null)}>Whole clip</button></div>;
}

const PRESETS:[string,Partial<TextLayer>][]=[
 ['Classic',{font:'montserrat-black',color:'#ffffff',outline:.09,outlineColor:'#000000',shadow:.03,box:'',upper:false}],
 ['Bold yellow',{font:'anton',color:'#ffe600',outline:.1,outlineColor:'#000000',shadow:.04,box:'',upper:true}],
 ['White box',{font:'montserrat',color:'#111111',outline:0,shadow:0,box:'#ffffff',upper:false}],
 ['Red box',{font:'montserrat-black',color:'#ffffff',outline:0,shadow:0,box:'#e5173f',upper:true}],
 ['Comic',{font:'bangers',color:'#ff4fd8',outline:.1,outlineColor:'#ffffff',shadow:.05,box:'',upper:false}],
 ['Bubbly',{font:'luckiest',color:'#ffffff',outline:.12,outlineColor:'#1d4ed8',shadow:0,box:'',upper:false}]];
export function TextInspector({layer:l,clip,playhead,onChange}:{layer:TextLayer;clip:Range;playhead:()=>number;onChange:(p:Partial<TextLayer>)=>void}){
 return <div className="layer-inspector">
  <Field label="Text"><textarea aria-label="Layer text" rows={2} maxLength={300} value={l.text} onChange={e=>{if(e.target.value)onChange({text:e.target.value});}}/></Field>
  <div className="layer-presets" aria-label="Text styles">{PRESETS.map(([name,p])=><button type="button" key={name} onClick={()=>onChange(p)} style={{fontFamily:`'${layerFont(p.font).family}'`,color:p.color,background:p.box||'#3a3550',WebkitTextStroke:p.outline?`.16em ${p.outlineColor}`:undefined,paintOrder:'stroke fill',textTransform:p.upper?'uppercase':undefined}}>{name}</button>)}</div>
  <Timing layer={l} clip={clip} playhead={playhead} onChange={onChange}/>
  <div className="layer-grid">
   <Field label="Font"><select aria-label="Layer font" value={l.font} onChange={e=>onChange({font:e.target.value})}>{LAYER_FONTS.map(f=><option key={f.id} value={f.id}>{f.name}</option>)}</select></Field>
   <Field label="Align"><select aria-label="Align" value={l.align} onChange={e=>onChange({align:e.target.value as TextLayer['align']})}><option value="left">Left</option><option value="center">Center</option><option value="right">Right</option></select></Field>
   <Slide label="Size" value={l.size} min={.015} max={.4} step={.005} show={percent} onChange={size=>onChange({size})}/>
   <Slide label="Turn" value={l.rotate} min={-180} max={180} step={1} show={v=>`${v}°`} onChange={rotate=>onChange({rotate})}/>
   <Field label="Text color"><input aria-label="Text color" type="color" value={l.color} onChange={e=>onChange({color:e.target.value})}/></Field>
   <Field label="Outline color"><input aria-label="Outline color" type="color" value={l.outlineColor} onChange={e=>onChange({outlineColor:e.target.value})}/></Field>
   <Slide label="Outline" value={l.outline} min={0} max={.3} step={.01} show={percent} onChange={outline=>onChange({outline})}/>
   <Slide label="Shadow" value={l.shadow} min={0} max={.3} step={.01} show={percent} onChange={shadow=>onChange({shadow})}/>
   <Slide label="Letter spacing" value={l.spacing} min={-.1} max={.6} step={.01} show={percent} onChange={spacing=>onChange({spacing})}/>
   <Slide label="Opacity" value={l.opacity} min={.05} max={1} step={.05} show={percent} onChange={opacity=>onChange({opacity})}/>
   <Field label="Comes in"><select aria-label="Entrance" value={l.in} onChange={e=>onChange({in:e.target.value as TextLayer['in']})}><option value="none">Just appears</option><option value="fade">Fade</option><option value="pop">Pop</option><option value="slide">Slide up</option><option value="typewriter">Typewriter</option></select></Field>
   <Field label="Goes out"><select aria-label="Exit" value={l.out} onChange={e=>onChange({out:e.target.value as TextLayer['out']})}><option value="none">Just disappears</option><option value="fade">Fade</option><option value="pop">Shrink</option></select></Field>
   <label className="check-option"><input type="checkbox" checked={l.upper} onChange={e=>onChange({upper:e.target.checked})}/>ALL CAPS</label>
   <label className="check-option"><input type="checkbox" checked={!!l.box} onChange={e=>onChange({box:e.target.checked?'#000000':''})}/>Box behind{l.box&&<input aria-label="Box color" type="color" value={l.box} onChange={e=>onChange({box:e.target.value})}/>}</label>
  </div>
 </div>;
}

/** Frame one moment: the source picture with the part the video will show. Drag the box to aim, scroll or slide to zoom. */
export function FrameInspector({layer:m,clip,video,sourceAspect,frameAspect,playhead,onChange}:{layer:FrameMoment;clip:Range;video:RefObject<HTMLVideoElement|null>;sourceAspect:number;frameAspect:number;playhead:()=>number;onChange:(p:Partial<FrameMoment>)=>void}){
 const canvas=useRef<HTMLCanvasElement>(null),area=useRef<HTMLDivElement>(null),drag=useRef<{x:number;y:number;from:{x:number;y:number}}|null>(null),share=coverShare(sourceAspect,frameAspect),w=share.fx/m.zoom,h=share.fy/m.zoom,x=keepInside(m.x,w/2),y=keepInside(m.y,h/2);
 useEffect(()=>{const v=video.current;if(!v)return;const draw=()=>{const c=canvas.current;if(c&&v.videoWidth)try{c.getContext('2d')?.drawImage(v,0,0,c.width,c.height);}catch{/* frame not ready */}};draw();const id=window.setInterval(draw,250);return()=>window.clearInterval(id);},[video]);
 const zoomTo=(z:number)=>onChange({zoom:r2(clamp(z,1,4))}),zoomRef=useRef({zoom:m.zoom,zoomTo});zoomRef.current={zoom:m.zoom,zoomTo};
 useEffect(()=>{const el=area.current;if(!el)return;const wheel=(e:WheelEvent)=>{e.preventDefault();zoomRef.current.zoomTo(zoomRef.current.zoom*(e.deltaY<0?1.06:1/1.06));};el.addEventListener('wheel',wheel,{passive:false});return()=>el.removeEventListener('wheel',wheel);},[m.layout]);
 return <div className="layer-inspector">
  <div className="layer-grid"><Field label="Show"><select aria-label="Framing" value={m.layout} onChange={e=>onChange({layout:e.target.value as FrameMoment['layout']})}><option value="crop">Zoom on a spot</option><option value="fit">The whole picture</option></select></Field><Field label="Camera move"><select aria-label="Camera move" value={m.ease} onChange={e=>onChange({ease:e.target.value as FrameMoment['ease']})}><option value="smooth">Smooth push</option><option value="cut">Hard cut</option></select></Field></div>
  <Timing layer={m} clip={clip} playhead={playhead} onChange={onChange}/>
  {m.layout==='crop'&&<><div ref={area} className="frame-picker" style={{aspectRatio:String(sourceAspect),maxWidth:sourceAspect<1?'230px':undefined}} onPointerDown={e=>{e.preventDefault();e.currentTarget.setPointerCapture(e.pointerId);const r=e.currentTarget.getBoundingClientRect(),px=(e.clientX-r.left)/r.width,py=(e.clientY-r.top)/r.height,inside=Math.abs(px-x)<w/2&&Math.abs(py-y)<h/2,from=inside?{x,y}:{x:keepInside(px,w/2),y:keepInside(py,h/2)};drag.current={x:e.clientX,y:e.clientY,from};if(!inside)onChange({x:r4(from.x),y:r4(from.y)});}}
   onPointerMove={e=>{const d=drag.current;if(!d)return;const r=e.currentTarget.getBoundingClientRect();onChange({x:r4(keepInside(d.from.x+(e.clientX-d.x)/r.width,w/2)),y:r4(keepInside(d.from.y+(e.clientY-d.y)/r.height,h/2))});}} onPointerUp={()=>{drag.current=null;}}>
   <canvas ref={canvas} width={640} height={Math.round(640/sourceAspect)}/><i style={{left:`${(x-w/2)*100}%`,top:`${(y-h/2)*100}%`,width:`${w*100}%`,height:`${h*100}%`}}/></div>
  <Slide label="Zoom" value={m.zoom} min={1} max={4} step={.05} show={v=>`${v.toFixed(2)}×`} onChange={zoomTo}/><small>Drag the box over what matters. Scroll on the picture to zoom.</small></>}
 </div>;
}

/** The Text & framing tab: add, pick, change, duplicate and delete. */
export function LayersPanel(p:{bare?:boolean;video:RefObject<HTMLVideoElement|null>;texts:TextLayer[];frames:FrameMoment[];clip:Range;selected:string|null;peak:number|null;samples:{time:number;centerX:number}[];beats:number[];sourceAspect:number;frameAspect:number;playhead:()=>number;onSelect:(id:string|null)=>void;onTexts:(t:TextLayer[],key?:string)=>void;onFrames:(f:FrameMoment[],key?:string)=>void}){
 const {texts,frames,clip,selected}=p,text=texts.find(t=>t.id===selected),frame=frames.find(f=>f.id===selected);
 const addText=()=>{const l=newText(p.playhead(),clip);p.onTexts([...texts,l]);p.onSelect(l.id);},addFrame=()=>{const l=newFrame(p.playhead(),clip);p.onFrames([...frames,l]);p.onSelect(l.id);};
 // Auto: push in on the payoff and the strongest beats, on the face when one was tracked.
 function auto(){const at=[...(p.peak!==null?[p.peak]:[]),...p.beats],chosen:number[]=[];for(const t of at)if(chosen.length<5&&t>clip.start+.5&&t<clip.end-1&&chosen.every(c=>Math.abs(c-t)>4))chosen.push(t);
  const made=chosen.map((t,i)=>{const near=[...p.samples].sort((a,b)=>Math.abs(a.time-t)-Math.abs(b.time-t))[0];return newFrame(t-.2,clip,{x:near&&Math.abs(near.time-t)<2?r4(near.centerX):.5,y:near?.42:.5,zoom:i?1.3:1.6,end:r2(Math.min(clip.end,t+(i?1.6:2.4)))});}).filter(n=>!frames.some(f=>{const r=layerRange(f,clip.start,clip.end);return n.start!<r.end&&n.end!>r.start;}));
  if(made.length){p.onFrames([...frames,...made].slice(0,20));p.onSelect(made[0].id);}}
 const pick=(l:Layer)=>{p.onSelect(selected===l.id?null:l.id);const v=p.video.current,r=layerRange(l,clip.start,clip.end);if(v&&selected!==l.id&&(v.currentTime<r.start||v.currentTime>=r.end))v.currentTime=r.start+Math.min(.4,(r.end-r.start)/2);};
 const copy=(l:Layer)=>{const id=newId();if('text' in l)p.onTexts([...texts,{...l,id,y:r4(Math.min(1,l.y+.08))}]);else p.onFrames([...frames,{...l,id}]);p.onSelect(id);},drop=(l:Layer)=>{if('text' in l)p.onTexts(texts.filter(t=>t.id!==l.id));else p.onFrames(frames.filter(f=>f.id!==l.id));if(selected===l.id)p.onSelect(null);};
 const row=(l:Layer)=><li key={l.id} className={selected===l.id?'selected':''}><button type="button" className="layer-name" onClick={()=>pick(l)}>{'text' in l?<Type size={15}/>:<Crop size={15}/>}<span>{'text' in l?l.text.replace(/\n/g,' '):l.layout==='fit'?'Whole picture':`Zoom ${l.zoom.toFixed(1)}×`}</span><small>{clock(Math.max(0,layerRange(l,clip.start,clip.end).start-clip.start))}</small></button><button type="button" className="icon-button small" aria-label="Duplicate" onClick={()=>copy(l)}><Copy size={14}/></button><button type="button" className="icon-button small" aria-label="Delete" onClick={()=>drop(l)}><Trash2 size={14}/></button></li>;
 return <div className="layers-panel">
  <div className="layers-add"><button type="button" className="primary" disabled={texts.length>=30} onClick={addText}><Type size={16}/>Add text</button><button type="button" className="secondary" disabled={frames.length>=20} onClick={addFrame}><Plus size={16}/>Frame this moment</button><button type="button" className="secondary" disabled={frames.length>=20} title="Push in on the payoff and the strongest beats" onClick={auto}><Crop size={16}/>Auto-frame moments</button></div>
  <p className="layers-help">Everything lands at the playhead. On the preview, drag a text to move it and double-click to type. Drag the bars on the timeline to change the timing.</p>
  {texts.length+frames.length>0&&<ul className="layer-list">{texts.map(row)}{frames.map(row)}</ul>}
  {!p.bare&&text&&<TextInspector key={text.id} layer={text} clip={clip} playhead={p.playhead} onChange={c=>p.onTexts(texts.map(t=>t.id===text.id?{...t,...c}:t),`edit-${text.id}`)}/>}
  {!p.bare&&frame&&<FrameInspector key={frame.id} layer={frame} clip={clip} video={p.video} sourceAspect={p.sourceAspect} frameAspect={p.frameAspect} playhead={p.playhead} onChange={c=>p.onFrames(frames.map(t=>t.id===frame.id?{...t,...c}:t),`edit-${frame.id}`)}/>}
 </div>;
}
