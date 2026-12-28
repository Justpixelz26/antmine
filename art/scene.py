import bpy, numpy as np, json, math, random, sys
from mathutils import Vector
M=json.load(open("map.json")); F=np.load("fields.npz"); S=M["s"];CE=M["ce"];SE=M["se"];XH=M["xh"];SKY=M["sky"];DEEP=M["deep"];RES=6;D0=-1.0;FL=0.0
R={r["id"]:r for r in M["regions"]}
dug=F["dug"];face=F["face"];sd=F["sd"];own_=F["own"]
ny,nx=dug.shape
def smp(a,x,d): return float(a[min(max(int((d-D0)*RES),0),ny-1),min(max(int((x+XH)*RES),0),nx-1)])
def hz(x,y,a=None): return FL
for r in M["regions"]: r["cy"]=-3.4; r["rx"]=r["w"]/2; r["ry"]=3.1; r["top"]=r["floor"]-r["h"]
random.seed(4)
def lin(h):
    h=h.lstrip('#'); return tuple((lambda c:c/12.92 if c<=.04045 else((c+.055)/1.055)**2.4)(int(h[i:i+2],16)/255) for i in(0,2,4))+(1,)
def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
_m={}
def mat(name,col,rough=.6,metal=0,emit=0,noise=0,coat=0,bumpS=0):
    if name in _m and _m[name].name in bpy.data.materials: return _m[name]
    m=bpy.data.materials.new(name); m.use_nodes=True; n=m.node_tree.nodes; l=m.node_tree.links; b=n.get("Principled BSDF")
    c=lin(col); b.inputs["Base Color"].default_value=c; b.inputs["Roughness"].default_value=rough; b.inputs["Metallic"].default_value=metal
    if emit: b.inputs["Emission Color"].default_value=c; b.inputs["Emission Strength"].default_value=emit
    if coat: b.inputs["Coat Weight"].default_value=coat
    if noise:
        t=n.new("ShaderNodeTexNoise"); t.inputs["Scale"].default_value=2.2; t.inputs["Detail"].default_value=8; g=n.new("ShaderNodeNewGeometry"); l.new(g.outputs["Position"],t.inputs["Vector"])
        r=n.new("ShaderNodeValToRGB"); r.color_ramp.elements[0].position=.38; r.color_ramp.elements[1].position=.62
        r.color_ramp.elements[0].color=tuple(x*(1-noise) for x in c[:3])+(1,); r.color_ramp.elements[1].color=c
        l.new(t.outputs["Fac"],r.inputs["Fac"]); l.new(r.outputs["Color"],b.inputs["Base Color"])
        bu=n.new("ShaderNodeBump"); bu.inputs["Strength"].default_value=.25; bu.inputs["Distance"].default_value=.15; l.new(t.outputs["Fac"],bu.inputs["Height"]); l.new(bu.outputs["Normal"],b.inputs["Normal"])
    _m[name]=m; return m
def P():
    return dict(yellow=mat("yellow","#F2B32A",.38,.0,noise=.35,coat=.4),bone=mat("bone","#EFE0C6",.5,noise=.22),iron=mat("iron","#3A3134",.45,.85,noise=.4),
     steel=mat("steel","#8C8285",.32,.95,noise=.35),wood=mat("wood","#7A4A2B",.75,noise=.5),dwood=mat("dwood","#4A2B1C",.8,noise=.5),
     red=mat("red","#7C1F1B",.45,noise=.35,coat=.3),copper=mat("copper","#C56B3E",.35,.8,noise=.45),patina=mat("patina","#4E9C86",.55,.3,noise=.4),
     ironore=mat("ironore","#9A5A4C",.42,.7,noise=.5),cobalt=mat("cobalt","#2F5FD0",.3,.55,noise=.45),stone=mat("stone","#A39488",.8,noise=.4),
     crystal=mat("crystal","#1FBFA6",.12,0,emit=.55,coat=.6),lamp=mat("lamp","#FFC65A",.3,0,emit=26),glow=mat("glow","#FF7A2A",.5,0,emit=16),
     egg=mat("egg","#F6EBDA",.35,coat=.5),shroom=mat("shroom","#E2B8A0",.6,noise=.2),leaf=mat("leaf","#4F6B2E",.8,noise=.4),glass=mat("glass","#8FD8D0",.1,.1,emit=.35),dark=mat("dark","#1B1012",.9),belt=mat("belt","#241A1C",.7,noise=.3),
     pebble=mat("pebble","#6B4A40",.85,noise=.4),dpeb=mat("dpeb","#40323A",.8,noise=.4))
