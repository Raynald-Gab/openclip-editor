// The export side of text layers and moment framing (web/src/layers.mjs holds the shared model and maths).
import fs from 'node:fs';import path from 'node:path';import {ROOT} from './config.mjs';
import {layerFont,layerRange,wrapSpan,frameWindows,coverShare,LINE,IN_TIME,OUT_TIME,typeTime} from '../web/src/layers.mjs';

/** Where a source range plays in the finished edit: merged {start,end} output ranges (the cold-open teaser is left out). */
export function outputWindows(layer,edl,clip,{snap=false}={}){
 const r=layerRange(layer,clip.start,clip.end),segs=edl.filter(s=>s.kind!=='cold'),last=segs.at(-1);if(!last)return [];
 if(layer.wrap){const w=wrapSpan(layer,segs.filter(s=>!s.kind||s.kind==='main'),s=>s.outputStart);return w?[{start:w.a,end:w.b}]:[];}
 const out=[],add=(a,b)=>{const prev=out.at(-1);if(b-a<.01)return;if(prev&&a-prev.end<.05)prev.end=Math.max(prev.end,b);else out.push({start:a,end:b});};
 for(const s of segs){
  if(s.kind==='freeze'||s.kind==='skull'){if(s.start>=r.start-.04&&(r.open||s.start<r.end))add(s.outputStart,s.outputEnd);continue;}
  const a=Math.max(s.start,r.start),b=Math.min(s.end,r.end);if(b>a)add(s.outputStart+(a-s.start)/(s.speed||1),b>=s.end?s.outputEnd:s.outputStart+(b-s.start)/(s.speed||1));
 }
 // No end of its own: it stays until the edit is over, extra parts included.
 if(r.open&&out.length)out.splice(0,out.length,{start:out[0].start,end:last.outputEnd});
 // A text placed only on a pause that was trimmed away shows at the next kept moment instead of vanishing.
 if(snap&&!out.length){const next=segs.find(s=>s.start>=r.start&&s.start-r.end<2);if(next)out.push({start:next.outputStart,end:Math.min(last.outputEnd,next.outputStart+Math.max(.8,Math.min(2,r.end-r.start)))});}
 return out;
}

const tables=new Map();
/** Width of a line in ems, from the font file's own advance widths (kerning ignored). */
export function lineWidth(text,font){
 let f=tables.get(font.id);
 if(!f){
  const d=fs.readFileSync(path.join(ROOT,'assets','fonts',font.file)),t={};for(let i=0;i<d.readUInt16BE(4);i++)t[d.toString('latin1',12+i*16,16+i*16)]=d.readUInt32BE(20+i*16);
  const upm=d.readUInt16BE(t.head+18),count=d.readUInt16BE(t.hhea+34),map=new Map();
  for(let i=0;i<d.readUInt16BE(t.cmap+2);i++){
   const at=t.cmap+d.readUInt32BE(t.cmap+8+i*8);if(d.readUInt16BE(at)!==4)continue;const n=d.readUInt16BE(at+6)/2;
   for(let s=0;s<n;s++){
    const end=d.readUInt16BE(at+14+s*2),start=d.readUInt16BE(at+16+n*2+s*2),delta=d.readUInt16BE(at+16+n*4+s*2),ro=at+16+n*6+s*2,range=d.readUInt16BE(ro);
    for(let c=start;c<=end&&c<0xffff;c++){let g=range?d.readUInt16BE(ro+range+(c-start)*2):c;if(range&&!g)continue;g=(g+delta)&0xffff;map.set(c,g);}
   }
   break;
  }
  f={upm,map,width:g=>d.readUInt16BE(t.hmtx+Math.min(g,count-1)*4)};tables.set(font.id,f);
 }
 let w=0;for(const ch of text){const g=f.map.get(ch.codePointAt(0));w+=g===undefined?f.upm:f.width(g);}return w/f.upm;
}

