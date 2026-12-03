// Pictures, videos and sounds the owner drops into the clip editor. The files are kept in work/media-library/ and every
// project can use them; clips refer to them by file name (settings.mediaLayers, web/src/layers.mjs).
import fs from 'node:fs';import path from 'node:path';import {randomUUID} from 'node:crypto';import multer from 'multer';
import {run} from './process.mjs';import {writeJsonAtomic} from './atomic.mjs';import {MEDIA_NAME} from '../web/src/layers.mjs';import {outputWindows} from './layers.mjs';

const TYPES={image:['.png','.jpg','.jpeg','.webp','.gif'],video:['.mp4','.mov','.webm','.mkv','.m4v'],audio:['.mp3','.wav','.m4a','.ogg','.flac','.aac']};
const fail=(message,status=400)=>Object.assign(new Error(message),{status}),kindOf=name=>Object.keys(TYPES).find(k=>TYPES[k].includes(path.extname(name).toLowerCase()));
export const mediaFolder=root=>path.join(root,'media-library');
/** Absolute path of a library file, or null. Names are checked, so nothing outside the library is reachable. */
export function mediaFile(root,name){if(!MEDIA_NAME.test(String(name)))return null;const file=path.join(mediaFolder(root),name);return fs.existsSync(file)?file:null;}

export class MediaLibrary{
 constructor(root){this.root=root;this.folder=mediaFolder(root);this.file=path.join(this.folder,'index.json');fs.mkdirSync(this.folder,{recursive:true});}
 index(){try{return JSON.parse(fs.readFileSync(this.file,'utf8'));}catch{return [];}}
 list(){return this.index().filter(m=>mediaFile(this.root,m.file));}
 async accept(upload){
  const name=Buffer.from(upload.originalname,'latin1').toString('utf8').slice(0,80),ext=path.extname(upload.path).toLowerCase();let kind=kindOf(upload.path);
  try{
   const info=JSON.parse((await run('ffprobe',['-v','error','-show_streams','-show_format','-of','json',upload.path])).stdout),video=info.streams?.find(s=>s.codec_type==='video'&&!s.disposition?.attached_pic),audio=info.streams?.some(s=>s.codec_type==='audio');
   if(kind==='video'&&!video&&audio)kind='audio';if(kind==='audio'?!audio:!video?.width)throw new Error('unreadable');
   const turned=Math.abs(Number(video?.side_data_list?.find(s=>s.rotation!==undefined)?.rotation)||0)%180===90,duration=Number(info.format?.duration);
   const item={file:path.basename(upload.path),name,kind,audio:kind!=='image'&&audio,width:video?(turned?video.height:video.width):0,height:video?(turned?video.width:video.height):0,duration:kind==='image'||!Number.isFinite(duration)?null:+duration.toFixed(2),addedAt:new Date().toISOString()};
   writeJsonAtomic(this.file,[item,...this.index()]);return item;
  }catch{fs.rmSync(upload.path,{force:true});throw fail(`“${name}” could not be read as ${kind==='audio'?'a sound':kind==='video'?'a video':'a picture'} (${ext})`);}
 }
 remove(name){const file=mediaFile(this.root,name);if(!file)throw fail('File not found',404);fs.rmSync(file,{force:true});writeJsonAtomic(this.file,this.index().filter(m=>m.file!==name));}
}
/** `used(file)`: whether a saved clip still needs the file. */
export function registerMedia(app,root,used){
 const library=new MediaLibrary(root),upload=multer({storage:multer.diskStorage({destination:(req,file,cb)=>cb(null,library.folder),filename:(req,file,cb)=>{const ext=path.extname(file.originalname).toLowerCase();if(!kindOf(file.originalname))return cb(fail('Use a picture (PNG, JPG, WebP, GIF), a video (MP4, MOV, WebM, MKV) or a sound (MP3, WAV, M4A, OGG, FLAC, AAC)'));cb(null,`${randomUUID()}${ext}`);}}),limits:{fileSize:4*1024**3,files:1}});
 app.get('/api/media',(req,res)=>res.json(library.list()));
 app.post('/api/media',upload.single('media'),async(req,res)=>{if(!req.file)throw fail('Choose a file');res.status(201).json(await library.accept(req.file));});
 app.get('/api/media/:name',(req,res)=>{const file=mediaFile(root,req.params.name);if(!file)throw fail('File not found',404);res.sendFile(file,{dotfiles:'allow'});});
 app.delete('/api/media/:name',(req,res)=>{if(used(req.params.name))throw fail('A clip still uses this file. Remove it from that clip first.',409);library.remove(req.params.name);res.json({deleted:true});});
}