ANIM=[]; SOFT=[False]
_mesh={}
def add(me,mt,loc,rot=(0,0,0),sc=(1,1,1),parent=None):
    o=bpy.data.objects.new(me.name,me); bpy.context.scene.collection.objects.link(o)
    o.location=(loc[0],-loc[1],loc[2]) if parent is None else loc; o.rotation_euler=rot; o.scale=sc if hasattr(sc,'__len__') else (sc,)*3
    if mt:
        if not me.materials: me.materials.append(mt)
        if me.materials[0]!=mt: o.material_slots[0].link='OBJECT'; o.material_slots[0].material=mt
    if parent: o.parent=parent
    if SOFT[0]: o['soft']=1
    return o
def prim(kind,**k):
    key=kind+str(sorted(k.items()))
    if key in _mesh: return _mesh[key]
    import bmesh; bm=bmesh.new()
    if kind=="box":
        bmesh.ops.create_cube(bm,size=1); bmesh.ops.scale(bm,vec=k["s"],verts=bm.verts); bmesh.ops.bevel(bm,geom=bm.edges[:],offset=k.get("b",.05),segments=2,affect='EDGES',profile=.6)
    if kind=="cyl":
        bmesh.ops.create_cone(bm,cap_ends=True,segments=k.get("n",28),radius1=k["r"],radius2=k.get("r2",k["r"]),depth=k["h"])
        if k.get("b"): bmesh.ops.bevel(bm,geom=[e for e in bm.edges if len(e.link_faces)==2 and e.calc_face_angle(0)>.9],offset=k["b"],segments=2,affect='EDGES')
    if kind=="ball": bmesh.ops.create_uvsphere(bm,u_segments=24,v_segments=14,radius=k["r"])
    if kind=="rock":
        bmesh.ops.create_icosphere(bm,subdivisions=2,radius=1); rr=random.Random(k["seed"])
        off=[Vector((rr.gauss(0,1),rr.gauss(0,1),rr.gauss(0,1))).normalized() for _ in range(7)]; hh=[rr.uniform(.55,.85) for _ in range(7)]
        for v in bm.verts:
            for o,h in zip(off,hh):
                d=v.co.dot(o)
                if d>h: v.co-=o*(d-h)
    if kind=="cry":
        bmesh.ops.create_cone(bm,cap_ends=True,segments=6,radius1=.32,radius2=.36,depth=1.5); 
        t=[f for f in bm.faces if f.normal.z>.9][0]; r=bmesh.ops.extrude_face_region(bm,geom=[t]); vs=[g for g in r["geom"] if isinstance(g,bmesh.types.BMVert)]
        for v in vs: v.co.z+=.45; v.co.x*=.12; v.co.y*=.12
        bmesh.ops.translate(bm,verts=bm.verts,vec=(0,0,.6))
    if kind=="torus":
        a=k["R"];b=k["r"];n=36;m=10;vs=[[bm.verts.new(((a+b*math.cos(v))*math.cos(u),(a+b*math.cos(v))*math.sin(u),b*math.sin(v))) for v in [2*math.pi*j/m for j in range(m)]] for u in [2*math.pi*i/n for i in range(n)]]
        for i in range(n):
            for j in range(m): bm.faces.new((vs[i][j],vs[(i+1)%n][j],vs[(i+1)%n][(j+1)%m],vs[i][(j+1)%m]))
    me=bpy.data.meshes.new(kind); bm.normal_update(); bm.to_mesh(me); bm.free()
    if kind in("cyl","ball","torus"):
        me.shade_smooth() 
        try: me.set_sharp_from_angle(angle=.7)
        except Exception: pass
    _mesh[key]=me; return me
