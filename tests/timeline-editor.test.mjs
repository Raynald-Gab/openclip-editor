import test from 'node:test';import assert from 'node:assert/strict';
import {arrange,cleanPieces,cleanMedia,cleanCanvas,cleanAdjust,adjustLine} from '../web/src/layers.mjs';
import {playSegments,outputLength,toOutput,toSource} from '../web/src/logic.mjs';
import {buildClipEdl,clockEdl,retimeWords} from '../server/edl.mjs';import {validateOptions} from '../server/options.mjs';import {localRules} from '../server/campaign-local.mjs';

const pieces=[{start:20,end:30,speed:2},{start:10,end:20,speed:1}];
test('pieces reorder and speed up the preview timeline, both ways between clocks',()=>{
 const s=playSegments(10,30,[],[],pieces);assert.deepEqual(s.map(x=>[x.start,x.end,x.outStart]),[[20,30,0],[10,20,5]]);assert.equal(outputLength(s),15);
 assert.equal(toOutput(24,s),2);assert.equal(toOutput(12,s),7);assert.equal(toSource(2,s),24);assert.equal(toSource(7,s),12);
});
test('the export follows the same order and speed, captions included',()=>{
 const words=Array.from({length:20},(_,i)=>({start:10+i,end:10.9+i,text:`w${i}`})),edl=clockEdl(buildClipEdl(words,{start:10,end:30},{keepPauses:true,pieces}));
 assert.deepEqual(edl.map(s=>[s.start,s.end,s.speed||1]),[[20,30,2],[10,20,1]]);assert.equal(edl.at(-1).outputEnd,15);
 const t=retimeWords(words,edl);assert.equal(t.length,20);assert.equal(t[0].text,'w10');assert.ok(Math.abs(t[1].start-.5)<1e-6);assert.equal(t[10].text,'w0');assert.ok(Math.abs(t[10].start-5)<1e-6);
});
test('a word split through keeps its caption; footage outside the pieces joins its neighbour',()=>{
 const edl=clockEdl(buildClipEdl([{start:14.5,end:15.6,text:'middle'}],{start:10,end:20},{keepPauses:true,pieces:[{start:10,end:15,speed:1},{start:15,end:20,speed:1}]}));assert.equal(retimeWords([{start:14.5,end:15.6,text:'middle'}],edl).length,1);
 assert.deepEqual(arrange([{start:8,end:22}],[{start:10,end:15,speed:1},{start:15,end:20,speed:1}]).map(s=>[s.start,s.end]),[[8,15],[15,22]]);
});
test('editor settings are checked',()=>{
 assert.throws(()=>cleanPieces([{start:1,end:5},{start:4,end:8}]),/overlap/);assert.equal(cleanPieces([]),null);assert.equal(cleanPieces([{start:1,end:2,speed:99}])[0].speed,4);
 const m={id:'a',kind:'image',file:'abc.png',start:null,end:null};assert.equal(cleanMedia([m])[0].w,.5);for(const file of ['../x.png','C:/x.png','a.exe'])assert.throws(()=>cleanMedia([{...m,file}]),/Invalid media/);
 assert.equal(cleanCanvas({x:.5,y:.5,w:1,bg:'red;x'}).bg,'#000000');assert.equal(cleanAdjust({brightness:0,contrast:0,saturation:0}),null);assert.deepEqual(adjustLine({brightness:0,contrast:0}),{slope:1,shift:0});
 assert.equal(validateOptions({framing:'free',canvas:{x:.4,y:.3,w:1.4,bg:'#112233'}}).canvas.w,1.4);assert.throws(()=>validateOptions({clipVolume:5}),/clipVolume/);
});
test('campaign rules are read without an AI key, in English and Tagalog',()=>{
 const r=localRules('Campaign: Blocky Wars\n- Clips must be 20-45 seconds\n- Vertical 9:16\n- Show the new boss fight\n- Bawal ang mura\n- No competitor games\nRequired hashtags: #BlockyWars #ad\nTag @blockywars.');
 assert.equal(r.name,'Blocky Wars');assert.equal(r.minSeconds,20);assert.equal(r.maxSeconds,45);assert.equal(r.format,'vertical');assert.deepEqual(r.mustShow,['Show the new boss fight']);assert.deepEqual(r.avoid,['Bawal ang mura','No competitor games']);assert.deepEqual(r.requiredHashtags,['#BlockyWars','#ad']);assert.deepEqual(r.requiredMentions,['@blockywars']);
 assert.equal(localRules('Under 1 minute').maxSeconds,60);
});
