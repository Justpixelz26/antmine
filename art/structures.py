def crate(x,y,s=1.0,yaw=45,fill=None,z=0):
    p=P(); g=G(x,y,FL+z,yaw,s); g.box(p["wood"],(0,0,.55),(1.4,1.4,1.1)); 
    for q in(-1,1): g.box(p["dwood"],(q*.62,0,.55),(.18,1.5,1.2)); g.box(p["dwood"],(0,q*.62,.55),(1.5,.18,1.2))
    if fill: 
        for k in range(7): g.put(prim("rock",seed=k%6),p[fill],(random.uniform(-.45,.45),random.uniform(-.45,.45),1.15),(k,k*2,k),.32)
def bin_(x,y,fill,yaw=45,s=1.0):
    p=P(); g=G(x,y,None,yaw,s); g.box(p["iron"],(0,0,.25),(4,3,.4))
    for q in(-1,1): g.box(p["yellow"],(q*2,0,.9),(.2,3.1,1.5)); 
    g.box(p["yellow"],(0,-1.5,.9),(4.1,.2,1.5)); g.box(p["yellow"],(0,1.5,.55),(4.1,.2,.8))
    for k in range(46):
        r=random.uniform(.3,.55); a=random.random()*6.28; d=random.random()**.5; h=1.9*(1-d)+.6
        g.put(prim("rock",seed=k%6),p[fill],(d*1.7*math.cos(a),d*1.2*math.sin(a)-.1,h),(k,k*1.7,k*.3),r)
def conveyor(a,b,za=.8,zb=2.2,w=1.3):
    global K; k0=K; K=1.0; p=P(); g=G(0,0,0,0); z0=hz(*a);z1=hz(*b); A=(a[0],a[1],z0+za);B=(b[0],b[1],z1+zb); L=math.dist(A,B); yaw=math.degrees(math.atan2(b[1]-a[1],b[0]-a[0])); pit=math.atan2(B[2]-A[2],math.dist(a,b))
    m=G((a[0]+b[0])/2,(a[1]+b[1])/2,(A[2]+B[2])/2,yaw); m.box(p["belt"],(0,0,0),(L,w,.12),(0,-pit,0))
    for s_ in(-1,1): m.box(p["yellow"],(0,s_*(w/2+.1),.04),(L,.14,.32),(0,-pit,0))
    n=int(L/2.6)
    for k in range(n+1):
        t=k/n; x=a[0]+(b[0]-a[0])*t; y=a[1]+(b[1]-a[1])*t; z=A[2]+(B[2]-A[2])*t; q=G(x,y,None,yaw); h=z-q.z-.1
        if h>.3:
            for s_ in(-1,1): q.beam(p["iron"],(0,s_*w/2,0),(0,s_*w/2,h),.13)
            q.beam(p["iron"],(0,-w/2,h*.5),(0,w/2,h*.5),.09)
    K=k0
def queen():
    p=P(); r=R["queen"]; g=G(r["cx"]-3,-4.4,None,12)
    g.cyl(p["bone"],(0,0,.25),3.4,.5,b=.12); g.cyl(p["yellow"],(0,0,.55),3.0,.12,b=.03)
    # the queen herself, resting
    b=p["egg"]; g.ball(b,(-2.3,0,1.75),1.55,(1.75,1,.92)); g.ball(b,(.35,0,1.6),.55); g.ball(b,(1.35,0,1.7),.8,(1.15,1,.95)); g.ball(b,(2.75,0,1.85),.78,(1.15,1,.9))
    g.cyl(p["yellow"],(2.75,0,2.45),.72,.16,b=.03); 
    for k in range(6): a=k*math.pi/3; g.cyl(p["yellow"],(2.75+.6*math.cos(a),.6*math.sin(a),2.75),.13,.5,r2=.03,b=0)
    for s_ in(-1,1):
        g.pipe(b,(3.2,s_*.3,2.2),(3.9,s_*.6,3.1),.07); g.pipe(b,(3.9,s_*.6,3.1),(4.7,s_*.7,3.2),.06)
        for q in(-.2,.9,1.8): g.pipe(b,(q,s_*.5,1.6),(q+(q-.9)*.5,s_*1.5,1.9),.1); g.pipe(b,(q+(q-.9)*.5,s_*1.5,1.9),(q+(q-.9)*.9,s_*2.4,.6),.08)
    for k in range(70):
        x=random.choice((random.uniform(r["cx"]-12,r["cx"]-9),random.uniform(r["cx"]+4,r["cx"]+11))); b=random.uniform(4.2,6.8); q=G(x,-b,None,random.uniform(0,180)); q.ball(p["egg"],(0,0,.3+random.random()*.75*(b>5.4)),.4,(1.5,1,1))
