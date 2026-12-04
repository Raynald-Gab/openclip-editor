// Text layers and moment framing, shared by the browser preview and the export (server/layers.mjs) so both agree.
// A layer's `start`/`end` are source seconds (docs/EDIT-CONTRACT.md); null means the clip's own start or end.
// `rel: true` layers belong to a template: their times count from the clip's start.

/** Fonts for text layers: em = unitsPerEm/(winAscent+winDescent) (libass size = pixels/em); asc, cap, A, D are shares of the em. */
export const LAYER_FONTS=[
 {id:'anton',name:'Anton',family:'Anton',weight:400,file:'Anton-Regular.ttf',em:.5769,asc:1.4043,cap:.8594,A:1.1763,D:.3291},
 {id:'montserrat-black',name:'Montserrat Black',family:'Montserrat Black',weight:400,file:'Montserrat-Black.ttf',em:.6402,asc:1.109,cap:.7,A:.968,D:.251},
 {id:'montserrat',name:'Montserrat ExtraBold',family:'Montserrat ExtraBold',weight:400,file:'Montserrat-ExtraBold.ttf',em:.6402,asc:1.109,cap:.7,A:.968,D:.251},
 {id:'barlow',name:'Barlow Condensed',family:'Barlow Condensed',weight:700,file:'BarlowCondensed-Bold.ttf',em:.7413,asc:1.075,cap:.7,A:1,D:.2},
 {id:'work',name:'Work Sans',family:'Work Sans',weight:700,file:'WorkSans-Bold.ttf',em:.6906,asc:1.105,cap:.66,A:.93,D:.243},
 {id:'luckiest',name:'Luckiest Guy',family:'Luckiest Guy',weight:400,file:'LuckiestGuy-Regular.ttf',em:.8159,asc:.9795,cap:.6953,A:.7031,D:.2969},
 {id:'bangers',name:'Bangers',family:'Bangers',weight:400,file:'Bangers-Regular.ttf',em:.5692,asc:1.401,cap:.721,A:.883,D:.181},
 {id:'comic',name:'Comic Neue',family:'Comic Neue',weight:700,file:'ComicNeue-Bold.ttf',em:.7407,asc:1,cap:.67,A:.9,D:.25},
 {id:'mono',name:'Red Hat Mono',family:'Red Hat Mono',weight:700,file:'RedHatMono-Bold.ttf',em:.7559,asc:1.018,cap:.7,A:1.018,D:.305}];
/** @param {any} id */
export const layerFont=id=>LAYER_FONTS.find(f=>f.id===id)||LAYER_FONTS[0];
export const LINE=1.14;// distance between lines, in ems
/** How far (ems) the browser must push a line down so its capitals sit centred, as the export draws them. */
/** @param {any} f @returns {number} */
export const capShift=f=>(f.cap-f.A+f.D)/2;

export const ANIM_IN=['none','fade','pop','slide','typewriter'],ANIM_OUT=['none','fade','pop'];
/** Length in seconds of the entrance, and of the exit. */
export const IN_TIME=.3,OUT_TIME=.2;
/** @param {string} text */
export const typeTime=text=>Math.min(1.5,Math.max(.3,[...text].length*.045));

