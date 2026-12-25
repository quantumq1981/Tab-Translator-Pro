// node split.mjs <ttp|ttpc|ext> <dir> <threads> : each app's OWN engine code, same weights it ships, ORT native CPU
import fs from "node:fs"; import {fileURLToPath} from "node:url"; const REPO=fileURLToPath(new URL("../../..",import.meta.url)).replace(/\/$/,""); import path from "node:path"; import {createRequire} from "node:module";
const [,,which,dir,th="2"]=process.argv; const S=process.env.STEMCMP; const SR=44100;
const ort=createRequire(S+"/ort/x.js")("onnxruntime-node"); const ids=JSON.parse(fs.readFileSync(dir+"/ids.json"));
const rd=p=>{const b=fs.readFileSync(p);const a=new Float32Array(b.buffer,b.byteOffset,b.length/4);const n=a.length/2,L=new Float32Array(n),R=new Float32Array(n);for(let i=0;i<n;i++){L[i]=a[2*i];R[i]=a[2*i+1]}return[L,R]};
const wr=(p,[L,R])=>{const o=new Float32Array(L.length*2);for(let i=0;i<L.length;i++){o[2*i]=L[i];o[2*i+1]=R[i]}fs.writeFileSync(p,Buffer.from(o.buffer))};
let run; let T=0,A=0;
if(which==="ext"){
  const G=process.env.STEMEXTRACT+"/packages/core/src/"; const {separate,memorySource}=await import(G+"separation/engine.ts"); const {PRIMARY_SEPARATION_MODEL:M}=await import(G+"models/registry.ts");
  const s=await ort.InferenceSession.create(S+"/models/candidate-memory.onnx",{intraOpNumThreads:+th,graphOptimizationLevel:"disabled",enableCpuMemArena:false,enableMemPattern:false}); const io=M.io;
  run=async(L,R)=>{const out=Object.fromEntries(io.stems.map(k=>[k,[new Float32Array(L.length),new Float32Array(L.length)]]));
    await separate(memorySource([L,R],SR),{io,async run(x){return new Float32Array((await s.run({[io.inputName]:new ort.Tensor("float32",x,[1,2,io.segmentFrames])}))[io.outputName].data)}},{write(b){io.stems.forEach((k,i)=>b.planes[i].forEach((ch,c)=>out[k][c].set(ch.subarray(0,Math.min(ch.length,L.length-b.start)),b.start)))}}); return out};
}else{
  const compact=which==="ttpc"; Object.defineProperty(process,"release",{value:{name:"browser-bench"},configurable:true});
  const core=await import("../../../stem-model-core.js");
  const s=await ort.InferenceSession.create(compact?REPO+"/models/scnet-compact/scnet-f120.int8.onnx":S+"/models/scnet.int8.onnx",{intraOpNumThreads:+th,graphOptimizationLevel:compact?"disabled":"all"}); const i=s.inputNames[0],o=s.outputNames[0],F=compact?120:476;
  const session=async()=>({inputs:[{name:i,dims:[1,4,2049,F]}],outputs:[{name:o,dims:[1,16,2049,F]}],async run(f){const r=(await s.run({[i]:new ort.Tensor("float32",f[i].data,f[i].dims)}))[o];return{[o]:{data:r.data,dims:r.dims,type:"float32"}}},free(){}});
  run=async(L,R)=>(await core.separateInBlocks(L,R,SR,{session,compact})).stems;
}
for(const id of ids){const[L,R]=rd(`${dir}/${id}.mix.f32`);const t=Date.now();const st=await run(L,R);T+=(Date.now()-t)/1000;A+=L.length/SR;for(const k in st)wr(`${dir}/${id}.${which}.${k}.f32`,st[k]);console.log(which,id,((Date.now()-t)/1000).toFixed(1))}
console.log(which,"RTF",(T/A).toFixed(3),"threads",th,"audio",A.toFixed(0));