def depot():
    p=P(); r=R["depot"]
    for k,f in enumerate(["stone","copper","ironore","cobalt","crystal"]): bin_(r["cx"]-11.6+k*5.5,-5.0,f,yaw=0,s=.92)
    # rack above the bins
    g=G(r["cx"]-1,-6.6,None,0); K_=1/K
    for x in range(-13,14,5): g.beam(p["dwood"],(x*K_,0,0),(x*K_,0,6.4*K_),.3)
    for z in(4.4,6.2): g.box(p["wood"],(0,.2,z*K_),(26.5*K_,1.5,.22))
    for k in range(13): crate(r["cx"]-13+k*1.95,-6.3,.62,yaw=random.choice((0,12,-9)),fill=[None,"stone","copper","ironore"][k%4],z=4.5)
def mess():
    p=P(); r=R["mess"]
    for k in range(46):
        x=r["cx"]+random.uniform(-13,13); b=random.uniform(3.6,6.9); s=random.uniform(.55,1.9)*(b/6); g=G(x,-b,None,0,s)
        g.cyl(p["bone"],(0,0,.6),.18,1.3,r2=.13,b=0); g.ball(p["shroom"] if k%3 else p["red"],(0,0,1.25),.75,(1,1,.5))
        if k%3==0: g.ball(p["glass"],(0,0,1.12),.5,(1,1,.4))
    for x in(-8,0,8): light(r["cx"]+x,-3,-r["floor"]+3,170,(.42,1,.8),.8)
def workshop():
    p=P(); r=R["workshop"]; g=G(r["cx"]-6.5,-5.0,None,8)
    g.box(p["wood"],(0,0,1.1),(5,2,.22)); 
    for a in(-2.2,2.2):
        for b in(-.8,.8): g.box(p["dwood"],(a,b,.5),(.25,.25,1.1))
    for k in range(5): g.box([p["yellow"],p["steel"],p["red"]][k%3],(-1.8+k*.9,random.uniform(-.5,.5),1.4),(.5,.5,.4))
    g=G(r["cx"]+1.2,-4.4,None,25); g.cyl(p["dwood"],(0,0,.5),.9,1,b=.05); g.box(p["iron"],(0,0,1.25),(1.9,.7,.5)); g.cyl(p["iron"],(1.3,0,1.35),.28,1,(0,math.pi/2,0),r2=.03)
    g=G(r["cx"]+6.5,-5.0,None,12); g.box(p["red"],(0,0,1.2),(2.6,2.4,2.4),b=.12); g.box(p["glow"],(0,1.22,.8),(1.3,.06,.8)); g.cyl(p["iron"],(0,-.4,3.2),.42,2.4); light(r["cx"]+6.5,-1.6,g.z+1.2,200,(1,.4,.12))
    for k in range(4): crate(r["cx"]+10+k*1.1,-6.0+(k%2)*1.5,.8,fill=["copper","stone",None,"ironore"][k])
    g=G(r["cx"]-1.4,-6.5,None,0); wheel(g,(0,0,1.8),1.3,"yellow",'y',6)
    