const HEX=/^#[0-9a-f]{6}$/i,num=v=>typeof v==='number'&&Number.isFinite(v);
const bad=message=>{throw Object.assign(new Error(message),{status:400});};
const clampTo=(v,lo,hi,d)=>num(v)?+Math.min(hi,Math.max(lo,v)).toFixed(4):d;
const hex=(v,d)=>HEX.test(String(v))?String(v).toLowerCase():d;
function times(l,what){
 const t={};
 for(const k of ['start','end']){const v=l[k]??null;if(v!==null&&(!num(v)||v<0))bad(`${what}: invalid ${k}`);t[k]=v===null?null:+v.toFixed(3);}
 const wrap=l.wrap===true&&t.start!==null&&t.end!==null;if(!wrap&&t.start!==null&&t.end!==null&&t.end<=t.start)bad(`${what}: the end must come after the start`);
 return {...t,...(l.rel===true?{rel:true}:{}),...(wrap?{wrap:true}:{})};
}
function list(value,what,max,clean){
 if(!Array.isArray(value))bad(`${what} must be a list`);if(value.length>max)bad(`Use at most ${max} ${what}`);const ids=new Set();
 return value.map(l=>{if(!l||typeof l!=='object')bad(`Invalid item in ${what}`);if(typeof l.id!=='string'||!/^[\w-]{1,40}$/.test(l.id)||ids.has(l.id))bad(`Each item in ${what} needs a unique id`);ids.add(l.id);return clean(l);});
}

/** Text on the clip, placed and styled by hand. Size is a share of the frame width; outline, shadow and spacing are ems. */
export const TEXT_DEFAULT={text:'Your text',x:.5,y:.3,size:.09,font:'montserrat-black',color:'#ffffff',outline:.09,outlineColor:'#000000',shadow:.03,box:'',align:'center',rotate:0,opacity:1,spacing:0,upper:false,in:'pop',out:'fade'};
/** @param {any} value @returns {any[]} */
export const cleanTexts=value=>list(value,'texts',30,l=>{
 if(typeof l.text!=='string'||!l.text.trim()||l.text.length>300)bad('Each text needs 1–300 characters');const d=TEXT_DEFAULT;
 return {id:l.id,text:l.text.replace(/\r/g,'').split('\n').slice(0,8).join('\n'),...times(l,'Text'),x:clampTo(l.x,0,1,d.x),y:clampTo(l.y,0,1,d.y),size:clampTo(l.size,.015,.5,d.size),font:layerFont(l.font).id,color:hex(l.color,d.color),outline:clampTo(l.outline,0,.3,d.outline),outlineColor:hex(l.outlineColor,d.outlineColor),shadow:clampTo(l.shadow,0,.3,d.shadow),box:hex(l.box,''),align:['left','center','right'].includes(l.align)?l.align:d.align,rotate:clampTo(l.rotate,-180,180,0),opacity:clampTo(l.opacity,.05,1,1),spacing:clampTo(l.spacing,-.1,.6,0),upper:l.upper===true,in:ANIM_IN.includes(l.in)?l.in:d.in,out:ANIM_OUT.includes(l.out)?l.out:d.out};
});

/** Moment framing: for a stretch of the clip, zoom the frame on a spot of the source picture, or show the whole picture. */
export const FRAME_DEFAULT={layout:'crop',x:.5,y:.5,zoom:1.6,ease:'smooth'};
/** @param {any} value @returns {any[]} */
export const cleanFrames=value=>list(value,'framing moments',20,l=>({id:l.id,...times(l,'Framing moment'),layout:l.layout==='fit'?'fit':'crop',x:clampTo(l.x,0,1,.5),y:clampTo(l.y,0,1,.5),zoom:clampTo(l.zoom,1,4,1.6),ease:l.ease==='cut'?'cut':'smooth'}));

