# Builds the machete from scratch. blender -b --factory-startup --python build_machete.py -- out.blend
# Local frame: metres, Z along the length (tip +Z), spine +Y, cutting edge -Y. Maths below is in mm.
import bpy,sys,math,os
import numpy as np
from mathutils import Vector,Matrix
OUT=sys.argv[sys.argv.index('--')+1]
rng=np.random.default_rng(1970)
# ---------- noise ----------
perm=rng.permutation(256);perm=np.concatenate([perm,perm,perm]);G=rng.normal(size=(256,3));G/=np.linalg.norm(G,axis=1)[:,None]
def perlin(P):
    P=np.asarray(P,float);i=np.floor(P).astype(int);f=P-i;i&=255;u=f*f*f*(f*(f*6-15)+10);r=0
    for dx in(0,1):
        for dy in(0,1):
            for dz in(0,1):
                h=perm[perm[perm[i[...,0]+dx]+i[...,1]+dy]+i[...,2]+dz]
                g=G[h];d=g[...,0]*(f[...,0]-dx)+g[...,1]*(f[...,1]-dy)+g[...,2]*(f[...,2]-dz)
                r=r+d*(u[...,0] if dx else 1-u[...,0])*(u[...,1] if dy else 1-u[...,1])*(u[...,2] if dz else 1-u[...,2])
    return r*1.6
def fbm(P,s,o=4,seed=0.):
    P=np.asarray(P)*np.asarray(s)+seed*17.37;r=0;a=1;t=0
    for k in range(o): r=r+a*perlin(P*2**k+k*5.3);t+=a;a*=.5
    return r/t
ss=lambda a,b,x:(lambda t:t*t*(3-2*t))(np.clip((x-a)/(b-a),0,1))
def curve(keys,x,sig=0):
    k=np.array(keys,float);k=k[np.argsort(k[:,0])]
    if not sig: return np.interp(x,k[:,0],k[:,1])
    o=np.linspace(-2.5,2.5,21)*sig;w=np.exp(-.5*(o/sig)**2);w/=w.sum()
    return sum(wi*np.interp(np.asarray(x)+oi,k[:,0],k[:,1]) for wi,oi in zip(w,o))
def normals(P,flip=False):
    du=np.roll(P,-1,1)-np.roll(P,1,1);dv=np.gradient(P,axis=0);n=np.cross(du,dv);l=np.linalg.norm(n,axis=2,keepdims=True)
    n=n/np.maximum(l,1e-9);return n
# ---------- mesh ----------
def mesh(name,P,attrs,closed_ring=False):
    nv,nu=P.shape[:2];co=P.reshape(-1,3);n=nv*nu
    j=np.arange(nu);jn=(j+1)%nu;rows=nv if closed_ring else nv-1
    i=np.arange(rows)[:,None];i2=(i+1)%nv
    q=np.stack([i*nu+j,i*nu+jn,i2*nu+jn,i2*nu+j],-1).reshape(-1,4)
    U=np.stack([np.broadcast_to(j/nu,(rows,nu)),np.broadcast_to((j+1)/nu,(rows,nu)),np.broadcast_to((j+1)/nu,(rows,nu)),np.broadcast_to(j/nu,(rows,nu))],-1)
    V=np.stack([np.broadcast_to(i/rows,(rows,nu))]*2+[np.broadcast_to((i+1)/rows,(rows,nu))]*2,-1)
    loops=q.ravel();uv=np.stack([U,V],-1).reshape(-1,2);starts=np.arange(len(q))*4;tot=np.full(len(q),4)
    if not closed_ring:
        c=np.array([P[0].mean(0),P[-1].mean(0)]);co=np.vstack([co,c])
        t0=np.stack([np.full(nu,n),jn,j],-1);b=(nv-1)*nu;t1=np.stack([np.full(nu,n+1),b+j,b+jn],-1);t=np.vstack([t0,t1])
        starts=np.concatenate([starts,len(loops)+np.arange(len(t))*3]);tot=np.concatenate([tot,np.full(len(t),3)])
        loops=np.concatenate([loops,t.ravel()]);uv=np.vstack([uv,np.tile([[.5,0.]],(nu*3,1)),np.tile([[.5,1.]],(nu*3,1))])
    me=bpy.data.meshes.new(name);me.vertices.add(len(co));me.vertices.foreach_set('co',(co/1000).astype('f').ravel())
    me.loops.add(len(loops));me.loops.foreach_set('vertex_index',loops.astype('i'));me.polygons.add(len(starts))
    me.polygons.foreach_set('loop_start',starts.astype('i'))
    me.uv_layers.new(name='UVMap').data.foreach_set('uv',uv.astype('f').ravel())
    me.update(calc_edges=True);me.validate()
    for k,v in attrs.items():
        v=np.broadcast_to(v,(nv,nu)).ravel()
        if not closed_ring: v=np.concatenate([v,[v[:nu].mean(),v[-nu:].mean()]])
        me.attributes.new(k,'FLOAT','POINT').data.foreach_set('value',v.astype('f'))
    me.shade_smooth();o=bpy.data.objects.new(name,me);COL.objects.link(o);o.parent=ROOT
    import bmesh
    bm=bmesh.new();bm.from_mesh(me);vol=bm.calc_volume(signed=True)
    if vol<0: bmesh.ops.reverse_faces(bm,faces=bm.faces);bm.to_mesh(me)
    print('MESH',name,len(me.vertices),len(me.polygons),'open edges',sum(e.is_boundary for e in bm.edges),'vol cm3 %.1f'%(abs(vol)*1e6));bm.free();return o
