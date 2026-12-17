import fs from 'node:fs';import path from 'node:path';import http from 'node:http';import os from 'node:os';import crypto from 'node:crypto';

// "Open on my phone" (off by default): a second door into the same app, on the home Wi-Fi only, behind a 6-digit PIN.
// The PC's own window keeps using 127.0.0.1 and never needs the PIN.
export const PHONE_PORT=5180;
const COOKIE='clipster_phone',TRIES=5,LOCK_MS=60_000,DAY=24*3600_000,SESSION_DAYS=30;
// Things a phone never changes: AI keys and other settings, phone access itself, account sign-ins and updates.
const BLOCKED=[/^\/api\/settings(?:\/|$)/,/^\/api\/phone(?:\/|$)/,/^\/api\/(?:youtube|tiktok)\/(?:connect|callback|disconnect)(?:\/|$)/,/^\/api\/update(?:\/|$)/];

/** Home-network addresses only: 10.x, 172.16–31.x, 192.168.x, link-local, and IPv6 unique-local / link-local. */
export function isPrivateAddress(address){
 const a=String(address||'').replace(/^::ffff:/i,'');
 if(/^(?:10\.\d+|192\.168|169\.254)\.\d+\.\d+$/.test(a))return true;
 const m=a.match(/^172\.(\d+)\.\d+\.\d+$/);if(m)return +m[1]>=16&&+m[1]<=31;
 return /^f[cd][0-9a-f]{2}:|^fe80:/i.test(a);
}
/** This PC's addresses a phone on the same Wi-Fi can reach (not VirtualBox's 192.168.56.x host-only network). */
export function lanAddresses(nets=os.networkInterfaces()){
 return Object.entries(nets).flatMap(([name,list])=>(list||[]).filter(n=>n.family==='IPv4'&&!n.internal&&isPrivateAddress(n.address)&&!/vethernet|virtual|vmware|vbox|wsl|hyper-v|loopback/i.test(name)&&!/^192\.168\.56\./.test(n.address)).map(n=>n.address));
}
const newPin=()=>String(crypto.randomInt(0,1_000_000)).padStart(6,'0');
const same=(a,b)=>{const x=Buffer.from(String(a)),y=Buffer.from(String(b));return x.length===y.length&&crypto.timingSafeEqual(x,y);};
const cookieOf=req=>Object.fromEntries(String(req.headers.cookie||'').split(';').map(s=>s.trim().split('=')).filter(p=>p[0]).map(([k,...v])=>[k,decodeURIComponent(v.join('='))]))[COOKIE];

