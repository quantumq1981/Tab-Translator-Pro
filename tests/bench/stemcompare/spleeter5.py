# Deezer Spleeter 5stems (original checkpoint), architecture per the JOSS release; writes <id>.spl.<stem>.f32
import os,sys,json,time,numpy as np; os.environ["TF_CPP_MIN_LOG_LEVEL"]="3"
import tensorflow as tf
tf.config.threading.set_intra_op_parallelism_threads(1); tf.config.threading.set_inter_op_parallelism_threads(1)
S=os.environ["STEMCMP"]; r=tf.train.load_checkpoint(S+"/spl/model"); src=sys.argv[2] if len(sys.argv)>2 else "mix"; tag=sys.argv[3] if len(sys.argv)>3 else "spl"
INS=["vocals","piano","drums","bass","other"]; sfx=lambda b,i:b if i==0 else f"{b}_{i}"; g=lambda n:tf.constant(r.get_tensor(n))
def unet(x,k):
    c=lambda i:(g(sfx("conv2d",7*k+i)+"/kernel"),g(sfx("conv2d",7*k+i)+"/bias"))
    d=lambda i:(g(sfx("conv2d_transpose",6*k+i)+"/kernel"),g(sfx("conv2d_transpose",6*k+i)+"/bias"))
    def bn(y,i):
        p=sfx("batch_normalization",12*k+i)+"/"; return tf.nn.batch_normalization(y,g(p+"moving_mean"),g(p+"moving_variance"),g(p+"beta"),g(p+"gamma"),1e-3)
    cs=[];h=x
    for i in range(6):
        w,b=c(i); y=tf.nn.conv2d(h,w,2,"SAME")+b; cs.append(y); h=tf.nn.elu(bn(y,i))
    h=cs[5]
    for i in range(6):
        w,b=d(i); s=tf.shape(h); y=tf.nn.conv2d_transpose(h,w,[s[0],s[1]*2,s[2]*2,w.shape[2]],2,"SAME")+b; h=bn(tf.nn.elu(y),6+i)
        if i<5: h=tf.concat([cs[4-i],h],-1)
    w,b=c(6); return tf.nn.conv2d(h,w,1,"SAME",dilations=2)+b
@tf.function(input_signature=[tf.TensorSpec([None,512,1024,2],tf.float32)])
def masks(x):
    m=tf.nn.softmax(tf.stack([unet(x,k) for k in range(5)],0),axis=0)*x; p=m**2; return (p+1e-10/5)/(tf.reduce_sum(p,0,keepdims=True)+1e-10)
N,H=4096,1024; win=np.hanning(N+1)[:-1].astype("float32")
def sep(y):
    n=len(y); P=np.pad(y,((N,N+H*4),(0,0))); T=1+(len(P)-N)//H; X=np.stack([np.fft.rfft(P[t*H:t*H+N]*win[:,None],axis=0) for t in range(T)]).astype("complex64")
    TT=-(-T//512)*512; A=np.zeros((TT,1024,2),"float32"); A[:T]=np.abs(X[:,:1024]); M=np.concatenate([masks(A[i:i+512][None]).numpy() for i in range(0,TT,512)],1).reshape(5,TT,1024,2)[:,:T]
    out={}
    for k,s in enumerate(INS):
        o=np.zeros(P.shape,"float32"); Z=np.zeros_like(X); Z[:,:1024]=X[:,:1024]*M[k]
        fr=np.fft.irfft(Z,axis=1)
        for t in range(T): o[t*H:t*H+N]+=fr[t]*win[:,None]
        out[s]=o[N:N+n]/1.5
    return out
d=sys.argv[1]; T0=A0=0
for i in json.load(open(d+"/ids.json")):
    y=np.fromfile(f"{d}/{i}.{src}.f32","<f4").reshape(-1,2); t=time.time(); o=sep(y); T0+=time.time()-t; A0+=len(y)/44100
    for s,v in o.items(): v.astype("<f4").tofile(f"{d}/{i}.{tag}.{s}.f32")
    if i==json.load(open(d+"/ids.json"))[0]:
        ref={k:np.fromfile(f"{d}/{i}.{k}.f32","<f4").reshape(-1,2) for k in("piano","drums","bass","guitar")}; print({k:round(10*np.log10((ref[k]**2).sum()/((ref[k]-o["other" if k=="guitar" else k])**2).sum()),1) for k in ref},"mix",{k:round(10*np.log10((ref[k]**2).sum()/((ref[k]-y)**2).sum()),1) for k in ref},flush=True)
print("RTF",round(T0/A0,3))