K=1.0
class G:
    """group with local coords: +x screen right, +y toward the viewer, z up; yaw in degrees"""
    def __init__(s,x,y,z=None,yaw=45,sc=1): s.x,s.y=x,y; s.z=hz(x,y) if z is None else z; s.a=math.radians(yaw); s.sc=sc*K
    def w(s,p): c,n=math.cos(s.a),math.sin(s.a); return (s.x+(p[0]*c-p[1]*n)*s.sc,s.y+(p[0]*n+p[1]*c)*s.sc,s.z+p[2]*s.sc)
    def put(s,me,mt,p,rot=(0,0,0),sc=1):
        sc=(sc,)*3 if not hasattr(sc,'__len__') else sc
        from mathutils import Euler,Matrix
        e=(Matrix.Rotation(-s.a,4,'Z')@Euler(rot).to_matrix().to_4x4()).to_euler()
        return add(me,mt,s.w(p),e,tuple(q*s.sc for q in sc))
    def box(s,mt,p,sz,rot=(0,0,0),b=.05): return s.put(prim("box",s=tuple(round(q,3) for q in sz),b=b),mt,p,rot)
    def cyl(s,mt,p,r,h,rot=(0,0,0),r2=None,b=.03,n=28): return s.put(prim("cyl",r=round(r,3),h=round(h,3),r2=round(r2 if r2 is not None else r,3),b=b,n=n),mt,p,rot)
    def ball(s,mt,p,r,sc=1): return s.put(prim("ball",r=round(r,3)),mt,p,sc=sc)
    def tor(s,mt,p,Rr,r,rot=(0,0,0)): return s.put(prim("torus",R=round(Rr,3),r=round(r,3)),mt,p,rot)
    def beam(s,mt,a,b,t=.14):
        a,b=Vector(a),Vector(b); d=b-a; q=Vector((d.x,-d.y,d.z)).to_track_quat('Z','Y').to_euler(); c=(a+b)/2
        return s.put(prim("box",s=(t,t,round(d.length,3)),b=.02),mt,c,q)
    def pipe(s,mt,a,b,r=.12):
        a,b=Vector(a),Vector(b); d=b-a; q=Vector((d.x,-d.y,d.z)).to_track_quat('Z','Y').to_euler(); c=(a+b)/2
        s.ball(mt,b,r*1.15); return s.put(prim("cyl",r=r,h=round(d.length,3),b=0,n=16,r2=r),mt,c,q)
def spin(g,p,objs,axis,turns=1.0,rad=2.0):
    from mathutils import Matrix
    bpy.context.view_layer.update(); e=bpy.data.objects.new("pivot",None); bpy.context.scene.collection.objects.link(e); w=g.w(p); e.location=(w[0],-w[1],w[2]); bpy.context.view_layer.update()
    for o in objs: o.parent=e; o.matrix_parent_inverse=e.matrix_world.inverted()
    c,n=math.cos(g.a),math.sin(g.a); ax=(axis[0]*c-axis[1]*n,-(axis[0]*n+axis[1]*c),axis[2]); ANIM.append((w,rad,lambda t:(setattr(e,'rotation_mode','AXIS_ANGLE'),setattr(e,'rotation_axis_angle',(t*2*math.pi*turns,)+ax))))
def wheel(g,p,r,mt,axis='y',spokes=5,t=.2,turns=None):
    pp=P(); rot=(math.pi/2,0,0) if axis=='y' else (0,math.pi/2,0); o=[g.tor(pp[mt],p,r,t,rot),g.cyl(pp["iron"],p,r*.2,t*2.4,rot)]
    for k in range(spokes):
        a=k*2*math.pi/spokes; d=(r*.95*math.cos(a),0,r*.95*math.sin(a)) if axis=='y' else (0,r*.95*math.cos(a),r*.95*math.sin(a)); o.append(g.beam(pp["iron"],p,tuple(p[q]+d[q] for q in range(3)),t*.75))
    spin(g,p,o,(0,1,0) if axis=='y' else (1,0,0),1/spokes if turns is None else turns,(r+t*2)*g.sc); return o
def slide(g,objs,amp):
    z=[o.location.z for o in objs]; w=objs[1].location; ANIM.append(((w.x,-w.y,w.z-2.2*g.sc),4.6*g.sc,lambda t:[setattr(o.location,'z',q-amp*(.5-.5*math.cos(2*math.pi*t))) for o,q in zip(objs,z)]))
LG=2.7
def light(x,y,z,e,col=(1,.66,.3),r=.25):
    l=bpy.data.lights.new("p","POINT"); l.energy=e*LG; l.color=col; l.shadow_soft_size=r; o=bpy.data.objects.new("p",l); o.location=(x,-y,z); bpy.context.scene.collection.objects.link(o)

