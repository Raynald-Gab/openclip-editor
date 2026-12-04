import test from 'node:test';import assert from 'node:assert/strict';
import fs from 'node:fs';import path from 'node:path';
import {pickClips} from '../server/selection.mjs';import {validateOptions} from '../server/options.mjs';
import {faceSignal,reactionNote,ensureReactions,clipReactions,REACTION_VERSION} from '../server/reactions.mjs';
import {reactionWindows,detectFacecam,FACECAM_VERSION} from '../server/stack.mjs';
import {CACHE} from '../server/config.mjs';

function stream(duration=1200){const words=[];let t=0;const say=text=>{for(const w of text.split(' ')){words.push({text:w,start:+t.toFixed(2),end:+(t+.28).toFixed(2)});t+=.34;}t+=.05;};
 while(t<duration)say('we are just driving around the city looking for the next mission right now.');return {words,duration:t};}
const tmp=prefix=>{fs.mkdirSync(path.join(CACHE,'tmp'),{recursive:true});return fs.mkdtempSync(path.join(CACHE,'tmp',prefix));};

test('the streamer\'s face: a shocked face during flat chatter becomes a moment, with the expression in its reason',()=>{
 const tr=stream(),secs=Math.ceil(tr.duration)+1,face=Array(secs).fill(.3),faceLabel=Array(secs).fill('');
 for(let s=700;s<=704;s++){face[s]=3;faceLabel[s]='shocked';}
 const f=faceSignal({face,faceLabel},secs);assert.equal(f.value[698],3,'best within ±2 s');assert.equal(f.label[698],'shocked');assert.ok(f.value[300]<1);
 const options=validateOptions({count:3}),plain=pickClips(tr,options),withFace=pickClips(tr,options,{signals:{face,faceLabel}});
 const hits=list=>list.filter(c=>c.start<=701&&c.end>=703);
 assert.equal(hits(plain).length,0,'speech alone misses it');assert.equal(hits(withFace).length,1,'the face finds it');
 assert.match(hits(withFace)[0].reasons[0],/shocked face/);
 // No reading at all changes nothing.
 assert.deepEqual(pickClips(tr,options,{signals:{action:null}}).map(c=>c.start),plain.map(c=>c.start));
});

test('Cam Split zooms: face reactions come first, placed through the edit list; loud seconds fill the rest',()=>{
 const dir=tmp('rx-'),audio=path.join(dir,'audio.wav'),rate=16000,n=170*rate,data=Buffer.alloc(n*2);
 for(let i=0;i<n;i++){const t=i/rate,loud=t>=140&&t<140.6;data.writeInt16LE(Math.round(Math.sin(i*.3)*(loud?26000:900)),i*2);}
 const h=Buffer.alloc(44);h.write('RIFF',0);h.writeUInt32LE(36+data.length,4);h.write('WAVEfmt ',8);h.writeUInt32LE(16,16);h.writeUInt16LE(1,20);h.writeUInt16LE(1,22);h.writeUInt32LE(rate,24);h.writeUInt32LE(rate*2,28);h.writeUInt16LE(2,32);h.writeUInt16LE(16,34);h.write('data',36);h.writeUInt32LE(data.length,40);
 fs.writeFileSync(audio,Buffer.concat([h,data]));
 // Source 100-120 plays at output 0-20, source 130-160 at output 20-50.
 const edl=[{start:100,end:120,outputStart:0,outputEnd:20},{start:130,end:160,outputStart:20,outputEnd:50}];
 const windows=reactionWindows({audio,edl,duration:50,faces:[{t:110,score:2.6,label:'shocked'},{t:111,score:2.9,label:'laughing'},{t:125,score:3,label:'angry'},{t:150,score:1.2,label:'cringe'}]});
 const at=windows.slice(1).map(w=>+(w[0]+.35).toFixed(2));
 // 111 (strongest) wins over 110 (too close); 125 was cut out of the edit; 150 is too weak; the shout at 140 fills in.
 assert.deepEqual(at.map(v=>Math.round(v)),[11,30],JSON.stringify(windows));
 fs.rmSync(dir,{recursive:true,force:true});
});

