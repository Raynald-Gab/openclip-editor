import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import os from 'node:os';import path from 'node:path';import {Readable} from 'node:stream';
import {createPhoneAccess,isPrivateAddress,lanAddresses} from '../server/phone.mjs';

const tmp=()=>fs.mkdtempSync(path.join(os.tmpdir(),'phone-'));
// A tiny stand-in for node's request and response, enough for the gate.
function call(gate,{url='/',method='GET',ip='192.168.1.20',host='192.168.1.5:5180',cookie='',body=''}={}){
 return new Promise(resolve=>{
  const req=Readable.from(body?[body]:[]);Object.assign(req,{url,method,headers:{host,...(cookie?{cookie}:{})},socket:{remoteAddress:ip}});
  const res={status:0,headers:{},text:'',writeHead(s,h={}){this.status=s;Object.assign(this.headers,h);return this;},end(t=''){this.text+=t;resolve(this);}};
  gate(req,res);
 });
}

test('only home-network addresses count as private',()=>{
 for(const a of ['192.168.1.5','10.0.0.2','172.16.4.1','172.31.0.9','::ffff:192.168.0.3','fe80::1','fd12:3456::1'])assert.ok(isPrivateAddress(a),a);
 for(const a of ['127.0.0.1','8.8.8.8','172.32.0.1','172.15.0.1','::1','localhost','evil.example','2001:db8::1',''])assert.ok(!isPrivateAddress(a),a);
 assert.deepEqual(lanAddresses({'Wi-Fi':[{family:'IPv4',internal:false,address:'192.168.1.5'}],'vEthernet (WSL)':[{family:'IPv4',internal:false,address:'172.20.0.1'}],'Ethernet 2':[{family:'IPv4',internal:false,address:'192.168.56.1'}],lo:[{family:'IPv4',internal:true,address:'127.0.0.1'}]}),['192.168.1.5']);
});

test('the phone door needs the PIN, keeps settings on the computer, and locks after wrong PINs',async()=>{
 const root=tmp(),seen=[];const app=(req,res)=>{seen.push(req.url);res.writeHead(200);res.end('app');};
 const phone=createPhoneAccess({app,root,log:null}),{pin,enabled}=phone.status();
 assert.equal(enabled,false,'off by default');assert.match(pin,/^\d{6}$/);
 assert.equal(JSON.parse(fs.readFileSync(path.join(root,'phone.json'),'utf8')).pin,pin,'the PIN survives restarts');
 // Outside the home network, or through a look-alike name, nothing opens.
 assert.equal((await call(phone.gate,{ip:'8.8.8.8'})).status,403);
 assert.equal((await call(phone.gate,{host:'evil.example:5180'})).status,403);
 // Without the PIN: pages go to the PIN screen, the API says to type it.
 assert.equal((await call(phone.gate)).headers.Location,'/phone/pin');
 assert.equal((await call(phone.gate,{url:'/api/jobs'})).status,401);
 assert.match((await call(phone.gate,{url:'/phone/pin'})).text,/Type the PIN/);
 assert.equal(seen.length,0);
 // Wrong PINs: five, then a one-minute lock even for the right one.
 const wrong=pin==='000000'?'111111':'000000';
 for(let i=0;i<5;i++)assert.equal((await call(phone.gate,{url:'/phone/pin',method:'POST',body:`pin=${wrong}`})).status,i<4?401:401);
 assert.equal((await call(phone.gate,{url:'/phone/pin',method:'POST',body:`pin=${pin}`})).status,429);
 // Another phone with the right PIN gets in and stays signed in.
 const ok=await call(phone.gate,{url:'/phone/pin',method:'POST',body:`pin=${pin}`,ip:'192.168.1.21'});
 assert.equal(ok.status,303);const cookie=ok.headers['Set-Cookie'].split(';')[0];assert.match(ok.headers['Set-Cookie'],/HttpOnly; SameSite=Strict/);
 assert.equal((await call(phone.gate,{url:'/api/jobs',cookie,ip:'192.168.1.21'})).text,'app');
 // Settings, phone access, sign-ins and updates stay on the computer.
 for(const url of ['/api/settings/ai-keys','/api/phone','/api/youtube/connect','/api/tiktok/connect','/api/update'])assert.equal((await call(phone.gate,{url,cookie,ip:'192.168.1.21'})).status,403,url);
 // A new PIN signs every phone out.
 await phone.set({newPin:true});assert.notEqual(phone.status().pin,pin);
 assert.equal((await call(phone.gate,{url:'/api/jobs',cookie,ip:'192.168.1.21'})).status,401);
 await assert.rejects(phone.set({enabled:'yes'}),/true or false/);
});

test('turning it on opens the phone port and turning it off closes it',async()=>{
 const phone=createPhoneAccess({app:(q,s)=>s.end(),root:tmp(),port:0,host:'127.0.0.1',log:null});
 const on=await phone.set({enabled:true});assert.equal(on.running,true);assert.equal(on.enabled,true);
 const off=await phone.set({enabled:false});assert.equal(off.running,false);
});

test('the computer-only phone settings route refuses the phone door',async()=>{
 const {createApp}=await import('../server/app.mjs');const {JobStore}=await import('../server/jobs.mjs');
 const store=new JobStore(tmp()),app=createApp({store,queue:null});
 const http=await import('node:http');const server=http.createServer(app).listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));
 try{const base=`http://127.0.0.1:${server.address().port}`;
  const st=await (await fetch(`${base}/api/phone`)).json();assert.equal(st.enabled,false);assert.match(st.pin,/^\d{6}$/);
  const bad=await fetch(`${base}/api/phone`,{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({enabled:'on'})});assert.equal(bad.status,400);
 }finally{server.close();app.locals.phone.stop();}
});