def egg(th,hw,yt,yb,yw,nt,nb):
    c,s=np.cos(th),np.sin(th);n=np.where(s>0,nt,nb);h=np.where(s>0,yt-yw,yw-yb)
    r=(np.abs(c)**n+np.abs(s)**n)**(-1/n);return hw*r*c,yw+h*r*s
bpy.ops.wm.read_factory_settings(use_empty=True)
S=bpy.context.scene;COL=bpy.data.collections.new('Machete');S.collection.children.link(COL)
ROOT=bpy.data.objects.new('Machete_ROOT',None);ROOT.empty_display_size=.05;COL.objects.link(ROOT)

# ---------- BLADE ----------
def blade():
    z=np.concatenate([np.linspace(43.4,500,1100),np.linspace(500.4,541,150)])
    Ys=curve([(40,14.1),(346,19.3),(380,19.45),(500,19.45),(520,19.25),(532,18.6),(541.2,17.7),(560,17.0)],z,3)
    Ek=[(30,-18.3),(43,-18.6),(346,-25.25),(375,-25.4),(396,-24.9),(411,-23.5),(433,-21),(454.5,-18.1),(476,-14.6),(495,-9.9),(504.7,-6.9),(514.7,-2.3),(524.4,4.2),(530.6,8.7),(541.2,17.3),(550,24.5)]
    Ye=np.minimum(curve(Ek,z,4),Ys-.25);H=Ys-Ye
    T=2.72-.15*ss(150,480,z);T=T*np.clip(H/27,0,1)**1.25
    D=np.minimum(curve([(43,8.8),(346,11.3),(476,10.4),(541,9)],z),H*.62)
    nick=.10*np.abs(fbm(np.stack([z*0,z*0,z],-1),.16,3,3))          # wavy, used edge
    for zc,d,w in zip(rng.uniform(70,520,26),rng.uniform(.15,.95,26)**1.3,rng.uniform(.5,1.7,26)): nick=nick+d*np.exp(-np.abs((z-zc)/w)**2.4)
    nick=np.minimum(nick,H*.15)
    rr=np.minimum(1.7,H*.2)                                           # spine rounding
    e1,e2,e3=np.linspace(0,1,7)[:-1],np.linspace(0,1,40)[:-1],np.linspace(0,1,64)[:-1];a=np.linspace(0,math.pi/2,11)
    d1=np.minimum(1.2,H*.15)[:,None];Dm=(D*1.15)[:,None];Hs=(H-rr)[:,None]
    d=np.concatenate([d1*e1,d1+(Dm-d1)*e2,Dm+(Hs-Dm)*e3,Hs+rr[:,None]*np.sin(a)],1)
    k=np.concatenate([np.ones(len(e1)+len(e2)+len(e3)),np.cos(a)**.8])
    d=d+nick[:,None]*np.clip(1-d/5,0,1);t=T[:,None];DD=D[:,None]
    mb=np.minimum(.9,H*.08)[:,None];xm=np.minimum(.30,t*.2)
    line=np.where(d<mb,.07+(xm-.07)*d/mb,xm+(d-mb)*(t-xm)/(DD-mb))
    kk=.35*t/2.7+1e-6;h=np.clip(.5+.5*(t-line)/kk,0,1);x=(t*(1-h)+line*h-kk*h*(1-h))*k
    x=np.maximum(x,0);y=Ye[:,None]+d;Z=np.broadcast_to(z[:,None],d.shape)
    R=np.stack([x,y,Z],-1);L=np.stack([-x,y,Z],-1)[:,::-1][:,1:]     # share the spine vertex
    P=np.concatenate([R,L],1);dd=np.concatenate([d,d[:,::-1][:,1:]],1);sd=H[:,None]-dd
    # square heel with a small radius, then flat cap
    heel=[];hd=[];hs=[]
    for f in(1.,.75,.4,.15,0): 
        r=1.-math.sqrt(1-f*f) if f<1 else 1.
        q=P[0].copy();c=np.array([0,-2.2,0]);ins=.6*r;v=q-c;v[:,2]=0;q[:,0]*=1-ins/3.2;q[:,1]-=np.sign(v[:,1])*ins*np.clip(np.abs(v[:,1])/14,0,1);q[:,2]=43.4-.6*f
        heel.append(q);hd.append(dd[0]);hs.append(sd[0])
    P=np.concatenate([np.array(heel[:-1]),P]);dd=np.concatenate([np.array(hd[:-1]),dd]);sd=np.concatenate([np.array(hs[:-1]),sd])
    # forging: hammer undulation, scale pits, flaked patches
    N=normals(P);N*=np.sign((N[...,0]*P[...,0]).sum());body=ss(.6,4,dd)*ss(0,20,541-P[...,2])*ss(43.2,46,P[...,2])
    upper=ss(9,13,dd+2.5*fbm(P,.12,4,9))
    ham=fbm(P,(.07,.07,.05),2,1)*.16
    pn=fbm(P,(.55,.55,.45),4,2);pits=ss(.18,.42,pn)*(.35+.65*ss(-.1,.35,fbm(P,.05,3,4)))
    fl=fbm(P,(.16,.16,.11),5,6);flake=ss(.16,.2,fl)
    P=P+N*((ham-.22*pits*(.35+.65*upper)-.10*flake*upper+.045*fbm(P,(.9,.9,.7),3,7)*(.35+.65*upper))*body)[...,None]
    P[:,0,0]=0
    return mesh('Machete_Blade',P,dict(edge_d=dd,spine_d=sd,pits=pits*body,flake=flake*upper*body))
