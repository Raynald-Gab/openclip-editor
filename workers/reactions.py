"""Read the streamer's face: expressions (shocked, laughing, angry, cringe) and head movement, over time.

Works offline with the MediaPipe Face Landmarker (Apache-2.0, already used for thumbnails): its 52 blendshape scores
say how open the jaw is, how wide the eyes are, how high the brows go, how big the smile is. Each sample is compared
with the streamer's own resting face (the median over the range), so a naturally smiley face is not "laughing" all the
time. Head movement (the face jumping or leaning in between samples) counts too.

Usage:
  reactions.py <video> <output.json> [--start S] [--end E] [--fps 4] [--cam x,y,w,h]   one stretch, dense samples
  reactions.py <video> <output.json> --scan [--cam x,y,w,h] [--seconds N]                whole video, keyframes only
Output: {samples:[{t,score,label,move}], peaks:[{t,score,label}], faces:share of samples with a face}
        --scan adds per-second arrays: face (0-3) and faceLabel (label per second, '' when calm).
`t` is in the video file's own seconds. Prints progress lines as JSON.
"""
import argparse,json,math,os,pathlib,sys
ROOT=pathlib.Path(__file__).resolve().parent.parent;DATA=pathlib.Path(os.environ.get('OPENCLIP_DATA') or ROOT)
os.environ['MPLCONFIGDIR']=str(DATA/'.cache/matplotlib')
MODEL=DATA/'.cache'/'models'/'face'/'face_landmarker.task'

# Expression recipes from blendshape names (MediaPipe's ARKit-style set). Each reads 0 to about 1.
def avg(s,*names):return sum(s.get(n,0.0) for n in names)/len(names)
RECIPES={
 'shocked':lambda s:.55*s.get('jawOpen',0)+.6*avg(s,'eyeWideLeft','eyeWideRight')+.5*s.get('browInnerUp',0)+.25*avg(s,'browOuterUpLeft','browOuterUpRight'),
 'laughing':lambda s:avg(s,'mouthSmileLeft','mouthSmileRight')*(.7+.6*s.get('jawOpen',0))+.3*avg(s,'cheekSquintLeft','cheekSquintRight')+.2*avg(s,'eyeSquintLeft','eyeSquintRight'),
 'angry':lambda s:.8*avg(s,'browDownLeft','browDownRight')+.5*avg(s,'noseSneerLeft','noseSneerRight')+.3*avg(s,'mouthPressLeft','mouthPressRight')+.2*s.get('jawOpen',0)*avg(s,'browDownLeft','browDownRight'),
 'cringe':lambda s:.7*avg(s,'mouthStretchLeft','mouthStretchRight')+.5*avg(s,'mouthFrownLeft','mouthFrownRight')+.3*avg(s,'eyeSquintLeft','eyeSquintRight')+.3*avg(s,'mouthRollLower','mouthRollUpper'),
}
LABELS=list(RECIPES)

def crop(frame,cam):
    """The cam area (a little wider, so a leaning head stays in), upscaled when small so the landmarker sees the face."""
    import cv2
    h,w=frame.shape[:2]
    if cam:
        x,y,bw,bh=cam;pad=.08;x0,y0=max(0,int((x-bw*pad)*w)),max(0,int((y-bh*pad)*h));x1,y1=min(w,int((x+bw*(1+pad))*w)),min(h,int((y+bh*(1+pad))*h))
        frame=frame[y0:y1,x0:x1]
    fh,fw=frame.shape[:2];s=480/max(1,min(fh,fw))
    if s>1.05:frame=cv2.resize(frame,(round(fw*s),round(fh*s)),interpolation=cv2.INTER_CUBIC)
    return frame

class Reader:
    def __init__(self):
        import mediapipe as mp
        from mediapipe.tasks import python
        from mediapipe.tasks.python import vision
        if not MODEL.exists():raise RuntimeError('Face model missing; run npm run setup:faces')
        self.mp=mp;opts=vision.FaceLandmarkerOptions(base_options=python.BaseOptions(model_asset_path=str(MODEL)),output_face_blendshapes=True,num_faces=1,min_face_detection_confidence=.4,min_face_presence_confidence=.4,running_mode=vision.RunningMode.IMAGE)
        self.lm=vision.FaceLandmarker.create_from_options(opts)
    def read(self,frame):
        """{expr:{label:value}, center:(x,y), size} for the face in a BGR frame, or None."""
        import cv2,numpy as np
        rgb=np.ascontiguousarray(cv2.cvtColor(frame,cv2.COLOR_BGR2RGB))
        res=self.lm.detect(self.mp.Image(image_format=self.mp.ImageFormat.SRGB,data=rgb))
        if not res.face_landmarks or not res.face_blendshapes:return None
        marks=res.face_landmarks[0];xs=[p.x for p in marks];ys=[p.y for p in marks]
        shapes={c.category_name:float(c.score) for c in res.face_blendshapes[0]}
        return {'expr':{k:f(shapes) for k,f in RECIPES.items()},'center':((min(xs)+max(xs))/2,(min(ys)+max(ys))/2),'size':max(1e-3,max(ys)-min(ys))}
    def close(self):self.lm.close()

