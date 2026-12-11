// The "AI keys" window: saves free Gemini and Groq keys into .env (made from .env.example the first time) and tries
// one tiny request with a key, so a wrong or expired key is found right away instead of during a long project.
// Key values are written to .env only: they are never sent back to the page or written to a log.
import fs from 'node:fs';import path from 'node:path';import {z} from 'zod';
import {DATA} from './config.mjs';import {replaceFile} from './atomic.mjs';import {loadEnv} from './env.mjs';import {askAI} from './metadata-ai.mjs';

export const KEY_FIELDS={GEMINI_API_KEY:'Gemini',GROQ_API_KEY:'Groq'};
const PICKS=['','gemini','groq'];
const keyShape=/^[A-Za-z0-9_\-.]{20,200}$/;

/** A key as pasted (spaces, quotes or a whole "NAME=value" line removed), or an error in plain words. */
export function cleanKey(name,value){
 let v=String(value??'').trim().replace(/^['"]|['"]$/g,'');
 if(v.startsWith(`${name}=`))v=v.slice(name.length+1).trim().replace(/^['"]|['"]$/g,'');
 if(!v)return '';
 if(!keyShape.test(v))throw new Error(`That doesn't look like a ${KEY_FIELDS[name]} key. Copy the whole key again (it has no spaces).`);
 // Google AI Studio's older keys start with "AIza"; the keys it makes since 2026 start with "AQ." (both work with Gemini).
 if(name==='GEMINI_API_KEY'&&!/^(AIza|AQ\.)/.test(v))throw new Error('A Gemini key from Google AI Studio starts with "AQ." (new keys) or "AIza" (older keys). Copy the whole key again.');
 if(name==='GROQ_API_KEY'&&!v.startsWith('gsk_'))throw new Error('A Groq key starts with "gsk_". Copy the whole key again.');
 return v;
}

/** The .env text with each `name=value` set: the existing line is replaced (also a commented-out one), else added. */
export function setEnvLines(text,values){
 let out=String(text);
 for(const [name,value] of Object.entries(values)){
  const line=`${name}=${value}`,re=new RegExp(`^[ \\t]*#?[ \\t]*${name}[ \\t]*=.*$`,'m');
  out=re.test(out)?out.replace(re,()=>line):`${out.replace(/\s*$/,'')}${out.trim()?'\n':''}${line}\n`;
 }
 return out;
}

/** Saves the keys the page sent. `undefined` leaves a key alone; '' removes it. Returns what is set (never the values). */
export function saveAiKeys(body={},{root=DATA}={}){
 const values={};
 for(const name of Object.keys(KEY_FIELDS))if(body[name]!==undefined)values[name]=cleanKey(name,body[name]);
 if(body.METADATA_AI!==undefined){if(!PICKS.includes(body.METADATA_AI))throw new Error('Choose Gemini, Groq or "whichever works"');values.METADATA_AI=body.METADATA_AI;}
 if(!Object.keys(values).length)return aiKeyStatus({root});
 const file=path.join(root,'.env'),example=path.join(root,'.env.example');
 const text=fs.existsSync(file)?fs.readFileSync(file,'utf8').replace(/^﻿/,''):fs.existsSync(example)?fs.readFileSync(example,'utf8'):'';
 fs.writeFileSync(file+'.tmp',setEnvLines(text,values),'utf8');replaceFile(file+'.tmp',file);
 // A key removed from the file is removed from this running app too.
 for(const [name,value] of Object.entries(values))if(!value)delete process.env[name];
 loadEnv({root});return aiKeyStatus({root});
}

/** Which keys are set, the last 4 characters of each so people can tell keys apart, and which AI goes first. */
export function aiKeyStatus({env=process.env}={}){
 const keys=Object.fromEntries(Object.keys(KEY_FIELDS).map(name=>{const v=String(env[name]||'').trim();return [name,v?{set:true,end:v.slice(-4)}:{set:false}];}));
 return {keys,first:PICKS.includes(String(env.METADATA_AI||'').toLowerCase())?String(env.METADATA_AI||'').toLowerCase():''};
}

const Ping=z.object({ok:z.boolean()});
/** One tiny request with one provider's key. */
export async function testAiKey(provider,{env=process.env,ask=askAI}={}){
 const name={gemini:'GEMINI_API_KEY',groq:'GROQ_API_KEY'}[provider];if(!name)throw new Error('Choose Gemini or Groq');
 if(!String(env[name]||'').trim())throw new Error(`Add a ${KEY_FIELDS[name]} key first.`);
 const only={...env,METADATA_AI:provider};
 const {model}=await ask({schema:Ping,system:'You check that an API key works.',user:'Reply with {"ok":true}.',maxTokens:50,timeout:30000},{env:only,retryDelays:[1000]});
 return {ok:true,provider,model};
}