# ---------- HANDLE ----------
def handle():
    nu=420;th=np.linspace(0,2*math.pi,nu,endpoint=False)-math.pi/2
    zc=np.concatenate([np.linspace(-212.8,18,680),np.linspace(18.4,48.6,76)])
    r=ss(-158,-213,-0*zc+zc) if 0 else 1-ss(-213,-158,zc);dz=12.5*r;zb=zc+dz
    bot=curve([(-230,-41.2),(-200,-41.6),(-192,-41.5),(-183,-40.3),(-173,-37.7),(-163,-32.7),(-153,-28.4),(-143,-24.9),(-133,-22.9),(-123,-23.1),(-113,-24.2),(-103,-25.3),(-92.5,-26.0),(-83,-24.5),(-76,-22.6),(-72.2,-21.0),(-68,-21.9),(-61,-23.5),(-52,-25.1),(-47,-25.2),(-40,-24.4),(-35,-22.9),(-31.6,-21.5),(-28,-22.2),(-20,-23.8),(-11,-25.2),(-2.5,-25.9),(8,-24.9),(18,-21.9),(28,-19.3),(38,-16.2),(43,-15.2),(60,-14.8)],zb,1.7)
    top=curve([(-230,7.4),(-200,7.7),(-190,7.5),(-183,7.8),(-173,8.4),(-163,9.8),(-153,11.1),(-143,12.3),(-133,13.3),(-123,14),(-103,14.9),(-80,15.15),(-32,15.7),(18,15.6),(28,14.5),(38,13.2),(43,12.9),(60,12.8)],zc,3)
    hw=curve([(-230,14.6),(-203,14.2),(-193,13.35),(-173,13.55),(-163,14),(-156,16),(-150,17.3),(-143,17.8),(-123,17.26),(-92,17.82),(-32,19.16),(18,19.27),(28,18),(38,16.1),(43,15.4),(60,15.2)],zc,2.5)
    yw=curve([(-220,-17.2),(-193,-16.9),(-173,-13.5),(-153,-7.2),(-133,-3.5),(-113,-2.5),(0,-2.1),(46,-1.1)],zc,4)
    nt=curve([(-210,3.0),(-165,2.8),(-135,2.05),(50,2)],zc,4);nb=curve([(-210,2.2),(-165,2.0),(-130,1.62),(20,1.6),(40,2)],zc,4)
    rb=5.0;u=np.clip((-212.8+rb-zc)/rb,0,1);ib=rb*(1-np.sqrt(1-u**2*.999));rf=2.2;u=np.clip((zc-48.6+rf)/rf,0,1);inf=rf*(1-np.sqrt(1-u**2*.999));ins=ib+inf
    a=[v[:,None] for v in(hw-ins,top-ins,bot+ins,yw,nt,nb)];x,y=egg(th[None],*a)
    fr=(a[1]-y)/(a[1]-a[2]);Z=zc[:,None]+dz[:,None]*fr
    P=np.stack([x,y,Z],-1)
    def cap(R,n,dome):
        c=R.mean(0);return np.array([np.concatenate([(c+(R-c)*f)[:,:2],(c[2]+(R[:,2]-c[2])*f+dome*(1-f*f))[:,None]],1) for f in np.linspace(0,1,n+1)[1:-1]])
    P=np.concatenate([cap(P[0],46,-1.6),P,cap(P[-1],34,.4)[::-1]])
    N=normals(P);N*=np.sign((N[60:-60,:,0]*P[60:-60,:,0]).sum())
    N[:45]=(0,-.0,-1);N[-33:]=(0,0,1)
    z=P[...,2];W=P+np.stack([fbm(P,(.03,.03,.007),2,s) for s in(11,12,13)],-1)*[2.4,2.4,0]
    # drying cracks = thin sheets running with the grain, only in patches
    arc=np.linalg.norm(np.roll(P,-1,1)-np.roll(P,1,1),axis=2)+1e-6;jit=fbm(P,(.5,.5,.22),3,27)
    def sheet(sc,o,seed,w):
        f=fbm(W,sc,o,seed);g=np.abs(np.roll(f,-1,1)-np.roll(f,1,1))/arc
        return 1-ss(w*.1,w,np.abs(f)/np.maximum(g,sc[0]*.55)+.22*jit)
    crack=sheet((.15,.15,.0030),1,21,.62)*ss(.10,.34,fbm(P,(.06,.06,.014),2,23))
    crack=np.maximum(crack,.7*sheet((.30,.30,.0045),1,22,.55)*ss(.10,.34,fbm(P,(.08,.08,.02),2,24)))
    crack=np.maximum(crack,.45*sheet((.5,.5,.007),1,28,.5)*ss(.08,.3,fbm(P,(.10,.10,.025),2,29)))
    side=np.ones(z.shape);side[:46]=0;side[46:110]*=ss(0,40,np.arange(64))[:,None];side[-34:]=0;crack*=side
    # drying checks radiating from the heart of the butt
    q=P-P[0].mean(0);an=np.arctan2(q[...,1]*.8,q[...,0]);ra=np.hypot(q[...,0],q[...,1])
    butt=1-ss(50,90,np.arange(len(P)))[:,None]
    for a0,l0,l1 in((.5,1,12),(2.35,2,17),(-1.35,0,24),(-2.3,4,15),(-.75,6,18),(1.5,3,9)):
        da=np.abs((an-a0-.10*perlin(np.stack([ra*.35,ra*0+a0*9,ra*0],-1))+np.pi)%(2*np.pi)-np.pi)*ra
        crack=np.maximum(crack,.85*(1-ss(.05,.42,da))*ss(l0,l0+3,ra)*ss(l1+4,l1-3,ra)*butt)
    fib=fbm(W,(.85,.85,.035),3,25);soft=fbm(P,(.045,.045,.018),3,26)
    dents=np.zeros(z.shape)
    for k in range(34):
        c=P[rng.integers(50,700),rng.integers(0,nu)];dents+=rng.uniform(.15,.5)*np.exp(-(((P-c)/np.array([1,1,rng.uniform(1.,2.6)])/rng.uniform(.7,1.8))**2).sum(-1))
    ringed=ss(1.5,0,np.minimum(np.abs(z-18.5),np.abs(z+142.3))) 
    wood=ss(47.5,44,z)
    P=P+N*((.10*fib+.35*soft-.55*crack-dents)*np.where(z>43,.5,1))[...,None]
    up=lambda c,w:np.exp(-((z-c)/w)**2)
    yn=(P[...,1]-P[...,1].min(1,keepdims=True))/np.ptp(P[...,1],axis=1,keepdims=True)
    wear=ss(.32,.02,yn)*(up(-2,19)+up(-48,17)+up(-93,21))*.55+ss(-172,-212,z-12*(1-yn)*(z<-158))*.8+ss(.45,0,yn)*ss(-160,-185,z)*.6+.35*ss(.9,1,yn)*ss(20,0,z)
    wear=np.clip(wear,0,1);wear[:38]*=.25
    g=lambda c,w:np.exp(-np.abs(z-c)/w)
    grime=np.clip(g(19,2.2)+g(-141.5,2.4)+g(-157.5,2.2)+.9*(z>42)*np.exp(-np.maximum(np.abs(P[...,0])-2.7,0)/1.1)+.8*g(44,1.6)+.3*(z>42),0,1)
    return mesh('Machete_Handle',P,dict(crack=crack+dents*.5,wear=wear,grime=grime))
