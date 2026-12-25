// damaged recordings, before/after the extractor's own cleanup ("pre-separation" plan and "master" plan)
import fs from "node:fs"; import {fileURLToPath} from "node:url"; const REPO=fileURLToPath(new URL("../../..",import.meta.url)).replace(/\/$/,""); import {createRequire} from "node:module"; import * as L from "../lib.mjs";
const eng=await L.loadEngine(); const S=process.env.STEMCMP,SR=44100,dir=S+"/gsmix"; const ort=createRequire(S+"/ort/x.js")("onnxruntime-node");
const E=await import(process.env.STEMEXTRACT+"/packages/core/src/enhance/index.ts");
const cr=await ort.InferenceSession.create(REPO+"/models/guitar-crnn/guitar-gaps.w8.onnx",{intraOpNumThreads:1});
const H={onset:"reg_onset_output",offset:"reg_offset_output",frame:"frame_output",velocity:"velocity_output"};
const model=async seg=>{const r=await cr.run({[cr.inputNames[0]]:new ort.Tensor("float32",seg,[1,seg.length])});return Object.fromEntries(Object.entries(H).map(([k,n])=>[k,Float32Array.from(r[n].data)]))};
const rd=p=>{const b=fs.readFileSync(p);const a=new Float32Array(b.buffer.slice(b.byteOffset,b.byteOffset+b.length));const n=a.length/2;const l=new Float32Array(n),r=new Float32Array(n);for(let i=0;i<n;i++){l[i]=a[2*i];r[i]=a[2*i+1]}return[l,r]};
const m16=c=>{const o=new Float32Array(c[0].length);for(let i=0;i<o.length;i++)o[i]=(c[0][i]+c[1][i])/2;return eng.resampleTo(o,SR,16000)};
const rms=c=>Math.sqrt(c[0].reduce((s,x)=>s+x*x,0)/c[0].length);
const DMG={none:c=>c,
 hum:c=>{const a=rms(c)*1.0;return c.map(x=>x.map((v,i)=>v+a*(.8*Math.sin(2*Math.PI*60*i/SR)+.4*Math.sin(2*Math.PI*120*i/SR)+.35*Math.sin(2*Math.PI*180*i/SR)+.2*Math.sin(2*Math.PI*300*i/SR))))},
 hiss:(c,R)=>{const a=rms(c)*.32;return c.map(x=>x.map(v=>v+a*Math.sqrt(-2*Math.log(R()+1e-12))*Math.cos(2*Math.PI*R())))},
 clipped:c=>{const pk=Math.max(...c.map(x=>x.reduce((m,v)=>Math.max(m,Math.abs(v)),0))),t=pk*.25;return c.map(x=>x.map(v=>Math.max(-t,Math.min(t,v))/t*.95))},
 rumble:c=>{const a=rms(c)*2;return c.map(x=>x.map((v,i)=>v+a*Math.sin(2*Math.PI*(17+3*Math.sin(i/SR))*i/SR)))}};
const f1=async(a,ref)=>{const{notes}=await eng.transcribeGuitar(m16(a),model);const P=[];ref.forEach((r,i)=>notes.forEach((n,j)=>{const d=Math.abs(r.onset-n.startSec);if(d<=.05&&r.midi===n.midi)P.push([d,i,j])}));P.sort((x,y)=>x[0]-y[0]);const A=new Set,B=new Set;for(const[,i,j]of P)if(!A.has(i)&&!B.has(j)){A.add(i);B.add(j)}return 200*A.size/(ref.length+notes.length)};
const chord=(ev,t)=>{let ok=0,n=0;for(let x=.05;x<t.dur;x+=.1){const g=t.chords.find(c=>c.onset_s<=x&&x<c.offset_s);if(!g)continue;n++;const e=ev.find(v=>v.startSec<=x&&x<v.startSec+v.durSec);const l=e&&L.parseLabel(e.symbol,eng.QUALITIES);if(l&&l.root===g.root&&(+(new Set(l.pcs).has((l.root+3)%12)&&!new Set(l.pcs).has((l.root+4)%12))===g.minor))ok++}return 100*ok/n};
const ids=JSON.parse(fs.readFileSync(dir+"/ids.json")).slice(...(process.argv[2]||"0,8").split(",").map(Number)); const R={},put=(k,v)=>(R[k]??=[]).push(v); let q=1;const rnd=L.rng(9);
for(const id of ids){const t=JSON.parse(fs.readFileSync(`${dir}/${id}.json`));const mix=rd(`${dir}/${id}.mix.f32`),g=rd(`${dir}/${id}.guitar.f32`);
 for(const d in DMG){for(const[src,c0]of[["mix",mix],["gtr",g]]){const c=DMG[d](c0,rnd);const rec={channels:c,sampleRate:SR};const rep=E.analyzeRecording(rec);
  const V={raw:c};for(const p of["pre-separation","master"]){if(p==="master"&&src==="gtr")continue;V[p]=E.renderEnhancement(rec,E.planTreatment(rep,p).settings,rep.noiseProfile??null).channels}
  for(const v in V){if(src==="mix")put(`chords(mix) ${d} ${v}`,chord(eng.analyzeAudioChords(m16(V[v]),16000,{vocabulary:"chart"}).events,t));else put(`tab notes F1(guitar) ${d} ${v}`,await f1(V[v],t.notes))}
  if(src==="mix"&&id===ids[0])console.error(d,rep.findings.map(f=>f.id).join(","))}}}
fs.writeFileSync(`${S}/log/clean-${process.argv[2]||"all"}.json`,JSON.stringify(R));
for(const k of Object.keys(R))console.log(k.padEnd(46),(R[k].reduce((a,b)=>a+b)/R[k].length).toFixed(1).padStart(6),"|",R[k].map(x=>x.toFixed(0)).join(" "));