/** A layer's source range inside a clip. `open` marks an end that runs to the end of the edit. */
/** @param {any} l @param {number} clipStart @param {number} clipEnd */
export function layerRange(l,clipStart,clipEnd){const base=l.rel?clipStart:0,open=l.end===null||l.end===undefined;return {start:l.start===null||l.start===undefined?clipStart:base+l.start,end:open?clipEnd:base+l.end,open};}
/** Output position of a source time, on segments in play order ({start,end,speed}); a time in no segment goes to the nearest one. */
function place(t,segments,startOf){let best=null,d=Infinity;for(const s of segments){const gap=t<s.start?s.start-t:t>s.end?t-s.end:0;if(gap<d-1e-6||(gap===0&&t<s.end&&best&&t>=best.end)){d=gap;best=s;}}return best?startOf(best)+(Math.min(best.end,Math.max(best.start,t))-best.start)/(best.speed||1):null;}
/** `wrap` layers cover everything played between two source times, whatever the order of the footage. */
/** @param {any} l @param {any[]} segments @param {(s:any)=>number} startOf */
export function wrapSpan(l,segments,startOf){const a=place(l.start,segments,startOf),b=place(l.end,segments,startOf);return a===null||b===null||b<=a?null:{a,b};}
/** Where a layer's bar sits on the preview's clock: {a,b} in output seconds, or null when its footage is cut. */
/** @param {any} l @param {any[]} segments @param {{start:number,end:number}} clip */
export function layerSpan(l,segments,clip){
 if(l.wrap)return wrapSpan(l,segments,s=>s.outStart);const r=layerRange(l,clip.start,clip.end),total=segments.reduce((n,s)=>n+(s.end-s.start)/(s.speed||1),0),hit=segments.filter(s=>s.end>r.start+1e-6&&s.start<r.end-1e-6);if(!hit.length)return null;
 const first=hit[0],last=hit.at(-1);return {a:first.outStart+Math.max(0,r.start-first.start)/(first.speed||1),b:r.open?total:last.outStart+(Math.min(last.end,r.end)-last.start)/(last.speed||1)};
}
/** Templates carry only their own layers; switching template replaces those and keeps what was placed on this clip by hand. */
export const LAYER_KEYS=['textLayers','momentFrames'];
/** @param {any} current @param {any} template @returns {any} */
export function mergeLayers(current,template){
 const out={};
 for(const k of LAYER_KEYS){const own=(Array.isArray(current?.[k])?current[k]:[]).filter(l=>!l.rel),ids=new Set(own.map(l=>l.id));out[k]=[...own,...(Array.isArray(template?.[k])?template[k]:[]).filter(l=>!ids.has(l.id)).map(l=>({...l,rel:true}))];}
 return out;
}
/** Layers as a template stores them: times counted from the clip's start. */
/** @param {any[]} layers @param {number} clipStart @param {number} clipEnd @returns {any[]} */
export const toTemplateLayers=(layers,clipStart,clipEnd)=>(layers||[]).filter(l=>l.rel||l.start===null||l.start<clipEnd).map(l=>{
 if(l.rel)return l;const start=l.start===null?null:+Math.max(0,l.start-clipStart).toFixed(3);
 return {...l,rel:true,start,end:l.end===null?null:+Math.max((start||0)+.1,l.end-clipStart).toFixed(3)};
});

/** The share of the picture a frame of `frameAspect` covers at zoom 1. */
/** @param {number} sourceAspect @param {number} frameAspect */
export const coverShare=(sourceAspect,frameAspect)=>sourceAspect>=frameAspect?{fx:frameAspect/sourceAspect,fy:1}:{fx:1,fy:sourceAspect/frameAspect};
const RAMP=.35;
/** @param {number} v @param {number} half */
export const keepInside=(v,half)=>half>=.4999?.5:Math.min(1-half,Math.max(half,v));
/**
 * Weight windows for a list of framing moments on one clock: each ramps in over a..a+up and out over b-down..b.
 * Back-to-back crops hand over to each other directly instead of dipping to the normal frame in between.
 * @param {any[]} moments @param {{fx:number,fy:number}} share @returns {any[]}
 */