# ---------- IRON RINGS ----------
def ring(name,outer,inner,nu,seed,dent,bead):
    """outer: list of (z,hw,yt,yb,yw) closed profile loop"""
    th=np.linspace(0,2*math.pi,nu,endpoint=False);A=np.array(outer)
    x,y=egg(th[None],A[:,1:2],A[:,2:3],A[:,3:4],A[:,4:5],2.0,1.95);P=np.stack([x,y,np.broadcast_to(A[:,0:1],x.shape)],-1)
    dP=np.roll(P,-1,0)-np.roll(P,1,0);N=np.cross(np.roll(P,-1,1)-np.roll(P,1,1),dP);N/=np.maximum(np.linalg.norm(N,axis=2,keepdims=True),1e-9)
    mid=P.mean((0,1));k=len(A)//4
    N*=np.sign((N[:,:,:2]*(P-P.mean(0,keepdims=True))[:,:,:2]).sum())
    out=inner[:,None]
    # hammer facets: cellular planishing marks
    pts=P[rng.integers(0,len(A),dent),rng.integers(0,nu,dent)];ham=np.zeros(x.shape)
    dm=np.full(x.shape,1e9)
    for c in pts: dm=np.minimum(dm,((P-c)**2).sum(-1))
    ham=np.minimum(dm/9.,1.6)*.16
    pn=fbm(P,(.5,.5,.5),4,seed);pits=ss(.16,.42,pn)
    disp=(ham+.28*fbm(P,.07,2,seed+1)-.14*pits+.03*fbm(P,1.2,3,seed+2))*out
    P=P+N*disp[...,None]
    hi=np.clip((bead[:,None]*1.0)+.9*(ham/.16-.5)*.4,0,1)
    return mesh(name,P,dict(high=hi*out,pits=pits*out,crev=(1-bead[:,None])*out))
def bead_ring(name,z0,a,hw,base,dt,db,seed,yw=-1.1):
    t=np.linspace(0,2*math.pi,132,endpoint=False);o=[];inn=[];b=[]
    for q in t:
        c,s=math.cos(q),math.sin(q);e=2/2.1
        zz=z0+a*math.copysign(abs(c)**e,c);h=(hw-base)*(abs(s)**e) if s>0 else -1.5*abs(s)
        w=base+h;o.append((zz,w,w-dt,-(w-db),yw));inn.append(1. if s>.02 else 0.);b.append(max(0,s)**1.2)
    return ring(name,o,np.array(inn),460,seed,120,np.array(b))