def terrain(isdug):
    x=(np.arange(nx)+.5)/RES-XH; d=(np.arange(ny)+.5)/RES+D0; keep=d>=0; XX,DD=np.meshgrid(x,d[keep]); dp=((dug if isdug else dug*0)-face)[keep]; n2=dp.shape[0]
    dp[0]=0; co=np.stack([XX,dp,-DD],-1).reshape(-1,3).astype(np.float32); r=np.arange(n2-1)[:,None]; c=np.arange(nx-1)[None]; a=r*nx+c
    f=np.stack([a,a+nx,a+nx+1,a+1],-1).reshape(-1,4).astype(np.int32)
    me=bpy.data.meshes.new("t"); me.vertices.add(len(co)); me.vertices.foreach_set("co",co.ravel()); me.loops.add(f.size); me.loops.foreach_set("vertex_index",f.ravel()); me.polygons.add(len(f)); me.polygons.foreach_set("loop_start",np.arange(0,f.size,4,dtype=np.int32)); me.update(calc_edges=True); me.shade_smooth()
    cols=["#3F2A1B","#5C3527","#663625","#552C2E","#3A3448","#283C45","#33202F"]; pos=[0,3,29,56.7,84.3,112,139.5]
    wob=(np.sin(XX*.11+1)*1.3+np.sin(XX*.31)*.7+face[keep]*3)
    C_=np.stack([np.interp(DD+wob,[0,2.6,4.2,28.0,30.5,55.6,58.2,83.2,85.8,110.8,113.4,138.4,141,400],[lin(cols[k])[ch] for k in(0,0,1,1,2,2,3,3,4,4,5,5,6,6)]) for ch in range(3)],-1)
    if isdug:
        q=np.clip(-sd[keep]*1.2,0,1)[...,None]
        tint={"queen":"#A8763C","depot":"#96643A","workshop":"#8C5638","mess":"#4F7A62","railyard":"#8A5148","refinery":"#7A5C78","silo":"#77708E","pump":"#4F7884","power":"#7A4E68","drill1":"#5B8088","drill2":"#5B8088","mega":"#6E4660"}
        oo=own_[keep]; T=C_*1.7
        for k,r in enumerate(M["regions"]):
            if r["id"] in tint: T[oo==k]=np.array(lin(tint[r["id"]])[:3])*.95
        C_=C_*(1-q)+T*q
    at=me.color_attributes.new("c","FLOAT_COLOR","POINT"); at.data.foreach_set("color",np.concatenate([C_,np.ones(C_.shape[:2]+(1,))],-1).astype(np.float32).ravel())
    m=soil("soil"); me.materials.append(m); o=bpy.data.objects.new("terrain",me); bpy.context.scene.collection.objects.link(o)
def soil(name,flat=None):
    m=bpy.data.materials.new(name); m.use_nodes=True; n=m.node_tree.nodes; l=m.node_tree.links; b=n["Principled BSDF"]; b.inputs["Roughness"].default_value=.92; b.inputs["Specular IOR Level"].default_value=.25
    g=n.new("ShaderNodeNewGeometry")
    if flat: A=n.new("ShaderNodeRGB"); A.outputs[0].default_value=lin(flat)
    else: A=n.new("ShaderNodeAttribute"); A.attribute_name="c"
    mp=n.new("ShaderNodeMapping"); mp.inputs["Scale"].default_value=(.32,.32,1.0); l.new(g.outputs["Position"],mp.inputs["Vector"])
    def nz(sc,de,ty="ShaderNodeTexNoise",vec=None):
        t=n.new(ty); t.inputs["Scale"].default_value=sc
        if "Detail" in t.inputs: t.inputs["Detail"].default_value=de
        l.new(vec or g.outputs["Position"],t.inputs["Vector"]); return t
    band=nz(.75,7,vec=mp.outputs[0]); n1=nz(.5,9); n2=nz(3.4,6); v=nz(1.2,1,"ShaderNodeTexVoronoi"); v2=nz(3.6,1,"ShaderNodeTexVoronoi")
    def mth(op,a,bv):
        q=n.new("ShaderNodeMath"); q.operation=op
        for k,z in enumerate((a,bv)):
            if isinstance(z,(int,float)): q.inputs[k].default_value=z
            else: l.new(z,q.inputs[k])
        return q.outputs[0]
    val=mth('ADD',mth('ADD',mth('MULTIPLY',band.outputs["Fac"],1.5),mth('MULTIPLY',n1.outputs["Fac"],.55)),mth('SUBTRACT',mth('MULTIPLY',n2.outputs["Fac"],.6),.42))
    mx=n.new("ShaderNodeVectorMath"); mx.operation='SCALE'; l.new(A.outputs["Color"],mx.inputs[0]); l.new(val,mx.inputs["Scale"]); l.new(mx.outputs[0],b.inputs["Base Color"])
    hh=mth('ADD',mth('ADD',mth('MULTIPLY',n1.outputs["Fac"],.7),mth('MULTIPLY',n2.outputs["Fac"],.4)),mth('ADD',mth('MULTIPLY',v.outputs["Distance"],-.3),mth('MULTIPLY',v2.outputs["Distance"],-.13)))
    bu=n.new("ShaderNodeBump"); bu.inputs["Strength"].default_value=.7; bu.inputs["Distance"].default_value=.5; l.new(hh,bu.inputs["Height"]); l.new(bu.outputs["Normal"],b.inputs["Normal"]); return m
