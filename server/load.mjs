// How hard Clipster may work the computer. "light" (the default): one clip at a time, fewer threads, and every FFmpeg
// and Python helper at below-normal priority, so games, the browser and the rest of the computer stay smooth while it
// works (it takes a little longer). "full": all cores and two clips at once on a GPU. Saved in work/hardware.json.
import fs from 'node:fs';import os from 'node:os';import path from 'node:path';import {WORK} from './config.mjs';

export const LOADS=['light','full'];
const file=()=>path.join(WORK,'hardware.json');
let load=null;
export function loadMode(){if(!load){try{load=JSON.parse(fs.readFileSync(file(),'utf8')).load;}catch{/* not chosen yet */}if(!LOADS.includes(load))load='light';}return load;}
export function setLoadMode(next){if(!LOADS.includes(next))throw new Error('Choose light or full');const f=file();let saved={};try{saved=JSON.parse(fs.readFileSync(f,'utf8'));}catch{}
 fs.mkdirSync(path.dirname(f),{recursive:true});const tmp=f+'.tmp';fs.writeFileSync(tmp,JSON.stringify({...saved,load:next}));fs.renameSync(tmp,f);load=next;return next;}
export const light=()=>loadMode()==='light';
/** Threads for the Python helpers (NumPy, OpenCV, speech on the CPU). */
export const helperThreads=()=>light()?'2':'4';
/**
 * FFmpeg uses every core to decode and filter unless told otherwise; in light mode each input decodes with 2 threads
 * and the filters share 2. Arguments that already set threads are left alone.
 */
export function easeFfmpeg(command,args){
 if(!light()||!/^ffmpeg(\.exe)?$/i.test(path.basename(String(command))))return args;
 const out=args.includes('-filter_threads')?[]:['-filter_threads','2'];
 args.forEach((a,k)=>{if(a==='-i'&&args[k-2]!=='-threads'&&!(args[k-1]==='-threads'))out.push('-threads','2');out.push(a);});
 return out;
}
/** Below-normal priority for a helper process in light mode; never fatal. */
export function easeProcess(pid){if(!pid||!light())return;try{os.setPriority(pid,os.constants.priority.PRIORITY_BELOW_NORMAL);}catch{/* already exited, or not allowed */}}