def band():
    o=[];inn=[];b=[];zs=(-156.3,-142.4);r=1.5
    hwf=lambda z:curve([(-157,19.3),(-153,20.1),(-149,20.45),(-142,19.95)],z,1);yt=lambda z:curve([(-157,13.6),(-153,14.1),(-149,14.45),(-142,14.4)],z,1);yb=lambda z:curve([(-157,-31.7),(-149,-30.1),(-142,-27.1)],z,1)
    prof=[]
    for q in np.linspace(math.pi,math.pi/2,14): prof.append((zs[0]+r+r*math.cos(q),r-r*math.sin(q)))
    for zz in np.linspace(zs[0]+r,zs[1]-r,48)[1:-1]: prof.append((zz,0))
    for q in np.linspace(math.pi/2,0,14): prof.append((zs[1]-r+r*math.cos(q),r-r*math.sin(q)))
    prof+= [(zs[1],2.6),(zs[1]-.3,4.4),(-149,4.4),(zs[0]+.3,4.4),(zs[0],2.6)]
    for zz,i in prof:
        o.append((zz,hwf(zz)-i,yt(zz)-i,yb(zz)+i,-6.2));inn.append(1. if i<1.4 else .0);b.append(float(1-min(1,i/1.5))*(.45+.55*float(np.exp(-min(abs(zz-zs[0]-1),abs(zz-zs[1]+1))/1.2))))
    return ring('Machete_Band_Rear',o,np.array(inn),460,61,90,np.array(b))
B=blade();HND=handle()
R1=bead_ring('Machete_Collar_1',24.9,7.0,22.2,17.6,2.95,-.1,41);R2=bead_ring('Machete_Collar_2',38.0,5.95,20.35,14.6,3.2,.65,51);R3=band()

