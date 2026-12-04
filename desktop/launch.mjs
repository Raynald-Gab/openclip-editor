// What the Clipster desktop icon runs: the local server, hidden, and the editor in a Microsoft Edge app window.
// It only uses programs that are already installed and signed (Node and Edge), so Smart App Control can stay on.
// Closing the window stops the server once no video is being made. `npm run shortcut` makes the icon.
import fs from 'node:fs';import path from 'node:path';import {spawn,spawnSync} from 'node:child_process';import {fileURLToPath} from 'node:url';
import {ROOT,DATA} from '../server/config.mjs';

const self=fileURLToPath(import.meta.url),port=Number(process.env.PORT)||5173,base=`http://localhost:${port}`,cache=path.join(DATA,'.cache'),profile=path.join(cache,'window'),LOG=path.join(cache,'app.log');
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const up=async()=>{try{return (await fetch(`${base}/api/settings-check`)).ok;}catch{return false;}};
const working=async()=>{try{const jobs=await (await fetch(`${base}/api/jobs`)).json();return jobs.some(j=>['queued','running','exporting'].includes(j.status)||(j.clips||[]).some(c=>c.render));}catch{return false;}};
// Edge keeps this file for as long as a window of this profile is open.
const windowOpen=()=>fs.existsSync(path.join(profile,'lockfile'));
const edge=[process.env['ProgramFiles(x86)'],process.env.ProgramFiles,process.env.LOCALAPPDATA].filter(Boolean).map(d=>path.join(d,'Microsoft','Edge','Application','msedge.exe')).find(f=>fs.existsSync(f));

function openWindow(){
 if(!edge){spawn('explorer.exe',[base],{detached:true,stdio:'ignore'}).unref();return;}
 // This window is only for the editor: no Microsoft account and no sync in its profile.
 const prefs=path.join(profile,'Default','Preferences');if(!fs.existsSync(prefs)){fs.mkdirSync(path.dirname(prefs),{recursive:true});fs.writeFileSync(prefs,JSON.stringify({signin:{allowed:false,allowed_on_next_startup:false}}));}
 spawn(edge,[`--app=${base}`,`--user-data-dir=${profile}`,'--no-first-run','--no-default-browser-check','--start-maximized','--disable-background-mode','--disable-sync','--disable-features=msImplicitSignin',...(process.env.OPENCLIP_EDGE_ARGS||'').split(' ').filter(Boolean)],{detached:true,stdio:'ignore'}).unref();
}

if(!process.argv.includes('--run')){
 // The shortcut's own console closes at once; the rest goes on without one.
 spawn(process.execPath,[self,'--run'],{cwd:ROOT,detached:true,stdio:'ignore',windowsHide:true}).unref();
}else if(await up())openWindow();
else{
 fs.mkdirSync(cache,{recursive:true});const log=fs.openSync(LOG,'w');
 const server=spawn(process.execPath,[path.join(ROOT,'server','index.mjs')],{cwd:ROOT,env:{...process.env,PORT:String(port)},stdio:['ignore',log,log],windowsHide:true});
 let gone=false;server.on('exit',()=>{gone=true;});
 for(let i=0;i<150&&!gone&&!await up();i++)await sleep(200);
 if(gone||!await up()){spawn('notepad.exe',[LOG],{detached:true,stdio:'ignore'}).unref();if(!gone)server.kill();process.exit(1);}
 openWindow();
 if(edge){
  for(let i=0;i<60&&!windowOpen();i++)await sleep(500);
  // Twice in a row, so a reload or a second click on the icon does not stop the server.
  for(let quiet=0;quiet<2&&!gone;){await sleep(3000);quiet=windowOpen()||await working()?0:quiet+1;}
  if(!gone)spawnSync('taskkill',['/PID',String(server.pid),'/T','/F'],{windowsHide:true});
  process.exit(0);
 }
}