def gh(x,b):
    mx=M["mouth"][0]; r=math.hypot(x-mx,(b-3.5)*1.3); m=2.3*math.exp(-((r-8.4)/2.7)**2) if b>1.5 else 0
    m*=min(1,max(0,(b-1.2)/2.5))
    return .5*math.sin(x*.13+b*.11)*min(1,b/5)+.35*math.sin(x*.31+1.3-b*.2)*min(1,b/6)+m-max(0,b-15)**2*.05
def ground(isdug):
    xs=np.arange(-XH-2,XH+2,.4); bs=np.concatenate([[0],np.arange(.4,26,.5)]); co=[(x,b,gh(x,b)-(0 if b>.1 else .0)) for b in bs for x in xs]; n=len(xs)
    mx=M["mouth"][0]; f=[]
    for r in range(len(bs)-1):
        for c in range(n-1):
            x=xs[c]
            if isdug and abs(x-mx)<M["shw"]-.1 and bs[r]<DEEP*.93: continue
            f.append((r*n+c,r*n+c+1,(r+1)*n+c+1,(r+1)*n+c))
    me=bpy.data.meshes.new("g"); me.from_pydata(co,[],f); me.shade_smooth(); me.materials.append(soil("gsoil","#5A4428")); o=bpy.data.objects.new("terrain_g",me); bpy.context.scene.collection.objects.link(o)
def world(key=1.0,amb=1.0):
    sc=bpy.context.scene; w=bpy.data.worlds.new("w"); sc.world=w; w.use_nodes=True; w.node_tree.nodes["Background"].inputs[0].default_value=(.36,.25,.24,1); w.node_tree.nodes["Background"].inputs[1].default_value=.42*amb
    l=bpy.data.lights.new("sun","SUN"); l.energy=2.2*key; l.angle=.3; l.color=(1,.84,.68); o=bpy.data.objects.new("sun",l); o.rotation_euler=Vector((.42,.78,-.62)).to_track_quat('-Z','Y').to_euler(); sc.collection.objects.link(o)
    c=bpy.data.cameras.new("c"); c.type='ORTHO'; c.ortho_scale=M["h"]/S; c.clip_end=2000; o=bpy.data.objects.new("c",c); sc.collection.objects.link(o); sc.camera=o
    vc=M["h"]/S/2; Dc=(vc-SKY)/CE; d=400; e=math.asin(SE); o.location=(0,-d*CE,-Dc+d*SE); o.rotation_euler=(math.radians(90)-e,0,0)
def scatter(isdug):
    p=P(); rocks=[prim("rock",seed=k) for k in range(6)]
    for k in range(7600):
        x=random.uniform(-XH,XH); D=random.uniform(.8,(M["h"]/S-SKY)/CE+1); s_=smp(sd,x,D); r=random.random()**3.2*.62+.09
        if isdug and s_<.3: continue
        add(rocks[k%6],p["pebble"] if D<84 else p["dpeb"],(x,-(-smp(face,x,D)+r*.05),-D),(random.random()*6,random.random()*6,random.random()*6),(r,r*.7,r*random.uniform(.6,1)))
    blade=prim("cyl",r=.06,r2=.004,h=1.0,b=0,n=5); g2=mat("leaf2","#7A8F3A",.8,noise=.4)
    for k in range(15000):
        x=random.uniform(-XH,XH); b=random.random()**1.7*16+.02; mx=M["mouth"][0]
        if abs(x-mx)<6.0 and b<12: continue
        if math.hypot(x-mx,(b-3.5)*1.3)<12.5 and random.random()<.86: continue
        if b>.6 and math.sin(x*.4+b*.5)+math.sin(x*.17-b*.33)>.9: continue
        h=random.uniform(.5,1.5)*(1.25 if b<.7 else 1); add(blade,p["leaf"] if k%3 else g2,(x,-b,gh(x,b)+h*.38),(random.gauss(0,.3),random.gauss(0,.35),0),(1.2,1.2,h))
