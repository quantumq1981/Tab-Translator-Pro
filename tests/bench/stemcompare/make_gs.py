# GuitarSet (real recorded guitar) inside a band: piano + bass + drums play the annotated chords on the annotated beats.
import io,json,re,subprocess,numpy as np,soundfile as sf,soxr,mido,pyarrow.parquet as pq,os
S=os.environ["STEMCMP"]; OUT=S+"/"+os.environ.get("OUT","gsmix"); os.makedirs(OUT,exist_ok=True); SR=44100; PICK=[int(x) for x in os.environ.get("PICK","1,2,8,11,14,17,4,7").split(",")]
NM={n:i for i,n in enumerate("C C# D D# E F F# G G# A A# B".split())}; NM.update(Db=1,Eb=3,Gb=6,Ab=8,Bb=10)
def quality(l):
    m=re.match(r"([A-G][#b]?):?([^/]*)",l); r=NM[m[1]]; q=m[2]
    if q.startswith("min7") or q.startswith("min9"): iv=[0,3,7,10]
    elif q.startswith("hdim"): iv=[0,3,6,10]
    elif q.startswith("dim"): iv=[0,3,6]
    elif q.startswith("min"): iv=[0,3,7]
    elif q.startswith("maj7") or q.startswith("maj9"): iv=[0,4,7,11]
    elif re.match(r"(7|9|13|11)",q): iv=[0,4,7,10]
    else: iv=[0,4,7]
    return r,iv
def render(evs,prog,ch,n,name):
    mf=mido.MidiFile(ticks_per_beat=1000); tr=mido.MidiTrack(); mf.tracks.append(tr); tr.append(mido.MetaMessage("set_tempo",tempo=1000000)); tr.append(mido.Message("program_change",channel=ch,program=prog))
    ms=[]; 
    for t0,t1,p,v in evs: ms+= [(int(t0*1000),1,p,v),(int(t1*1000),0,p,0)]
    ms.sort(key=lambda x:(x[0],x[1])); last=0
    for t,on,p,v in ms: tr.append(mido.Message("note_on" if on else "note_off",channel=ch,note=p,velocity=v,time=t-last)); last=t
    p=f"{OUT}/{name}.mid"; mf.save(p); subprocess.run(["fluidsynth","-ni","-q","-R","0","-C","0","-g","0.6","-r",str(SR),"-F",p+".wav","/usr/share/sounds/sf2/FluidR3_GM.sf2",p],check=True,capture_output=True)
    y,_=sf.read(p+".wav",dtype="float32"); os.remove(p+".wav"); os.remove(p); y=y[:n].T; return np.pad(y,((0,0),(0,n-y.shape[1])))
rms=lambda y:np.sqrt(np.mean(y**2))+1e-9
f=pq.ParquetFile(S+"/gs/0000.parquet").read(columns=["track_id","tempo_bpm","audio_mono_mic","notes","chords","beats_s"]).to_pylist()
rng=np.random.default_rng(3); ids=[]
for i,r in enumerate(f):
    if i%20 in PICK: pass
    else: continue
    y,sr=sf.read(io.BytesIO(r["audio_mono_mic"]["bytes"]),dtype="float32",always_2d=True); g=soxr.resample(y.mean(1),sr,SR).astype("float32"); g=g[:SR*26]; n=len(g); D=n/SR
    ch=[c for c in r["chords"] if c["onset_s"]<D]; b=r["beats_s"]; b=b.get("beats_s",b) if isinstance(b,dict) else b; spb=60/r["tempo_bpm"]
    beats=np.arange(0,D,spb); at=lambda t:next((c for c in ch if c["onset_s"]<=t+.01<c["offset_s"]),ch[-1])
    P,B,Dr=[],[],[]
    for k,t in enumerate(beats):
        root,iv=quality(at(t)["label"])
        if k%4 in(0,2) or (k%4==3 and rng.random()<.5):
            tt=t+(spb/2 if k%4==3 else 0)
            for x in iv: P.append((tt,min(D,tt+spb*(1.6 if k%4!=3 else .5)),60+(root+x-60)%12+(0 if x else 0),int(70+20*rng.random())))
        if k%2==0 or rng.random()<.4: B.append((t,t+spb*.9,28+(root+(0 if k%4<2 else 7)-28)%12,85))
        Dr.append((t,t+.1,36 if k%2==0 else 38,100)); Dr.append((t,t+.05,42,70)); Dr.append((t+spb/2,t+spb/2+.05,42,55))
    pn=render(P,0 if i%2 else 4,0,n,"p"); ba=render(B,33,1,n,"b"); dr=render(Dr,0,9,n,"d")
    st={"guitar":np.stack([g*.85,g*.6]),"piano":pn*np.array([[.7],[1.]]),"bass":ba,"drums":dr}
    lv={"guitar":.06,"piano":.05,"bass":.06,"drums":.05}
    for k in st: st[k]=(st[k]*lv[k]/rms(st[k])).astype("float32")
    mix=sum(st.values()); pk=max(1,np.abs(mix).max()/.95); mix/=pk; t=r["track_id"]; ids.append(t)
    mix.T.astype("<f4").tofile(f"{OUT}/{t}.mix.f32")
    for k in st: (st[k]/pk).T.astype("<f4").tofile(f"{OUT}/{t}.{k}.f32")
    json.dump({"notes":[{"onset":x["onset_s"],"offset":x["offset_s"],"midi":round(x["midi"])} for x in r["notes"] if x["onset_s"]<D-.1],"chords":[dict(c,root=quality(c["label"])[0],minor=int(quality(c["label"])[1][1]==3)) for c in ch],"bpm":r["tempo_bpm"],"dur":D},open(f"{OUT}/{t}.json","w"))
json.dump(ids,open(OUT+"/ids.json","w")); print(ids)
