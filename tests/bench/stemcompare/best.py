import os,json,numpy as np
from scipy.signal import stft,istft
S=os.environ["STEMCMP"]; rd=lambda p:np.fromfile(p,"<f4").reshape(-1,2)
sdr=lambda r,e:10*np.log10((r**2).sum()/((r-e)**2).sum())
for d in("gsmix","slmix"):
    D=f"{S}/{d}"; R=[]
    for i in json.load(open(D+"/ids.json")):
        g=lambda k:rd(f"{D}/{i}.{k}.f32"); o=g("ttp.other"); X=stft(o.T,44100,nperseg=4096)[2]; E={k:np.abs(stft(g("ext."+k).T,44100,nperseg=4096)[2])**2 for k in("guitar","piano","other")}; t=sum(E.values())+1e-9
        y={k:istft(X*E[k]/t,44100,nperseg=4096)[1].T[:len(o)].astype("f4") for k in E}
        for k in y: np.ascontiguousarray(y[k]).astype("<f4").tofile(f"{D}/{i}.best.{k}.f32")
        for k in("vocals","drums","bass"): g("ttp."+k).tofile(f"{D}/{i}.best.{k}.f32")
        R.append([sdr(g("guitar"),y["guitar"]),sdr(g("guitar"),g("ext.guitar")),sdr(g("piano"),y["piano"]),sdr(g("piano"),g("ext.piano"))])
    print(d,"guitar best",*np.round(np.mean(R,0)[:2],1),"(ext alone) | piano best",*np.round(np.mean(R,0)[2:],1),"(ext alone)", "guitar wins",sum(r[0]>r[1] for r in R),"piano wins",sum(r[2]>r[3] for r in R))