def relics():
    p=P(); rr=random.Random(33); n=0; tries=0
    while n<20 and tries<4000:
        tries+=1; x=rr.uniform(-58,58); D=rr.uniform(6,(M["h"]/S-SKY)/CE-3)
        if min(smp(sd,x+a,D+b) for a in(-3.6,0,3.6) for b in(-1.6,0,1.6))<.5: continue
        n+=1; g=G(x,.0,-D,0,rr.uniform(.55,.85)); t=rr.uniform(0,6.28); c,s_=math.cos(t),math.sin(t); W_=lambda a,b,h:(a*c-b*s_,h,a*s_+b*c)
        if n%2:
            for k in range(46): a=k*.36; q=.22*math.exp(.155*a*.75); g.ball(p["bone"],W_(q*2.4*math.cos(a),q*2.4*math.sin(a),.05),min(q*.95,1.1),(1,.6,1))
        else:
            for k in range(9): g.ball(p["bone"],W_(k*.6-2.4,0,.1),.28)
            for k in range(6):
                for q in(-1,1): h=1.5-abs(k-2.5)*.28; g.pipe(p["bone"],W_(k*.6-1.8,q*.2,.15),W_(k*.6-1.5,q*h*.8,.3),.09); g.pipe(p["bone"],W_(k*.6-1.5,q*h*.8,.3),W_(k*.6-1.0,q*h*1.25,.05),.06)
            g.ball(p["bone"],W_(3.6,0,.2),.7,(1.2,.8,.9))
    for k in range(60):
        x=rr.uniform(-62,62); 
        if abs(x-M["mouth"][0])<7: continue
        a=(x,.05,-.2); r=rr.uniform(.12,.34); g=G(0,0,0,0)
        for q in range(rr.randint(3,8)):
            b=(a[0]+rr.gauss(0,.7),.12,a[2]-rr.uniform(.5,1.3))
            if smp(sd,b[0],-b[2])<.4: break
            g.pipe(p["dwood"],a,b,round(r,2)); a=b; r*=.8
def onwall(x,D,lift=0): return (x,-(smp(dug,x,D)-smp(face,x,D)*0-lift),-D)
def veins():
    p=P(); mt=dict(stone="stone",copper="copper",iron="ironore",cobalt="cobalt",crystal="crystal"); rocks=[prim("rock",seed=k) for k in range(6)]; cry=prim("cry")
    for r in M["regions"]:
        if r["kind"] not in("vein","drill") and r["id"]!="mega": continue
        k="crystal" if r["kind"]!="vein" else next(q for q in mt if r["id"].startswith(q)); n=46 if r["kind"]=="vein" else 40
        out=1 if r["cx"]>0 else -1
        for q in range(n):
            u=random.random()**1.5; x=r["cx"]+out*r["rx"]*(.93-1.5*u) if r["id"]!="mega" else r["cx"]+random.choice((-1,1))*r["rx"]*(.95-.5*u); D=r["floor"]-.2-random.random()**1.4*r["h"]*.78
            if smp(sd,x,D)>-.35: continue
            s=random.random()**1.5*.8+.28; P0=onwall(x,D,.1)
            if k=="crystal":
                for t in range(3): add(cry,p["crystal"],(P0[0]+random.gauss(0,.35),P0[1],P0[2]+random.gauss(0,.3)),(1.15+random.gauss(0,.4),random.gauss(0,.6),random.random()*3),(s*.8,s*.8,s*random.uniform(.8,1.6)))
            else:
                add(rocks[q%6],p[mt[k]],P0,(random.random()*6,random.random()*6,random.random()*6),(s,s*.9,s*.8))
                if k=="copper" and q%3==0: add(rocks[(q+2)%6],p["patina"],(P0[0]+.5,P0[1],P0[2]-.3),(1,2,q),s*.55)
                if q%2==0: add(rocks[(q+1)%6],p["pebble"],(P0[0]-.6,P0[1],P0[2]+.2),(q,1,2),s*.8)
        if k=="crystal": light(r["cx"]+out*r["rx"]*.4,-3.4,-r["floor"]+3,190,(.2,1,.8),1.2)
