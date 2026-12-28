"""One source of truth for the mine, seen from the side: cavity depth for the artwork, walkable cells for the simulation.
Coordinates: X across, D down (0 = grass). Screen: u = X, v = D*cosE - back*sinE, in units; pixels = units*S."""
import numpy as np, json, cv2, math
from collections import deque
W,H=4096,5888; S=32.0; E=math.radians(20); CE,SE=math.cos(E),math.sin(E); XH=W/2/S; SKY=24.0; DEEP=7.5; RES=6
N=6; LVH=27.6
VT=H/S; DMAX=(VT-SKY)/CE+3
nx=int(2*XH*RES); D0=-1.0; ny=int((DMAX-D0)*RES)
def noise(scale,seed):
    r=np.random.default_rng(seed); g=r.standard_normal((int(ny/(scale*RES))+4,int(nx/(scale*RES))+4)).astype(np.float32); n=cv2.resize(g,(nx,ny),interpolation=cv2.INTER_CUBIC); return n/n.std()
XX,DD=np.meshgrid(((np.arange(nx)+.5)/RES-XH).astype(np.float32),((np.arange(ny)+.5)/RES+D0).astype(np.float32))
def snap(d): # floors land so that three rows of cells fit on them
    v=SKY+d*CE; return (round(v-.35)+.35-SKY)/CE
def y0(l): return 1.5+(l-1)*LVH
def shaft(d): return 1.7*math.sin(d/17)+.9*math.sin(d/7+1)
shv=np.vectorize(shaft)
# id, level, cx, row, width, height, kind, title, parent
C=[("queen",1,-29,"A",27,9.5,"queen","Queen's chamber","spine1"),("depot",1,30,"A",31,9.5,"depot","Storehouse","spine1"),("stone1",1,-34,"B",19,7.5,"vein","West stone seam","spine1"),("stone2",1,35,"B",19,7.5,"vein","East stone seam","spine1"),
("copper1",2,-24,"A",18,8,"vein","West copper vein","spine2"),("copper3",2,-50,"A",16,7.5,"vein","Far west copper","copper1"),("copper2",2,24,"A",18,8,"vein","East copper vein","spine2"),("copper4",2,50,"A",16,7.5,"vein","Far east copper","copper2"),("workshop",2,-33,"B",30,8.6,"room","Workshop","spine2"),("mess",2,33,"B",30,8.6,"room","Fungus garden","spine2"),
("iron1",3,-24,"A",18,8,"vein","West iron lode","spine3"),("iron3",3,-50,"A",16,7.5,"vein","Far west iron","iron1"),("iron2",3,24,"A",18,8,"vein","East iron lode","spine3"),("iron4",3,50,"A",16,7.5,"vein","Far east iron","iron2"),("railyard",3,0,"B",74,8.8,"room","Rail yard","spine3"),
("refinery",4,-35,"A",44,12.2,"room","Refinery hall","spine4"),("silo",4,32,"A",34,11.8,"room","Silo hall","spine4"),("cobalt1",4,-32,"B",20,7.5,"vein","West cobalt","spine4"),("cobalt2",4,24,"B",17,7.5,"vein","East cobalt","spine4"),("cobalt3",4,50,"B",16,7.5,"vein","Hidden cobalt","cobalt2"),
("drill1",5,-35,"A",36,12.6,"drill","West drill hall","spine5"),("drill2",5,35,"A",36,12.6,"drill","East drill hall","spine5"),("crystal3",5,-30,"B",20,7.5,"vein","Crystal pocket","spine5"),("pump",5,32,"B",28,8,"room","Pump room","spine5"),
("mega",6,0,"M",82,19.5,"mega","The great pit","spine6"),("power",6,-53,"A",18,10,"room","Power house","mega"),("crystal1",6,53,"A",18,10,"vein","Crystal cathedral","mega"),("crystal2",6,-53,"B",18,8,"vein","West geode","mega"),("crystal4",6,53,"B",18,8,"vein","East geode","mega")]
warp=noise(5,2)*.38+noise(2,3)*.16
def room(cx,floor,w,h,r=3.2):
    cy=floor-h/2; qx=np.abs(XX-cx)-w/2+r; qy=np.abs(DD-cy)-h/2+r
    d=np.hypot(np.maximum(qx,0),np.maximum(qy,0))+np.minimum(np.maximum(qx,qy),0)-r
    k=np.clip((floor-.8-DD)/2.2,0,1)   # organic roof and sides, flat floor
    return np.maximum(d+warp*k,DD-floor)