export function frameWindows(moments,share){
 const m=moments.filter(x=>x.end-x.start>.03).map(x=>({...x})).sort((p,q)=>p.start-q.start);
 for(let i=0;i<m.length-1;i++)if(m[i].end>m[i+1].start)m[i].end=m[i+1].start;
 const live=m.filter(x=>x.end-x.start>.03),ramp=x=>x.ease==='smooth'&&x.layout==='crop'?Math.min(RAMP,(x.end-x.start)/3):0,joined=(p,q)=>!!p&&!!q&&q.start-p.end<.1;
 return live.map((x,i)=>{
  const next=live[i+1],prev=live[i-1],up=joined(prev,x)&&prev.layout==='fit'?0:ramp(x);let b=x.end,down=ramp(x);
  if(joined(x,next)){down=next.layout==='crop'&&x.layout==='crop'?ramp(next):0;b=next.start+down;}
  return {...x,a:x.start,b,up,down,x:keepInside(x.x,share.fx/x.zoom/2),y:keepInside(x.y,share.fy/x.zoom/2)};
 });
}
const smooth=p=>p*p*(3-2*p),part=(v,len)=>len>0?smooth(Math.min(1,Math.max(0,v/len))):1;
/**
 * The frame at time t: centre, zoom, and whether the whole picture shows. `base` is the normal centre.
 * @param {any[]} windows @param {number} t @param {{x:number,y:number}} base
 */
export function frameAt(windows,t,base){
 let x=base.x,y=base.y,zoom=1,fit=false,on=false;
 for(const w of windows){if(t<w.a||t>=w.b)continue;if(w.layout==='fit'){fit=true;continue;}const k=Math.min(part(t-w.a,w.up),part(w.b-t,w.down));on=true;x+=k*(w.x-base.x);y+=k*(w.y-base.y);zoom+=k*(w.zoom-1);}
 return {x,y,zoom,fit,on};
}

/** Caption and hook look overrides. Sizes are libass sizes on the export's 1080-wide canvas, like presets/captions.json. */
export const CAPTION_NUM={size:[40,340],maxWords:[1,8],lines:[1,2],outline:[0,24],shadow:[0,24],glow:[0,30],spacing:[-6,30],boxPad:[0,50]};
export const HOOK_NUM={size:[40,260],outline:[0,24],shadow:[0,24],x:[.1,.9],y:[.02,.9]};
function look(value,nums,colours,extra){
 if(value===null||value===undefined)return null;if(typeof value!=='object'||Array.isArray(value))bad('Invalid look');const out={};
 for(const [k,[lo,hi]]of Object.entries(nums))if(num(value[k]))out[k]=clampTo(value[k],lo,hi,lo);
 for(const k of colours)if(HEX.test(String(value[k])))out[k]=String(value[k]).toLowerCase();
 extra(value,out);return Object.keys(out).length?out:null;
}
/** @param {any} value @returns {any} */
export const cleanCaptionLook=value=>look(value,CAPTION_NUM,['color','outlineColor','shadowColor','boxColor'],(v,o)=>{
 if(['upper','lower','none'].includes(v.case))o.case=v.case;if(['none','solid'].includes(v.boxStyle))o.boxStyle=v.boxStyle;if(['active','alternate','cycle','keywords'].includes(v.colorRule))o.colorRule=v.colorRule;
 if(Array.isArray(v.palette)){const p=v.palette.filter(c=>HEX.test(String(c))).slice(0,8);if(p.length)o.palette=p.map(c=>c.toLowerCase());}
 for(const k of ['maxWords','lines'])if(o[k])o[k]=Math.round(o[k]);
});
/** @param {any} value @returns {any} */
export const cleanHookLook=value=>look(value,HOOK_NUM,['color','accentColor','outlineColor'],(v,o)=>{if(LAYER_FONTS.some(f=>f.id===v.font))o.font=v.font;if(typeof v.upper==='boolean')o.upper=v.upper;});
const toAss=h=>`&H00${h.slice(5,7)}${h.slice(3,5)}${h.slice(1,3)}&`.toUpperCase();
/**
 * Caption size (Captions tab): the fitted size times the owner's scale. Bigger captions still fit across the frame
 * (94% of its width), so a long phrase never runs off the screen. The export (server/captions.mjs) and the editor preview share it.
 */
