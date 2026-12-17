import {useEffect,useRef,useState,type CSSProperties,type RefObject} from 'react';
import {Play,Pause,Eye,Film} from 'lucide-react';
import type {Word,Settings,Effect,Range,EngagementSettings,TextLayer,FrameMoment,HookLook,MediaLayer} from './types';
import {TextStage} from './LayerEditor';import {MediaStage,CanvasStage,BlurFill,AdjustFilter,type Canvas,type Adjust} from './EditorPanels';import {CAPTION_STYLES,cssColor,hookDefaults} from './Studio';
import {scaleCaption,LAYER_FONTS,layerFont,layerRange,styledCaptions,groupWords,coverShare,keepInside,frameWindows,frameAt,titleFace,hookRows,adjustCss,CANVAS_DEFAULT} from './layers.mjs';
import {StackCanvas,type StackLayout} from './StackEditor';
import {clock,centerAt,cropBox,captionChunk,accentWord,toOutput,toSource,outputLength} from './logic.mjs';

/** On-video hook in the modern clipper look: heavy outlined capitals with one accent word. */
export function HookTitle({text,accent,fontFamily,className=''}:{text:string;accent:string;fontFamily?:string;className?:string}){
 const words=text.split(/\s+/).filter(Boolean),hit=accentWord(text);
 return <span className={`hook-title ${className}`} style={{fontFamily,'--hook-accent':accent} as CSSProperties}>{words.map((w,i)=><span key={i} className={i===hit?'accent':undefined}>{w}{i<words.length-1?' ':''}</span>)}</span>;
}

const CAPTION_TOP:Record<string,string>={lower:'68%',middle:'50%',center:'50%',upper:'36%',seam:'35%'};
// Browser approximation of the reference caption styles in presets/captions.json (server/captions.mjs renders the export).
// fs = libass size in 1080-wide px; EM = CSS em per libass size unit (unitsPerEm / (winAscent+winDescent)); gw = width per char.
type Look={font:string;fs:number;fit?:number;words:number;textCase:'upper'|'lower'|'none';color:string;palette?:string[];hot?:string;rule?:'active'|'alternate'|'cycle'|'keywords';box?:string;outline?:number;shadow?:number;soft?:boolean;glow?:boolean;build?:boolean;group?:{maxWords:number;maxChars:number;pairing?:string;lines:number;minSize:number;hold:number;phrase:boolean};edge?:string;shade?:string;spacing?:number};
const EM:Record<string,number>=Object.fromEntries(LAYER_FONTS.map(f=>[f.family,f.em])),GW:Record<string,number>={'Barlow Condensed':.35,'Red Hat Mono':.45,'Montserrat Black':.38,'Luckiest Guy':.59,Anton:.28,'Montserrat ExtraBold':.52,'Work Sans':.47};
const RAINBOW=['#40F0F0','#FF8FA8','#39FF14','#A030FF','#FF2D2D','#2E7BFF','#FFFFFF'],NEON=['#3CFF3C','#FF2A2A','#F2FF2E','#2EF2FF','#FF2EFF'];
const LOOKS:Record<string,Look>={
 boxed:{font:'Anton',fs:180,fit:760,words:2,textCase:'upper',color:'#fff',palette:['#FFE600'],rule:'keywords',box:'#000'},
 'boxed-yellow':{font:'Anton',fs:180,fit:800,words:1,textCase:'upper',color:'#F2C60E',box:'#000'},
 facecam:{font:'Anton',fs:252,fit:760,words:1,textCase:'upper',color:'#fff',palette:['#FFFFFF','#FFF200'],rule:'alternate',outline:7,shadow:4},
 rainbow:{font:'Anton',fs:272,fit:800,words:1,textCase:'upper',color:'#fff',palette:RAINBOW,rule:'cycle',outline:6,shadow:5},
 'rainbow-rapid':{font:'Montserrat ExtraBold',fs:100,words:1,textCase:'upper',color:'#fff',palette:['#FF3D3D','#FFD21F','#FFFFFF','#E040FB'],rule:'cycle',outline:3,shadow:3},
 'neon-phrase':{font:'Montserrat ExtraBold',fs:94,fit:1000,words:6,textCase:'upper',color:'#fff',palette:NEON,rule:'keywords',soft:true,glow:true,build:true},
 lowercase:{font:'Work Sans',fs:118,words:1,textCase:'lower',color:'#FFD800',outline:3,shadow:3},
 'raw-small':{font:'Montserrat ExtraBold',fs:68,words:1,textCase:'upper',color:'#fff',outline:3,shadow:2}};