def railyard():
    p=P(); r=R["railyard"]
    rail([(r["cx"]-34,-2.0),(r["cx"]+34,-2.0)]); rail([(r["cx"]-34,-5.2),(r["cx"]-8,-5.2)]); rail([(r["cx"]+8,-5.2),(r["cx"]+34,-5.2)])
    for k,f in enumerate(["copper","ironore",None,"stone"]): cart_(G(r["cx"]-26+k*3.6,-5.2,None,0),f)
    for k,f in enumerate(["ironore",None,"ironore"]): cart_(G(r["cx"]+25-k*3.6,-5.2,None,0),f)
    g=G(r["cx"]+11.5,-6.0,None,0)
    for a in(-1.4,1.4):
        for b in(-.8,.8): g.beam(p["iron"],(a,b,0),(a,b,1.6),.2)
    g.box(p["bone"],(0,0,2.5),(3.6,2.2,1.9),b=.08); g.box(p["lamp"],(0,1.12,2.6),(2.6,.05,.8)); g.box(p["yellow"],(0,0,3.6),(4.2,2.8,.25),b=.08); light(g.x,-2.6,g.z+3.4,120)
    g=G(r["cx"]-11.5,-6.2,None,0); g.box(p["yellow"],(0,0,.9),(2.6,1.4,1.7),b=.12); wheel(g,(0,.9,2.0),1.25,"steel",'y',5)
def cart_(g,fill):
    p=P(); g.box(p["yellow"],(0,0,1.1),(2.5,1.7,1.1),b=.14); g.box(p["iron"],(0,0,1.66),(2.7,1.9,.14)); g.box(p["iron"],(0,0,.5),(2.2,1.1,.2))
    for a in(-.75,.75):
        for b in(-.8,.8): g.cyl(p["steel"],(a,b,.42),.36,.16,(math.pi/2,0,0),b=.02)
    if fill:
        for k in range(16): g.put(prim("rock",seed=k%6),p[fill],(random.uniform(-.95,.95),random.uniform(-.6,.6),1.75+random.random()*.25),(k,k*2,k*3),.4)
def refinery():
    p=P(); r=R["refinery"]; cx=r["cx"]
    g=G(cx-12,-4.7,None,10); g.cyl(p["iron"],(0,0,.4),2.9,.8,b=.1); g.cyl(p["red"],(0,0,2.9),2.4,4.4,r2=1.75,b=.1); g.cyl(p["yellow"],(0,0,5.2),1.9,.35,b=.05); g.cyl(p["iron"],(0,0,6.6),1.1,2.8,r2=.8)
    for z in(1.6,3.2): g.tor(p["iron"],(0,0,z),2.42-(z-1)*.15,.13)
    g.cyl(p["dark"],(.4,2.05,1.4),.95,.7,(math.pi/2,0,0)); g.ball(p["glow"],(.4,2.1,1.4),.74); light(cx-11.5,-1.2,g.z+1.6,420,(1,.34,.1),.6)
    g2=G(cx-7.2,-3.2,None,8); g2.box(p["iron"],(0,0,.25),(6,1.0,.4)); g2.box(p["glow"],(0,0,.44),(5.8,.45,.06))
    g=G(cx+2,-4.9,None,0); g.box(p["yellow"],(0,0,1.7),(4,3,2.6),b=.15); g.box(p["iron"],(0,0,.3),(4.6,3.4,.6)); g.cyl(p["iron"],(0,0,3.6),1.2,1.3,r2=2.0,b=.05); wheel(g,(-1,1.65,1.7),1.1,"steel",'y',4,.16); wheel(g,(1.25,1.65,1.7),.8,"steel",'y',4,.14)
    for k in range(3):
        q=G(cx+9.6+k*3.9,-5.4,None,0); q.cyl(p["bone"],(0,0,1.7),1.4,3.4,b=.12); q.tor(p["yellow"],(0,0,2.9),1.42,.1); q.cyl(p["glass"],(0,0,3.42),1.15,.08)
        if k<2: q.pipe(p["copper"],(1.2,.4,2.4),(2.2,.4,2.4),.2)
    G(0,0,0,0,1/K).pipe(p["copper"],(cx-10,-6.2,FL+7.6),(cx+18,-6.2,FL+7.6),.24); 
    conveyor((cx+15.5,-2.6),(cx+4.2,-4.6),.6,5.0); conveyor((cx-1,-4.0),(cx-8.4,-4.2),2.2,3.6)
    for k in range(4):
        q=G(cx-19.6+k*1.3,-5.6+(k%2)*1.2,None,10)
        for t in range(3): q.box([p["copper"],p["steel"],p["cobalt"]][t],(0,0,.25+t*.42),(1.2,.7,.36),b=.08)
