// node score.mjs <dir> [notes] : SDR, guitar note F1 (shipped CRNN), chord root/majmin (shipped decoder)
import fs from "node:fs"; import {fileURLToPath} from "node:url"; const REPO=fileURLToPath(new URL("../../..",import.meta.url)).replace(/\/$/,""); import {createRequire} from "node:module"; import * as L from "../lib.mjs";
const eng=await L.loadEngine(); const S=process.env.STEMCMP,SR=44100; const ort=createRequire(S+"/ort/x.js")("onnxruntime-node");
const dir=process.argv[2]; const ids=JSON.parse(fs.readFileSync(dir+"/ids.json")).filter((_,i)=>i%2===+(process.argv[3]||0));
const cr=await ort.InferenceSession.create(REPO+"/models/guitar-crnn/guitar-gaps.w8.onnx",{intraOpNumThreads:1});
const H={onset:"reg_onset_output",offset:"reg_offset_output",frame:"frame_output",velocity:"velocity_output"};
const model=async seg=>{const r=await cr.run({[cr.inputNames[0]]:new ort.Tensor("float32",seg,[1,seg.length])});return Object.fromEntries(Object.entries(H).map(([k,n])=>[k,Float32Array.from(r[n].data)]))};
const rd=p=>{const b=fs.readFileSync(p);return new Float32Array(b.buffer.slice(b.byteOffset,b.byteOffset+b.length))};
const add=(...a)=>{const o=new Float32Array(a[0].length);for(const x of a)for(let i=0;i<o.length;i++)o[i]+=x[i];return o};
const mono=x=>{const o=new Float32Array(x.length/2);for(let i=0;i<o.length;i++)o[i]=(x[2*i]+x[2*i+1])/2;return o}; const m16=x=>eng.resampleTo(mono(x),SR,16000);
const sdr=(ref,est)=>{let a=0,b=0;for(let i=0;i<ref.length;i++){a+=ref[i]**2;b+=(ref[i]-est[i])**2}return 10*Math.log10((a+1e-12)/(b+1e-12))};
const f1=async(audio,ref)=>{const {notes}=await eng.transcribeGuitar(m16(audio),model);const P=[];ref.forEach((r,i)=>notes.forEach((n,j)=>{const d=Math.abs(r.onset-n.startSec);if(d<=.05&&r.midi===n.midi)P.push([d,i,j])}));P.sort((a,b)=>a[0]-b[0]);const A=new Set,B=new Set;for(const[,i,j]of P)if(!A.has(i)&&!B.has(j)){A.add(i);B.add(j)}return{f:200*A.size/((ref.length+notes.length)||1),p:100*A.size/(notes.length||1),r:100*A.size/ref.length}};
const chord=(ev,t)=>{let ok=0,mm=0,n=0;for(let x=.05;x<t.dur;x+=.1){const g=t.chords.find(c=>c.onset_s<=x&&x<c.offset_s);if(!g)continue;n++;const e=ev.find(v=>v.startSec<=x&&x<v.startSec+v.durSec);const l=e&&L.parseLabel(e.symbol,eng.QUALITIES);if(!l)continue;if(l.root===g.root){ok++;const minor=new Set(l.pcs).has((l.root+3)%12)&&!new Set(l.pcs).has((l.root+4)%12);if(+minor===g.minor)mm++}}return[100*ok/n,100*mm/n]};
const R={};const put=(k,v)=>{(R[k]??=[]).push(v)};
for(const id of ids){const t=JSON.parse(fs.readFileSync(`${dir}/${id}.json`)),g=k=>rd(`${dir}/${id}.${k}.f32`),has=k=>fs.existsSync(`${dir}/${id}.${k}.f32`);
 const ref={};for(const k of["guitar","piano","bass","drums","other"])if(has(k))ref[k]=g(k); const mix=g("mix"); const V=x=>eng.analyzeAudioChords(m16(x),16000,{vocabulary:"chart"}).events;
 const T={}; for(const w of["ttp","ttpc","ext","spl"]){T[w]={};for(const k of["vocals","drums","bass","other","guitar","piano"])if(has(`${w}.${k}`))T[w][k]=g(`${w}.${k}`)}
 if(!T.spl.drums)delete T.spl; if(has("hyb.piano"))T.hyb={vocals:T.ttp.vocals,drums:T.ttp.drums,bass:T.ttp.bass,piano:g("hyb.piano"),other:add(T.ttp.other,g("hyb.piano").map(x=>-x))};
 const oth=ref.other?[ref.other]:[]; const harm=add(ref.guitar,ref.piano,...oth);
 for(const w in T){const s=T[w];if(!s.drums)continue;put(`SDR drums ${w}`,sdr(ref.drums,s.drums));put(`SDR bass ${w}`,sdr(ref.bass,s.bass));
  const h=add(...["other","guitar","piano"].filter(k=>s[k]).map(k=>s[k]));put(`SDR guitar+keys together ${w}`,sdr(harm,h));put(`SDR guitar alone ${w}`,sdr(ref.guitar,w==="ext"?s.guitar:s.other));put(`SDR piano alone ${w}`,sdr(ref.piano,s.piano||s.other));}
 put("SDR guitar alone mix",sdr(ref.guitar,mix));put("SDR piano alone mix",sdr(ref.piano,mix));
 if(t.notes){put("NOTE guitar F1 perfect",(await f1(ref.guitar,t.notes)).f);put("NOTE guitar F1 mix",(await f1(mix,t.notes)).f);for(const w in T)if(T[w].drums){const r=await f1(w==="ext"?T[w].guitar:T[w].other,t.notes);put(`NOTE guitar F1 ${w}`,r.f);put(`NOTE guitar P ${w}`,r.p);put(`NOTE guitar R ${w}`,r.r)}}
 if(t.chords){const c=(n,ev)=>{const[a,b]=chord(ev,t);put(`CHORD root ${n}`,a);put(`CHORD majmin ${n}`,b)};c("mix",V(mix));
  const ch=s=>{const st={};for(const k in s)if(k!=="drums")st[k]=m16(s[k]);st.drums=m16(s.drums);return eng.chartsFromStems(st,16000,{vocabulary:"chart"}).charts};
  const P=ch({guitar:ref.guitar,piano:ref.piano,bass:ref.bass,drums:ref.drums});c("band perfect",P.find(x=>x.role==="band").events);
  for(const w in T)if(T[w].drums){const X=ch(T[w]);c(`band ${w}`,X.find(x=>x.role==="band").events)}}
 process.stderr.write(id+"\n")}
fs.writeFileSync(`${S}/log/score-${dir.split("/").pop()}-${process.argv[3]||0}.json`,JSON.stringify(R));const med=a=>{const s=[...a].sort((x,y)=>x-y);return s[s.length>>1]};
for(const k of Object.keys(R).sort())console.log(k.padEnd(38),"mean",(R[k].reduce((a,b)=>a+b)/R[k].length).toFixed(1).padStart(6),"  each",R[k].map(x=>x.toFixed(1)).join(" "));
