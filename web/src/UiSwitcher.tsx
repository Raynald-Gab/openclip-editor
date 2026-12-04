import {Fragment,useEffect,useRef,useState} from 'react';import {Check,Moon,Palette,Sun} from 'lucide-react';
// One design in a light and a dark mode (the default, and it can follow Windows), plus four others with a fixed look. Only the <html data-ui> attribute changes: no reload, nothing re-fetched, every feature
// and open dialog stays as it is. index.html applies the saved choice before the first paint, so there's no flash.
export const UI_DESIGNS=[
 {id:'daylight',name:'Light',note:'Light mode'},
 {id:'pro',name:'Dark',note:'Dark mode'},
 {id:'system',name:'Same as Windows',note:'Light or dark, follows your computer'},
 {id:'comic',name:'Comic',note:'Bold ink, sunburst, pop shadows'},
 {id:'studio',name:'Studio',note:'Dark dashboard, lime accents'},
 {id:'noir',name:'Noir',note:'Pure black, minimal, warm glow'},
 {id:'aurora',name:'Aurora',note:'Charcoal glass, warm orange glow'},
] as const;
export type UiDesign=typeof UI_DESIGNS[number]['id'];
const KEY='openclip-ui',CHANGED='openclip-ui-changed',PAGE_COLOR:Record<Exclude<UiDesign,'system'>,string>={daylight:'#f3f4f7',pro:'#141417',comic:'#ffd23f',studio:'#0c0c0e',noir:'#000000',aurora:'#121212'};
// Aurora's cursor spotlight: the card under the pointer gets --mx/--my (aurora.css paints a soft light there).
// One passive listener, a style write at most once a frame, and only while Aurora is on.
const LIT='.clip-card,.template-card,.import-panel,.summary-panel,.stream-timeline,.cutter-player,.cutter-panel,.countdown-card,.posting-form,.posting-calendar,.automation-builder,.how-it-works>div,.ready-banner';
function spotlight(){
 let frame=0,last:PointerEvent|null=null;
 const move=(e:PointerEvent)=>{last=e;if(frame)return;frame=requestAnimationFrame(()=>{frame=0;const ev=last;if(!ev)return;
  const card=(ev.target as Element|null)?.closest?.(LIT) as HTMLElement|null;if(!card)return;
  const r=card.getBoundingClientRect();card.style.setProperty('--mx',`${Math.round(ev.clientX-r.left)}px`);card.style.setProperty('--my',`${Math.round(ev.clientY-r.top)}px`);});};
 document.addEventListener('pointermove',move,{passive:true});
 return()=>{document.removeEventListener('pointermove',move);if(frame)cancelAnimationFrame(frame);};
}
export function savedDesign():UiDesign{try{const v=localStorage.getItem(KEY);return UI_DESIGNS.some(d=>d.id===v)?v as UiDesign:'daylight';}catch{return 'daylight';}}
const darkSystem=()=>matchMedia('(prefers-color-scheme: dark)');
/** The look to paint: `system` becomes light or dark. */
const shown=(d:UiDesign)=>d==='system'?darkSystem().matches?'pro':'daylight':d;
function paint(choice:UiDesign){
 const root=document.documentElement,design=shown(choice);
 if(design==='comic')root.removeAttribute('data-ui');else root.setAttribute('data-ui',design);
 document.querySelector('meta[name=theme-color]')?.setAttribute('content',PAGE_COLOR[design]);
}
/** Switch the look with a short cross-fade (or instantly when the system asks for less motion). */
export function applyDesign(design:UiDesign){
 try{localStorage.setItem(KEY,design);}catch{/* the choice still applies to this visit */}
 window.dispatchEvent(new CustomEvent(CHANGED,{detail:design}));
 if(document.documentElement.getAttribute('data-ui')===(design==='comic'?null:shown(design)))return;
 const still=matchMedia('(prefers-reduced-motion: reduce)').matches;
 const doc=document as Document&{startViewTransition?:(cb:()=>void)=>unknown};
 if(still){paint(design);return;}
 if(doc.startViewTransition){doc.startViewTransition(()=>paint(design));return;}
 const root=document.documentElement;root.classList.add('ui-fading');paint(design);setTimeout(()=>root.classList.remove('ui-fading'),350);
}