/** @param {number} size @param {number} [scale] @param {{chars?:number,gw?:number,wide?:boolean}} [o] @returns {number} */
export function scaleCaption(size,scale=1,{chars=10,gw=.5,wide=false}={}){const s=Number(scale);if(!Number.isFinite(s)||Math.abs(s-1)<.001)return size;if(s<1)return Math.max(20,Math.round(size*s));
 return Math.round(Math.max(size,Math.min(size*s,(wide?1800:1010)/(Math.max(1,Math.min(chars,28))*gw))));}
/** A caption style (presets/captions.json) with the owner's look on top. */
/** @param {any} preset @param {any} own @returns {any} */
export function styledCaptions(preset,own){
 if(!own)return preset;const p={...preset};
 for(const k of ['size','maxWords','lines','outline','shadow','glow','spacing','boxPad','colorRule'])if(own[k]!==undefined)p[k]=own[k];
 if(own.size)p.minSize=Math.round(own.size*.6);
 if(own.case){p.case=own.case;p.uppercase=own.case==='upper';}
 if(own.maxWords)p.maxChars=Math.max(own.maxWords*10,preset.maxWords>=own.maxWords?preset.maxChars:0);
 if(own.color)p.inactive=toAss(own.color);if(own.palette)p.palette=own.palette.map(toAss);
 for(const k of ['outlineColor','shadowColor','boxColor'])if(own[k])p[k]=toAss(own[k]);
 if(own.boxStyle){p.boxStyle=own.boxStyle==='solid'?'solid':undefined;p.box=false;}
 if(own.shadow!==undefined&&!own.shadow)p.shadowBlur=0;
 return p;
}