def floorOf(l,row): return snap(y0(l)+dict(A=14.0,B=25.2,M=23.6)[row])
regions=[];sd=[]
SHW=4.6
sh=np.abs(XX-shv(DD))-SHW+warp*.8
for l in range(1,N+1):
    a=-1.5 if l==1 else y0(l)-1.0; b=floorOf(l,"B") if l<N else floorOf(6,"M")-15
    d=np.maximum(np.maximum(sh,a-DD),DD-(b if l==N else y0(l+1)-1.0))
    regions.append(dict(id=f"spine{l}",level=l,kind="spine",title=f"Main shaft, level {l}",cx=shaft(y0(l)+14),cy=y0(l)+14,w=9,h=LVH,floor=b)); sd.append(d)
    for(i,lv,cx,row,w,h,k,t,p) in [c for c in C if c[1]==l]:
        f=floorOf(l,row); d=room(cx,f,w,h)
        if i not in("mega","railyard"):
            s=1 if cx>0 else -1; x1=cx-s*(w/2-2); x0=s*2 if p.startswith("spine") else s*(abs(next(c for c in C if c[0]==p)[2])+4)
            if p=="mega": x0=s*36
            d=np.minimum(d,room((x0+x1)/2,f,abs(x1-x0),5.6,2.4))
        regions.append(dict(id=i,level=l,kind=k,title=t,cx=cx,cy=f-h/2,w=w,h=h,floor=f,parent=p)); sd.append(d)
whole=np.maximum(np.maximum(sh,-1.5-DD),DD-(floorOf(6,'M')-15)); SD=np.stack(sd); al=np.minimum(SD.min(0),whole); own=np.full(XX.shape,-1,np.int16)
order=[k for k,r in enumerate(regions) if r["kind"]=="spine"]+[k for k,r in enumerate(regions) if r["id"] in("mega","railyard")]+[k for k,r in enumerate(regions) if r["kind"]!="spine" and r["id"] not in("mega","railyard")]
for k in order:
    m=(SD[k]<0)&(own<0); own[m]=k
for l in range(N): own[(own<0)&(whole<0)&(DD>=y0(l+1)-1.6)]=l*0+[k for k,r in enumerate(regions) if r['id']==f'spine{l+1}'][0]
def sm(a,b,v): t=np.clip((v-a)/(b-a),0,1); return t*t*(3-2*t)
# depth into the soil (positive = away from the viewer)
back=DEEP+noise(4,7)*.35+noise(1.3,8)*.12
cav=1-sm(-.22,.12,al); roundin=np.sqrt(np.clip(-al/2.6,0,1))
fl=np.zeros(XX.shape,np.float32)
dep=cav*back*(.62+.38*roundin)
nearfloor=np.zeros(XX.shape,bool)
for k,r in enumerate(regions):
    if r["kind"]!="spine": nearfloor|=(own==k)&(DD>r["floor"]-2.6)
