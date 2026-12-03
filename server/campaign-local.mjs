// Campaign rules without an AI key: lengths, shape, hashtags and mentions are found by pattern; every other line of the
// brief becomes something to show or something to avoid. Understands English and simple Tagalog.
import {CAMPAIGN_MAX,normalizeRules,campaignReady,readCampaign} from './campaign.mjs';

const AVOID=/^(?:do not|don['’]?t|no|never|avoid|without|not allowed|prohibited|banned|bawal|huwag|wag|iwasan|walang)(?=\s|:|$)/i;
const TAGS=/[#@][\p{L}\p{N}_.]+/gu,UNIT='\\s*(s|secs?|seconds?|segundo|m|mins?|minutes?|minuto)\\b';
const seconds=(n,unit)=>Number(n)*(/^m/i.test(unit)?60:1);

export function localRules(text){
 const brief=String(text||'').slice(0,CAMPAIGN_MAX),lines=brief.split(/\r?\n/).map(l=>l.replace(/^(?:[-*•▪✅❌\s]+|\d+[.)]\s+)+/u,'').trim()).filter(Boolean);
 const out={name:'Campaign',summary:'',mustShow:[],avoid:[],titleRules:''};let min=null,max=null;
 const range=brief.match(new RegExp(`(\\d+)\\s*(?:-|–|to|hanggang)\\s*(\\d+)${UNIT}`,'i'));
 const least=brief.match(new RegExp(`(?:at least|minimum(?: of)?|min\\.?|longer than|hindi bababa sa)\\s*:?\\s*(\\d+)${UNIT}`,'i')),most=brief.match(new RegExp(`(?:at most|maximum(?: of)?|max\\.?|under|up to|shorter than|no longer than|hanggang)\\s*:?\\s*(\\d+)${UNIT}`,'i'));
 if(range){min=seconds(range[1],range[3]);max=seconds(range[2],range[3]);}else{if(least)min=seconds(least[1],least[2]);if(most)max=seconds(most[1],most[2]);}
 const timed=new RegExp(`\\d+${UNIT}`,'i'),named=lines.find(l=>/^(?:campaign|brand|name)\s*:/i.test(l));if(named)out.name=named.replace(/^[^:]+:\s*/,'');
 for(const l of lines){
  if(l===named)continue;const plain=l.replace(TAGS,'').replace(/[\s,;&]+/g,' ').replace(/\s*:\s*$/,'').trim();
  if(AVOID.test(l)&&!/^no longer than/i.test(l)){out.avoid.push(plain||l);continue;}
  if(/^(?:titles?|captions?)(?=\s|:)/i.test(l)){out.titleRules=[out.titleRules,l].filter(Boolean).join(' ');continue;}
  // Lines that only state a length, a shape or the tags are already rules of their own.
  if(plain.length<4||(timed.test(l)&&plain.length<45)||(/vertical|horizontal|portrait|landscape|9:16|16:9/i.test(l)&&plain.length<35)||(plain!==l&&/^(?:required |use |include |add |tag |and |hashtags?|mentions?|tags?|the |account|us|\s)+$/i.test(`${plain} `)))continue;
  out.mustShow.push(plain);
 }
 return normalizeRules({...out,minSeconds:min,maxSeconds:max,format:/vertical|portrait|9:16/i.test(brief)?'vertical':/horizontal|landscape|16:9/i.test(brief)?'horizontal':'any',requiredHashtags:brief.match(/#[\p{L}\p{N}_]+/gu)||[],requiredMentions:(brief.match(/(?<![\p{L}\p{N}.])@[\p{L}\p{N}_.]+/gu)||[]).map(m=>m.replace(/\.$/,''))});
}
/** The rules of a brief: the AI's when one is set up and answers, else the local reading. */
export async function campaignFor(text){
 const local=note=>({status:'done',text,rules:localRules(text),provider:'without AI',...(note?{note}:{})});
 if(!campaignReady())return local();
 try{const r=await readCampaign(text);return {status:'done',text,rules:r.rules,provider:r.provider,model:r.model};}catch(e){return local(String(e.message||e).slice(0,200));}
}
