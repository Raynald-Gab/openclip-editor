// `npm run installer`: one Windows setup file with the app, its Python workers and FFmpeg. Output: release/.
// Not inside (too big, fetched when first needed): speech models and the NVIDIA speech libraries.
import fs from 'node:fs';import path from 'node:path';import {spawnSync} from 'node:child_process';import {ROOT} from '../server/config.mjs';
const stage=path.join(ROOT,'.cache','installer'),venv=path.join(ROOT,'.venv'),go=(cmd,args,opts={})=>{const r=spawnSync(cmd,args,{cwd:ROOT,stdio:'inherit',windowsHide:true,...opts});if(r.status!==0)throw new Error(`${cmd} failed (${r.error?.message||r.status})`);};
const out=(cmd,args)=>String(spawnSync(cmd,args,{encoding:'utf8',windowsHide:true}).stdout||'').trim().split(/\r?\n/)[0];
go(process.execPath,[path.join(ROOT,'node_modules','vite','bin','vite.js'),'build','--config','web/vite.config.ts']);

fs.rmSync(stage,{recursive:true,force:true});fs.mkdirSync(path.join(stage,'bin'),{recursive:true});
// A relocatable Python: the plain interpreter this .venv was made from, with the .venv's packages instead of its own.
const home=out(path.join(venv,'Scripts','python.exe'),['-c','import sys;print(sys.base_prefix)']);if(!home)throw new Error('No working .venv: run npm run setup first');
const base=path.join(stage,'python'),skip=new Set(['site-packages','test','idlelib','tkinter','turtledemo','ensurepip','__pycache__'].map(n=>n.toLowerCase())),top=/^(?:Scripts|Doc|Tools|tcl|include|libs|share|man|NEWS\.txt|python3\d*\.chm)$/i;
fs.cpSync(home,base,{recursive:true,filter:src=>{const rel=path.relative(home,src),parts=rel.split(path.sep);return !top.test(parts[0])&&!(parts[0]==='Lib'&&skip.has(String(parts[1]).toLowerCase()))&&!parts.includes('__pycache__');}});
const packages=path.join(venv,'Lib','site-packages');fs.cpSync(packages,path.join(base,'Lib','site-packages'),{recursive:true,filter:src=>!/^nvidia/i.test(path.relative(packages,src).split(path.sep)[0])&&!src.endsWith('__pycache__')});
for(const exe of ['ffmpeg','ffprobe'])fs.copyFileSync(fs.realpathSync(out('where',[exe])),path.join(stage,'bin',`${exe}.exe`));
go(path.join(base,'python.exe'),['-I','-c','import faster_whisper,yt_dlp,sys;print("Bundled Python works:",sys.prefix)']);

go(process.execPath,[path.join(ROOT,'node_modules','electron-builder','cli.js'),'--win','nsis','--x64','--publish','never']);
