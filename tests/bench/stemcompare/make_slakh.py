# BabySlakh (official 20-song sampler, sampled pro instruments, 16 kHz mono) -> mix + role stems + guitar MIDI truth, busiest 30 s
import tarfile,yaml,io,os,json,numpy as np,soundfile as sf,soxr,mido,collections,sys
S=os.environ["STEMCMP"]; OUT=S+"/"+os.environ.get("OUT","slmix"); SKIP=int(os.environ.get("SKIP","0")); os.makedirs(OUT,exist_ok=True); SR=44100; W=30
F=collections.defaultdict(dict)
for m in (tf:=tarfile.open(S+"/babyslakh.tgz")):
    p=m.name.split("/"); i=next((i for i,x in enumerate(p) if x.startswith("Track")),None)
    if i is None or not m.isfile() or m.name.endswith(("mix.wav","all_src.mid")): continue
    F[p[i]]["/".join(p[i+1:])]=tf.extractfile(m).read()
ROLE={"Guitar":"guitar","Piano":"piano","Bass":"bass","Drums":"drums"}; ids=[]
def notes(b):
    out=[];on={};t=0
    for msg in mido.MidiFile(file=io.BytesIO(b)):
        t+=msg.time
        if msg.type=="note_on" and msg.velocity: on.setdefault(msg.note,[]).append(t)
        elif msg.type in("note_off","note_on") and on.get(msg.note): out.append((on[msg.note].pop(0),t,msg.note))
    return out
for t,f in sorted(F.items())[SKIP:]:
    d=yaml.safe_load(f["metadata.yaml"]); st={}; gn=[]
    for s,v in d["stems"].items():
        b=f.get(f"stems/{s}.wav")
        if not b: continue
        r="drums" if v.get("is_drum") else ROLE.get(v["inst_class"],"other"); y,sr=sf.read(io.BytesIO(b),dtype="float32"); a=st.get(r); 
        if a is None: st[r]=y.copy()
        else:
            n=max(len(a),len(y)); st[r]=np.pad(a,(0,n-len(a)))+np.pad(y,(0,n-len(y)))
        if r=="guitar" and f"MIDI/{s}.mid" in f: gn+=notes(f[f"MIDI/{s}.mid"])
    if not all(r in st for r in("guitar","piano","bass","drums")): continue
    n=min(map(len,st.values())); st={k:v[:n] for k,v in st.items()}; best=(0,0)
    for a in range(0,n-W*sr,5*sr):
        e=min(np.sqrt(np.mean(st[r][a:a+W*sr]**2)) for r in("guitar","piano","bass","drums")); best=max(best,(e,a))
    if best[0]<.003: continue
    a=best[1]; t0=a/sr; seg={k:soxr.resample(v[a:a+W*sr],sr,SR).astype("float32") for k,v in st.items()}; mix=sum(seg.values()); pk=max(1,np.abs(mix).max()/.95); ids.append(t)
    for k,v in {**seg,"mix":mix}.items(): (np.stack([v,v],1)/pk).astype("<f4").tofile(f"{OUT}/{t}.{k}.f32")
    json.dump({"notes":[{"onset":x-t0,"offset":y-t0,"midi":m} for x,y,m in sorted(gn) if t0<=x<t0+W-.1],"dur":W},open(f"{OUT}/{t}.json","w"))
    if len(ids)>=int(os.environ.get("MAX","8")): break
json.dump(ids,open(OUT+"/ids.json","w")); print(len(ids),ids)