function page(res,status,message=''){
 res.writeHead(status,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','X-Frame-Options':'DENY','Referrer-Policy':'no-referrer'});
 res.end(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Clipster on your phone</title>
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;font:16px/1.4 system-ui,-apple-system,sans-serif;background:#141417;color:#ececf1}form{width:min(320px,calc(100% - 32px));display:grid;gap:14px;text-align:center}h1{font-size:22px;margin:0}p{margin:0;color:#a5a5b0}input{font:600 28px/1 ui-monospace,monospace;letter-spacing:.3em;text-align:center;padding:12px;border-radius:10px;border:1px solid #33333a;background:#1d1d21;color:#fff}button{font:700 17px/1 system-ui;padding:14px;border:0;border-radius:10px;background:#19c8d6;color:#04282b}.bad{color:#ff8a8a}</style></head>
<body><form method="post" action="/phone/pin"><h1>Clipster</h1><p>Type the PIN shown on your computer, under the phone button at the top.</p>${message?`<p class="bad">${message}</p>`:''}<input name="pin" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6}" maxlength="6" required autofocus aria-label="PIN"><button>Open Clipster</button></form></body></html>`);
}

export function createPhoneAccess({app,root,port=PHONE_PORT,host='0.0.0.0',log=console.log}){
 const file=path.join(root,'phone.json');let server=null,sessions=new Map(),fails=new Map(),lastError='';
 const read=()=>{try{return JSON.parse(fs.readFileSync(file,'utf8'));}catch{return {};}};
 const write=s=>{fs.mkdirSync(root,{recursive:true});fs.writeFileSync(file,JSON.stringify(s,null,1));return s;};
 let saved=read();if(!/^\d{6}$/.test(saved.pin||''))saved=write({...saved,enabled:!!saved.enabled,pin:newPin()});
 const locked=ip=>{const f=fails.get(ip);return f&&f.until>Date.now();};
 function login(req,res,ip){
  if(req.method!=='POST')return page(res,200);
  if(locked(ip))return page(res,429,'Too many wrong PINs. Wait a minute, then try again.');
  let body='';req.setEncoding('utf8');req.on('data',c=>{body+=c;if(body.length>200)req.destroy();});
  req.on('end',()=>{const pin=new URLSearchParams(body).get('pin')||'';
   if(!same(pin,saved.pin)){const f=fails.get(ip)||{n:0,until:0};f.n++;if(f.n>=TRIES){f.n=0;f.until=Date.now()+LOCK_MS;}fails.set(ip,f);return page(res,401,locked(ip)?'Too many wrong PINs. Wait a minute, then try again.':'That PIN is not right.');}
   fails.delete(ip);const token=crypto.randomBytes(32).toString('base64url');sessions.set(token,Date.now()+SESSION_DAYS*DAY);
   res.writeHead(303,{Location:'/','Set-Cookie':`${COOKIE}=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${SESSION_DAYS*86400}`,'Cache-Control':'no-store'});res.end();});
 }
 /** Everything that reaches the phone port passes here first. */
 function gate(req,res){
  const ip=req.socket.remoteAddress,hostName=String(req.headers.host||'').replace(/:\d+$/,'').replace(/^\[|\]$/g,'');
  // Only phones on the home network, and only by this PC's address (a web page can't borrow the door through a look-alike name).
  if(!isPrivateAddress(ip)||!isPrivateAddress(hostName)){res.writeHead(403,{'Content-Type':'text/plain'});return res.end('Clipster only opens on your home Wi-Fi.');}
  const url=req.url||'/';
  if(url==='/phone/pin'||url.startsWith('/phone/pin?'))return login(req,res,ip);
  const token=cookieOf(req),until=token&&sessions.get(token);
  if(!until||until<Date.now()){if(token)sessions.delete(token);if(url.startsWith('/api/')){res.writeHead(401,{'Content-Type':'application/json'});return res.end(JSON.stringify({error:'Type the PIN again on your phone'}));}res.writeHead(303,{Location:'/phone/pin'});return res.end();}
  if(BLOCKED.some(re=>re.test(url.split('?')[0]))){res.writeHead(403,{'Content-Type':'application/json'});return res.end(JSON.stringify({error:'Change this on the computer'}));}
  req.socket.clipsterPhone=true;return app(req,res);
 }
 const start=()=>new Promise(resolve=>{if(server)return resolve();lastError='';
  const s=http.createServer(gate);s.on('connection',c=>{c.clipsterPhone=true;});
  s.once('error',e=>{lastError=e.code==='EADDRINUSE'?`Port ${port} is busy; close the other program using it`:e.message;server=null;resolve();});
  s.listen(port,host,()=>{server=s;log?.(`Clipster on your phone: ${lanAddresses().map(a=>`http://${a}:${port}`).join(' ')||'(no Wi-Fi address found)'}`);resolve();});});
 const stop=()=>new Promise(resolve=>{const s=server;server=null;sessions=new Map();if(!s)return resolve();s.close(()=>resolve());s.closeAllConnections?.();});
 const status=()=>({enabled:!!saved.enabled,running:!!server,pin:saved.pin,port,urls:lanAddresses().map(a=>`http://${a}:${port}`),error:lastError||undefined});
 return {gate,start,stop,status,
  async set({enabled,newPin:fresh}={}){
   if(enabled!==undefined&&typeof enabled!=='boolean')throw new Error('enabled must be true or false');
   if(fresh){saved={...saved,pin:newPin()};sessions=new Map();}
   if(enabled!==undefined)saved={...saved,enabled};write(saved);
   if(saved.enabled)await start();else await stop();return status();},
  async boot(){if(saved.enabled)await start();}};
}
