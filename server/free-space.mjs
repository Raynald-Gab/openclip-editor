// "Free up space": a finished project keeps its clips (exports/), transcript and edits, and drops the big working
// files: the downloaded video, the speech audio, the 1080p sections and the sound-effect tracks. A link project can
// download its video again (`restoreSource`) to edit or find more clips; an uploaded video's copy is kept, because
// Clipster could not get it back by itself.
import fs from 'node:fs';import path from 'node:path';
import {importSource} from './remote.mjs';import {probe} from './process.mjs';import {prepareAudio} from './audio.mjs';import {isRemote} from './sources.mjs';

const SOURCE=/^source\.(mp4|mkv|webm|mov|m4v)$/i;
function size(p){try{const s=fs.statSync(p);if(!s.isDirectory())return s.size;return fs.readdirSync(p).reduce((n,f)=>n+size(path.join(p,f)),0);}catch{return 0;}}
/** Whether this project's video can be downloaded again from its link (not an upload, not a still-live stream). */
export const canRestore=job=>isRemote(job.source||{})&&job.source.kind!=='channel'&&!job.remote?.live;

/** The working files Free up space would delete, each with its size. */
export function removable(job,folder){
 const out=[];const add=(rel,why)=>{const p=path.join(folder,rel),bytes=size(p);if(bytes>0)out.push({path:rel,bytes,why});};
 if(canRestore(job))for(const f of fs.existsSync(folder)?fs.readdirSync(folder):[])if(SOURCE.test(f))add(f,'video');
 add('audio.wav','audio');
 if(canRestore(job))add('hires','sections');
 const clips=path.join(folder,'clips');
 if(fs.existsSync(clips))for(const f of fs.readdirSync(clips))if(/\.(sfx\.wav|partial\.mp4|tmp\.mp4)$/i.test(f))add(path.join('clips',f),'temp');
 return out;
}

/** Sizes for the button: what the clips take, what can go, and whether the video comes back from its link. */
export function projectSpace(job,folder){
 const files=removable(job,folder),free=files.reduce((n,f)=>n+f.bytes,0);
 return {total:size(folder),clips:size(path.join(folder,'exports')),free,restorable:canRestore(job),keepsVideo:!canRestore(job),videoRemoved:!!job.freed&&!(job.sourcePath&&fs.existsSync(job.sourcePath))};
}

/** Deletes the working files; returns the job patch to save. Never touches exports/, job.json or the transcript. */
export function freeSpace(job,folder){
 const files=removable(job,folder);let bytes=0;
 for(const f of files){const p=path.join(folder,f.path);if(path.relative(folder,p).startsWith('..'))continue;
  try{fs.rmSync(p,{recursive:true,force:true,maxRetries:4,retryDelay:150});bytes+=f.bytes;}
  catch(e){if(['EPERM','EBUSY','EACCES'].includes(e.code))throw new Error('A file of this project is still open. Close the editor or player showing it and try again.');throw e;}}
 const video=files.some(f=>f.why==='video');
 return {bytes,patch:{freed:{at:new Date().toISOString(),bytes:(job.freed?.bytes||0)+bytes,video:video||!!job.freed?.video},...(video?{sourcePath:null}:{})}};
}

/** Downloads a freed project's video again from its link, with the speech audio, so editing works as before. */
export async function restoreSource(store,id,{signal,importer=importSource,probeFile=probe,audio=prepareAudio}={}){
 let job=store.get(id);const folder=store.folder(id);
 if(!canRestore(job))throw new Error('This project’s video can’t be downloaded again: upload the video again in a new project.');
 const step=(progress,message)=>{job=store.update(id,{restore:{status:'running',progress,message}});};
 try{
  step(0,'Downloading the video again');
  const got=await importer(job.source,folder,{signal,onProgress:p=>step(Math.min(.9,p*.9),`Downloading the video again · ${Math.round(p*100)}%`)});
  step(.92,'Preparing the audio');const meta=await probeFile(got.path,{signal});
  await audio({sourcePath:got.path,audioPath:path.join(folder,'audio.wav'),sourceDuration:meta.audioDuration||meta.duration,signal});
  return store.update(id,{sourcePath:got.path,remote:got.remote??job.remote??null,freed:null,restore:null});
 }catch(e){store.update(id,{restore:{status:'failed',error:String(e.message||e).slice(0,300)}});throw e;}
}