def score(reads,times):
    """Each sample's reaction 0-3: the strongest expression above the streamer's own resting face, plus head movement."""
    seen=[r for r in reads if r]
    if not seen:return []
    import statistics as st
    rest={k:st.median(r['expr'][k] for r in seen) for k in LABELS}
    # How far each expression goes in this range: lifts are measured against it so a calm streamer's big moment shows.
    top={k:max(.12,sorted(r['expr'][k] for r in seen)[int(.95*(len(seen)-1))]-rest[k]) for k in LABELS}
    out=[];prev=None
    for t,r in zip(times,reads):
        if not r:out.append({'t':round(t,2),'score':0,'label':'','move':0,'face':False});prev=None;continue
        lift={k:max(0.0,(r['expr'][k]-rest[k]))/top[k]*min(1.0,(r['expr'][k]-rest[k])/.12) for k in LABELS}
        label=max(lift,key=lift.get);move=0.0
        # Movement only between close samples: keyframes seconds apart show a different pose, not a jolt.
        if prev and t-prev['t']<=1.0:move=math.hypot(r['center'][0]-prev['center'][0],r['center'][1]-prev['center'][1])/r['size']+abs(math.log(r['size']/prev['size']))
        prev={**r,'t':t}
        value=min(3.0,1.6*lift[label]+min(1.2,max(0.0,move-.08)*3))
        if lift[label]<.35 and move>.35:label='moving'
        out.append({'t':round(t,2),'score':round(value,2),'label':label if value>=.8 else '','move':round(move,3),'face':True})
    return out

def peaks(samples,gap=4.0,limit=8,floor=1.2):
    """Strongest reactions, at least `gap` seconds apart."""
    picks=[]
    for s in sorted(samples,key=lambda s:-s['score']):
        if s['score']<floor or len(picks)>=limit:break
        if all(abs(s['t']-p['t'])>=gap for p in picks):picks.append({'t':s['t'],'score':s['score'],'label':s['label'] or 'moving'})
    return sorted(picks,key=lambda p:p['t'])

def progress(p,message):print(json.dumps({'stage':'reactions','progress':round(p,3),'message':message}),flush=True)

def stretch(video,start,end,fps,cam,reader):
    import cv2
    cap=cv2.VideoCapture(video)
    if not cap.isOpened():raise RuntimeError('Cannot open the video to read the face')
    rate=cap.get(cv2.CAP_PROP_FPS) or 30;length=cap.get(cv2.CAP_PROP_FRAME_COUNT)/rate
    end=min(end if end is not None else length,length);cap.set(cv2.CAP_PROP_POS_MSEC,max(0,start)*1000)
    times=[];reads=[];t=start;step=1/fps;nxt=start;frame_t=start
    while frame_t<end:
        if not cap.grab():break
        frame_t=cap.get(cv2.CAP_PROP_POS_MSEC)/1000
        if frame_t+1e-3<nxt:continue
        ok,frame=cap.retrieve()
        if not ok:break
        times.append(frame_t);reads.append(reader.read(crop(frame,cam)));nxt+=step
        if len(times)%20==0:progress(min(.99,(frame_t-start)/max(.1,end-start)),'Reading the face')
    cap.release();return times,reads

def scan(video,cam,reader,seconds):
    """Keyframes of the whole video (fast: nothing between them is decoded)."""
    import av
    c=av.open(video);st=c.streams.video[0];st.codec_context.skip_frame='NONKEY';st.thread_type='AUTO'
    total=seconds or float(c.duration or 0)/1e6 or 1;times=[];reads=[];last=-9
    for f in c.decode(st):
        if f.time is None or f.time-last<1.5:continue
        last=f.time;times.append(float(f.time));reads.append(reader.read(crop(f.to_ndarray(format='bgr24'),cam)))
        if len(times)%50==0:progress(min(.99,f.time/total),f'Reading the streamer’s face · {int(f.time//60)} min')
    c.close();return times,reads

def per_second(samples,seconds):
    """Per-second face reaction and label; a sample covers the seconds up to the next one (at most 6 s)."""
    face=[0.0]*seconds;labels=['']*seconds
    for k,s in enumerate(samples):
        a=int(s['t']);b=min(seconds,int(samples[k+1]['t']) if k+1<len(samples) else a+2,a+6)
        for t in range(max(0,a),max(a+1,b)):
            if 0<=t<seconds and s['score']>face[t]:face[t]=s['score'];labels[t]=s['label']
    return face,labels

def main():
    ap=argparse.ArgumentParser();ap.add_argument('video');ap.add_argument('output')
    ap.add_argument('--start',type=float,default=0);ap.add_argument('--end',type=float,default=None);ap.add_argument('--fps',type=float,default=4)
    ap.add_argument('--cam',default='');ap.add_argument('--scan',action='store_true');ap.add_argument('--seconds',type=int,default=0)
    a=ap.parse_args();cam=[float(v) for v in a.cam.split(',')] if a.cam else None
    progress(0,'Reading the streamer’s face')
    reader=Reader()
    try:times,reads=scan(a.video,cam,reader,a.seconds) if a.scan else stretch(a.video,a.start,a.end,a.fps,cam,reader)
    finally:reader.close()
    samples=score(reads,times);out={'version':1,'faces':round(sum(1 for r in reads if r)/max(1,len(reads)),3),'samples':samples,'peaks':peaks(samples)}
    if a.scan:
        seconds=a.seconds or (int(times[-1])+2 if times else 0);face,labels=per_second(samples,seconds)
        out.update(seconds=seconds,face=[round(v,2) for v in face],faceLabel=labels)
    tmp=pathlib.Path(a.output+'.partial');tmp.write_text(json.dumps(out,separators=(',',':')),encoding='utf-8');tmp.replace(a.output)
    progress(1,f"Face read in {len(times)} frames · {len(out['peaks'])} big reactions")

if __name__=='__main__':main()