test('reaction notes read like a person would say them',()=>{
 assert.equal(reactionNote([{t:112,score:2.5,label:'shocked'},{t:140,score:1,label:'cringe'},{t:175,score:3,label:'laughing'}],100),'shocked face at 0:12, laughing at 1:15');
 assert.equal(reactionNote([],0),'');
});

test('stream face reading: skipped without a steady face, cached, and never fatal',async()=>{
 const dir=tmp('rxs-'),job={sourcePath:path.join(dir,'source.mp4'),metadata:{duration:600}};
 const model=path.join(CACHE,'models','face','face_landmarker.task');if(!fs.existsSync(model))return;// needs the face tools' model file
 assert.equal(await ensureReactions(job,dir,{area:async()=>null,runWorker:async()=>{throw new Error('should not run');}}),null);
 assert.equal(JSON.parse(fs.readFileSync(path.join(dir,'reactions.json'),'utf8')).face,null,'remembered: no face');
 fs.rmSync(path.join(dir,'reactions.json'));let args=null;
 const got=await ensureReactions(job,dir,{area:async()=>({cam:[0,.5,.3,.3]}),runWorker:async(_py,a)=>{args=a;fs.writeFileSync(a[2],JSON.stringify({version:REACTION_VERSION,faces:.9,face:[0,3],faceLabel:['','shocked'],samples:[],peaks:[]}));}});
 assert.ok(args.includes('--scan')&&args.includes('0,0.5,0.3,0.3')&&args.includes('600'));assert.deepEqual(got.face,[0,3]);
 assert.deepEqual((await ensureReactions(job,dir,{runWorker:async()=>{throw new Error('cached');}})).face,[0,3]);
 fs.rmSync(path.join(dir,'reactions.json'));
 assert.equal(await ensureReactions(job,dir,{area:async()=>({cam:null}),runWorker:async()=>{throw new Error('python broke');}}),null,'a broken worker is not fatal');
 // A clip's dense reading moves its peaks back into source time when it read a full-quality section.
 const clipJob={...job,remote:{proxy:true}};fs.mkdirSync(path.join(dir,'clips'),{recursive:true});
 const r=await clipReactions(clipJob,dir,{name:'c1',start:200,end:260,cam:[0,.5,.3,.3],section:async()=>({file:'s.mp4',start:190}),runWorker:async(_py,a)=>{assert.equal(a[3],'--start');assert.equal(a[4],'10');fs.writeFileSync(a[2],JSON.stringify({faces:1,samples:[{t:15,score:2}],peaks:[{t:15,score:2,label:'shocked'}]}));}});
 assert.equal(r.peaks[0].t,205);assert.equal(r.samples[0].t,205);
 fs.rmSync(dir,{recursive:true,force:true});
});

test('facecam: "Find again" searches again, and old "not found" results are searched again after an update',async()=>{
 const dir=tmp('fc-'),out=path.join(dir,'c.facecam.json');let runs=0;
 const runWorker=async(_py,a)=>{runs++;fs.writeFileSync(a[2],JSON.stringify({found:runs>1,box:runs>1?[0,.55,.37,.37]:null}));};
 await detectFacecam({file:'v.mp4',start:1,end:9,out,runWorker});assert.equal(runs,1);
 await detectFacecam({file:'v.mp4',start:1,end:9,out,runWorker});assert.equal(runs,1,'same version: cached');
 const found=await detectFacecam({file:'v.mp4',start:1,end:9,out,runWorker,force:true});assert.equal(runs,2);assert.ok(found.found);assert.equal(found.v,FACECAM_VERSION);
 fs.writeFileSync(out,JSON.stringify({found:false,box:null,start:1,end:9}));// saved by an older version
 await detectFacecam({file:'v.mp4',start:1,end:9,out,runWorker});assert.equal(runs,3,'an old miss is searched again');
 fs.rmSync(dir,{recursive:true,force:true});
});
