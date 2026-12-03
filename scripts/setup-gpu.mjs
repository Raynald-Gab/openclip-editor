// `npm run setup:gpu`: the NVIDIA libraries (cuBLAS, cuDNN) speech recognition needs to run on the graphics card.
// Video encoding needs nothing: OpenClip finds NVENC, AMF or Quick Sync by itself.
import {spawnSync} from 'node:child_process';import {ROOT,PYTHON,localEnv} from '../server/config.mjs';import {gpuEncoder,speechGpu} from '../server/hardware.mjs';
const env=localEnv(),encoder=await gpuEncoder();console.log(`Video encoding: ${encoder?encoder.name:'CPU (no working GPU encoder found)'}`);
if(!(await speechGpu()).cuda)console.log('Speech recognition: CPU (the GPU path needs an NVIDIA card with a current driver). Nothing to install.');
else{
 const uv=spawnSync('uv',['--version'],{env,windowsHide:true}).status===0,packages=['nvidia-cublas-cu12','nvidia-cudnn-cu12>=9,<10'];
 console.log('Installing the NVIDIA speech libraries into .venv (about 1.2 GB, once)…');
 const r=uv?spawnSync('uv',['pip','install','--python',PYTHON,...packages],{cwd:ROOT,env,stdio:'inherit',windowsHide:true}):spawnSync(PYTHON,['-m','pip','install','--disable-pip-version-check',...packages],{cwd:ROOT,env,stdio:'inherit',windowsHide:true});
 if(r.status!==0){console.error('That did not finish. Check your connection and free disk space, then run npm run setup:gpu again. The CPU keeps working meanwhile.');process.exitCode=1;}
 else console.log('Speech recognition: NVIDIA graphics card, with the CPU as backup. Restart OpenClip.');
}
