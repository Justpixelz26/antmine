import sys,os; exec(open("scene.py").read())
setup("C")
if 1:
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