const stamp=t=>{const n=Math.max(0,Math.round(t*100));return `${Math.floor(n/360000)}:${String(Math.floor(n/6000)%60).padStart(2,'0')}:${String(Math.floor(n/100)%60).padStart(2,'0')}.${String(n%100).padStart(2,'0')}`;};
const colour=h=>`&H${h.slice(5,7)}${h.slice(3,5)}${h.slice(1,3)}&`.toUpperCase(),alpha=o=>`&H${Math.round((1-o)*255).toString(16).padStart(2,'0').toUpperCase()}&`;
const safe=s=>s.replaceAll('\\','＼').replaceAll('{','｛').replaceAll('}','｝'),n1=v=>(+v).toFixed(1);
/** ASS events for the text layers. Every line is its own event, so line spacing and centring match the preview. */
export function layersAss(layers,edl,clip,{width,height}){
 const lines=[];
 (layers||[]).forEach((l,index)=>{
  const windows=outputWindows(l,edl,clip,{snap:true}),f=layerFont(l.font),px=l.size*width,cx=l.x*width,cy=l.y*height,rows=(l.upper?l.text.toUpperCase():l.text).split('\n'),sp=l.spacing*px;
  const wide=Math.max(...rows.map(r=>lineWidth(r,f)*px+[...r].length*sp)),an={left:4,center:5,right:6}[l.align],layer=10+index*2;
  windows.forEach((w,k)=>{
   const first=k===0,final=k===windows.length-1,len=w.end-w.start,ms=Math.round(len*1000),u=first?Math.round(Math.min(IN_TIME,len/2)*1000):0,dn=final?Math.round(Math.min(OUT_TIME,len/2)*1000):0;
   const fade=`\\fad(${first&&!['none','typewriter'].includes(l.in)?l.in==='fade'?u:Math.round(u/3):0},${final&&l.out!=='none'?dn:0})`;
   const pop=(first&&l.in==='pop'?`\\fscx60\\fscy60\\t(0,${Math.round(u*.6)},\\fscx108\\fscy108)\\t(${Math.round(u*.6)},${u},\\fscx100\\fscy100)`:'')+(final&&l.out==='pop'?`\\t(${ms-dn},${ms},\\fscx60\\fscy60)`:'');
   const place=(x,y)=>first&&l.in==='slide'?`\\move(${n1(x)},${n1(y+height*.04)},${n1(x)},${n1(y)},0,${u})`:`\\pos(${n1(x)},${n1(y)})`,turn=l.rotate?`\\org(${n1(cx)},${n1(cy)})\\frz${n1(-l.rotate)}`:'',head=`${stamp(w.start)},${stamp(w.end)},Title,,0,0,0,,`;
   if(l.box){
    const pad=px*.28,bw=wide+pad*2,bh=(rows.length-1)*px*LINE+f.cap*px+pad*2,left=l.align==='left'?cx-pad:l.align==='right'?cx-wide-pad:cx-bw/2,r=Math.min(px*.18,bh/2),R=n1(bw-r),B=n1(bh-r),W=n1(bw),H=n1(bh),q=n1(r);
    lines.push(`Dialogue: ${layer},${head}{\\an5${place(left+bw/2,cy)}${turn}${fade}${pop}\\bord0\\shad0\\1c${colour(l.box)}\\1a${alpha(l.opacity)}\\p1}m ${q} 0 l ${R} 0 b ${W} 0 ${W} 0 ${W} ${q} l ${W} ${B} b ${W} ${H} ${W} ${H} ${R} ${H} l ${q} ${H} b 0 ${H} 0 ${H} 0 ${B} l 0 ${q} b 0 0 0 0 ${q} 0{\\p0}`);
   }
   let typed=0;const all=rows.join(''),each=typeTime(all)*100/([...all].length||1);
   rows.forEach((row,i)=>{
    const chars=[...row],from=typed;typed+=chars.length;if(!row.trim())return;
    const centre=cy+(i-(rows.length-1)/2)*px*LINE,y=centre-(f.asc-.5/f.em-f.cap/2)*px,type=first&&l.in==='typewriter',a=alpha(l.opacity);
    // Typewriter: letters wait their turn (karaoke timing with an invisible unsung colour).
    const body=type?`{\\ko${Math.round(from*each)}}`+chars.map((c,j)=>`{\\ko${Math.round((from+j+1)*each)-Math.round((from+j)*each)}}${safe(c)}`).join(''):safe(row);
    lines.push(`Dialogue: ${layer+1},${head}{\\an${an}${place(cx,y)}${turn}${fade}${pop}\\fn${f.family}\\b${f.weight>=700?1:0}\\fs${n1(px/f.em)}${sp?`\\fsp${n1(sp)}`:''}\\1c${colour(l.color)}\\3c${colour(l.outlineColor)}\\4c&H000000&\\1a${a}\\3a${a}\\4a${alpha(l.opacity*.7)}${type?'\\2a&HFF&':''}\\bord${n1(l.outline*px)}\\shad${n1(l.shadow*px)}}${body}`);
   });
  });
 });
 return lines.length?lines.join('\n')+'\n':'';
}

