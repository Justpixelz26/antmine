"""Cuts the renders into web tiles and packs the sprite sheets. Usage: pack-art.py <art dir> <public/world>"""
import cv2,sys,json,os,glob,numpy as np
A,O=sys.argv[1:3]; os.makedirs(O,exist_ok=True); W,H=4096,5888
def webp(f,i,q): cv2.imwrite(f,i,[cv2.IMWRITE_WEBP_QUALITY,q])
GAIN={}
for L in "CBA":
    parts=[f"{A}/out/{L}_{k:02d}.png" for k in range(8)]
    if not all(os.path.exists(p) for p in parts): print("missing",L); continue
    full=np.zeros((H,W,4),np.uint8)
    for k,p in enumerate(parts):
        i=cv2.imread(p,-1); y0=max(0,k*736-24); t=k*736-y0; full[k*736:k*736+736]=i[t:t+736]
    # behind the mine mouth there is earth, not sky
    a=full[...,3:].astype(np.float32)/255; hole=np.zeros((H,W,1),np.float32); x=int(W/2+W/128*0); hole[int(20.2*32):24*32+8,int((64-6)*32):int((64+8)*32)]=1; full[...,:3]=(full[...,:3]*a+np.array([10,12,22])*(1-a)*hole+full[...,:3]*(1-a)*(1-hole)).astype(np.uint8); full[...,3:]=np.maximum(full[...,3:],(hole*255).astype(np.uint8))
    # premultiply edges and add a touch of clarity
    b=cv2.GaussianBlur(full[...,:3],(0,0),2.2); s=cv2.addWeighted(full[...,:3],1.28,b,-.28,0); full[...,:3]=s; full[...,:3][full[...,3]==0]=(20,16,34)
    # the three renders were lit a little differently: match the untouched soil so a dug room leaves no halo
    q=cv2.resize(full[900:],(512,624),interpolation=cv2.INTER_AREA)[...,:3].astype(np.float32)+1
    if L=="C": GAIN["ref"]=q
    else: g=np.median((GAIN["ref"]/q).reshape(-1,3),0); print(L,"gain",g.round(3)); full[...,:3]=np.clip(full[...,:3]*g,0,255).astype(np.uint8)
    half=cv2.resize(full,(W//2,H//2),interpolation=cv2.INTER_AREA)
    for k in range(4): t=half[k*736:k*736+736]; webp(f"{O}/{L}-lo-{k}.webp",t if k==0 else t[...,:3],76)
    for r in range(8):
        for c in range(4): t=full[r*736:r*736+736,c*1024:c*1024+1024]; webp(f"{O}/{L}-{r}-{c}.webp",t if r<2 else t[...,:3],80)
C=128; sheet=np.zeros((C*24,C*16,4),np.uint8); row=0
for s in "fw":
    for m,n in(("walk",8),("dig",4)):
        for f in range(n):
            for k in range(16): sheet[row*C:row*C+C,k*C:k*C+C]=cv2.imread(f"{A}/sp/{s}_{m}_{f}_{k:02d}.png",-1)
            row+=1
webp(f"{O}/ants.webp",sheet,88)
g=np.zeros((160*2+48,160*8,4),np.uint8)
for k in range(8):
    g[0:160,k*160:k*160+160]=cv2.imread(f"{A}/sp/cart_{k}.png",-1); g[160:320,k*160:k*160+160]=cv2.imread(f"{A}/sp/skip_{k}.png",-1); g[320:368,k*48:k*48+48]=cv2.imread(f"{A}/sp/load_{k}.png",-1)
webp(f"{O}/things.webp",g,88)
if os.path.exists(f"{A}/anim.json") and glob.glob(f"{A}/out/an_*_7.png"):
    B=json.load(open(f"{A}/anim.json")); out=[]
    for i,b in enumerate(B):
        fs=[cv2.imread(f"{A}/out/an_{i:02d}_{f}.png",-1) for f in range(8)]; h,w=fs[0].shape[:2]; fs=[cv2.addWeighted(q,1,q,0,0) for q in fs]
        # soft edge so the moving patch melts into the still artwork
        m=np.zeros((h,w),np.float32); cv2.rectangle(m,(9,9),(w-10,h-10),1,-1); m=cv2.GaussianBlur(m,(0,0),4)
        for q in fs: bl=cv2.GaussianBlur(q[...,:3],(0,0),2.2); q[...,:3]=cv2.addWeighted(q[...,:3],1.28,bl,-.28,0); q[...,3]=(q[...,3]*m).astype(np.uint8)
        webp(f"{O}/an-{i}.webp",np.vstack([np.hstack(fs[:4]),np.hstack(fs[4:])]),82); out.append([b[0],b[1],w,h])
    json.dump(out,open(f"{O}/anim.json","w"))
print({f:os.path.getsize(f)//1024 for f in sorted(glob.glob(O+"/*"))[-6:]}, sum(os.path.getsize(f) for f in glob.glob(O+"/*"))//1024,"KB")
