import {useEffect,useRef,useState} from 'react';
import {HardDrive,Loader2,Check,X,CircleAlert,Download} from 'lucide-react';
import type {Job} from './types';

type Space={total:number;clips:number;free:number;restorable:boolean;keepsVideo:boolean;videoRemoved:boolean};
export const formatBytes=(n:number)=>n>=1e9?`${(n/1e9).toFixed(1)} GB`:n>=1e6?`${Math.round(n/1e6)} MB`:`${Math.max(1,Math.round(n/1e3))} KB`;
/** Whether the project's video was removed by Free up space and not downloaded again yet. */
export const videoGone=(job:Job|null|undefined)=>!!job?.freed?.video&&!job?.sourceUrl;

/** Clip review: "Free up space" keeps the clips and deletes the big working files; "Get the video back" undoes it. */
export function FreeSpaceButton({job,onChanged}:{job:Job;onChanged:()=>void}){
 const dialog=useRef<HTMLDialogElement>(null),[space,setSpace]=useState<Space|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const load=()=>fetch(`/api/jobs/${job.id}/space`).then(r=>r.ok?r.json():null).then(d=>{if(d)setSpace(d);}).catch(()=>{});
 useEffect(()=>{load();},[job.id,job.updatedAt]);
 if(job.status!=='complete'||!space||space.free<1e6)return null;
 async function free(){setBusy(true);setError('');try{const r=await fetch(`/api/jobs/${job.id}/free-space`,{method:'POST'});const d=await r.json();if(!r.ok)throw new Error(d.error||'Could not free up space');setSpace(d.space);dialog.current?.close();onChanged();}catch(e){setError((e as Error).message);}finally{setBusy(false);}}
 return <>
  <button type="button" className="secondary" title="Delete the working files of this project and keep the clips" onClick={()=>{setError('');dialog.current?.showModal();}}><HardDrive size={17}/>Free up {formatBytes(space.free)}</button>
  <dialog ref={dialog} className="update-dialog free-space-dialog" aria-labelledby="free-title" onClick={e=>{if(e.target===e.currentTarget)dialog.current?.close();}}>
   <button type="button" className="tip-close" aria-label="Close" onClick={()=>dialog.current?.close()}><X size={18}/></button>
   <h2 id="free-title"><HardDrive size={20}/>Free up {formatBytes(space.free)}?</h2>
   <ul className="free-space-list">
    <li><Check size={16}/><span><strong>Kept:</strong> your finished clips ({formatBytes(space.clips)}), their titles, captions and edits.</span></li>
    <li><X size={16}/><span><strong>Deleted:</strong> {space.keepsVideo?'the speech audio and temporary sound files. Your uploaded video stays, because Clipster can’t download it again.':'the downloaded video, its audio and the HD pieces.'}</span></li>
    {space.restorable&&<li><Download size={16}/><span>To edit these clips or find more later, press <strong>Get the video back</strong>: it downloads again from the link (needs internet, and the video must still be online).</span></li>}
   </ul>
   {error&&<p className="update-status warn" role="alert"><CircleAlert size={16}/>{error}</p>}
   <div className="free-space-actions"><button type="button" className="secondary" onClick={()=>dialog.current?.close()}>Cancel</button><button type="button" className="primary" disabled={busy} onClick={free}>{busy?<Loader2 className="spin" size={15}/>:<HardDrive size={15}/>}Free up {formatBytes(space.free)}</button></div>
  </dialog>
 </>;
}

/** Shown in Clip review while the video is gone: what that means, and the button that downloads it again. */
export function VideoRemovedNotice({job,asked,onChanged}:{job:Job;asked:boolean;onChanged:()=>void}){
 const [error,setError]=useState(''),box=useRef<HTMLElement>(null);
 useEffect(()=>{if(asked)box.current?.scrollIntoView({behavior:'smooth',block:'center'});},[asked]);
 if(!videoGone(job))return null;const r=job.restore;
 async function restore(){setError('');try{const res=await fetch(`/api/jobs/${job.id}/restore-source`,{method:'POST'});const d=await res.json();if(!res.ok)throw new Error(d.error||'Could not start the download');onChanged();}catch(e){setError((e as Error).message);}}
 const link=['youtube','twitch','kick'].includes(job.source.type)&&job.source.kind!=='channel'&&!job.remote?.live;
 return <section ref={box} className={`video-removed ${asked?'asked':''}`} role="status"><HardDrive size={18}/><div>
  <strong>{asked?'Get the video back to edit this clip':`Space freed: ${formatBytes(job.freed?.bytes||0)}`}</strong>
  <p>The video was removed to save space. Your clips can still be watched, downloaded and posted.{link?' To edit them or find more clips, download the video again.':''}</p>
  {r?.status==='running'&&<p className="video-removed-progress"><Loader2 className="spin" size={14}/>{r.message||'Downloading the video again'}<progress max={1} value={r.progress||0}/></p>}
  {(error||r?.status==='failed')&&<p className="update-status warn" role="alert"><CircleAlert size={16}/>{error||r?.error}</p>}
 </div>{link&&r?.status!=='running'&&<button type="button" className="primary" onClick={restore}><Download size={15}/>Get the video back</button>}</section>;
}