def silo():
    p=P(); r=R["silo"]
    for k in range(4):
        g=G(r["cx"]-11+k*6.6,-4.9,None,0); g.cyl(p["bone"],(0,0,3.1),2.0,5,b=.1); g.cyl(p["yellow"],(0,0,6.0),2.05,1.0,r2=.5,b=.05)
        for z in(1.6,3.2,4.8): g.tor(p["iron"],(0,0,z),2.02,.09)
        for a in(-1.2,1.2): g.beam(p["iron"],(a,1.4,0),(a,1.4,.8),.25)
        for a in(-.35,.35): g.beam(p["iron"],(a,2.04,0),(a,2.04,5.6),.08)
        for z in range(9): g.beam(p["iron"],(-.35,2.04,.5+z*.6),(.35,2.04,.5+z*.6),.07)
        if k<3: g.pipe(p["copper"],(2.0,0,4.4),(3.3,0,4.4),.18)
def drill(rid):
    p=P(); r=R[rid]; g=G(r["cx"]+(3 if r["cx"]>0 else -1),-4.6,None,14)
    g.box(p["iron"],(0,0,.35),(6.6,4,.7),b=.1); 
    for s_ in(-1,1): g.box(p["belt"],(0,s_*1.9,.6),(7.4,.9,1.2),b=.35)
    g.box(p["yellow"],(1.6,0,2),(3.2,3.0,2.2),b=.16); g.box(p["glass"],(1.9,1.3,2.5),(1.9,.6,1.0)); g.cyl(p["iron"],(.6,-1.1,3.6),.3,1.6)
    for a,b in((-1,-1),(-1,1),(1,-1),(1,1)): g.beam(p["yellow"],(-2+a*1.15,b*1.15,.7),(-2+a*.5,b*.5,8.4),.24)
    for z in(2.2,3.8,5.4,7.0):
        w=1.15-(z-.7)/7.7*.65
        for a,b,c,d in((-1,-1,1,-1),(1,-1,1,1),(1,1,-1,1),(-1,1,-1,-1)): g.beam(p["yellow"],(-2+a*w,b*w,z),(-2+c*w*.86,d*w*.86,z+1.3),.12); g.beam(p["yellow"],(-2+a*w,b*w,z),(-2+c*w,d*w,z),.12)
    g.cyl(p["red"],(-2,0,8.7),.75,.7,b=.06); slide(g,[g.cyl(p["steel"],(-2,0,5.4),.26,6.4,b=0),g.box(p["red"],(-2,0,6.4),(1.2,1.2,.8)),g.cyl(p["steel"],(-2,0,2.1),.5,.5,r2=.62)],2.6)
    for k in range(4): crate(r["cx"]-(9 if r["cx"]>0 else -8)+(k%2)*1.9,-6.0+(k//2)*1.7,.9,fill="crystal")
def pump():
    p=P(); r=R["pump"]
    for k in(-1,1):
        g=G(r["cx"]+k*5,-4.6,None,0); g.cyl(p["red"],(0,0,1.3),1.3,3.6,(0,math.pi/2,0),b=.1); g.box(p["iron"],(0,0,.2),(4,2.6,.4)); wheel(g,(k*2.4,.2,1.5),1.45,"yellow",'x',5); g.pipe(p["copper"],(0,-.4,2.2),(0,-.9,4),.26)
    q=G(r["cx"],-5.7,None,0); q.pipe(p["copper"],(-4,0,4),(4,0,4),.26); 
def mega():
    p=P(); r=R["mega"]; cx,cy=r["cx"],3.0
    # bucket-wheel excavator
    g=G(cx-22,-3.9,None,6); 
    for s_ in(-1,1): g.box(p["belt"],(0,s_*2.1,.9),(10,1.1,1.8),b=.5)
    g.box(p["iron"],(0,0,1.9),(8,4.4,.7),b=.12); g.cyl(p["iron"],(0,0,2.7),2.2,1,b=.08); g.box(p["yellow"],(-1,0,4.5),(6,3.8,2.8),b=.2); g.box(p["bone"],(1.9,1.2,6.6),(2.4,2.2,1.7),b=.12); g.box(p["lamp"],(3.12,1.2,6.7),(.06,1.6,.8))
    for s_ in(-1,1): g.beam(p["yellow"],(1.5,s_*1.3,4.6),(12.5,s_*.8,5.6),.42); g.beam(p["yellow"],(-.5,s_*1.1,5.8),(-.5,s_*.5,11.5),.36); g.beam(p["steel"],(-.5,s_*.5,11.5),(12.3,s_*.7,5.9),.12); g.beam(p["steel"],(-.5,s_*.5,11.5),(-7.5,s_*1,5.0),.12); g.beam(p["yellow"],(-3,s_*1.2,4.6),(-8,s_*1.2,5),.4)
    for k in range(6): x=2.5+k*1.8; g.beam(p["yellow"],(x,-1.2+k*.08,4.7+k*.17),(x+1.8,1.1-k*.06,4.9+k*.17),.16)
    g.box(p["iron"],(-8.2,0,4.6),(2.4,3.4,2),b=.12)
    o=[g.tor(p["yellow"],(14.4,1.0,5.6),2.5,.24,(math.pi/2,0,0)),g.tor(p["iron"],(14.4,1.0,5.6),1.6,.16,(math.pi/2,0,0)),g.cyl(p["iron"],(14.4,1.0,5.6),.6,1.2,(math.pi/2,0,0))]
    for k in range(10):
        a=k*math.pi/5; o.append(g.beam(p["yellow"],(14.4,1.0,5.6),(14.4+2.4*math.cos(a),1.0,5.6+2.4*math.sin(a)),.16)); o.append(g.put(prim("cyl",r=.55,h=.95,r2=.72,b=.03,n=12),p["steel"],(14.4+2.95*math.cos(a),1.0,5.6+2.95*math.sin(a)),(0,-a,0)))
    spin(g,(14.4,1.0,5.6),o,(0,1,0),.1,3.9*g.sc)
    # gantry crane
    g=G(cx+18,-5.4,None,0)
    for a in(-9,9):
        for b in(-1.3,1.3): g.beam(p["yellow"],(a+(.0),b*1.5,0),(a,b*.5,9),.4)
        g.beam(p["yellow"],(a,-1.5,2.6),(a,1.5,2.6),.24)
    for b in(-.6,.6): g.beam(p["yellow"],(-11,b,9.1),(11,b,9.1),.42)
    for k in range(11): g.beam(p["yellow"],(-11+k*2,-.6,9.1),(-9+k*2,.6,9.1),.14)
    g.box(p["red"],(3,0,8.7),(2,1.8,1),b=.1)
    for s_ in(-.3,.3): g.beam(p["iron"],(3+s_,0,8.3),(3+s_*.4,0,4.5),.07)
    g.box(p["iron"],(3,0,4.2),(1.1,1,.7)); 
    for k in range(5): g.put(prim("cry"),p["crystal"],(3+random.gauss(0,.4),random.gauss(0,.3),3.0),(random.gauss(3.1,.5),random.gauss(0,.4),k),1.1)
    conveyor((cx+37,-2.6),(cx+27,-3.6),.6,5.4,1.5); conveyor((cx-38,-3.0),(cx-31.5,-3.8),.6,4.4,1.4)
    for k,f in enumerate(["crystal","cobalt","copper"]): bin_(cx+10.6+k*7.2,-5.2,f,yaw=0,s=.95)
def power():
    p=P(); r=R["power"]; g=G(r["cx"]-2.4,-4.8,None,0); g.box(p["iron"],(0,0,.3),(8,4,.6),b=.1); g.cyl(p["bone"],(-1,0,2.3),1.9,5.4,(0,math.pi/2,0),b=.15)
    for x in(-3,-1,1): g.tor(p["yellow"],(x,0,2.3),1.93,.14,(0,math.pi/2,0))
    g.box(p["red"],(2.9,0,1.9),(2,3,2.8),b=.14); g.cyl(p["iron"],(-2.6,0,5.2),.5,3); 
    for k in range(3):
        q=G(r["cx"]+3.6+k*1.75,-5.2,None,0); q.cyl(p["iron"],(0,0,.3),.8,.6); q.cyl(p["glass"],(0,0,1.8),.5,2.4,b=.1); q.cyl(p["copper"],(0,0,3.2),.62,.4)
    light(r["cx"]+5,-2.4,FL+2.8,170,(.35,1,.88)); 
def headframe():
    p=P(); mx=M["mouth"][0]; my=0; g=G(mx,-3.6,.2,0)
    for a in(-1,1):
        g.beam(p["dwood"],(a*7.6,-1.5,0),(a*2.2,-1.5,11.5),.55); g.beam(p["dwood"],(a*7.2,2.6,0),(a*2.2,1.2,11.5),.55); g.beam(p["dwood"],(a*7.5,-1.5,.4),(a*6.4,2.5,2.6),.3); g.beam(p["dwood"],(a*2.2,-1.5,11.4),(a*2.2,1.2,11.4),.45)
    for z,w in((4.2,5.7),(8,3.9),(11.5,2.6)): g.beam(p["wood"],(-w,-1.5,z),(w,-1.5,z),.4); g.beam(p["wood"],(-w,2.4-z*.1,z),(w,2.4-z*.1,z),.4)
    g.beam(p["wood"],(-5.6,-1.5,4.2),(3.8,-1.5,8),.28); g.beam(p["wood"],(5.6,-1.5,4.2),(-3.8,-1.5,8),.28)
    for s_ in(-1,1): wheel(g,(s_*1.75,0,12.9),1.6,"yellow",'y',6)
    q=G(mx+17,-6.5,gh(mx+17,6.5)-.2,14); q.box(p["wood"],(0,0,1.9),(7,5,3.8),b=.08); q.box(p["lamp"],(-1.2,2.52,2),(1.5,.05,1.3)); q.box(p["dwood"],(1.7,2.53,1.4),(1.5,.08,2.7))
    q.box(p["red"],(0,1.6,4.7),(8,3.9,.3),(-.5,0,0)); q.box(p["red"],(0,-1.6,4.7),(8,3.9,.3),(.5,0,0)); q.cyl(p["iron"],(2.6,-.8,6),.35,2.2); light(mx+15.6,-2.2,q.z+2.4,260); light(mx,-1.4,9,330); light(mx-9,-2,4,200)
    for k in range(6): crate(mx-19+k*1.7,-4.6-(k%2)*1.5,.95,fill=[None,"stone","copper",None,"stone","ironore"][k],z=gh(mx-19+k*1.7,5)-FL)
def shaftrig():
    """timber sets, ladder and hoist guides down the main shaft"""
    global K; K=1.0; SOFT[0]=True; p=P(); g=G(0,0,0,0); end=R["mega"]["floor"]
    D=1.0
    while D<end-1:
        x=shx(D); x2=shx(D+2)
        for s_ in(-1,1): g.beam(p["steel"],(x+s_*1.5,-6.4,-D),(x2+s_*1.5,-6.4,-D-2),.16)
        g.beam(p["dwood"],(x-1.8,-6.5,-D),(x+1.8,-6.5,-D),.22)
        if int(D)%8==1 and D<end-18:
            for s_ in(-1,1): g.beam(p["dwood"],(x+s_*4.0,-6.7,-D-1.4),(x+s_*4.0,-6.7,-D+1.4),.4)
            g.beam(p["wood"],(x-4.6,-6.3,-D),(x+4.6,-6.3,-D),.42); k=(int(D)//8)%2*2-1
            g.cyl(p["yellow"],(x+k*2.9,-5.6,-D-.5),.36,.22,r2=.12); g.ball(p["lamp"],(x+k*2.9,-5.6,-D-.72),.2); light(x+k*2.9,-4.4,-D-1.3,210)
        D+=2
    SOFT[0]=False
def structures():
    global K,FL
    def on(rid,k,fn,*a):
        global K,FL
        FL=-R[rid]["floor"]; K=k; fn(*a); K=1.0
    K=1.0; FL=0; headframe(); shaftrig()
    on("queen",1.3,queen); on("depot",1.15,depot); on("mess",1.2,mess); on("workshop",1.25,workshop); on("railyard",1.0,railyard); on("refinery",1.25,refinery); on("silo",1.25,silo); on("pump",1.35,pump); on("power",1.25,power); on("drill1",1.2,drill,"drill1"); on("drill2",1.2,drill,"drill2"); on("mega",1.3,mega)
    tint=dict(queen=(1,.7,.35),mess=(.75,1,.7),drill1=(1,.72,.42),drill2=(1,.72,.42),power=(.7,1,.85))
    for rid,r in R.items():
        if r["kind"]=="spine": continue
        FL=-r["floor"]; w=r["rx"]-1.5; s_=1 if r["cx"]>0 else -1
        if rid=="railyard": strings(r,-34,-6,e=130); strings(r,6,34,e=130)
        elif rid=="mega": strings(r,-38,38,n=26,e=330,b=4)
        else: strings(r,r["cx"]-w,r["cx"]+w,e=dict(queen=170,refinery=170,silo=190,drill1=200,drill2=200).get(rid,230 if r['kind']=='vein' else 150),col=tint.get(rid,(1,.62,.28)))
        for a in(-1,1):
            x=r["cx"]+a*(r["rx"]-.9)
            if rid not in("mega","railyard"): prop(x,r["floor"],min(5.2,r["h"]*.62))
        px=dict(copper3=-24,copper4=24,iron3=-24,iron4=24,cobalt3=24).get(rid,0)
        if rid not in("mega","railyard"):
            e0=(px+s_*(9 if px else 5.5)) if r["parent"]!="mega" else s_*42; e1=r["cx"]-s_*(r["rx"]+.6)
            if abs(e1-e0)>4: strings(dict(r,top=r["floor"]-5.6),min(e0,e1),max(e0,e1),n=max(3,int(abs(e1-e0)/2.6)),e=130)
        if r["kind"]=="vein":
            m="stone" if rid.startswith("stone") else "copper" if rid.startswith("copper") else "ironore" if rid.startswith("iron") else "cobalt" if rid.startswith("cobalt") else "crystal"
            crate(r["cx"]-s_*(r["rx"]-3.2),-5.8,.95,yaw=10,fill=m); crate(r["cx"]-s_*(r["rx"]-5.0),-6.0,.8,yaw=-8)
            if r["level"]>=2: rail([(r["cx"]-r["rx"]+1.2,-2.0),(r["cx"]+r["rx"]-1.4,-2.0)])
