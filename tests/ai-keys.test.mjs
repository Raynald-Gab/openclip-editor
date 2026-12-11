import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import os from 'node:os';import path from 'node:path';
import {cleanKey,setEnvLines,saveAiKeys,aiKeyStatus,testAiKey} from '../server/ai-keys.mjs';

const gemini='AIza'+'x'.repeat(35),groq='gsk_'+'y'.repeat(48);
test('a pasted key is cleaned, and a wrong one is refused in plain words',()=>{
 assert.equal(cleanKey('GEMINI_API_KEY',`  "${gemini}" `),gemini);
 assert.equal(cleanKey('GROQ_API_KEY',`GROQ_API_KEY=${groq}`),groq);
 assert.equal(cleanKey('GROQ_API_KEY',''),'');
 assert.throws(()=>cleanKey('GEMINI_API_KEY',groq),/starts with "AQ\."/);
 // AI Studio's new keys (2026) start with "AQ." and are accepted as they are.
 const fresh='AQ.Ab8RN6'+'z'.repeat(40);assert.equal(cleanKey('GEMINI_API_KEY',` ${fresh} `),fresh);
 assert.throws(()=>cleanKey('GEMINI_API_KEY','AQAb8RN6'+'z'.repeat(40)),/starts with "AQ\."/);
 assert.throws(()=>cleanKey('GROQ_API_KEY','gsk_ has spaces in it and more'),/doesn't look like/);
});
test('keys replace their line (also a commented-out one) and keep the rest of .env',()=>{
 const out=setEnvLines('# Free\nGEMINI_API_KEY=\nGEMINI_MODEL=x\n#GROQ_API_KEY=old\nPORT=5173\n',{GEMINI_API_KEY:gemini,GROQ_API_KEY:groq,METADATA_AI:'groq'});
 assert.equal(out,`# Free\nGEMINI_API_KEY=${gemini}\nGEMINI_MODEL=x\nGROQ_API_KEY=${groq}\nPORT=5173\nMETADATA_AI=groq\n`);
});
test('saving makes .env from .env.example, and only says which keys are set',()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'aikeys-'));const before={g:process.env.GEMINI_API_KEY,q:process.env.GROQ_API_KEY};
 try{
  fs.writeFileSync(path.join(root,'.env.example'),'# example\nGEMINI_API_KEY=\nPORT=5173\n');
  const s=saveAiKeys({GEMINI_API_KEY:gemini},{root});
  assert.match(fs.readFileSync(path.join(root,'.env'),'utf8'),new RegExp(`^GEMINI_API_KEY=${gemini}$`,'m'));
  assert.deepEqual(s.keys.GEMINI_API_KEY,{set:true,end:gemini.slice(-4)});assert.ok(!JSON.stringify(s).includes(gemini));
  saveAiKeys({GEMINI_API_KEY:''},{root});assert.match(fs.readFileSync(path.join(root,'.env'),'utf8'),/^GEMINI_API_KEY=$/m);
  assert.throws(()=>saveAiKeys({METADATA_AI:'other'},{root}),/Choose/);
 }finally{fs.rmSync(root,{recursive:true,force:true});for(const [k,v] of [['GEMINI_API_KEY',before.g],['GROQ_API_KEY',before.q]])if(v===undefined)delete process.env[k];else process.env[k]=v;}
});
test('status shows the last four characters only',()=>{
 assert.deepEqual(aiKeyStatus({env:{GROQ_API_KEY:groq,METADATA_AI:'groq'}}),{keys:{GEMINI_API_KEY:{set:false},GROQ_API_KEY:{set:true,end:groq.slice(-4)}},first:'groq'});
});
test('a key test asks only that provider',async()=>{
 let seen;const r=await testAiKey('groq',{env:{GEMINI_API_KEY:gemini,GROQ_API_KEY:groq},ask:async(req,{env})=>{seen=env.METADATA_AI;return {data:{ok:true},model:'m',provider:'groq'};}});
 assert.equal(seen,'groq');assert.deepEqual(r,{ok:true,provider:'groq',model:'m'});
 await assert.rejects(testAiKey('gemini',{env:{}}),/Add a Gemini key first/);
});