/** The export's caption style with the owner's own look (Customize) on top, for the preview. */
function ownLook(settings:Partial<Settings>,font:string|undefined,accent:string):Look|undefined{
 if(!settings.captionLook&&LOOKS[String(settings.style||'')])return undefined;const p=styledCaptions(CAPTION_STYLES[String(settings.style)]||CAPTION_STYLES.clean,settings.captionLook) as Record<string,unknown>,rule=String(p.colorRule||'active'),word=settings.captionReveal==='word',hasAccent=/^#/.test(String(settings.accentColor));
 return {font:settings.font&&settings.font!=='auto'&&font?font:String(p.font),fs:Number(p.size),fit:Number(p.fitWidth||900),words:word?1:Number(p.maxWords),textCase:String(p.case||(p.uppercase?'upper':'none')) as Look['textCase'],color:cssColor(p.inactive),hot:hasAccent?accent:cssColor(p.active),palette:(p.palette as string[]|undefined)?.map(c=>cssColor(c)),rule:(['alternate','cycle','keywords'].includes(rule)?rule:'active') as Look['rule'],box:p.boxStyle==='solid'?cssColor(p.boxColor,'#000000'):undefined,outline:p.boxStyle==='solid'?0:Number(p.outline||0),edge:cssColor(p.outlineColor,'#101010'),shade:cssColor(p.shadowColor,'#000000'),shadow:p.boxStyle==='solid'?0:Number(p.shadow||0),glow:!!p.glow,spacing:Number(p.spacing||0),build:!word&&settings.captionReveal!=='phrase',group:{maxWords:Number(p.maxWords||3),maxChars:Number(p.maxChars||27),pairing:String(p.pairing||''),lines:Number(p.lines||1),minSize:Number(p.minSize??70),hold:Number(p.hold||0),phrase:settings.captionReveal==='phrase'}};
}
const STOP=new Set('a an the and or but of on in at to for with from by is are was were be been it its this that his her their my your our as up out off over into just have had does did'.split(' '));
// Same stable pick as server/captions.mjs so the `cycle` colours match the export.
const pick=(k:number,n:number,prev:number)=>{if(n<2)return 0;const r=Math.floor(Math.abs(Math.sin(k*12.9898+1)*43758.5453))%(prev<0?n:n-1);return prev>=0&&r>=prev?r+1:r;};
function wordColor(look:Look,words:Word[],k:number,now=-1){const pal=look.palette||[look.hot||look.color];
 if(look.rule==='active')return k===now?look.hot||look.color:look.color;
 if(look.rule==='alternate')return pal[k%pal.length];
 if(look.rule==='cycle'){let prev=-1;for(let i=0;i<=k;i++)prev=pick(i,pal.length,prev);return pal[prev];}
 if(look.rule==='keywords'){const size=look.words>=3?look.words:6,first=Math.floor(k/size)*size,phrase=words.slice(first,first+size).map(w=>w.text.replace(/[^\p{L}\p{N}']/gu,''));let hot=-1;phrase.forEach((b,i)=>{if(b.length>=4&&!STOP.has(b.toLowerCase())&&(hot<0||b.length>phrase[hot].length))hot=i;});return k-first===hot||/[!?]$/.test(words[k].text)?pal[Math.floor(k/size)%pal.length]:look.color;}
 return look.color;}
function ReferenceCaption({look,words,time,top,wide,x=.5,scale=1}:{look:Look;words:Word[];time:number;top:string;wide:boolean;x?:number;scale?:number}){
 let i=words.length-1;while(i>=0&&words[i].start>time)i--;if(i<0||time>=words[i].end+(look.group?Math.max(look.group.hold,.04):.15))return null;
 const g=look.group;let first=Math.floor(i/look.words)*look.words,size=look.words;if(g){let n=0;for(const x of groupWords(words,g) as Word[][]){if(i<n+x.length){first=n;size=x.length;break;}n+=x.length;}}
 const one=!!g&&!look.build&&!g.phrase,shown=one?[words[i]]:words.slice(first,look.build?i+1:first+size),start=one?i:first;
 const text=shown.map(w=>look.textCase==='upper'?w.text.toUpperCase():look.textCase==='lower'?w.text.toLowerCase():w.text),chars=Math.max(...text.map(t=>t.length),text.join(' ').length/(look.build&&!g||g&&g.lines>1?2:1));
 const fs=scaleCaption(Math.min(look.fs,Math.max(g?.minSize||0,(look.fit||900)/(Math.max(1,Math.min(chars,28))*(GW[look.font]||.47)))),scale,{chars,gw:GW[look.font]||.47,wide}),unit=wide?1080/1920:1,em=(EM[look.font]||.65)*fs/10.8*unit,px=(n:number)=>`${(n/10.8*unit).toFixed(3)}cqw`;
 const hard=[look.shadow?`${px(look.shadow)} ${px(look.shadow)} 0 ${look.shade||'#000'}`:'',look.soft?`${px(3)} ${px(3)} ${px(8)} #00000080`:''].filter(Boolean);
 const style={top,...sideways(x),fontFamily:`'${look.font}'`,fontSize:`${em.toFixed(3)}cqw`,textTransform:'none',lineHeight:look.box?1.15:1.08,textShadow:hard.join(',')||'none',WebkitTextStroke:look.outline?`${px(look.outline*2)} ${look.edge||'#000'}`:undefined,letterSpacing:look.spacing?px(look.spacing):undefined,paintOrder:'stroke fill',textWrap:'balance'} as CSSProperties;
 return <div className="live-caption" style={style}><span style={look.box?{background:look.box,padding:`0 ${px(14)}`,boxDecorationBreak:'clone',WebkitBoxDecorationBreak:'clone'}:undefined}>{shown.map((w,j)=>{const c=wordColor(look,words,start+j,i),glow=look.glow&&c.toUpperCase()!==look.color.toUpperCase();return <span key={j} style={{color:c,textShadow:glow?`0 0 ${px(14)} ${c},${hard.join(',')||'0 0 0 transparent'}`:undefined}}>{text[j]}{j<shown.length-1?' ':''}</span>;})}</span></div>;
}
type Segment=Range&{outStart:number;part?:boolean;speed?:number};
/** Captions keep 90% of the frame's width; a dragged centre moves that band sideways. */
const sideways=(x:number):CSSProperties=>Math.abs(x-.5)<.001?{}:{left:`${((x-.5)*100+5).toFixed(2)}%`,right:`${((.5-x)*100+5).toFixed(2)}%`};
/**
 * The captions' drag handle in the clip editor's preview: drag to place them (snaps to the centre lines), arrow keys
 * to nudge (Shift for bigger steps), double-click to put them back on the template's spot. Shares of the frame.
 */
function CaptionHandle({x,y,custom,onMove}:{x:number;y:number;custom:boolean;onMove:(p:{x:number;y:number}|null)=>void}){
 const drag=useRef<{dx:number;dy:number;rect:DOMRect}|null>(null),frame=useRef(0),pending=useRef<{x:number;y:number}|null>(null);
 const place=(px:number,py:number)=>{let nx=Math.min(.85,Math.max(.15,px)),ny=Math.min(.95,Math.max(.05,py));if(Math.abs(nx-.5)<.025)nx=.5;if(Math.abs(ny-.5)<.015)ny=.5;return {x:+nx.toFixed(4),y:+ny.toFixed(4)};};
 const flush=()=>{frame.current=0;if(pending.current)onMove(pending.current);};
 return <div className={`live-caption-handle ${custom?'custom':''}`} style={{left:`${x*100}%`,top:`${y*100}%`}} role="slider" tabIndex={0} aria-label="Captions: drag to move, arrow keys to nudge, double-click to reset" aria-valuetext={`${Math.round(x*100)}% across, ${Math.round(y*100)}% down`}
  onPointerDown={e=>{e.preventDefault();e.stopPropagation();const rect=(e.currentTarget.parentElement as HTMLElement).getBoundingClientRect();drag.current={dx:(e.clientX-rect.left)/rect.width-x,dy:(e.clientY-rect.top)/rect.height-y,rect};e.currentTarget.setPointerCapture(e.pointerId);}}
  onPointerMove={e=>{const d=drag.current;if(!d)return;pending.current=place((e.clientX-d.rect.left)/d.rect.width-d.dx,(e.clientY-d.rect.top)/d.rect.height-d.dy);if(!frame.current)frame.current=requestAnimationFrame(flush);}}
  onPointerUp={e=>{if(!drag.current)return;drag.current=null;e.currentTarget.releasePointerCapture?.(e.pointerId);if(frame.current){cancelAnimationFrame(frame.current);frame.current=0;}if(pending.current){onMove(pending.current);pending.current=null;}}}
  onDoubleClick={e=>{e.stopPropagation();onMove(null);}}
  onKeyDown={e=>{const step=e.shiftKey?.05:.01,d={ArrowLeft:[-step,0],ArrowRight:[step,0],ArrowUp:[0,-step],ArrowDown:[0,step]}[e.key];if(!d)return;e.preventDefault();e.stopPropagation();onMove(place(x+d[0],y+d[1]));}}>
  <span>Captions · drag to move</span>
 </div>;
}
/** The hook on the preview: double-click to retype it, drag to place it. With its own look it is sized like the export. */
function HookStage({text,settings,accent,fontFamily,wide,onText,onMove,children}:React.PropsWithChildren<{text:string;settings:Partial<Settings>;accent:string;fontFamily?:string;wide:boolean;onText?:(t:string)=>void;onMove?:(p:{x:number;y:number}|null)=>void}>){
 const [editing,setEditing]=useState(false),drag=useRef<{x:number;y:number;hx:number;hy:number;rect:DOMRect}|null>(null),own=settings.hookLook as HookLook|null|undefined,editorial=settings.framing==='editorial',styled=!!own&&!editorial;
 const def=hookDefaults(String(settings.style)),f=layerFont(own?.font||def.font),upper=own?.upper??def.upper,face={...titleFace(String(settings.style)),font:f.family,upper,...(own?.size?{size:own.size,min:Math.round(own.size*.6)}:{})},{rows,size:fs,hot}=hookRows(text,face,wide) as {rows:string[][];size:number;hot:number},unit=wide?1920:1080,px=(v:number)=>`${(v/unit*100).toFixed(3)}cqw`,L=1/f.em;
 const place:CSSProperties=styled?{...(own!.y!==undefined?{top:`${own!.y*100}%`,transform:'none'}:settings.hookPosition==='middle'?{}:{top:wide?'8.9%':'13%'}),...(own!.x!==undefined?{left:`${(own!.x-.5)*100+6}%`,right:`${(.5-own!.x)*100+6}%`}:{})}:{};
 const type={'--hook-accent':own?.accentColor||accent,fontFamily:`'${f.family}'`,fontWeight:f.weight,fontSize:px(fs*f.em),lineHeight:`${L.toFixed(3)}em`,textTransform:'none',color:own?.color||'#ffffff',WebkitTextStroke:`${px((own?.outline??8)*2)} ${own?.outlineColor||'#000000'}`,paintOrder:'stroke fill',whiteSpace:'nowrap',transform:`translateY(${(f.asc-(L+f.A-f.D)/2).toFixed(3)}em)`} as CSSProperties; let n=0;
 return <div className={`live-hook ${settings.hookPosition==='middle'?'middle':''} ${styled?'own':''} ${onText&&!editorial?'editable':''}`} style={place} title="Drag to move, double-click to edit"
  onPointerDown={e=>{if(!onMove||editing||editorial)return;const frame=(e.currentTarget.parentElement as HTMLElement).getBoundingClientRect(),me=e.currentTarget.getBoundingClientRect();e.currentTarget.setPointerCapture(e.pointerId);drag.current={x:e.clientX,y:e.clientY,hx:(me.left+me.width/2-frame.left)/frame.width,hy:(me.top-frame.top)/frame.height,rect:frame};}}
  onPointerMove={e=>{const d=drag.current;if(!d||Math.hypot(e.clientX-d.x,e.clientY-d.y)<4)return;let x=Math.min(.9,Math.max(.1,d.hx+(e.clientX-d.x)/d.rect.width));if(Math.abs(x-.5)<.025)x=.5;onMove!({x:+x.toFixed(4),y:+Math.min(.9,Math.max(.02,d.hy+(e.clientY-d.y)/d.rect.height)).toFixed(4)});}}
  onPointerUp={()=>{drag.current=null;}} onDoubleClick={()=>{if(onText)setEditing(true);}}>
  {editing?<textarea autoFocus aria-label="Edit hook" rows={2} maxLength={80} defaultValue={text} onFocus={e=>e.currentTarget.select()} onPointerDown={e=>e.stopPropagation()} onKeyDown={e=>{e.stopPropagation();if(e.key==='Escape'||(e.key==='Enter'&&!e.shiftKey)){e.preventDefault();e.currentTarget.blur();}}} onBlur={e=>{setEditing(false);const t=e.currentTarget.value.replace(/\s+/g,' ').trim();if(t&&t!==text)onText?.(t);}}/>
   :styled?<span className="hook-title" style={type}>{rows.map((r,ri)=><span key={ri} style={{display:'block'}}>{r.map((w,i)=><span key={i} style={n++===hot?{color:own?.accentColor||(settings.accentColor==='auto'||!settings.accentColor?cssColor((CAPTION_STYLES[String(settings.style)]||CAPTION_STYLES.clean).active):accent)}:undefined}>{w}{i<r.length-1?' ':''}</span>)}</span>)}</span>:<HookTitle text={text} accent={accent} fontFamily={fontFamily}/>}{children}</div>;
}
type Phase={kind:'normal'}|{kind:'cold';until:number}|{kind:'hold';label:string}|{kind:'replay';until:number;label:string};

/**
 * Approximates the export over the source video: crop, framing, hook title, captions, and the edit itself —
 * cuts are skipped, extra parts follow, and freezes, replays, the cold open and on-screen effects play out.
 * `words` already carry caption corrections and exclude cut words.
 */
export default function LivePreview({media=[],onMedia,onCanvas,clip,texts=[],frames=[],layer=null,onLayer,onTexts,onHook,onHookMove,onWord,video,src,segments,words,settings,hook,sourceAspect,samples,fontFamily,accent,effects=[],coldOpenAt,stack=null,onCaptionMove,onFreeLayout}:{media?:MediaLayer[];onMedia?:(m:MediaLayer[],key?:string)=>void;onCanvas?:(c:Canvas)=>void;clip:Range;texts?:TextLayer[];frames?:FrameMoment[];layer?:string|null;onLayer?:(id:string|null)=>void;onTexts?:(t:TextLayer[],key?:string)=>void;onHook?:(text:string)=>void;onHookMove?:(p:{x:number;y:number}|null)=>void;onWord?:(index:number,text:string)=>void;onCaptionMove?:(p:{x:number;y:number}|null)=>void;onFreeLayout?:()=>void;stack?:StackLayout|null;video:RefObject<HTMLVideoElement|null>;src:string;segments:Segment[];words:Word[];settings:Partial<Settings>&EngagementSettings;hook:string;sourceAspect:number;samples:{time:number;centerX:number}[];fontFamily?:string;accent:string;effects?:Effect[];coldOpenAt?:number}){
 const [time,setTime]=useState(segments[0]?.start??0),[playing,setPlaying]=useState(false),[mode,setMode]=useState<'edited'|'original'>('edited'),[phase,setPhase]=useState<Phase>({kind:'normal'}),[rewind,setRewind]=useState(false);
 const raf=useRef(0),seg=useRef(0),done=useRef(new Set<string>()),last=useRef(0),phaseRef=useRef<Phase>({kind:'normal'}),holding=useRef(false),timer=useRef(0);
 const first=segments[0],total=outputLength(segments);
 const setP=(p:Phase)=>{phaseRef.current=p;setPhase(p);};
 // Refs so the playback loop always sees the latest edit without restarting.
 const live=useRef({segments,effects,settings,coldOpenAt,mode});live.current={segments,effects,settings,coldOpenAt,mode};
 useEffect(()=>{const v=video.current;if(!v)return;
  const restart=()=>{const {segments:s,settings:o,coldOpenAt:c}=live.current;seg.current=0;done.current.clear();v.playbackRate=1;if(o.coldOpen&&Number.isFinite(c)){const len=Number(o.coldOpenSeconds??1.6);v.currentTime=Math.max(0,c!-len*.6);setP({kind:'cold',until:c!+len*.4});}else{v.currentTime=s[0]?.start??0;setP({kind:'normal'});}last.current=v.currentTime;};
  const tick=()=>{const {segments:s,effects:fx,mode:m}=live.current,t=v.currentTime,p=phaseRef.current;setTime(t);
   if(m==='edited'&&s.length&&!holding.current){
    if(p.kind==='cold'){if(t>=p.until){setRewind(true);window.setTimeout(()=>setRewind(false),380);v.currentTime=s[0].start;seg.current=0;setP({kind:'normal'});}}
    else if(p.kind==='replay'){if(t>=p.until){v.playbackRate=s[seg.current]?.speed||1;setP({kind:'normal'});}}
    else{
     let cur=s[seg.current];if(!cur||t<cur.start-.35||t>cur.end+.35){const i=s.findIndex(x=>t>=x.start-.05&&t<x.end);seg.current=i<0?0:i;cur=s[seg.current];}
     if(v.playbackRate!==(cur.speed||1))v.playbackRate=cur.speed||1;
     for(const e of fx){if(done.current.has(e.id)||e.at<cur.start||e.at>cur.end)continue;
      if(e.type==='freeze'&&last.current<e.at&&t>=e.at){done.current.add(e.id);holding.current=true;v.pause();setP({kind:'hold',label:e.text||'WAIT FOR IT…'});timer.current=window.setTimeout(()=>{holding.current=false;setP({kind:'normal'});v.play().catch(()=>{});},Number(e.duration??.9)*1000);break;}
      const d=Number(e.duration??2),endAt=e.at+d*.25;
      if(e.type==='replay'&&last.current<endAt&&t>=endAt){done.current.add(e.id);v.currentTime=Math.max(cur.start,e.at-d*.75);v.playbackRate=.6;setP({kind:'replay',until:endAt,label:e.text||'REPLAY'});break;}
     }
     if(!holding.current&&phaseRef.current.kind==='normal'&&t>=cur.end-.02){if(seg.current<s.length-1){seg.current++;const n=s[seg.current];if(Math.abs(n.start-cur.end)>.03)v.currentTime=n.start+.002;}else{v.pause();restart();}}
    }
   }
   last.current=v.currentTime;raf.current=requestAnimationFrame(tick);};
  const play=()=>{setPlaying(true);cancelAnimationFrame(raf.current);const {segments:s,mode:m}=live.current;if(m==='edited'&&!holding.current&&s.length){const t=v.currentTime,inside=s.some(x=>t>=x.start-.05&&t<x.end-.05);if(!inside||Math.abs(t-s[0].start)<.06)restart();else seg.current=Math.max(0,s.findIndex(x=>t>=x.start-.001&&t<x.end-.001));}last.current=v.currentTime;raf.current=requestAnimationFrame(tick);};
  const pause=()=>{if(holding.current)return;setPlaying(false);cancelAnimationFrame(raf.current);setTime(v.currentTime);};
  const sync=()=>setTime(v.currentTime);
  v.addEventListener('play',play);v.addEventListener('pause',pause);v.addEventListener('seeked',sync);v.addEventListener('loadedmetadata',sync);
  return()=>{cancelAnimationFrame(raf.current);window.clearTimeout(timer.current);v.removeEventListener('play',play);v.removeEventListener('pause',pause);v.removeEventListener('seeked',sync);v.removeEventListener('loadedmetadata',sync);};},[video]);
 const wide=settings.outputFormat==='video',frameAspect=wide?16/9:9/16,framing=String(settings.framing||'center');
 const free=framing==='free',canvas=(settings.canvas||CANVAS_DEFAULT) as Canvas,adjust=settings.adjust as Adjust|null|undefined;
 useEffect(()=>{if(video.current)video.current.volume=Math.min(1,Number(settings.clipVolume??1));},[settings.clipVolume]);
 const contained=framing==='fit'||framing==='editorial',center=typeof settings.cropX==='number'?settings.cropX:framing==='face'?centerAt(samples,time):.5,box=cropBox(sourceAspect,frameAspect,center);
 const active=(e:Effect,len:number)=>time>=e.at&&time<e.at+len,fx=mode==='edited'&&phase.kind!=='cold'?effects:[];
 const zoom=fx.find(e=>e.type==='zoom'&&active(e,Number(e.duration??.5))),shake=fx.some(e=>e.type==='shake'&&active(e,Number(e.duration??.4))),flash=fx.find(e=>e.type==='flash'&&active(e,Number(e.duration??.3))),pop=fx.find(e=>e.type==='pop'&&active(e,.9));
 const zoomScale=zoom?1+.18*Math.sin(Math.PI*Math.min(1,(time-zoom.at)/Number(zoom.duration??.5))):1;
 // Moment framing: the same path the export's camera follows, on the source clock.
 if(framing==='editorial'&&!wide)frames=frames.filter(f=>f.layout!=='fit');
 const share=coverShare(sourceAspect,frameAspect),// While a paused moment is being framed, show where its camera move ends.
  held=!playing&&frames.find(f=>{const r=layerRange(f,clip.start,clip.end);return f.id===layer&&time>=r.start-.05&&time<r.end;}),
  shot=mode==='edited'&&held?{x:keepInside(held.x,share.fx/held.zoom/2),y:keepInside(held.y,share.fy/held.zoom/2),zoom:held.zoom,fit:held.layout==='fit',on:true}:mode==='edited'&&phase.kind!=='cold'&&frames.length?frameAt(frameWindows(frames.map(m=>{const r=layerRange(m,clip.start,clip.end);return {...m,start:r.start,end:r.end};}),share),time,{x:contained||free||framing==='stack'||wide?.5:Math.min(1-share.fx/2,Math.max(share.fx/2,center)),y:.5}):null,moved=!!shot&&(shot.on||shot.fit);
 const stacked=mode==='edited'&&framing==='stack'&&!wide&&!!stack&&!moved;
 const videoStyle:CSSProperties=mode==='original'?{}:moved&&shot!.fit?{position:'absolute',inset:0,width:'100%',height:'100%',objectFit:'contain'}:moved?{position:'absolute',width:`${100/share.fx*shot!.zoom}%`,height:`${100/share.fy*shot!.zoom}%`,left:`${50-shot!.x*100/share.fx*shot!.zoom}%`,top:`${50-shot!.y*100/share.fy*shot!.zoom}%`,maxWidth:'none',objectFit:'fill'}:stacked?{position:'absolute',inset:0,width:'100%',height:'100%',opacity:0}:free?{position:'absolute',left:`${canvas.x*100}%`,top:`${canvas.y*100}%`,width:`${canvas.w*100}%`,height:'auto',maxWidth:'none',transform:'translate(-50%,-50%)'}:wide?{position:'absolute',inset:0,width:'100%',height:'100%',objectFit:'contain'}:contained?{position:'absolute',left:0,width:'100%',top:framing==='editorial'?'26%':'50%',height:'auto',transform:framing==='editorial'?undefined:'translateY(-50%)'}:{position:'absolute',top:0,height:'100%',width:`${box.width}%`,left:`${box.left}%`,maxWidth:'none',objectFit:'cover'};
 const context=String(settings.contextText||'').trim(),out=toOutput(time,segments),elapsed=out??0,showHook=settings.hookEnabled!==false&&!!hook&&phase.kind!=='cold'&&(settings.titleMode==='persistent'||elapsed<Number(settings.hookDuration||2.8)),chunk=settings.captionsEnabled===false||phase.kind==='cold'?null:captionChunk(words,time);
 // Reference styles use their own font unless a caption font is chosen (fontFamily is then the user's pick).
 const custom=Number.isFinite(settings.captionY),capY=custom?Number(settings.captionY):parseFloat(CAPTION_TOP[String(settings.captionPosition||'lower')]||'68')/100,capX=Number.isFinite(settings.captionX)?Number(settings.captionX):.5;
 const captionTop=`${(capY*100).toFixed(2)}%`,base=LOOKS[String(settings.style||'')],look=ownLook(settings,fontFamily,accent)||(base&&settings.font&&settings.font!=='auto'&&fontFamily?{...base,font:fontFamily}:base);
 const now=words.reduce((at,w,i)=>w.start<=time?i:at,-1),quick=onWord&&!playing&&now>=0&&time<words[now].end+1?words.slice(Math.max(0,now-1),now+4) as (Word&{i?:number})[]:[];
 function toggle(){const v=video.current;if(!v)return;if(v.paused&&!holding.current)v.play().catch(()=>{});else{holding.current=false;window.clearTimeout(timer.current);setP({kind:'normal'});v.pause();}}
 function seek(o:number){const t=toSource(o,segments);if(video.current){video.current.currentTime=t;video.current.playbackRate=1;}seg.current=Math.max(0,segments.findIndex(s=>t>=s.start&&t<=s.end));setP({kind:'normal'});setTime(t);}
 const label=phase.kind==='hold'||phase.kind==='replay'?phase.label:phase.kind==='cold'?'Cold open':'';
 return <div className="live-preview">
  <div className="live-mode" role="radiogroup" aria-label="Preview mode"><button type="button" role="radio" aria-checked={mode==='edited'} className={mode==='edited'?'chosen':''} onClick={()=>setMode('edited')}><Eye size={14}/>As edited</button><button type="button" role="radio" aria-checked={mode==='original'} className={mode==='original'?'chosen':''} onClick={()=>setMode('original')}><Film size={14}/>Original</button></div>
  <div className={`live-frame ${mode} framing-${framing} ${wide?'wide':'tall'} ${shake&&mode==='edited'?'is-shaking':''} ${phase.kind==='hold'?'is-frozen':''}`} style={mode==='edited'?{aspectRatio:String(frameAspect)}:undefined}>
   <div className="live-zoom" style={mode==='edited'&&zoomScale!==1?{transform:`scale(${zoomScale.toFixed(3)})`}:undefined}>{mode==='edited'&&!moved&&(free?canvas.bg==='blur'?<BlurFill video={video} filter={adjustCss(adjust)}/>:<i style={{position:'absolute',inset:0,background:canvas.bg}}/>:(framing==='fit'||wide)&&<BlurFill video={video} filter={adjustCss(adjust)}/>)}<video ref={video} src={src} style={mode==='edited'&&adjust?{...videoStyle,filter:adjustCss(adjust)}:videoStyle} controls={mode==='original'} playsInline preload="metadata" onLoadedMetadata={()=>{if(video.current&&first&&video.current.currentTime<first.start)video.current.currentTime=first.start;}}/>{stacked&&stack&&<StackCanvas video={video} layout={stack} sourceAspect={sourceAspect}/>}</div>
   {adjust&&<AdjustFilter adjust={adjust}/>}{mode==='edited'&&<>{free&&onCanvas&&!moved&&<CanvasStage canvas={canvas} aspect={sourceAspect} onChange={onCanvas}/>}{onMedia&&onLayer&&<MediaStage media={phase.kind==='cold'?[]:media} time={time} segments={segments} clip={clip} selected={layer} playing={playing} onSelect={onLayer} onChange={onMedia}/>}{showHook&&<HookStage text={hook} settings={settings} accent={accent} fontFamily={fontFamily} wide={wide} onText={onHook} onMove={onHookMove}>{context&&settings.hookPosition!=='middle'&&<span className="live-context">{context}</span>}</HookStage>}{context&&(!showHook||settings.hookPosition==='middle')&&<span className="live-context alone">{context}</span>}{settings.seriesLabel&&<span className="live-series">{String(settings.seriesLabel)}</span>}
    {look&&settings.captionsEnabled!==false&&phase.kind!=='cold'&&<ReferenceCaption look={look} words={words} time={time} top={captionTop} wide={wide} x={capX} scale={Number(settings.captionScale)||1}/>}
    {settings.watermark&&<div aria-hidden="true" style={{position:'absolute',left:0,right:0,top:`${(Number(settings.watermarkY??.82)*100).toFixed(1)}%`,transform:'translateY(-50%)',textAlign:'center',fontFamily:`'${look?.font||'Work Sans'}'`,fontWeight:700,fontSize:`${((EM[look?.font||'Work Sans']||.65)*(wide?30/19.2:38/10.8)).toFixed(3)}cqw`,color:'#ffffff73',WebkitTextStroke:`${(wide?2/19.2:2/10.8).toFixed(3)}cqw #0000004c`,paintOrder:'stroke fill',pointerEvents:'none',zIndex:1}}>{String(settings.watermark)}</div>}
    {chunk&&!look&&<div className="live-caption" style={{top:captionTop,...sideways(capX),fontFamily,'--hook-accent':accent} as CSSProperties}>{chunk.words.map((w:{text:string;active:boolean},i:number)=><span key={i} className={w.active?'active':undefined}>{w.text}{i<chunk.words.length-1?' ':''}</span>)}</div>}
    {pop&&<div className="live-pop" key={pop.id} style={{fontFamily,'--hook-accent':accent} as CSSProperties}>{pop.emoji&&<span className="live-pop-emoji">{pop.emoji}</span>}{pop.text||'!!'}</div>}
    {label&&<div className={`live-label phase-${phase.kind}`}>{label}</div>}
    {flash&&<i className="live-flash" style={{opacity:Math.max(0,1-(time-flash.at)/Number(flash.duration??.3))}}/>}{rewind&&<i className="live-rewind"/>}
    {onCaptionMove&&settings.captionsEnabled!==false&&<CaptionHandle x={capX} y={capY} custom={custom} onMove={onCaptionMove}/>}
    {onTexts&&onLayer&&phase.kind!=='cold'&&<TextStage texts={texts} time={time} segments={segments} clip={clip} selected={layer} playing={playing} onSelect={onLayer} onChange={onTexts}/>}
    {onFreeLayout&&!free&&!moved&&!stack&&<button type="button" className="live-move-video" onClick={onFreeLayout} title="Switch to a free layout so you can drag the video and pull its corner to resize it">Move / resize video</button>}
    <span className="live-badge">Preview</span></>}
  </div>
  {mode==='edited'&&<div className="live-controls"><button type="button" className="icon-button" onClick={toggle} aria-label={playing?'Pause preview':'Play preview'}>{playing?<Pause size={18}/>:<Play size={18}/>}</button><input type="range" aria-label="Preview position" min={0} max={Math.max(.1,total)} step={0.05} value={Math.min(total,Math.max(0,elapsed))} onChange={e=>seek(e.target.valueAsNumber)}/><span className="live-time">{clock(elapsed)} / {clock(total)}</span></div>}
  {mode==='edited'&&settings.captionsEnabled!==false&&quick.length>0&&<div className="caption-quick"><span>Captions here:</span>{quick.map(w=>w.i===undefined?null:<input key={w.i} aria-label={`Caption word ${w.text}`} maxLength={120} value={w.text} onChange={e=>{if(e.target.value)onWord!(w.i!,e.target.value);}}/>)}</div>}
 </div>;
}