# ---------- MATERIALS ----------
class NT:
    def __init__(s,name):
        s.m=bpy.data.materials.new(name)
        if s.m.node_tree is None: s.m.use_nodes=True
        s.t=s.m.node_tree;s.t.nodes.clear();s.x=0
    def n(s,ty,**k):
        q=s.t.nodes.new(ty);q.location=((s.x%14)*190,-(s.x//14)*320);s.x+=1
        for a,v in k.items(): setattr(q,a,v)
        return q
    def put(s,sock,v):
        if isinstance(v,bpy.types.NodeSocket): s.t.links.new(v,sock)
        else: sock.default_value=(*v,1) if isinstance(v,tuple) and len(v)==3 and len(sock.default_value)==4 else v
    def attr(s,a): return s.n('ShaderNodeAttribute',attribute_name=a).outputs['Fac']
    def ma(s,op,a,b=0.,c=None,clamp=False):
        q=s.n('ShaderNodeMath',operation=op,use_clamp=clamp);s.put(q.inputs[0],a);s.put(q.inputs[1],b)
        if c is not None: s.put(q.inputs[2],c)
        return q.outputs[0]
    def mm(s,scale=(1,1,1),src=None):
        q=s.n('ShaderNodeVectorMath',operation='MULTIPLY');s.put(q.inputs[0],src or s.n('ShaderNodeTexCoord').outputs['Object'])
        q.inputs[1].default_value=scale if src else tuple(1000*v for v in scale);return q.outputs[0]
    def noise(s,v,sc,det=4,ro=.55,dist=0.):
        q=s.n('ShaderNodeTexNoise');s.put(q.inputs['Vector'],v);q.inputs['Scale'].default_value=sc;q.inputs['Detail'].default_value=det;q.inputs['Roughness'].default_value=ro;q.inputs['Distortion'].default_value=dist;return q.outputs[0]
    def step(s,v,a,b,lo=0.,hi=1.):
        q=s.n('ShaderNodeMapRange',interpolation_type='SMOOTHSTEP')
        if a>b: a,b,lo,hi=b,a,hi,lo
        s.put(q.inputs[0],v)
        for i,w in zip((1,2,3,4),(a,b,lo,hi)): q.inputs[i].default_value=w
        return q.outputs[0]
    def mix(s,f,a,b):
        q=s.n('ShaderNodeMix',data_type='RGBA');s.put(q.inputs[0],f);s.put(q.inputs[6],a);s.put(q.inputs[7],b);return q.outputs[2]
    def mf(s,f,a,b):
        q=s.n('ShaderNodeMix',data_type='FLOAT');s.put(q.inputs[0],f);s.put(q.inputs[2],a);s.put(q.inputs[3],b);return q.outputs[0]
    def bump(s,h,dist,prev=None,st=1.):
        q=s.n('ShaderNodeBump');s.put(q.inputs['Height'],h);q.inputs['Distance'].default_value=dist;s.put(q.inputs['Strength'],st)
        if prev: s.put(q.inputs['Normal'],prev)
        return q.outputs[0]
    def out(s,col,ro,me,nor,spec=.5):
        p=s.n('ShaderNodeBsdfPrincipled');s.put(p.inputs['Base Color'],col);s.put(p.inputs['Roughness'],ro);s.put(p.inputs['Metallic'],me);s.put(p.inputs['Normal'],nor);p.inputs['Specular IOR Level'].default_value=spec
        o=s.n('ShaderNodeOutputMaterial');s.t.links.new(p.outputs[0],o.inputs[0]);return s.m
def mat_blade():
    t=NT('Machete_ForgedSteel');v=t.mm();ed=t.attr('edge_d');sd=t.attr('spine_d');pit=t.attr('pits');fl=t.attr('flake')
    A=t.ma
    b=A('ADD',ed,A('MULTIPLY',A('SUBTRACT',t.noise(v,.11,3),.5),7.));b=A('ADD',b,A('MULTIPLY',A('SUBTRACT',t.noise(v,.55,8,.65),.5),6.))
    band=t.step(b,12.4,10.4)
    blot=t.step(A('ADD',t.noise(v,.16,8,.68),A('MULTIPLY',A('SUBTRACT',t.noise(v,1.1,5,.7),.5),.25)),.56,.60)          # leftover scale inside the ground band
    band=A('MULTIPLY',band,A('SUBTRACT',1.,A('MULTIPLY',blot,.9)))
    # dark forge scale + rust
    big=t.noise(v,.035,5,.6);fine=t.noise(v,.9,9,.7)
    scale=t.mix(t.step(big,.38,.62),(.030,.032,.036),(.058,.044,.037));scale=t.mix(A('MULTIPLY',t.step(fine,.4,.72),.75),scale,(.098,.088,.080))
    rust=A('MULTIPLY',t.step(A('ADD',t.noise(v,.040,6,.68),A('MULTIPLY',A('SUBTRACT',fine,.5),.35)),.50,.74),t.step(t.noise(v,1.6,6,.7),.3,.6))
    scale=t.mix(A('MULTIPLY',rust,.62),scale,t.mix(t.noise(v,.7,6,.7),(.050,.023,.015),(.125,.056,.032)))
    scale=t.mix(A('MULTIPLY',fl,.45),scale,(.085,.078,.074))
    # ground steel: cross-grind lines + grey patina
    gl=t.noise(t.mm((1.,.10,5.)),1.,5,.65);pat=t.noise(v,.3,9,.7)
    steel=t.mix(t.step(pat,.33,.68),(.088,.086,.085),(.205,.200,.194));steel=t.mix(A('MULTIPLY',t.step(gl,.55,.75),.35),steel,(.31,.305,.295))
    steel=t.mix(A('MULTIPLY',t.step(t.noise(v,.22,7,.7),.56,.7),.5),steel,(.17,.095,.06))
    col=t.mix(band,scale,steel)
    ar=A('MULTIPLY',A('MULTIPLY',t.step(sd,.2,1.1),t.step(sd,2.6,1.6)),t.step(t.noise(v,.35,7,.7),.46,.62))               # worn spine corners
    col=t.mix(A('MULTIPLY',ar,.55),col,(.21,.205,.20))
    col=t.mix(A('MULTIPLY',pit,.7),col,t.mix(t.noise(v,.5,4),(.018,.016,.015),(.055,.028,.018)))
    hone=A('MULTIPLY',t.step(A('ADD',ed,A('MULTIPLY',A('SUBTRACT',t.noise(v,.5,5),.5),1.1)),1.0,.45),.8)
    col=t.mix(hone,col,(.46,.455,.445))
    # scratches
    sc=t.n('ShaderNodeMapping');t.put(sc.inputs[0],v);sc.inputs[2].default_value=(.55,0,0);s1=t.noise(t.mm((1,9.,.11),sc.outputs[0]),.55,2,.5)
    sc=t.n('ShaderNodeMapping');t.put(sc.inputs[0],v);sc.inputs[2].default_value=(-.95,0,0);s2=t.noise(t.mm((1,8.,.09),sc.outputs[0]),.5,2,.5)
    scr=A('MULTIPLY',A('MAXIMUM',t.step(s1,.71,.76),t.step(s2,.72,.77)),t.step(t.noise(v,.06,3),.42,.6))
    col=t.mix(A('MULTIPLY',scr,.26),col,(.27,.265,.26))
    ro=t.mf(band,t.mf(t.noise(v,.5,7,.7),.30,.66),t.mf(pat,.50,.20));ro=t.mf(rust,ro,.86) if 0 else t.mf(A('MULTIPLY',A('MULTIPLY',rust,.8),A('SUBTRACT',1.,band)),ro,.86)
    ro=t.mf(hone,ro,.24);ro=t.mf(pit,ro,.8);me=t.mf(band,t.mf(rust,.72,.15),.96);me=t.mf(hone,me,1.);me=t.mf(A('MULTIPLY',pit,.7),me,.2)
    n=t.bump(t.noise(v,1.3,10,.72),.00045,None,t.mf(band,.95,.5));n=t.bump(t.noise(v,.40,7,.66),.0009,n,t.mf(band,.75,.35))
    n=t.bump(A('MULTIPLY',gl,band),.00012,n,.8);n=t.bump(scr,-.00004 if 0 else .00004,n,.5);return t.out(col,ro,me,n)
def mat_iron():
    t=NT('Machete_HammeredIron');v=t.mm();A=t.ma;hi=t.attr('high');pit=t.attr('pits');cr=t.attr('crev')
    f=t.noise(v,.8,9,.7);p=t.noise(v,.16,7,.66)
    c=t.mix(t.step(p,.36,.64),(.022,.023,.026),(.052,.054,.058));c=t.mix(A('MULTIPLY',t.step(f,.5,.78),.3),c,(.085,.086,.088))
    w=A('MULTIPLY',t.step(A('ADD',A('MULTIPLY',hi,.45),A('MULTIPLY',t.noise(v,.28,8,.72),.9)),.88,1.06),.8);c=t.mix(w,c,(.25,.247,.24))
    r=A('MULTIPLY',t.step(A('ADD',A('MULTIPLY',cr,.40),t.noise(v,.22,7,.7)),.80,1.02),.75);c=t.mix(r,c,t.mix(f,(.050,.022,.013),(.16,.07,.036)))
    c=t.mix(A('MULTIPLY',pit,.6),c,(.020,.018,.016))
    ro=t.mf(w,t.mf(f,.26,.56),.20);ro=t.mf(r,ro,.85);me=t.mf(r,1.,.1)
    n=t.bump(t.noise(v,1.2,9,.66),.00022,None,.7);n=t.bump(t.noise(v,.4,5,.55),.0008,n,.5);return t.out(c,ro,me,n)
def mat_wood():
    t=NT('Machete_WeatheredWood');v=t.mm();A=t.ma;ck=t.attr('crack');we=t.attr('wear');gr=t.attr('grime')
    # solid wood: growth rings around a slightly tilted pith line outside the handle
    wn=t.n('ShaderNodeTexNoise');t.put(wn.inputs['Vector'],t.mm((1,1,.22)));wn.inputs['Scale'].default_value=.05;wn.inputs['Detail'].default_value=3
    wv=t.n('ShaderNodeVectorMath',operation='MULTIPLY_ADD');t.put(wv.inputs[0],wn.outputs[1]);wv.inputs[1].default_value=(9,9,0);t.put(wv.inputs[2],v);wv=wv.outputs[0]
    mp=t.n('ShaderNodeMapping');t.put(mp.inputs[0],wv);mp.inputs[1].default_value=(24,30,0);mp.inputs[2].default_value=(.05,.035,0)
    sx=t.n('ShaderNodeSeparateXYZ');t.put(sx.inputs[0],mp.outputs[0]);rad=A('SQRT',A('ADD',A('MULTIPLY',sx.outputs[0],sx.outputs[0]),A('MULTIPLY',sx.outputs[1],sx.outputs[1])))
    fr=A('FRACT',A('DIVIDE',rad,2.7));late=A('MULTIPLY',t.step(fr,.25,.86),t.step(fr,1.,.93))
    st=lambda a,b,d=5,r=.6:t.noise(t.mm((a,a,b),wv),1.,d,r)
    f1=st(2.4,.045,6,.65);f2=st(.75,.018,5,.6);pore=A('MULTIPLY',t.step(st(2.6,.075,3,.6),.58,.72),t.mf(t.step(fr,.8,.3),.45,1.))
    c=t.mix(t.step(f2,.33,.67),(.058,.034,.023),(.128,.079,.053));c=t.mix(A('MULTIPLY',late,.55),c,(.058,.029,.018));c=t.mix(A('MULTIPLY',t.step(f1,.48,.70),.55),c,(.172,.118,.086))
    # weathering to silver grey
    wp=A('ADD',A('MULTIPLY',we,.48),A('ADD',A('MULTIPLY',st(.14,.035,7,.68),.62),A('MULTIPLY',f1,.38)))
    g=t.step(A('ADD',wp,A('MULTIPLY',A('SUBTRACT',t.noise(v,.22,8,.72),.5),.75)),.46,.84);grey=t.mix(t.step(f1,.36,.62),(.092,.079,.070),(.225,.200,.180));c=t.mix(A('MULTIPLY',g,.82),c,grey)
    dk=t.step(A('ADD',st(.10,.03,7,.7),A('MULTIPLY',A('SUBTRACT',f1,.5),.4)),.56,.72);c=t.mix(A('MULTIPLY',dk,.55),c,(.040,.026,.018))      # hand oil and soot
    c=t.mix(A('MULTIPLY',pore,.6),c,(.022,.013,.009))
    hc=A('MULTIPLY',t.step(st(1.25,.020,5,.62),.375,.30),t.step(t.noise(v,.07,3),.36,.56));allc=A('MAXIMUM',A('MULTIPLY',hc,.8),t.step(ck,.12,.6))
    c=t.mix(allc,c,(.010,.007,.005))
    gm=t.step(A('ADD',A('MULTIPLY',gr,.75),A('MULTIPLY',t.noise(v,.9,6,.75),.55)),.58,.80);c=t.mix(A('MULTIPLY',gm,.9),c,t.mix(t.noise(v,1.6,4,.7),(.012,.010,.006),(.075,.068,.034)))
    ro=t.mf(f1,.62,.86);ro=t.mf(A('MULTIPLY',dk,.7),ro,.46);ro=t.mf(gm,ro,.95)
    n=t.bump(f1,.00045,None,.75);n=t.bump(t.noise(t.mm((1,1,.16),wv),3.,4,.6),.00010,n,.6);n=t.bump(A('MAXIMUM',allc,A('MULTIPLY',pore,.6)),-.00035,n,.8) if 0 else t.bump(A('SUBTRACT',1.,A('MAXIMUM',allc,A('MULTIPLY',pore,.6))),.0004,n,.8)
    n=t.bump(A('MULTIPLY',gm,t.noise(v,1.1,5,.7)),.0006,n,.7);return t.out(c,ro,0.,n,.4)
B.data.materials.append(mat_blade());HND.data.materials.append(mat_wood());iron=mat_iron()
for r in(R1,R2,R3): r.data.materials.append(iron)

# ---------- SHOWCASE SET (objects named Set*) ----------
SET=bpy.data.collections.new('Set');S.collection.children.link(SET)
tilt=math.atan((22.35-.45)/515)                                   # rests on the front collar and the tip
M=Matrix.Rotation(math.radians(-28),4,'Z')@Matrix.Rotation(-tilt,4,'Y')@Matrix(((0,0,1,0),(0,1,0,0),(-1,0,0,0),(0,0,0,1)))
M=Matrix.Translation(-(M@Vector((0,0,.16))))@M
def lowz(o):
    c=np.empty(len(o.data.vertices)*3,'f');o.data.vertices.foreach_get('co',c);return float((c.reshape(-1,3)@np.array(M.to_3x3())[2]).min()+M.translation.z)
low=min(lowz(o) for o in(B,R1,R3,HND));M=Matrix.Translation((0,0,-low-.0001))@M;ROOT.matrix_world=M
def ground():
    me=bpy.data.meshes.new('Set_Ground');s=3.;me.from_pydata([(-s,-s,0),(s,-s,0),(s,s,0),(-s,s,0)],[],[(0,1,2,3)]);o=bpy.data.objects.new('Set_Ground',me);SET.objects.link(o)
    t=NT('Set_Slate');v=t.mm();A=t.ma;a=t.noise(v,.012,10,.72);b=t.noise(v,.06,9,.7);c=t.mix(t.step(a,.35,.66),(.024,.0228,.0222),(.038,.0358,.0335));c=t.mix(A('MULTIPLY',t.step(b,.5,.72),.5),c,(.070,.066,.061))
    n=t.bump(t.noise(v,.02,8,.6),.006,None,.5);n=t.bump(t.noise(v,.35,9,.7),.0016,n,.8);pk=t.step(t.noise(v,.13,6,.6),.36,.31);c=t.mix(A('MULTIPLY',pk,.6),c,(.020,.019,.018));n=t.bump(A('SUBTRACT',1.,pk),.0012,n,.8);me.materials.append(t.out(c,t.mf(b,.5,.85),0.,n,.4))
ground()
def area(nm,loc,e,sx,sy,col,tgt=(0,0,.02)):
    l=bpy.data.lights.new(nm,'AREA');l.shape='RECTANGLE';l.size=sx;l.size_y=sy;l.energy=e;l.color=col;o=bpy.data.objects.new(nm,l);o.location=loc;o.rotation_euler=(Vector(tgt)-Vector(loc)).to_track_quat('-Z','Y').to_euler();SET.objects.link(o)
area('Set_Key',(-1.15,.10,.62),34,.45,.45,(1,.92,.82));area('Set_Rim',(.45,1.15,.50),9,1.3,.10,(.82,.90,1));area('Set_Fill',(.5,-1.3,1.2),7,1.2,.8,(.9,.95,1))
area('Set_Top',(.30,.95,1.15),11,1.5,.40,(.93,.96,1),(.12,0,.02))
w=bpy.data.worlds.new('Set_World');S.world=w
if w.node_tree is None: w.use_nodes=True
bg=next(n for n in w.node_tree.nodes if n.type=='BACKGROUND');bg.inputs[0].default_value=(.45,.52,.62,1);bg.inputs[1].default_value=.12
def cam(nm,loc,tgt,lens,fs,foc=None):
    c=bpy.data.cameras.new(nm);c.lens=lens;c.clip_start=.01;o=bpy.data.objects.new(nm,c);o.location=loc;o.rotation_euler=(Vector(tgt)-Vector(loc)).to_track_quat('-Z','Y').to_euler();SET.objects.link(o)
    c.dof.use_dof=True;c.dof.aperture_fstop=fs;c.dof.focus_distance=(Vector(foc or tgt)-Vector(loc)).length;return o
W=lambda x,y,z:ROOT.matrix_world@Vector((x/1000,y/1000,z/1000))
S.camera=cam('Set_Cam_Hero',(-.10,-.80,.95),W(0,-4,166),60,11)
bpy.context.view_layer.update();_pts=[c for q in((-22,-42,-214),(22,-42,-200),(-22,8,-214),(22,8,-214),(0,19,541),(0,-25,380),(0,19,380)) for c in W(*q)]
_l,_=S.camera.camera_fit_coords(bpy.context.evaluated_depsgraph_get(),_pts);_f=S.camera.matrix_world.to_quaternion()@Vector((0,0,1));S.camera.location=_l+_f*.09;S.camera.data.dof.focus_distance=(W(0,0,100)-S.camera.location).length
g=W(22,0,0);cam('Set_Cam_Handle',g+Vector((-.10,-.22,.17)),W(0,-5,-35),50,16,W(20,-5,-10))
g=W(3,0,470);cam('Set_Cam_Tip',g+Vector((.02,-.20,.17)),W(0,0,455),50,16)
S.view_settings.exposure=.12;S.render.engine='CYCLES';S.cycles.samples=128;S.cycles.use_denoising=True;S.cycles.use_adaptive_sampling=True;S.render.resolution_x,S.render.resolution_y=1920,1080;S.view_settings.view_transform='AgX';S.view_settings.look='AgX - Medium High Contrast' 
S.unit_settings.system='METRIC';S.unit_settings.length_unit='MILLIMETERS'
bpy.ops.wm.save_as_mainfile(filepath=os.path.abspath(OUT),compress=True);print('SAVED',OUT)
