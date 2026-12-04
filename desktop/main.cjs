// The Clipster desktop app: starts the local server as a hidden child process and shows it in a window of its own.
// Projects, settings and models live in %LOCALAPPDATA%\Clipster-data (Mac: ~/Library/Application Support/Clipster-data),
// so updating or reinstalling the app keeps them.
const {app,BrowserWindow,Menu,dialog,shell}=require('electron');
const {spawn,spawnSync}=require('node:child_process');const fs=require('node:fs');const net=require('node:net');const path=require('node:path');

const DATA=process.env.OPENCLIP_DATA||path.join(process.env.LOCALAPPDATA||app.getPath('appData'),'Clipster-data'),ROOT=app.getAppPath(),LOG=path.join(DATA,'app.log');
let server=null,win=null,base='',quitting=false,installing=false;
if(!app.requestSingleInstanceLock())app.quit();
app.on('second-instance',()=>{if(win){if(win.isMinimized())win.restore();win.focus();}});
app.setPath('userData',path.join(DATA,'window'));

const free=port=>new Promise(resolve=>{const s=net.createServer();s.once('error',()=>resolve(0));s.listen(port,'127.0.0.1',()=>{const p=s.address().port;s.close(()=>resolve(p));});});
const tool=(...parts)=>app.isPackaged?path.join(process.resourcesPath,...parts):'';
function serverEnv(port){
 const env={...process.env,ELECTRON_RUN_AS_NODE:'1',OPENCLIP_DATA:DATA,OPENCLIP_DESKTOP:'1',PORT:String(port),PYTHONNOUSERSITE:'1'};
 if(app.isPackaged){env.CLIP_PYTHON=process.platform==='win32'?tool('python','python.exe'):tool('python','bin','python3');const key=Object.keys(env).find(k=>k.toLowerCase()==='path')||'PATH';env[key]=tool('bin')+path.delimiter+(env[key]||'');}
 return env;
}
// The face models that come with the installer go where the face tools look for them (kept if already there).
function placeModels(){if(!app.isPackaged)return;const from=tool('models','face'),to=path.join(DATA,'.cache','models','face');
 try{if(!fs.existsSync(from))return;fs.mkdirSync(to,{recursive:true});for(const f of fs.readdirSync(from))if(!fs.existsSync(path.join(to,f)))fs.copyFileSync(path.join(from,f),path.join(to,f));}catch{/* face follow then falls back to the centre */}}
async function start(){
 fs.mkdirSync(DATA,{recursive:true});placeModels();
 // 5173 first: the saved look of the app and the YouTube sign-in belong to that address.
 const port=await free(5173)||await free(0);base=`http://localhost:${port}`;
 const log=fs.openSync(LOG,'w');server=spawn(process.execPath,[path.join(ROOT,'server','index.mjs')],{cwd:DATA,env:serverEnv(port),stdio:['ignore',log,log],windowsHide:true});
 server.on('exit',code=>{server=null;if(!quitting){dialog.showErrorBox('Clipster stopped',`The video engine closed unexpectedly (${code}). Details: ${LOG}`);app.quit();}});
 for(let i=0;i<150;i++){if(!server)return false;try{if((await fetch(`${base}/api/settings-check`)).ok)return true;}catch{/* still starting */}await new Promise(r=>setTimeout(r,200));}
 dialog.showErrorBox('Clipster could not start',`The video engine did not answer. Details: ${LOG}`);app.quit();return false;
}
function stop(){quitting=true;const pid=server?.pid;server=null;if(pid){if(process.platform==='win32')spawnSync('taskkill',['/PID',String(pid),'/T','/F'],{windowsHide:true});else process.kill(pid);}}
async function working(){try{const jobs=await (await fetch(`${base}/api/jobs`)).json();return jobs.some(j=>['queued','running','exporting'].includes(j.status)||(j.clips||[]).some(c=>c.render));}catch{return false;}}

/** NVIDIA speech libraries are too big for the installer (about 1.2 GB), so they are fetched on request. */
async function addGpu(){
 if(installing)return;const {response}=await dialog.showMessageBox(win,{type:'question',message:'Add NVIDIA speech recognition?',detail:'Downloads about 1.2 GB from PyPI, once. It only helps on a computer with an NVIDIA card; video encoding already uses your graphics card.',buttons:['Download','Cancel'],cancelId:1});if(response)return;
 installing=true;win.setProgressBar(2);const child=spawn(serverEnv(0).CLIP_PYTHON||'python',['-m','pip','install','--disable-pip-version-check','--no-deps','--upgrade','--target',path.join(DATA,'gpu'),'nvidia-cublas-cu12','nvidia-cudnn-cu12>=9,<10'],{windowsHide:true,stdio:'ignore'});
 child.on('error',()=>{});child.on('close',code=>{installing=false;win?.setProgressBar(-1);dialog.showMessageBox({type:code?'error':'info',message:code?'The download did not finish. Check your internet connection and try again.':'Done. Restart Clipster to use it.'});});
}
function menu(){
 Menu.setApplicationMenu(Menu.buildFromTemplate([
  {label:'File',submenu:[{label:'Open projects folder',click:()=>shell.openPath(path.join(DATA,'work'))},{label:'Open settings folder (.env)',click:()=>shell.openPath(DATA)},{type:'separator'},{role:'quit'}]},
  {role:'editMenu'},{label:'View',submenu:[{role:'reload'},{role:'resetZoom'},{role:'zoomIn'},{role:'zoomOut'},{role:'togglefullscreen'},{role:'toggleDevTools'}]},
  {label:'Graphics card',submenu:[{label:'Add NVIDIA speech recognition…',click:addGpu}]}]));
}
app.whenReady().then(async()=>{
 menu();win=new BrowserWindow({width:1440,height:900,minWidth:900,minHeight:600,show:false,backgroundColor:'#141417',title:'Clipster',autoHideMenuBar:true,webPreferences:{contextIsolation:true,sandbox:true,nodeIntegration:false,autoplayPolicy:'no-user-gesture-required'}});
 const outside=url=>{if(/^https?:\/\//i.test(url))shell.openExternal(url);};
 win.webContents.setWindowOpenHandler(({url})=>{outside(url);return {action:'deny'};});
 win.webContents.on('will-navigate',(e,url)=>{if(!url.startsWith(`${base}/`)){e.preventDefault();outside(url);}});
 win.on('close',async e=>{if(quitting)return;e.preventDefault();if(await working()){const {response}=await dialog.showMessageBox(win,{type:'warning',message:'Clipster is still making videos.',detail:'Closing now stops them. You can retry them next time.',buttons:['Keep working','Close anyway'],cancelId:0,defaultId:0});if(!response)return;}stop();win.destroy();app.quit();});
 if(await start()){await win.loadURL(`${base}/`);win.maximize();win.show();}
});
app.on('before-quit',()=>{if(!quitting&&!win)stop();});
app.on('window-all-closed',()=>{stop();app.quit();});
process.on('exit',stop);
