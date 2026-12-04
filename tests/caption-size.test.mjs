import test from 'node:test';import assert from 'node:assert/strict';
import {makeAss} from '../server/captions.mjs';import {scaleCaption} from '../web/src/layers.mjs';import {validateOptions} from '../server/options.mjs';

const words=[['Wait',0,.3],['what',.35,.6],['happened',.65,1.1],['there',1.15,1.4],['bro',1.5,1.9]].map(([text,start,end])=>({text,start,end}));
const sizes=ass=>[...ass.matchAll(/\\fs(\d+)/g)].map(m=>Number(m[1]));
const captionSizes=o=>{const all=sizes(makeAss(words,{style:'clean',hookEnabled:false,duration:2,...o}));return all.length?all:[0];};

test('caption size scales the captions in the export, smaller and bigger',()=>{
 const base=Math.max(...captionSizes({})),small=Math.max(...captionSizes({captionScale:.5})),big=Math.max(...captionSizes({captionScale:1.5}));
 assert.ok(base>0,'captions have a size');assert.ok(small<base*.6,`50% is smaller (${small} vs ${base})`);assert.ok(big>base*1.3,`150% is bigger (${big} vs ${base})`);
});
test('100% leaves the template size exactly as it was',()=>assert.deepEqual(captionSizes({captionScale:1}),captionSizes({})));
test('bigger captions still fit across the frame',()=>{
 for(const [chars,gw,wide] of [[28,.6,false],[12,.5,false],[28,.6,true]]){const s=scaleCaption(70,2.5,{chars,gw,wide});assert.ok(s*chars*gw<=(wide?1800:1010)+1||s===70,`${chars} chars fit (${s})`);}
 assert.equal(scaleCaption(80,2,{chars:3,gw:.5}),160);assert.equal(scaleCaption(80,1),80);assert.equal(scaleCaption(80,.5),40);
});
test('caption size is checked like the other options',()=>{
 assert.equal(validateOptions({}).captionScale,1);assert.equal(validateOptions({captionScale:1.8}).captionScale,1.8);
 assert.throws(()=>validateOptions({captionScale:5}),/captionScale/);assert.throws(()=>validateOptions({captionScale:'big'}),/captionScale/);
});
