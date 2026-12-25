import json,os,numpy as np,sys
S=os.environ["STEMCMP"]; rd=lambda p:np.fromfile(p,"<f4").reshape(-1,2)
def sdr(r,e): return 10*np.log10((r**2).sum()/(((r-e)**2).sum()+1e-12)+1e-12)
for d in("gsmix","slmix"):
    D=f"{S}/{d}"; R={}
    for i in json.load(open(D+"/ids.json")):
        g=lambda k:rd(f"{D}/{i}.{k}.f32"); h=lambda k:os.path.exists(f"{D}/{i}.{k}.f32"); ref={k:g(k) for k in("guitar","piano","bass","drums","other") if h(k)}; mix=g("mix")
        T={w:{k:g(f"{w}.{k}") for k in("vocals","drums","bass","other","guitar","piano") if h(f"{w}.{k}")} for w in("ttp","ttpc","ext","spl")}
        T["hyb"]={**{k:T["ttp"][k] for k in("drums","bass","vocals")},"piano":g("hyb.piano"),"other":T["ttp"]["other"]-g("hyb.piano")}; T["mix"]={}
        harm=sum(ref[k] for k in("guitar","piano","other") if k in ref)
        for w,s in T.items():
            P=lambda k,v:R.setdefault((k,w),[]).append(v); q=lambda k,alt:s.get(k,s.get(alt,mix) if w!="mix" else mix)
            P("drums",sdr(ref["drums"],q("drums","x"))); P("bass",sdr(ref["bass"],q("bass","x"))); P("guitar+keys+other",sdr(harm,sum(s[k] for k in("guitar","piano","other") if k in s) if s else mix))
            P("guitar",sdr(ref["guitar"],q("guitar","other"))); P("piano",sdr(ref["piano"],q("piano","other")))
            if s: P("vocal leak dB re mix",10*np.log10((s["vocals"]**2).sum()/(mix**2).sum()))
    print("\n",d,"n",len(json.load(open(D+"/ids.json")))); W=["mix","ttp","ttpc","ext","spl","hyb"]; print(" "*22+"".join(w.rjust(8) for w in W))
    for k in("drums","bass","guitar+keys+other","guitar","piano","vocal leak dB re mix"): print(k.ljust(22)+"".join((f"{np.mean(R[k,w]):8.1f}" if (k,w) in R else "       -") for w in W), "  ext-ttp wins",sum(a>b for a,b in zip(R[k,'ext'],R[k,'ttp'])))
    print("guitar each  ttp",np.round(R["guitar","ttp"],1),"\n             ext",np.round(R["guitar","ext"],1)); print("piano each   ttp",np.round(R["piano","ttp"],1),"\n             ext",np.round(R["piano","ext"],1),"\n             spl",np.round(R["piano","spl"],1),"\n             hyb",np.round(R["piano","hyb"],1))
