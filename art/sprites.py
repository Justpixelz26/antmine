exec(open("scene.py").read())
from mathutils import Matrix,Euler
def base():
    reset(); _m.clear(); _mesh.clear(); sc=bpy.context.scene; world(1.25,1.6)
    bpy.ops.mesh.primitive_plane_add(size=40,location=(0,0,0)); bpy.context.object.is_shadow_catcher=True
ZC=.35
def cam(cell,scale):
    sc=bpy.context.scene; c=sc.camera; c.data.ortho_scale=cell/(S*scale); d=60; c.location=(0,-d*CE,d*SE+ZC); r=sc.render
    r.engine='CYCLES'; r.resolution_x=r.resolution_y=cell; r.resolution_percentage=100; r.film_transparent=True; r.use_persistent_data=True; q=sc.cycles; q.samples=24; q.use_denoising=True; q.denoiser='OPENIMAGEDENOISE'; q.max_bounces=3; q.device='CPU'
    sc.view_settings.view_transform='AgX'; sc.view_settings.look='AgX - Medium High Contrast'; sc.view_settings.exposure=.75; r.image_settings.file_format='PNG'; r.image_settings.color_mode='RGBA'
def shot(f): bpy.context.scene.render.filepath=f; bpy.ops.render.render(write_still=True)
import os; os.makedirs("sp",exist_ok=True)
def ant(phase,mode):
    """facing +x; bone body, yellow hard hat, as in the logo"""
    p=P(); g=G(0,0,0,0); b=p["bone"]; o=[]; bob=.03*math.sin(phase*4*math.pi); n=0
    if mode=="dig": n=.22*math.sin(phase*2*math.pi)
    A=lambda q:o.append(q)
    A(g.ball(b,(-.62,0,.44+bob),.36,(1.32,.95,.88))); A(g.ball(b,(-.12,0,.42+bob),.13)); A(g.ball(b,(.16,0,.44+bob),.22,(1.2,.9,.9)))
    h=(.62,0,.48+bob-n*.5); A(g.ball(b,h,.25,(1.25,1,.9)))
    A(g.put(prim("ball",r=.27),p["yellow"],(h[0]-.03,0,h[2]+.09),(0,.12-n,0),(1.05,1.0,.86))); A(g.put(prim("cyl",r=.33,h=.045,r2=.33,b=.015,n=28),p["yellow"],(h[0]+.03,0,h[2]+.12),(0,.12-n,0),(1.12,.95,1)))
    A(g.ball(p["lamp"],(h[0]+.27,0,h[2]+.2),.06))
    j=.05+.07*(math.sin(phase*4*math.pi) if mode=="dig" else 0)
    for s in(-1,1):
        A(g.pipe(b,(h[0]+.22,s*.1,h[2]-.1),(h[0]+.47,s*(.12+j),h[2]-.14),.045)); A(g.pipe(b,(h[0]+.47,s*(.12+j),h[2]-.14),(h[0]+.55,s*(.02+j),h[2]-.15),.035))
        w=.05*math.sin(phase*2*math.pi+s); A(g.pipe(b,(h[0]+.12,s*.13,h[2]+.2),(h[0]+.34,s*.3,h[2]+.5+w),.03)); A(g.pipe(b,(h[0]+.34,s*.3,h[2]+.5+w),(h[0]+.68,s*.38,h[2]+.46+w),.028))
        for k,(x,fx) in enumerate(((.32,.42),(.14,.02),(-.02,-.46))):
            ph=phase+(0 if (k+(s>0))%2 else .5); sw=.17*math.sin(ph*2*math.pi) if mode=="walk" else .02*math.sin(ph*2*math.pi); up=max(0,math.cos(ph*2*math.pi))*.13 if mode=="walk" else 0
            kn=(x+fx*.55+sw*.5,s*.46,.56+up); ft=(x+fx+sw,s*.80,.03+up); A(g.pipe(b,(x,s*.14,.4+bob),kn,.045)); A(g.pipe(b,kn,ft,.036))
    return o
def clear(o):
    for q in list(bpy.data.objects):
        if q.name not in keep: bpy.data.objects.remove(q,do_unlink=True)
base(); keep={q.name for q in bpy.data.objects}; cam(96,2)
def turn(k,n=16):
    e=bpy.data.objects.new("e",None); bpy.context.scene.collection.objects.link(e); bpy.context.view_layer.update()
    for q in bpy.data.objects:
        if q.name not in keep and q!=e and not q.parent: q.parent=e
    e.rotation_euler=(0,0,-k*2*math.pi/n)
import sys
what=sys.argv[1]
def wallturn(k):
    turn(k); e=[q for q in bpy.data.objects if q.name.startswith("e") and q.type=='EMPTY'][0]; e2=bpy.data.objects.new("w2",None); bpy.context.scene.collection.objects.link(e2); e.parent=e2; e2.rotation_euler=(math.pi/2,0,0)
plane=[q for q in bpy.data.objects if q.type=='MESH'][0]
if what=="ant":
    for s_,sets in enumerate(("f","w")):
        if sets=="w": plane.rotation_euler=(math.pi/2,0,0); ZC=0
        cam(128,1.5)
        for m,N in(("walk",8),("dig",4)):
            for f in range(N):
                for k in range(16):
                    clear(0); ant(f/N,m); (turn if sets=="f" else wallturn)(k); shot(f"sp/{sets}_{m}_{f}_{k:02d}.png")
if what=="rest":
    names=["pebble","stone","copper","ironore","cobalt","crystal","steel","wood"]; ZC=.3; cam(48,1.5)
    for i,f in enumerate(names):
        clear(0); g=G(0,0,.1,45); p=P()
        if f in("wood","steel"): g.box(p[f],(0,0,.3),(1.1,.3,.2)); g.box(p[f],(0,.05,.5),(1.1,.3,.2))
        elif f=="crystal":
            for t in range(3): g.put(prim("cry"),p[f],((t-1)*.16,0,.05),((t-1)*.5,.1,t),.42)
        else: g.put(prim("rock",seed=i%6),p[f],(0,0,.3),(1,2,i),.42)
        shot(f"sp/load_{i}.png")
    ZC=1.0; cam(160,1.5)
    for i,f in enumerate([None]+names[1:7]+["pay"]):
        clear(0); random.seed(3); g=G(0,0,0,0); cart_(g,None if f in(None,"pay") else f)
        if f=="pay":
            for t in range(22): g.put(prim("rock",seed=t%6),P()["lamp"] if t%5==0 else P()["yellow"],(random.uniform(-.95,.95),random.uniform(-.6,.6),1.8+random.random()*.45),(t,t*2,t*3),.4)
        shot(f"sp/cart_{i}.png"); clear(0); random.seed(3); p=P(); plane.hide_render=True
        g.box(p["iron"],(0,0,1.0),(2.0,1.5,1.7),b=.12); g.box(p["yellow"],(0,.02,1.72),(2.2,1.7,.2),b=.04); g.beam(p["steel"],(-.95,0,1.7),(0,0,3.0),.1); g.beam(p["steel"],(.95,0,1.7),(0,0,3.0),.1); g.ball(p["steel"],(0,0,3.0),.16)
        if f:
            for t in range(18): g.put(prim("rock",seed=t%6),p["yellow" if t%5 else "lamp"] if f=="pay" else p[f],(random.uniform(-.75,.75),random.uniform(-.5,.5),1.85+random.random()*.3),(t,t*2,t*3),.36)
        shot(f"sp/skip_{i}.png"); plane.hide_render=False