/** Framing moments on the finished edit's clock, ready for the filters below. */
export const placeFrames=(frames,edl,clip)=>(frames||[]).flatMap(m=>outputWindows(m,edl,clip).map(w=>({...m,start:w.start,end:w.end})));
const s4=v=>(+v).toFixed(4),ramp=p=>`(st(0,clip(${p},0,1))*0+ld(0)*ld(0)*(3-2*ld(0)))`;
/** FFmpeg expression for one window's weight on clock T; if() keeps the costly part idle outside the window. */
function weight(w,T){
 const up=w.up>0?ramp(`(${T}-${s4(w.a)})/${s4(w.up)}`):'1',down=w.down>0?ramp(`(${s4(w.b)}-${T})/${s4(w.down)}`):'1';
 return `if(gte(${T},${s4(w.a)})*lt(${T},${s4(w.b)}),min(${up},${down}),0)`;
}
/**
 * Filter lines that take [cutv] to [framed] with moment framing over the normal framing lines `base`.
 * `crop` = the normal framing is itself a crop around `center` (an expression of t): then one moving camera does it all.
 * Otherwise (stacked facecam, whole picture, white canvas) the zoomed picture is laid over the normal one for its moments.
 */
export function momentFilters(base,frames,{crop,center='0.5',width,height,aspect}){
 const share=coverShare(aspect,width/height),windows=frameWindows(frames,share),zooms=windows.filter(w=>w.layout==='crop'),fits=windows.filter(w=>w.layout==='fit');if(!windows.length)return base;
 const during=list=>list.map(w=>`between(t,${s4(w.a)},${s4(w.b-.001)})`).join('+'),size=`${width}:${height}`,even=v=>Math.round(v/8)*2,quarter=`${even(width)}:${even(height)}`;
 const camera=(from,to)=>{
  const T='(on/30)',cx=crop?center:'0.5',halfX=share.fx/2,halfY=share.fy/2,limit=(v,h)=>h>=.4999?'0.5':`clip(${v},${s4(h)},${s4(1-h)})`;
  // Both filters follow the same path: crop moves the 9:16 band over the picture, zoompan then closes in inside it.
  const path=(k,b,clock)=>`(${b}${zooms.map(w=>`+(${s4(w[k])}-(${b}))*${weight(w,clock)}`).join('')})`,onClock=e=>e.replace(/\bt\b/g,T);
  const X=path('x',cx,'t'),Y=path('y','0.5','t'),XZ=onClock(X),YZ=onClock(Y),band=`scale=${size}:force_original_aspect_ratio=increase,crop=${size}:x='max(0,min(iw-ow,iw*${limit(X,halfX)}-ow/2))':y='max(0,min(ih-oh,ih*${limit(Y,halfY)}-oh/2))',setsar=1`;
  if(!zooms.length)return `[${from}]${band}[${to}]`;
  const z=`1${zooms.map(w=>`+${s4(w.zoom-1)}*${weight(w,T)}`).join('')}`,inX=`(0.5+(${XZ}-${limit(XZ,halfX)})/${s4(share.fx)})`,inY=`(0.5+(${YZ}-${limit(YZ,halfY)})/${s4(share.fy)})`;
  return `[${from}]${band},zoompan=z='${z}':x='max(0,min(iw-iw/zoom,iw*${inX}-iw/zoom/2))':y='max(0,min(ih-ih/zoom,ih*${inY}-ih/zoom/2))':d=1:s=${width}x${height}:fps=30,setsar=1[${to}]`;
 };
 const needs=[...(crop||zooms.length?['mzoom']:[]),...(crop?[]:['mbase']),...(fits.length?['mfit']:[])],out=[`[cutv]split=${needs.length}${needs.map(x=>`[${x}]`).join('')}`];let now='mnormal';
 if(crop)out.push(camera('mzoom','mnormal'));
 else{
  out.push(...base.map(f=>f.replaceAll('[cutv]','[mbase]').replaceAll('[framed]','[mnormal]')));
  if(zooms.length){out.push(camera('mzoom','mcam'),`[mnormal][mcam]overlay=0:0:enable='${during(zooms)}'[mzoomed]`);now='mzoomed';}
 }
 if(fits.length){
  out.push('[mfit]split=2[mfa][mfb]',`[mfa]scale=${quarter}:force_original_aspect_ratio=increase,crop=${quarter},format=yuv420p,boxblur=6:2,scale=${size}:flags=bilinear[mfbg]`,`[mfb]scale=${size}:force_original_aspect_ratio=decrease[mffg]`,'[mfbg][mffg]overlay=(W-w)/2:(H-h)/2,setsar=1[mwhole]',`[${now}][mwhole]overlay=0:0:enable='${during(fits)}'[mdone]`);now='mdone';
 }
 out.push(`[${now}]setsar=1[framed]`);return out;
}
