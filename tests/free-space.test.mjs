import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import os from 'node:os';import path from 'node:path';
import {projectSpace,freeSpace,restoreSource,canRestore} from '../server/free-space.mjs';import {JobStore} from '../server/jobs.mjs';

function project(source){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'free-')),store=new JobStore(root),job=store.create(source,{}),folder=store.folder(job.id);
 const put=(rel,n)=>{fs.mkdirSync(path.dirname(path.join(folder,rel)),{recursive:true});fs.writeFileSync(path.join(folder,rel),Buffer.alloc(n));};
 put('source.mp4',5000);put('audio.wav',2000);put('hires/s-1-2.mp4',3000);put('clips/a.sfx.wav',100);put('clips/a.ass',10);put('exports/a.mp4',700);put('transcript.json',50);
 store.update(job.id,{status:'complete',sourcePath:path.join(folder,'source.mp4')});
 return {root,store,id:job.id,folder};
}
const link={type:'youtube',kind:'video',url:'https://www.youtube.com/watch?v=abcdefghijk',id:'abcdefghijk'};

test('a link project drops its video, audio, sections and temp sounds, and keeps the clips',()=>{
 const {root,store,id,folder}=project(link);
 try{const job=store.get(id),before=projectSpace(job,folder);
  assert.equal(before.free,5000+2000+3000+100);assert.equal(before.clips,700);assert.equal(before.restorable,true);
  const {bytes,patch}=freeSpace(job,folder);assert.equal(bytes,10100);assert.equal(patch.sourcePath,null);assert.equal(patch.freed.video,true);
  for(const gone of ['source.mp4','audio.wav','hires','clips/a.sfx.wav'])assert.ok(!fs.existsSync(path.join(folder,gone)),gone);
  for(const kept of ['exports/a.mp4','transcript.json','clips/a.ass','job.json'])assert.ok(fs.existsSync(path.join(folder,kept)),kept);
  const after=projectSpace(store.update(id,patch),folder);assert.equal(after.free,0);assert.equal(after.videoRemoved,true);
 }finally{fs.rmSync(root,{recursive:true,force:true});}
});
test('an uploaded video is kept, because Clipster cannot download it again',()=>{
 const {root,store,id,folder}=project({type:'upload',name:'mine.mp4'});
 try{const job=store.get(id);assert.equal(canRestore(job),false);const {bytes,patch}=freeSpace(job,folder);
  assert.equal(bytes,2100);assert.ok(fs.existsSync(path.join(folder,'source.mp4')));assert.equal(patch.sourcePath,undefined);assert.equal(patch.freed.video,false);
 }finally{fs.rmSync(root,{recursive:true,force:true});}
});
test('live streams are not restorable',()=>assert.equal(canRestore({source:link,remote:{live:true}}),false));
test('Get the video back downloads it again, makes the audio and clears the freed mark',async()=>{
 const {root,store,id,folder}=project(link);
 try{const {patch}=freeSpace(store.get(id),folder);store.update(id,patch);let audioMade=null;
  const job=await restoreSource(store,id,{importer:async(src,dir,{onProgress})=>{onProgress(.5);fs.writeFileSync(path.join(dir,'source.mp4'),'v');return {path:path.join(dir,'source.mp4'),remote:null};},probeFile:async()=>({duration:10}),audio:async o=>{audioMade=o.audioPath;}});
  assert.equal(job.sourcePath,path.join(folder,'source.mp4'));assert.equal(job.freed,null);assert.equal(job.restore,null);assert.equal(audioMade,path.join(folder,'audio.wav'));
  store.update(id,patch);await assert.rejects(restoreSource(store,id,{importer:async()=>{throw new Error('offline');}}),/offline/);
  assert.deepEqual(store.get(id).restore,{status:'failed',error:'offline'});
 }finally{fs.rmSync(root,{recursive:true,force:true});}
});