def lamp(x,y,h=2.6,e=240): pass
def strings(r,x0,x1,n=None,e=150,col=(1,.62,.28),b=3.2):
    """bulbs on a sagging cable under the roof"""
    SOFT[0]=True; p=P(); g=G(0,0,0,0); L=x1-x0; n=n or max(3,int(L/2.1)); pts=[]
    for k in range(n+1):
        x=x0+L*k/n; D=r["top"]
        while smp(sd,x,D)>-.55 and D<r["floor"]-3: D+=.15
        pts.append((x,-b,-(D+.25)))
    for k,(a,c) in enumerate(zip(pts,pts[1:])):
        m=((a[0]+c[0])/2,a[1],(a[2]+c[2])/2-.42); g.pipe(p["dark"],a,m,.035); g.pipe(p["dark"],m,c,.035); g.cyl(p["iron"],(m[0],m[1],m[2]-.1),.08,.16,b=0); g.ball(p["lamp"],(m[0],m[1],m[2]-.26),.15)
        if k%3==1: light(m[0],m[1]+.3,m[2]-.6,e,col,.3)
    SOFT[0]=False
def prop(x,D,h,w=.42):
    p=P(); g=G(x,-5.8,-D,0); g.box(p["dwood"],(0,0,h/2),(w,w,h)); g.box(p["wood"],(0,0,h-.15),(w*3.2,w*1.2,.3))
def arc(r,a,k=.9): a=math.radians(a); return r["cx"]+r["rx"]*k*math.cos(a),r["cy"]+r["ry"]*k*math.sin(a)
def shx(D): s=M["shaft"]; return s[min(max(int(round(D)),0),len(s)-1)][0]
def rail(pts,step=.55,gauge=1.5):
    global K; k0=K; K=1.0; SOFT[0]=True; p=P(); d=[]; 
    for a,b in zip(pts,pts[1:]):
        L=math.dist(a,b); n=max(1,int(L/step))
        for k in range(n): t=k/n; d.append((a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t))
    for k,(x,y) in enumerate(d[:-1]):
        nx_,ny_=d[k+1]; yaw=math.atan2(ny_-y,nx_-x); z=hz(x,y)+.12; z2=hz(nx_,ny_)+.12; g=G(x,y,z,math.degrees(yaw)); L=math.dist((x,y),(nx_,ny_))
        if k%2==0: g.box(p["dwood"],(0,0,-.02),(.3,gauge+.8,.14),b=.03)
        for s_ in(-1,1): g.beam(p["steel"],(0,s_*gauge/2,.12),(L*1.02,s_*gauge/2,.12+z2-z),.13)
    K=k0; SOFT[0]=False
exec(open("structures.py").read())
def setup(layer):
    reset(); _m.clear(); _mesh.clear(); ANIM.clear(); world(*dict(A=(1.05,.9),B=(1.0,.8),C=(.85,.75))[layer])
    terrain(layer!="A"); ground(layer!="A"); scatter(layer!="A"); relics()
    if layer!="A": veins()
    if layer=="C": structures()
def render(out,box,scale=1.0,spp=24):
    sc=bpy.context.scene; r=sc.render; r.engine='CYCLES'; c=sc.cycles; c.device='CPU'; c.samples=spp; c.use_adaptive_sampling=True; c.adaptive_threshold=.05; c.use_denoising=True; c.denoiser='OPENIMAGEDENOISE'; c.max_bounces=4; c.diffuse_bounces=2; c.glossy_bounces=2; c.use_light_tree=True; c.sample_clamp_indirect=4; c.caustics_reflective=c.caustics_refractive=False
    r.resolution_x=M["w"]; r.resolution_y=M["h"]; r.resolution_percentage=int(scale*100); r.use_border=True; r.use_crop_to_border=True; r.use_persistent_data=True; r.film_transparent=True
    x0,y0,x1,y1=box; r.border_min_x=x0/M["w"]; r.border_max_x=x1/M["w"]; r.border_min_y=1-y1/M["h"]; r.border_max_y=1-y0/M["h"]
    sc.view_settings.view_transform='AgX'; sc.view_settings.look='AgX - Medium High Contrast'; sc.view_settings.exposure=.7; r.image_settings.file_format='PNG'; r.filepath=out; bpy.ops.render.render(write_still=True)
