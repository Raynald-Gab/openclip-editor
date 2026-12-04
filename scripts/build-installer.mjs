// `npm run installer`: the whole app (its Python workers, FFmpeg and face models included) as one ZIP, or with
// `-- --setup` as a Windows setup file. Output: release/. On a Mac it makes a .dmg for that Mac's chip (Apple Silicon
// or Intel); a Mac app has to be built on a Mac (GitHub's free Mac computers do it: .github/workflows/mac.yml).
// Not inside (too big, fetched when first needed): speech models and the NVIDIA speech libraries.
import fs from 'node:fs';import path from 'node:path';import {spawnSync} from 'node:child_process';import {ROOT} from '../server/config.mjs';
const stage=path.join(ROOT,'.cache','installer'),venv=path.join(ROOT,'.venv'),go=(cmd,args,opts={})=>{const r=spawnSync(cmd,args,{cwd:ROOT,stdio:'inherit',windowsHide:true,...opts});if(r.status!==0)throw new Error(`${cmd} failed (${r.error?.message||r.status})`);};
const out=(cmd,args)=>String(spawnSync(cmd,args,{encoding:'utf8',windowsHide:true}).stdout||'').trim().split(/\r?\n/)[0];
go(process.execPath,[path.join(ROOT,'node_modules','vite','bin','vite.js'),'build','--config','web/vite.config.ts']);

fs.rmSync(stage,{recursive:true,force:true});fs.mkdirSync(path.join(stage,'bin'),{recursive:true});
// A relocatable Python: the plain interpreter this .venv was made from, with the .venv's packages instead of its own.
// On a Mac that interpreter must be a relocatable one (uv's own Python: UV_PYTHON_PREFERENCE=only-managed), not Apple's.
const win=process.platform==='win32',mac=process.platform==='darwin';
const home=out(path.join(venv,win?'Scripts':'bin',win?'python.exe':'python'),['-c','import sys;print(sys.base_prefix)']);if(!home)throw new Error('No working .venv: run npm run setup first');
const base=path.join(stage,'python'),skip=new Set(['site-packages','test','idlelib','tkinter','turtledemo','ensurepip','__pycache__'].map(n=>n.toLowerCase())),top=/^(?:Scripts|Doc|Tools|tcl|include|libs|share|man|NEWS\.txt|python3\d*\.chm)$/i;
// Windows keeps the standard library in Lib\, Mac and Linux in lib/python3.x/ (whose symlinks must stay relative).
const lib=win?['Lib']:['lib',fs.readdirSync(path.join(home,'lib')).find(d=>/^python3\.\d+$/.test(d))];
fs.cpSync(home,base,{recursive:true,verbatimSymlinks:true,filter:src=>{const rel=path.relative(home,src),parts=rel.split(path.sep);if(parts.includes('__pycache__'))return false;
 if(win)return !top.test(parts[0])&&!(parts[0]==='Lib'&&skip.has(String(parts[1]).toLowerCase()));
 return !/^(?:share|include)$/.test(parts[0])&&!(parts[0]===lib[0]&&parts[1]===lib[1]&&skip.has(String(parts[2]).toLowerCase()));}});
const packages=path.join(venv,...lib,'site-packages');fs.cpSync(packages,path.join(base,...lib,'site-packages'),{recursive:true,verbatimSymlinks:true,filter:src=>!/^nvidia/i.test(path.relative(packages,src).split(path.sep)[0])&&!src.endsWith('__pycache__')});
// The three small face models (Apache-2.0), so face follow, Cam Split and reaction thumbnails work offline from the first run.
const faces=path.join(ROOT,'.cache','models','face');if(!fs.existsSync(path.join(faces,'blaze_face_short_range.tflite')))throw new Error('No face models: run npm run setup:faces first');
fs.cpSync(faces,path.join(stage,'models','face'),{recursive:true,filter:src=>!src.endsWith('.partial')});
// FFmpeg: CLIP_FFMPEG / CLIP_FFPROBE when set (the Mac build uses self-contained static builds), else the one on PATH.
for(const exe of ['ffmpeg','ffprobe']){const from=process.env[`CLIP_${exe.toUpperCase()}`]||out(win?'where':'which',[exe]);if(!from)throw new Error(`${exe} not found`);
 const to=path.join(stage,'bin',win?`${exe}.exe`:exe);fs.copyFileSync(fs.realpathSync(from),to);if(!win)fs.chmodSync(to,0o755);}
go(win?path.join(base,'python.exe'):path.join(base,'bin','python3'),['-I','-c','import faster_whisper,yt_dlp,mediapipe,cv2,sys;print("Bundled Python works:",sys.prefix,"MediaPipe",mediapipe.__version__)']);

// A ZIP by default: building the setup .exe runs the unsigned installer once (to make its uninstaller), which
// Windows Smart App Control blocks. `npm run installer -- --setup` makes the setup .exe on a computer that allows it.
const setup=process.argv.includes('--setup');
if(mac){const arch=process.arch==='arm64'?'--arm64':'--x64';go(process.execPath,[path.join(ROOT,'node_modules','electron-builder','cli.js'),'--mac','dmg',arch,'--publish','never']);
 console.log(`
Done: release/Clipster-<version>-mac-${process.arch}.dmg (open it and drag Clipster to Applications).`);}
else{go(process.execPath,[path.join(ROOT,'node_modules','electron-builder','cli.js'),'--win',setup?'nsis':'zip','--x64','--publish','never']);
console.log(`
Done: release/${setup?'Clipster-Setup-<version>.exe':'Clipster-<version>-win.zip'} (unzip it and double-click Clipster.exe).`);}