/** Hook titles: how the export sizes a hook, breaks it into rows and picks its accent word. The preview uses the same. */
export const TITLE_STOP=new Set('a an the and or but of on in at to for with from by is are was were be been it its this that his her their my your our as up out off over into vs gets got goes went has have had does did just'.split(' '));
const STRONG=/^(viral|famous|angry|mad|wild|hilarious|broke|scared|jump|wins?|loses?|lost|fails?|cries|crying|rages?|raging|banned|caught|exposed|shocked|destroys?|roasts?|pranks?|breaks?|meets?|finds?|climbs?|falls?|crashes|explodes?|insane|crazy|first|never|last|ends?|quits?|fights?|kicked|arrested|cooks?|dunks?|saves?|steals?)$/i;
export function emphasisIndex(words){let best=-1,score=-Infinity;words.forEach((raw,i)=>{const w=raw.replace(/[^\p{L}\p{N}']/gu,'');if(!w||TITLE_STOP.has(w.toLowerCase()))return;let s=w.length/20;if(STRONG.test(w))s+=4;else if(i>0&&/(ed|ing)$/i.test(w)&&w.length>4)s+=3;else if(i>0&&/[^s]s$/i.test(w)&&w.length>3)s+=2.5;else if(i===0)s+=1;if(/^\d/.test(w))s+=2;if(s>=score){score=s;best=i;}});return best;}
export const glyphWidth=(font,upper)=>({Anton:.28,'Barlow Condensed':.35,'Red Hat Mono':.45,'Montserrat Black':.38,'Montserrat ExtraBold':upper?.52:.45,'Luckiest Guy':.59}[font]??(upper?.47:.37));
const TITLE_FONTS={'comic-word':{font:'Luckiest Guy',upper:true,size:118,min:76,rows:3,width:1000,accent:'&H0000E5FF&'},'meme-phrase':{font:'Montserrat Black',upper:true,size:88,min:64},impact:{font:'Anton',upper:true,size:156,min:110},gaming:{font:'Anton',upper:true,size:156,min:110}};
export const titleFace=style=>TITLE_FONTS[style]||{font:'Montserrat Black',upper:false,size:122,min:88};
export function hookRows(text,face,wide){const maxWidth=wide?1100:face.width||900,words=text.split(' ').filter(Boolean).map(w=>face.upper?w.toUpperCase():w).reduce((a,w)=>{if(a.length&&/^\d+$/.test(w)&&a.at(-1).length<=5)a[a.length-1]+=' '+w;else a.push(w);return a;},[]);// a short number stays with its word ("GTA 6")
  const fit=(rows,fs)=>Math.max(...rows.map(r=>r.join(' ').length))*fs*glyphWidth(face.font,face.upper)<=maxWidth;
  // Two balanced rows; faces that allow it (Glow Card's comic hook) take three once the line is long, to stay big.
  const split=list=>{if(list.join(' ').length<=14||list.length<2)return [list];let best=null;const three=!wide&&face.rows===3&&list.join(' ').length>26&&list.length>=3;
   for(let i=1;i<list.length;i++)for(let j=three?i+1:list.length;j<=list.length;j++){if(three&&j===list.length)continue;const r=three?[list.slice(0,i),list.slice(i,j),list.slice(j)]:[list.slice(0,i),list.slice(i)],longest=Math.max(...r.map(x=>x.join(' ').length));if(!best||longest<best.longest)best={rows:r,longest};}return best.rows;};
  const start=Math.round(face.size*(wide?.85:1)),floor=Math.round(face.min*(wide?.85:1));let kept=words,rows=wide&&fit([words],start)?[words]:split(kept),size=start;while(!fit(rows,size)&&size>floor)size-=2;
  while(!fit(rows,size)&&kept.length>2){kept=kept.slice(0,-1);rows=split([...kept.slice(0,-1),kept.at(-1)+'…']);}
  return {rows,size,hot:emphasisIndex(rows.flat().map(w=>w.replace(/…$/,'')))};
}

/** The clip's own footage as pieces in play order ({start,end,speed}, source seconds): splits, speed changes and reordering. */
/** @param {any} value @returns {any} */
export function cleanPieces(value){
 if(value===null||value===undefined)return null;if(!Array.isArray(value)||value.length>80)bad('Use at most 80 pieces');
 const out=value.map(p=>{if(!p||!num(p.start)||!num(p.end)||p.start<0||p.end-p.start<.03)bad('Each piece needs a start before its end');return {start:+p.start.toFixed(3),end:+p.end.toFixed(3),speed:clampTo(p.speed,.25,4,1)};});
 const s=[...out].sort((a,b)=>a.start-b.start);for(let i=1;i<s.length;i++)if(s[i].start<s[i-1].end-.002)bad('Pieces must not overlap');
 return out.length?out:null;
}
/**
 * Split played spans at the pieces' edges, give each its speed and put them in the pieces' order. Footage between or
 * around the pieces (the clip was trimmed longer elsewhere) goes with its neighbour. Extra parts are left alone.
 * @param {any[]} spans @param {any} pieces @returns {any[]}
 */
export function arrange(spans,pieces){
 if(!pieces?.length)return spans;const src=pieces.map((p,i)=>({...p,i})).sort((a,b)=>a.start-b.start),out=[];
 for(const s of spans)src.forEach((p,k)=>{const a=Math.max(s.start,k?p.start:-Infinity),b=Math.min(s.end,src[k+1]?.start??Infinity);if(b-a>=1/30-1e-6)out.push({...s,start:a,end:b,piece:p.i,...(p.speed!==1?{speed:p.speed}:{})});});
 return out.sort((a,b)=>a.piece-b.piece||a.start-b.start);
}

/** Pictures, videos and sounds added on top of the clip. x, y: centre; w: share of the frame width; from: seconds skipped at the file's start. */
export const MEDIA_KINDS=['image','video','audio'],MEDIA_NAME=/^[\w-]{1,60}\.(?:png|jpg|jpeg|webp|gif|mp4|mov|webm|mkv|m4v|mp3|wav|m4a|ogg|flac|aac)$/i;
export const MEDIA_DEFAULT={x:.5,y:.4,w:.5,rotate:0,opacity:1,volume:1,from:0};
/** @param {any} value @returns {any[]} */
export const cleanMedia=value=>list(value,'media layers',30,l=>{
 if(!MEDIA_KINDS.includes(l.kind)||!MEDIA_NAME.test(String(l.file)))bad('Invalid media layer');
 return {id:l.id,kind:l.kind,file:l.file,name:String(l.name||l.file).slice(0,80),aspect:clampTo(l.aspect,.05,20,1),...times(l,'Media'),from:clampTo(l.from,0,36000,0),x:clampTo(l.x,-.5,1.5,.5),y:clampTo(l.y,-.5,1.5,.4),w:clampTo(l.w,.03,3,.5),rotate:clampTo(l.rotate,-180,180,0),opacity:clampTo(l.opacity,.05,1,1),volume:clampTo(l.volume,0,2,1)};
});

/** Free layout: the clip's picture placed by hand. x, y: its centre; w: its width as a share of the frame; bg: blur or a colour. */
export const CANVAS_DEFAULT={x:.5,y:.5,w:1,bg:'blur'};
/** @param {any} v @returns {any} */
export const cleanCanvas=v=>v===null||v===undefined?null:typeof v!=='object'||Array.isArray(v)?bad('Invalid layout'):{x:clampTo(v.x,-.5,1.5,.5),y:clampTo(v.y,-.5,1.5,.5),w:clampTo(v.w,.2,5,1),bg:v.bg==='blur'?'blur':hex(v.bg,'#000000')};
/** Colour adjustments, each -1..1 around the untouched picture. */
/** @param {any} v @returns {any} */
export const cleanAdjust=v=>{if(v===null||v===undefined)return null;if(typeof v!=='object'||Array.isArray(v))bad('Invalid color adjustment');const o={brightness:clampTo(v.brightness,-1,1,0),contrast:clampTo(v.contrast,-1,1,0),saturation:clampTo(v.saturation,-1,1,0)};return o.brightness||o.contrast||o.saturation?o:null;};
/** @param {any} a */
export const adjustCss=a=>a?`url(#clip-adjust) saturate(${(1+a.saturation).toFixed(3)})`:undefined;
/** Brightness and contrast as one straight line, output = slope × input + shift (inputs 0..1), for the browser and FFmpeg alike. */
/** @param {any} a */
export const adjustLine=a=>{const slope=1+a.contrast*.6;return {slope,shift:.5-.5*slope+a.brightness*.3};};

// Which words share the screen as one caption: the same for the preview and the export.
// Pairing rule `link` (Glow Card): two words share the screen only when one is a short linking word or the second is a
// number ("THE MONEY", "FOR ME", "GTA 6"), never across a comma or a pause; otherwise one word at a time.
const LINK=new Set(['a','an','the','i','i\'m','it','it\'s','is','was','of','for','to','in','on','at','me','my','you','we','and','but','so','this','that','lot','just','get','go','oh','no','yes','he','she','they','not','too','up','out','what']);
const bare=t=>String(t).toLowerCase().replace(/[^\p{L}\p{N}']/gu,'');
const linked=(a,b)=>!/[,;:—–-]$/.test(a.text)&&b.start-a.end<.2&&(LINK.has(bare(a.text))||LINK.has(bare(b.text))||/^\d/.test(bare(b.text)));
export function groupWords(words,{maxWords=3,maxChars=27,maxGap=.45,pairing=''}={}){
 const groups=[];let current=[];
 for(const w of words){if(current.length&&(current.length>=maxWords||(pairing==='link'&&!linked(current.at(-1),w))||current.map(x=>x.text).join(' ').length+w.text.length+1>maxChars||/[.!?]$/.test(current.at(-1).text)||w.start-current.at(-1).end>maxGap)){groups.push(current);current=[];}current.push(w);}if(current.length)groups.push(current);return groups;
}
