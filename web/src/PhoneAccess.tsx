import {useRef,useState} from 'react';
import {Smartphone,X,Loader2,RefreshCw,CircleAlert,Copy,Check} from 'lucide-react';

type Status={enabled:boolean;running:boolean;pin:string;port:number;urls:string[];error?:string};
const onComputer=['localhost','127.0.0.1','[::1]','::1'].includes(location.hostname);

/** Top-bar "Phone": opens Clipster on a phone on the same Wi-Fi, behind a PIN. Shown only on the computer itself. */
export default function PhoneAccess(){
 const dialog=useRef<HTMLDialogElement>(null),[s,setS]=useState<Status|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState(''),[copied,setCopied]=useState('');
 if(!onComputer)return null;
 async function call(init?:RequestInit){setBusy(true);setError('');try{const r=await fetch('/api/phone',init);const data=await r.json();if(!r.ok)throw new Error(data.error||'Something went wrong');setS(data);}catch(e){setError((e as Error).message);}finally{setBusy(false);}}
 const put=(body:object)=>call({method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
 const open=()=>{dialog.current?.showModal();void call();},close=()=>dialog.current?.close();
 const copy=(u:string)=>navigator.clipboard.writeText(u).then(()=>setCopied(u)).catch(()=>{});
 return <>
  <button type="button" className="update-button" onClick={open} title="Use Clipster on your phone over your home Wi-Fi"><Smartphone size={14}/>Phone</button>
  <dialog ref={dialog} className="update-dialog phone-dialog" aria-labelledby="phone-title" onClick={e=>{if(e.target===e.currentTarget)close();}}>
   <button type="button" className="tip-close" aria-label="Close" onClick={close}><X size={18}/></button>
   <h2 id="phone-title"><Smartphone size={20}/>Open on my phone</h2>
   <p className="update-help">Use Clipster from your phone (iPhone or Android) while it is on the same Wi-Fi as this computer. This computer still does all the work, so keep it on and Clipster open.</p>
   {!s?<p className="update-status"><Loader2 className="spin" size={16}/>Loading…</p>:<>
    <label className="phone-switch"><input type="checkbox" checked={s.enabled} disabled={busy} onChange={e=>void put({enabled:e.target.checked})}/><span>{s.enabled?'On: phones on this Wi-Fi can open Clipster with the PIN':'Off: only this computer can open Clipster'}</span></label>
    {s.enabled&&s.running&&<>
     <ol className="phone-steps">
      <li>Join the same Wi-Fi on your phone.</li>
      <li>In Safari (or Chrome), type {s.urls.length>1?'one of these addresses':'this address'}:{s.urls.length?s.urls.map(u=><span key={u} className="phone-url"><code>{u}</code><button type="button" className="text-button" onClick={()=>void copy(u)}>{copied===u?<Check size={14}/>:<Copy size={14}/>}{copied===u?'Copied':'Copy'}</button></span>):<span className="update-help warn"> no Wi-Fi address found. Connect this computer to Wi-Fi, then close and reopen this window.</span>}</li>
      <li>Type the PIN: <strong className="phone-pin">{s.pin}</strong></li>
     </ol>
     <p className="update-help">If the phone can’t connect, Windows may be blocking it: when Windows asks about Node.js, allow it on <b>Private networks</b> only.</p>
     <button type="button" className="secondary" disabled={busy} onClick={()=>void put({newPin:true})}><RefreshCw size={15}/>New PIN (signs phones out)</button>
    </>}
    {s.enabled&&!s.running&&<p className="update-status warn"><CircleAlert size={18}/>{s.error||'Phone access could not start.'}</p>}
    <p className="update-help warn">Only turn this on at home or on a Wi-Fi you trust. Anyone on the same Wi-Fi who knows the PIN can use Clipster. AI keys, sign-ins and this setting can only be changed on the computer.</p>
   </>}
   {error&&<p className="update-status warn"><CircleAlert size={18}/>{error}</p>}
  </dialog>
 </>;
}
