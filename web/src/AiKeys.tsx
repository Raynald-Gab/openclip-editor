import {useEffect,useRef,useState} from 'react';
import {Sparkles,X,Check,Loader2,CircleAlert,ArrowUpRight,Trash2} from 'lucide-react';

type KeyState={set:boolean;end?:string};type Status={keys:Record<string,KeyState>;first:string};
const PROVIDERS=[
 {id:'gemini',name:'GEMINI_API_KEY',label:'Gemini',where:'Google AI Studio',url:'https://aistudio.google.com/app/apikey',hint:'AQ.… or AIza…',note:'Free, no card. Best for picking moments and writing titles.'},
 {id:'groq',name:'GROQ_API_KEY',label:'Groq',where:'Groq Console',url:'https://console.groq.com/keys',hint:'gsk_…',note:'Free and very fast. Takes over when Gemini is busy.'},
] as const;
/** Opens the AI keys window from anywhere (for example the home page notice). */
export const openAiKeys=()=>window.dispatchEvent(new Event('openclip-ai-keys'));

/** Top-bar "AI" button: paste free Gemini and Groq keys, test them, and choose which one goes first. */
export default function AiKeys(){
 const dialog=useRef<HTMLDialogElement>(null),[status,setStatus]=useState<Status|null>(null),[draft,setDraft]=useState<Record<string,string>>({}),
  [busy,setBusy]=useState(''),[result,setResult]=useState<Record<string,{ok:boolean;text:string}>>({});
 const load=()=>fetch('/api/settings/ai-keys').then(r=>r.ok?r.json():null).then(d=>{if(d)setStatus(d);}).catch(()=>{});
 useEffect(()=>{load();const open=()=>{load();dialog.current?.showModal();};window.addEventListener('openclip-ai-keys',open);return ()=>window.removeEventListener('openclip-ai-keys',open);},[]);
 const on=PROVIDERS.filter(p=>status?.keys[p.name]?.set);
 async function save(body:Record<string,string>){const r=await fetch('/api/settings/ai-keys',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});const d=await r.json();if(!r.ok)throw new Error(d.error||'Could not save');setStatus(d);return d as Status;}
 async function test(id:string){const r=await fetch('/api/settings/ai-keys/test',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({provider:id})});const d=await r.json();if(!r.ok)throw new Error(d.error||'The key did not work');return d;}
 async function saveAndTest(p:typeof PROVIDERS[number]){
  setBusy(p.id);setResult(v=>({...v,[p.id]:{ok:true,text:''}}));
  try{if(draft[p.name]?.trim()){await save({[p.name]:draft[p.name]});setDraft(v=>({...v,[p.name]:''}));}
   const d=await test(p.id);setResult(v=>({...v,[p.id]:{ok:true,text:`Works (${d.model}).`}}));}
  catch(e){setResult(v=>({...v,[p.id]:{ok:false,text:(e as Error).message}}));}finally{setBusy('');}}
 async function remove(p:typeof PROVIDERS[number]){setBusy(p.id);try{await save({[p.name]:''});setResult(v=>({...v,[p.id]:{ok:true,text:'Removed.'}}));}catch(e){setResult(v=>({...v,[p.id]:{ok:false,text:(e as Error).message}}));}finally{setBusy('');}}
 const close=()=>dialog.current?.close();
 return <>
  <button type="button" className={`update-button ai-keys-button ${on.length?'on':''}`} onClick={openAiKeys} title={on.length?`AI is on: ${on.map(p=>p.label).join(', ')}`:'Add a free AI key'}><Sparkles size={14}/>AI{on.length?<i aria-label="on"/>:null}</button>
  <dialog ref={dialog} className="update-dialog ai-keys-dialog" aria-labelledby="ai-keys-title" onClick={e=>{if(e.target===e.currentTarget)close();}}>
   <button type="button" className="tip-close" aria-label="Close" onClick={close}><X size={18}/></button>
   <h2 id="ai-keys-title"><Sparkles size={20}/>AI keys</h2>
   <p className="update-help">With a key, AI reads each moment and keeps the ones that really work, then writes the hooks, titles and upload details. Without one, Clipster still works on this computer only.</p>
   {PROVIDERS.map(p=>{const k=status?.keys[p.name],r=result[p.id];return <section key={p.id} className="ai-key">
    <div className="ai-key-head"><strong>{p.label}</strong>{k?.set?<span className="ai-key-on"><Check size={13}/>Saved · ends in {k.end}</span>:<span className="muted">Not set</span>}</div>
    <small className="muted">{p.note} Get a key at <a href={p.url} target="_blank" rel="noopener noreferrer">{p.where}<ArrowUpRight size={12}/></a>.</small>
    <div className="ai-key-row">
     <input type="password" autoComplete="off" spellCheck={false} aria-label={`${p.label} API key`} placeholder={k?.set?'Paste a new key to replace it':`Paste your key (${p.hint})`} value={draft[p.name]||''} onChange={e=>setDraft(v=>({...v,[p.name]:e.target.value}))}/>
     <button type="button" className="primary" disabled={!!busy||(!draft[p.name]?.trim()&&!k?.set)} onClick={()=>saveAndTest(p)}>{busy===p.id?<Loader2 className="spin" size={15}/>:<Check size={15}/>}{draft[p.name]?.trim()?'Save and test':'Test'}</button>
     {k?.set&&<button type="button" className="secondary" aria-label={`Remove the ${p.label} key`} title="Remove this key" disabled={!!busy} onClick={()=>remove(p)}><Trash2 size={15}/></button>}
    </div>
    {r?.text&&<p className={`update-status ${r.ok?'ok':'warn'}`} role="status">{r.ok?<Check size={16}/>:<CircleAlert size={16}/>}{r.text}</p>}
   </section>;})}
   {on.length>1&&<label className="ai-key-first">Use first
    <select value={status?.first||''} onChange={e=>save({METADATA_AI:e.target.value}).catch(()=>{})}><option value="">Gemini, then Groq when it’s busy</option><option value="gemini">Gemini only</option><option value="groq">Groq only</option></select></label>}
   <p className="tip-by muted">Keys stay on this computer, in Clipster’s .env file. They are never uploaded to GitHub.</p>
  </dialog>
 </>;
}
