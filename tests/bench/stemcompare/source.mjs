// node source.mjs <mix dir> [threads] : Guitar → Tab's track choice (engine.guitarTabSource) on real six-stem splits.
// For every clip: note F1 of the shipped guitar model on the guitar track, on the whole guitar/keys group, on TTP's own
// "other" track — and what the rule picks. Needs split.mjs <ext|ttp> run on the folder first.
import fs from "node:fs"; import {fileURLToPath} from "node:url"; import {createRequire} from "node:module"; import * as L from "../lib.mjs";
const REPO=fileURLToPath(new URL("../../..",import.meta.url)).replace(/\/$/,""),S=process.env.STEMCMP,SR=44100;
const eng=await L.loadEngine(),ort=createRequire(S+"/ort/x.js")("onnxruntime-node"),dir=process.argv[2];
const ids=JSON.parse(fs.readFileSync(dir+"/ids.json")).filter(id=>fs.existsSync(`${dir}/${id}.ext.guitar.f32`)&&fs.existsSync(`${dir}/${id}.ttp.other.f32`));
const cr=await ort.InferenceSession.create(REPO+"/models/guitar-crnn/guitar-gaps.w8.onnx",{intraOpNumThreads:+(process.argv[3]||2)});
const H={onset:"reg_onset_output",offset:"reg_offset_output",frame:"frame_output",velocity:"velocity_output"};
const model=async seg=>{const r=await cr.run({[cr.inputNames[0]]:new ort.Tensor("float32",seg,[1,seg.length])});return Object.fromEntries(Object.entries(H).map(([k,n])=>[k,Float32Array.from(r[n].data)]))};
const rd=p=>{const b=fs.readFileSync(p),a=new Float32Array(b.buffer.slice(b.byteOffset,b.byteOffset+b.length)),n=a.length/2,l=new Float32Array(n),r=new Float32Array(n);for(let i=0;i<n;i++){l[i]=a[2*i];r[i]=a[2*i+1]}return{L:l,R:r}};
const mono=ts=>{const o=new Float32Array(ts[0].L.length);for(const t of ts)for(let i=0;i<o.length;i++)o[i]+=(t.L[i]+t.R[i])/2;return eng.resampleTo(o,SR,16000)};
const f1=async(ts,ref)=>{const{notes}=await eng.transcribeGuitar(mono(ts),model),P=[];ref.forEach((r,i)=>notes.forEach((n,j)=>{const d=Math.abs(r.onset-n.startSec);if(d<=.05&&r.midi===n.midi)P.push([d,i,j])}));P.sort((a,b)=>a[0]-b[0]);const A=new Set,B=new Set;for(const[,i,j]of P)if(!A.has(i)&&!B.has(j)){A.add(i);B.add(j)}return 200*A.size/((ref.length+notes.length)||1)};
const rows=[];
for(const id of ids){
  const ref=JSON.parse(fs.readFileSync(`${dir}/${id}.json`)).notes,g=k=>rd(`${dir}/${id}.${k}.f32`);
  const st=["guitar","piano","other"].map(role=>({role,...g("ext."+role)})),pick=eng.guitarTabSource(st);
  const r={id,share:pick&&pick.share,guitar:await f1([st[0]],ref),group:await f1(st,ref),ttp:await f1([g("ttp.other")],ref),perfect:await f1([g("guitar")],ref)};
  r.rule=pick&&pick.reason==="guitar"?r.guitar:r.group; rows.push(r);
  console.log(id.padEnd(24),"share",(100*r.share).toFixed(0).padStart(3)+"%","guitar",r.guitar.toFixed(1),"group",r.group.toFixed(1),"rule",r.rule.toFixed(1),"| TTP other",r.ttp.toFixed(1),"perfect",r.perfect.toFixed(1));
}
fs.writeFileSync(`${S}/log/source-${dir.split("/").pop()}.json`,JSON.stringify(rows));
const m=k=>(rows.reduce((a,r)=>a+r[k],0)/rows.length).toFixed(1);
console.log(`mean of ${rows.length}: guitar ${m("guitar")} · group ${m("group")} · RULE ${m("rule")} · TTP other ${m("ttp")} · perfect ${m("perfect")}`);
