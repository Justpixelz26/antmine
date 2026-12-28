import sys,os; exec(open("scene.py").read())
layer=sys.argv[1]; setup(layer); os.makedirs("out",exist_ok=True)
if layer=="C":
    dg=bpy.context.evaluated_depsgraph_get(); d=Vector((0,-CE,SE)); hard=[]; sc=bpy.context.scene
    def h(o,dr,dist):
        for _ in range(12):
            r,l,n,i,ob,m=sc.ray_cast(dg,o,dr,distance=dist)
            if not r: return False
            if ob.name.startswith("terrain"): return False
            if ob.get("soft") or ob.data.name.startswith(("rock","cry")): o=l+dr*.02; continue
            return True
        return False
    for k,(x,b,D,kd) in enumerate(zip(M["x"],M["b"],M["d"],M["k"])):
        if kd==2: continue
        p=Vector((x,b,-D+.5)) if kd==0 else Vector((x,smp(dug,x,D)-.6,-D))
        if h(p,d,40) or (kd==0 and h(p+Vector((0,0,1.2)),Vector((0,0,-1)),1.5)): hard.append(k)
    json.dump(hard,open("blocked.json","w")); print("blocked",len(hard),flush=True)
for k in range(8):
    f=f"out/{layer}_{k:02d}.png"
    if os.path.exists(f): continue
    render(f,(0,max(0,k*736-24),4096,min(5888,k*736+760)),1.0,14 if layer=="C" else 8); print("strip",layer,k,flush=True)
if layer=="C":
    B=[]
    for i,(w,r,fn) in enumerate(ANIM):
        cx=2048+w[0]*S; cy=(SKY-w[2]*CE+w[1]*SE)*S; r=r*S+10; B.append([int(cx-r),int(max(0,cy-r)),int(cx+r),int(cy+r)])
    json.dump(B,open("anim.json","w"))
    for f in range(8):
        for w,r,fn in ANIM: fn(f/8)
        for i,b in enumerate(B): render(f"out/an_{i:02d}_{f}.png",tuple(b),1.0,16)
        print("anim",f,flush=True)
