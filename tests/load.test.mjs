import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import os from 'node:os';import path from 'node:path';
import {WORK} from '../server/config.mjs';import {loadMode,setLoadMode,helperThreads,easeProcess,easeFfmpeg} from '../server/load.mjs';
import {setHardwareMode,hardwareMode,cpuArgs,renderSlots} from '../server/hardware.mjs';import {run} from '../server/process.mjs';

test('computer load: easy by default, saved next to the CPU/GPU choice, and it slows nothing it should not',async()=>{
 const file=path.join(WORK,'hardware.json'),before=fs.existsSync(file)?fs.readFileSync(file,'utf8'):null;
 try{
  assert.ok(['light','full'].includes(loadMode()));
  setLoadMode('light');assert.equal(helperThreads(),'2');assert.deepEqual(cpuArgs(20).slice(-2),['-threads','2']);assert.equal(await renderSlots(),1,'one clip at a time');
  // Changing CPU/GPU keeps the load, and the other way round.
  const mode=hardwareMode();setHardwareMode(mode);assert.equal(JSON.parse(fs.readFileSync(file,'utf8')).load,'light');
  setLoadMode('full');assert.equal(JSON.parse(fs.readFileSync(file,'utf8')).mode,mode);assert.equal(helperThreads(),'4');assert.deepEqual(cpuArgs(20).slice(-2),['-threads','4']);
  assert.throws(()=>setLoadMode('turbo'),/light or full/);
  // Helpers get the thread limit and, when easy, run below normal priority.
  setLoadMode('light');const r=await run(process.execPath,['-e','console.log(process.env.OMP_NUM_THREADS+" "+require("os").getPriority())']);
  const [threads,priority]=r.stdout.trim().split(' ');assert.equal(threads,'2');if(process.platform==='win32')assert.equal(Number(priority),os.constants.priority.PRIORITY_BELOW_NORMAL);
  easeProcess(999999999);// a process that is gone is ignored
  // FFmpeg: 2 decode threads per input and 2 for the filters; a thread count already set wins; other programs untouched.
  assert.deepEqual(easeFfmpeg('ffmpeg',['-y','-ss','1','-i','a.mp4','-threads','4','-i','b.mp4','out.mp4']),['-filter_threads','2','-y','-ss','1','-threads','2','-i','a.mp4','-threads','4','-i','b.mp4','out.mp4']);
  assert.deepEqual(easeFfmpeg('C:/tools/ffprobe.exe',['-i','a']),['-i','a']);
  const ok=await run('ffmpeg',['-v','error','-nostdin','-f','lavfi','-i','testsrc2=s=320x240:d=0.2','-vf','scale=160:120','-f','null','-']);assert.ok(ok);// FFmpeg accepts the added options
  setLoadMode('full');assert.deepEqual(easeFfmpeg('ffmpeg',['-i','a']),['-i','a'],'full speed leaves FFmpeg alone');
 }finally{if(before===null)fs.rmSync(file,{force:true});else fs.writeFileSync(file,before);setLoadMode(JSON.parse(before||'{}').load||'light');}
});