/** The chosen design, kept in step between every switch on the page, other tabs and the Windows setting. */
function useDesign(){
 const [design,setDesign]=useState<UiDesign>(savedDesign),[,redraw]=useState(0);
 useEffect(()=>{
  const here=(e:Event)=>setDesign((e as CustomEvent<UiDesign>).detail),tab=(e:StorageEvent)=>{if(e.key===KEY){const d=savedDesign();setDesign(d);paint(d);}};
  const system=darkSystem(),follow=()=>{if(savedDesign()==='system'){paint('system');redraw(n=>n+1);}};
  addEventListener(CHANGED,here);addEventListener('storage',tab);system.addEventListener('change',follow);
  return()=>{removeEventListener(CHANGED,here);removeEventListener('storage',tab);system.removeEventListener('change',follow);};},[]);
 return design;
}
/** One press between light and dark. */
export function ModeToggle(){
 const dark=!['daylight','comic'].includes(shown(useDesign())),name=dark?'Switch to light mode':'Switch to dark mode';
 return <button type="button" className="icon-button mode-toggle" aria-label={name} title={name} onClick={()=>applyDesign(dark?'daylight':'pro')}>{dark?<Sun size={16}/>:<Moon size={16}/>}</button>;
}

export function UiSwitcher(){
 const design=useDesign(),[open,setOpen]=useState(false);
 const box=useRef<HTMLDivElement>(null),button=useRef<HTMLButtonElement>(null);
 useEffect(()=>{if(!open)return;
  const away=(e:PointerEvent)=>{if(!box.current?.contains(e.target as Node))setOpen(false);};
  const key=(e:KeyboardEvent)=>{if(e.key==='Escape'){e.stopPropagation();setOpen(false);button.current?.focus();}};
  document.addEventListener('pointerdown',away);document.addEventListener('keydown',key,true);
  box.current?.querySelector<HTMLButtonElement>('[aria-checked=true]')?.focus();
  return()=>{document.removeEventListener('pointerdown',away);document.removeEventListener('keydown',key,true);};},[open]);
 useEffect(()=>{if(design!=='aurora'||matchMedia('(prefers-reduced-motion: reduce)').matches||matchMedia('(hover: none)').matches)return;return spotlight();},[design]);
 function choose(id:UiDesign){applyDesign(id);setOpen(false);button.current?.focus();}
 function arrows(e:React.KeyboardEvent){
  if(!['ArrowDown','ArrowUp','Home','End'].includes(e.key))return;e.preventDefault();
  const items=[...(box.current?.querySelectorAll<HTMLButtonElement>('.ui-option')||[])],at=items.indexOf(document.activeElement as HTMLButtonElement);
  const next=e.key==='Home'?0:e.key==='End'?items.length-1:(at+(e.key==='ArrowDown'?1:items.length-1))%items.length;items[next]?.focus();
 }
 const current=UI_DESIGNS.find(d=>d.id===design)!;
 return <div className="ui-switch" ref={box}>
  <button ref={button} type="button" aria-haspopup="menu" aria-expanded={open} title="Change how Clipster looks" onClick={()=>setOpen(o=>!o)}><Palette size={15} aria-hidden="true"/><span>{current.name}</span></button>
  {open&&<div className="ui-switch-menu" role="menu" aria-label="App design" onKeyDown={arrows}>
   {UI_DESIGNS.map((d,i)=><Fragment key={d.id}>{i===0&&<p>Light or dark</p>}{i===3&&<p>Other designs</p>}<button type="button" role="menuitemradio" aria-checked={d.id===design} className="ui-option" onClick={()=>choose(d.id)}>
    <span className={`ui-swatch ${d.id}`} aria-hidden="true"><i/><i/><i/></span>
    <span><strong>{d.name}</strong><small>{d.note}</small></span>
    {d.id===design?<Check size={16} aria-hidden="true"/>:<span/>}
   </button></Fragment>)}
  </div>}
 </div>;
}
