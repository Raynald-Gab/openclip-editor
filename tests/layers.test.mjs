import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import path from 'node:path';import {randomUUID} from 'node:crypto';
import {cleanTexts,cleanFrames,mergeLayers,toTemplateLayers,layerRange,coverShare,frameWindows,frameAt,cleanCaptionLook} from '../web/src/layers.mjs';
import {videoFilters} from '../server/render.mjs';import {withTemplate} from '../web/src/logic.mjs';
import {ROOT} from '../server/config.mjs';import {JobStore} from '../server/jobs.mjs';import {createApp} from '../server/app.mjs';
import {encode} from '../server/hardware.mjs';
const frame={id:'f',start:2,end:6,layout:'crop',x:.2,y:.5,zoom:2,ease:'cut'};
test('text layers and framing moments are cleaned to safe limits',()=>{
 const [t]=cleanTexts([{id:'a',text:'Hi',start:1,end:3,x:9,size:5,font:'nope',color:'#FF0000'}]);assert.equal(t.x,1);assert.ok(t.size<=.5);assert.notEqual(t.font,'nope');
 const [f]=cleanFrames([{...frame,zoom:99}]);assert.equal(f.zoom,4);assert.equal(cleanCaptionLook({size:9999}).size,340);
});
test('a template replaces its own layers and keeps the hand-placed ones',()=>{
 const own={id:'own',start:12,end:14},old={id:'old',rel:true,start:0,end:1},fresh={id:'new',rel:true,start:0,end:2};
 assert.deepEqual(mergeLayers({textLayers:[own,old]},{textLayers:[fresh]}).textLayers.map(l=>l.id).sort(),['new','own']);
 const [saved]=toTemplateLayers([own],10,40);assert.equal(saved.rel,true);assert.equal(layerRange(saved,100,130).start,102);
 const switched=withTemplate({editTemplate:'custom',textLayers:[own]},{id:'t',settings:{framing:'fit',textLayers:[fresh]}});assert.equal(switched.framing,'fit');assert.equal(switched.textLayers.length,2);
});
test('a framing moment zooms only inside its window',()=>{
 const windows=frameWindows([frame],coverShare(16/9,9/16)),base={x:.5,y:.5};assert.equal(frameAt(windows,1,base).on,false);const at=frameAt(windows,4,base);assert.equal(at.on,true);assert.equal(at.zoom,2);assert.ok(Math.abs(at.x-.2)<.02);assert.equal(frameAt(windows,8,base).on,false);
});
test('every blur converts GPU frames first, and White Editorial ignores whole-picture moments',()=>{
 const fit={...frame,layout:'fit'};for(const options of [{framing:'fit'},{framing:'center'},{outputFormat:'video'}]){const graph=videoFilters(options,{frames:[fit]}).filters.join(';');assert.equal((graph.match(/boxblur/g)||[]).length,(graph.match(/format=yuv420p,boxblur/g)||[]).length);assert.match(graph,/boxblur/);}
 assert.equal(videoFilters({framing:'editorial'},{frames:[fit]}).filters.join(';'),videoFilters({framing:'editorial'},{}).filters.join(';'));
});
test('a failing GPU falls back to the CPU',async()=>{
 const before=process.env.OPENCLIP_DEVICE,tried=[];delete process.env.OPENCLIP_DEVICE;const {setHardwareMode,hardwareMode}=await import('../server/hardware.mjs');
 if(hardwareMode()==='cpu')return;// this computer is set to CPU only
 const name=await encode(({decode,video})=>[...decode,...video],{encoder:async()=>({name:'Fake',hwaccel:'cuda',args:()=>['-c:v','fake']}),runCommand:async(_,args)=>{tried.push(args.join(' '));if(args.includes('fake'))throw new Error('no GPU');}});
 assert.equal(name,'CPU (x264)');assert.equal(tried.length,3);assert.match(tried[0],/hwaccel/);assert.match(tried[2],/libx264/);assert.throws(()=>setHardwareMode('toaster'));if(before!==undefined)process.env.OPENCLIP_DEVICE=before;
});
test('own templates can be saved, updated and deleted',async t=>{
 const store=new JobStore(path.join(ROOT,'.cache','layer-tests-'+randomUUID())),app=createApp({store,queue:{isBusy:()=>false,enqueue(){},cancel(){}}}),server=await new Promise(r=>{const s=app.listen(0,'127.0.0.1',()=>r(s));});t.after(()=>{server.close();fs.rmSync(store.root,{recursive:true,force:true});});
 const call=async(method,url,body)=>{const r=await fetch(`http://127.0.0.1:${server.address().port}/api/my-templates${url}`,{method,headers:{'content-type':'application/json'},body:body&&JSON.stringify(body)});return {status:r.status,data:await r.json().catch(()=>null)};};
 const made=await call('POST','',{name:'Mine',settings:{framing:'fit',captionLook:{size:150}}});assert.ok(made.status<300,JSON.stringify(made.data));assert.equal(made.data.custom,true);assert.equal(made.data.settings.captionLook.size,150);
 const renamed=await call('PUT','/'+made.data.id,{name:'Renamed',settings:{framing:'center'}});assert.equal(renamed.data.name,'Renamed');
 assert.ok((await call('POST','',{name:'',settings:{}})).status>=400);assert.ok((await call('DELETE','/'+made.data.id)).status<300);assert.equal((await call('GET','')).data.length,0);
});
