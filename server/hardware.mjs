// CPU + GPU processing. The video card encodes (and decodes) while the CPU draws captions and effects; the CPU takes over
// by itself whenever a GPU step fails. The mode is saved in work/hardware.json; OPENCLIP_DEVICE in .env wins over it.
import fs from 'node:fs';import os from 'node:os';import path from 'node:path';
import {run} from './process.mjs';import {WORK,PYTHON,ROOT} from './config.mjs';import {loadMode,light} from './load.mjs';import {writeJsonAtomic} from './atomic.mjs';

/** auto: CPU and GPU together. cpu: never touch the video card. */
export const MODES=['auto','cpu'];
const FILE=path.join(WORK,'hardware.json');
let mode=null,shared=null;
/** The owner's OPENCLIP_DEVICE from .env or the terminal, not the value shared with the workers below. */
const fixed=()=>{const v=process.env.OPENCLIP_DEVICE;return MODES.includes(v)&&v!==shared?v:null;};
// The speech workers inherit the environment, so the choice reaches them as OPENCLIP_DEVICE.
const share=value=>{shared=value;process.env.OPENCLIP_DEVICE=value;return value;};
export function hardwareMode(){const set=fixed();if(set)return set;if(!mode){try{mode=JSON.parse(fs.readFileSync(FILE,'utf8')).mode;}catch{/* not chosen yet */}if(!MODES.includes(mode))mode='auto';}return share(mode);}
export function setHardwareMode(next){if(!MODES.includes(next))throw new Error('Choose auto or cpu');if(fixed())throw new Error('OPENCLIP_DEVICE is set in .env. Remove it there to choose here');fs.mkdirSync(WORK,{recursive:true});let saved={};try{saved=JSON.parse(fs.readFileSync(FILE,'utf8'));}catch{}writeJsonAtomic(FILE,{...saved,mode:next});mode=next;return share(next);}

// Quality numbers are matched to x264's CRF: NVENC's CQ and AMF's QP sit a little higher for the same look.
const ENCODERS=[
 {id:'h264_nvenc',name:'NVIDIA NVENC',hwaccel:'cuda',args:q=>['-c:v','h264_nvenc','-preset','p5','-tune','hq','-rc','vbr','-cq',String(q+6),'-b:v','0','-spatial-aq','1']},
 {id:'h264_amf',name:'AMD AMF',hwaccel:'d3d11va',args:q=>['-c:v','h264_amf','-quality','quality','-rc','cqp','-qp_i',String(q+1),'-qp_p',String(q+3)]},
 {id:'h264_qsv',name:'Intel Quick Sync',hwaccel:'qsv',args:q=>['-c:v','h264_qsv','-preset','medium','-global_quality',String(q+3)]},
 {id:'h264_videotoolbox',name:'Apple VideoToolbox',hwaccel:'videotoolbox',args:q=>['-c:v','h264_videotoolbox','-q:v',String(Math.round(100-q*1.8))]}];
let found=null;
/** The first GPU encoder that really encodes a test frame here (being listed by FFmpeg is not enough). Tested once. */
export function gpuEncoder(){found??=(async()=>{
 for(const e of ENCODERS){if((e.id==='h264_videotoolbox')!==(process.platform==='darwin'))continue;
  try{await run('ffmpeg',['-v','error','-nostdin','-f','lavfi','-i','testsrc2=s=640x1136:r=30:d=0.2',...e.args(20),'-pix_fmt','yuv420p','-f','null','-'],{timeout:20000});return e;}catch{/* next one */}}
 return null;})();return found;}

const cores=()=>os.availableParallelism?.()||os.cpus().length;
export const cpuArgs=(crf,preset='veryfast')=>['-c:v','libx264','-preset',preset,'-crf',String(crf),'-threads',light()?'2':'4'];
/** How many clips to edit at the same time: the GPU frees enough CPU for two. */
export async function renderSlots(){return !light()&&hardwareMode()!=='cpu'&&cores()>=8&&await gpuEncoder()?2:1;}
/**
 * Run one FFmpeg encode on the GPU when there is one, else (or if that fails) on the CPU.
 * `make({decode,video,filterThreads})` returns the FFmpeg arguments: `decode` goes before each source video's -i.
 * Resolves to the encoder's name, for the export's details.
 */
export async function encode(make,{crf=20,preset='veryfast',runCommand=run,encoder=gpuEncoder,onFallback}={},options={}){
 const gpu=hardwareMode()==='cpu'?null:await encoder();
 if(gpu){const filterThreads=String(light()?2:Math.max(2,Math.min(8,Math.floor(cores()/2))));
  // GPU decode can refuse a file (an unusual codec or profile) that the encoder is fine with, so it is dropped first.
  for(const decode of [['-hwaccel',gpu.hwaccel],[]])try{await runCommand('ffmpeg',make({decode,video:gpu.args(crf),filterThreads}),options);return gpu.name;}
  catch(e){if(options.signal?.aborted)throw e;onFallback?.(e);}}
 await runCommand('ffmpeg',make({decode:[],video:cpuArgs(crf,preset),filterThreads:'2'}),options);return 'CPU (x264)';
}

const speechCheck=`import sys,pathlib
sys.path.insert(0,str(pathlib.Path(sys.argv[1])))
import gpu,json;print(json.dumps(gpu.status()))`;
let speech=null;
/** Whether speech recognition can use an NVIDIA card: {cuda, libraries}. */
export function speechGpu({fresh=false}={}){if(fresh)speech=null;speech??=run(PYTHON,['-c',speechCheck,path.join(ROOT,'workers')],{timeout:60000}).then(r=>JSON.parse(r.stdout.trim().split(/\r?\n/).at(-1))).catch(()=>({cuda:false,libraries:false}));return speech;}
export async function hardwareStatus(){const [gpu,voice]=await Promise.all([gpuEncoder(),speechGpu()]);return {mode:hardwareMode(),load:loadMode(),locked:!!fixed(),cores:cores(),encoder:gpu?.name||null,speech:voice,slots:await renderSlots()};}
