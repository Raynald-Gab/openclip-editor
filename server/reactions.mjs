// Face reactions (workers/reactions.py): the streamer's expressions and head movement, read offline with MediaPipe.
// Stream-wide (keyframes, about 30 s for a 1.5-hour stream) they steer the moment picker like on-screen action does;
// per clip (4 samples a second) they place the Cam Split reaction zooms. Optional: without the face tools, or without
// a face on screen, everything runs as before.
import fs from 'node:fs';import path from 'node:path';
import {run} from './process.mjs';import {PYTHON,ROOT,CACHE} from './config.mjs';
import {detectFacecam,validBox} from './stack.mjs';

export const REACTION_VERSION=1;
export const LABELS={shocked:'shocked face',laughing:'laughing',angry:'angry face',cringe:'cringe face',moving:'big head movement'};
export const faceToolsReady=()=>fs.existsSync(path.join(CACHE,'models','face','face_landmarker.task'));
const read=file=>{try{return JSON.parse(fs.readFileSync(file,'utf8'));}catch{return null;}};

/**
 * Where to read the face: the stream's facecam box, the whole frame for a camera-only video, or null when the video
 * shows no steady face (pure gameplay). Found once per project from 16 frames across the whole video.
 */
export async function streamFaceArea(job,folder,{signal,detect=detectFacecam}={}){
 const duration=job.metadata?.duration;if(!job.sourcePath||!(duration>0))return null;
 const found=await detect({file:job.sourcePath,start:0,end:duration,out:path.join(folder,'facecam-whole.json'),signal});
 if(found?.found&&validBox(found.box))return {cam:found.box};
 if(found?.full)return {cam:null};
 return null;
}

/** Read the face across the whole source once (work/<id>/reactions.json). Never fatal: returns null on any problem. */
export async function ensureReactions(job,folder,{signal,onProgress,runWorker=run,area=streamFaceArea}={}){
 const file=path.join(folder,'reactions.json'),saved=read(file);if(saved?.version===REACTION_VERSION)return saved.face?saved:null;
 if(!faceToolsReady()||!job.sourcePath)return null;
 try{
  const where=await area(job,folder,{signal});
  if(!where){fs.writeFileSync(file,JSON.stringify({version:REACTION_VERSION,face:null,why:'no steady face on screen'}));return null;}
  const seconds=Math.ceil(job.metadata?.duration||0);
  await runWorker(PYTHON,[path.join(ROOT,'workers','reactions.py'),job.sourcePath,file,'--scan',...(seconds?['--seconds',String(seconds)]:[]),...(where.cam?['--cam',where.cam.join(',')]:[])],{signal,timeout:0,idleTimeout:10*60*1000,logFile:path.join(folder,'reactions.log'),
   onLine:line=>{let e;try{e=JSON.parse(line);}catch{return;}if(Number.isFinite(e.progress))onProgress?.(e.progress,e.message);}});
  const got=read(file);if(!got)return null;
  // A face in under a fifth of the frames is not the streamer's cam (a cutscene, a guest): no signal from it.
  if(!(got.faces>=.2)){fs.writeFileSync(file,JSON.stringify({version:REACTION_VERSION,face:null,why:'face seen too rarely'}));return null;}
  return got;
 }catch(e){if(signal?.aborted)throw e;try{fs.writeFileSync(path.join(folder,'reactions-error.txt'),String(e.message||e));}catch{}return null;}
}

/** Strongest face reaction (0-3) within ±2 s of each second, and its label; zeros without a reading. */
export function faceSignal(reactions,secs){
 const out=new Float32Array(secs+1),labels=new Array(secs+1).fill(''),f=reactions?.face,l=reactions?.faceLabel;if(!Array.isArray(f))return {value:out,label:labels};
 for(let t=0;t<=secs;t++)for(let d=-2;d<=2;d++){const v=Number(f[t+d])||0;if(v>out[t]){out[t]=v;labels[t]=Array.isArray(l)?String(l[t+d]||''):'';}}
 return {value:out,label:labels};
}

/** Dense reading of one clip's range (cached in clips/<name>.reactions.json); peaks are in source seconds. */
export async function clipReactions(job,folder,{name,start,end,cam,signal,runWorker=run,section}={}){
 if(!faceToolsReady()||!job.sourcePath)return null;
 const out=path.join(folder,'clips',`${name}.reactions.json`),key=`${start}-${end}-${(cam||[]).join(',')}`,saved=read(out);if(saved?.key===key&&saved.version===REACTION_VERSION)return saved;
 const sec=job.remote?.proxy&&section?await section(job,folder,start,end,{signal}):null,shift=sec?sec.start:0,tmp=out.replace(/\.json$/,'.tmp.json');
 await runWorker(PYTHON,[path.join(ROOT,'workers','reactions.py'),sec?sec.file:job.sourcePath,tmp,'--start',String(Math.max(0,start-shift)),'--end',String(end-shift),'--fps','4',...(cam?['--cam',cam.join(',')]:[])],{signal,timeout:5*60*1000,logFile:out.replace(/\.json$/,'.log')});
 const got=read(tmp);fs.rmSync(tmp,{force:true});if(!got)return null;
 const result={...got,version:REACTION_VERSION,key,peaks:(got.peaks||[]).map(p=>({...p,t:+(p.t+shift).toFixed(2)})),samples:(got.samples||[]).map(s=>({...s,t:+(s.t+shift).toFixed(2)}))};
 fs.writeFileSync(out,JSON.stringify(result));return result;
}

/** Plain words for a clip's biggest face reactions, e.g. "shocked face at 0:12". `start` is the clip's source start. */
export function reactionNote(peaks,start){
 return (peaks||[]).filter(p=>p.score>=1.8).sort((a,b)=>b.score-a.score).slice(0,2).sort((a,b)=>a.t-b.t)
  .map(p=>{const s=Math.max(0,Math.round(p.t-start));return `${LABELS[p.label]||'reaction'} at ${Math.floor(s/60)}:${String(s%60).padStart(2,'0')}`;}).join(', ');
}