dep=np.where(nearfloor,cav*back,dep)
face=noise(7,9)*.22+noise(2.2,10)*.10
np.savez_compressed("fields.npz",dug=dep.astype(np.float32),face=face.astype(np.float32),sd=al.astype(np.float32),own=own)
def at(a,x,d): return a[min(max(int((d-D0)*RES),0),ny-1),min(max(int((x+XH)*RES),0),nx-1)]
# walkable cells on a one-unit screen grid. kind 0 floor, 1 wall, 2 grass
nodes={}
for v in range(int(SKY)-1,int(VT)):
    for u in range(-int(XH)+1,int(XH)):
        # floor: the ray hits a floor strip; wall: it hits the back wall
        best=None
        for r_i,r in enumerate(regions):
            if r["kind"]=="spine": continue
            fv=SKY+r["floor"]*CE; b=(fv-v)/SE
            if .4<b<DEEP-.3 and at(own,u,r["floor"]-.5)==r_i and at(al,u,r["floor"]-1.2)<-.7: best=(r_i,0,b,r["floor"]); break
        if best is None:
            d=(v-SKY+DEEP*SE)/CE
            if d>0.5:
                o=int(at(own,u,d))
                if o>=0 and at(al,u,d)<-.9 and at(own,u,d+.2)>=0:
                    # not hidden by the soil below the opening
                    df=(v-SKY)/CE
                    if at(al,u,min(df,DMAX-1))<.2 or True: best=(o,1,DEEP,d)
        if best is None and v==int(SKY)-1+0 : 
            if abs(u)<XH-3: best=(-1,2,2.0,0)
        if best is None and v==int(SKY) and abs(u-shaft(0))<SHW-.8: best=(0,1,DEEP*.6,.5)
        if best: nodes[(u,v)]=best
        if v==int(SKY)-1 and (u,v) in nodes: nodes[(u,v-1)]=(-1,2,4.5,0)
    
for v in {k[1] for k in nodes}:   # bridge the small notches where a gallery meets its room
    xs=sorted(u for (u,w) in nodes if w==v and nodes[(u,w)][1]==0)
    for a,b in zip(xs,xs[1:]):
        if 1<b-a<=5:
            for u in range(a+1,b): nodes[(u,v)]=nodes[(a,v)]
for _ in range(3):
    add={}
    for (u,v),q in nodes.items():
        for du,dv in((1,0),(0,1)):
            m=(u+du,v+dv); f=(u+2*du,v+2*dv)
            if m not in nodes and f in nodes and v>=SKY: add[m]=q if dv==0 or q[1]==1 and nodes[f][1]==1 else nodes[f] if nodes[f][1]==0 else q
    for m,q in add.items():
        if q[1]==0: q=(q[0],0,min(DEEP-.4,(SKY+q[3]*CE-m[1])/SE),q[3])
        nodes[m]=q
out=dict(w=W,h=H,s=S,ce=CE,se=SE,xh=XH,sky=SKY,deep=DEEP,shw=SHW,regions=regions,mouth=[shaft(0),SKY],shaft=[[round(shaft(d),2),d] for d in range(0,int(DMAX))])
K=sorted(nodes,key=lambda p:(p[1],p[0])); out["x"]=[k[0] for k in K]; out["y"]=[k[1] for k in K]; out["r"]=[nodes[k][0] for k in K]; out["k"]=[nodes[k][1] for k in K]; out["b"]=[round(nodes[k][2],2) for k in K]; out["d"]=[round(float(nodes[k][3]),2) for k in K]
json.dump(out,open("map.json","w"),separators=(",",":"),default=lambda o:o.item())
cnt={}
for k in K: r=nodes[k]; n=("surface" if r[0]<0 else regions[r[0]]["id"]); cnt[n]=cnt.get(n,0)+1
print(len(K),cnt)
im=np.zeros((int(VT)*5,int(2*XH)*5,3),np.uint8)
for k in K:
    r=nodes[k]; c=(60,200,250) if r[1]==0 else (90,160,90) if r[1]==2 else (110+(r[0]*47)%90,70+(r[0]*31)%90,60+(r[0]*83)%120); x=int((k[0]+XH)*5); y=k[1]*5; im[y:y+4,x:x+4]=c
cv2.imwrite("map.png",im)