const n=v=>(+v).toFixed(4);
/**
 * The added media as FFmpeg pieces: `inputs` (arguments, first one is input number `first`), `video(from,to)` filter lines
 * that lay the pictures over [from], and `audio` filter lines with their mix labels. Pictures stack in list order.
 */
export async function mediaPlan(layers,edl,clip,{root,first,width,height}){
 const inputs=[],pictures=[],audio=[],labels=[],total=edl.at(-1)?.outputEnd||0;let k=first;
 for(const l of layers||[]){
  const file=mediaFile(root,l.file);if(!file)throw new Error(`The added file “${l.name}” is no longer in your media. Remove it from the clip or add it again`);
  const windows=outputWindows(l,edl,clip,{snap:true});if(!windows.length)continue;
  const start=windows[0].start,end=Math.min(total,windows.at(-1).end),len=end-start,gif=/\.gif$/i.test(l.file),on=windows.map(w=>`between(t,${n(w.start)},${n(w.end-.001)})`).join('+');
  inputs.push(...(l.kind==='image'?gif?['-ignore_loop','0']:['-loop','1','-framerate','30']:['-ss',n(l.from)]),'-t',n(len+.1),'-i',file);
  if(l.kind!=='audio'){
   const w=Math.max(2,Math.round(l.w*width/2)*2),h=Math.max(2,Math.round(l.w*width/l.aspect/2)*2),a=l.rotate*Math.PI/180;
   pictures.push({chain:`[${k}:v]fps=30,scale=${w}:${h},setsar=1,format=rgba${l.opacity<1?`,colorchannelmixer=aa=${n(l.opacity)}`:''}${l.rotate?`,rotate=${n(a)}:c=none:ow=rotw(${n(a)}):oh=roth(${n(a)})`:''},setpts=PTS-STARTPTS+${n(start)}/TB`,x:n(l.x*width),y:n(l.y*height),on});
  }
  if(l.kind!=='image'&&l.volume>0){
   const streams=JSON.parse((await run('ffprobe',['-v','error','-select_streams','a','-show_entries','stream=index','-of','json',file])).stdout).streams;
   if(streams?.length){const gaps=windows.length>1?`,volume=0:enable='not(${on})'`:'';audio.push(`[${k}:a]aresample=48000,aformat=channel_layouts=stereo,atrim=duration=${n(len)},asetpts=PTS-STARTPTS,volume=${n(l.volume)},afade=t=in:d=0.02,adelay=${Math.round(start*1000)}:all=1${gaps}[med${k}]`);labels.push(`[med${k}]`);}
  }
  k++;
 }
 const video=(from,to)=>{if(!pictures.length)return [`[${from}]null[${to}]`];const out=[];let now=from;pictures.forEach((p,i)=>{const next=i===pictures.length-1?to:`mo${i}`;out.push(`${p.chain}[mp${i}]`,`[${now}][mp${i}]overlay=x=${p.x}-w/2:y=${p.y}-h/2:eof_action=pass:format=auto:enable='${p.on}'[${next}]`);now=next;});return out;};
 return {inputs,count:k-first,pictures:pictures.length,video,audio,labels};
}
