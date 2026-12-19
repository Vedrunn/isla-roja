# The machete for the game: a light copy cut from the rows and columns of the detailed model (build_machete.py), with its materials baked into one
# texture set. blender -b --factory-startup machete.blend --python bake_game.py -- <assets/guns folder>
# Writes machete.bin (IRM1, see src/meshbin.js; cm, blade along +x, spine +y, the side we see +z), machete_diff / _nor / _arm.jpg (2048 x 1024).
import bpy,sys,struct,os,numpy as np
from mathutils import Matrix
OUT=sys.argv[sys.argv.index('--')+1];W,H=2048,1024;PX=4.0       # texels a millimetre
S=bpy.context.scene;bpy.data.objects['Machete_ROOT'].matrix_world=Matrix.Identity(4);bpy.context.view_layer.update()
def grid(name,nu):
    me=bpy.data.objects[name].data;c=np.empty(len(me.vertices)*3,'f');me.vertices.foreach_get('co',c);c=c.reshape(-1,3).astype(float)*1000
    return c[:(len(c)//nu)*nu].reshape(-1,nu,3)
def soft(P,a,b):                                                  # (the low model must not pick up single cracks and pits)
    r=0;n=0
    for i in range(-a,a+1):
        for j in range(-b,b+1): q=np.take(P,np.clip(np.arange(len(P))+i,0,len(P)-1),0);r=r+np.roll(q,j,1);n+=1
    return r/n
def low(name,P,rows,cols,x0,y0,along,fan=(False,False),dens=1.,length=None):
    """along: the rows go along u. UV by arc length, so the texels are even."""
    Q=P[np.ix_(rows,cols)];nr,nc=Q.shape[:2];C=np.concatenate([Q,Q[:,:1]],1)
    d=np.linalg.norm(np.diff(C,axis=1),axis=2);arc=np.concatenate([[0],np.cumsum(d.max(0))]);
    e=np.linalg.norm(np.diff(Q,axis=0),axis=2);run=np.concatenate([[0],np.cumsum(np.median(e,axis=1))])
    if length: run=run*length/run[-1]
    k=PX*dens
    uv=(lambda i,j:((x0+run[i]*k)/W,(y0+arc[j]*k)/H)) if along else (lambda i,j:((x0+arc[j]*k)/W,(y0+run[i]*k)/H))
    V=[tuple(v/1000) for v in Q.reshape(-1,3)];F=[];U=[]
    for i in range(nr-1):
        for j in range(nc):
            n=(j+1)%nc;F.append((i*nc+j,i*nc+n,(i+1)*nc+n,(i+1)*nc+j));U+=[uv(i,j),uv(i,j+1),uv(i+1,j+1),uv(i+1,j)]
    for end,i in((0,0),(1,nr-1)):
        if fan[end]:                                              # a flat end: its own round patch
            cx,cy=fan[end];c=Q[i].mean(0);V.append(tuple(c/1000));m=len(V)-1;pt=lambda q:((cx+(q[0]-c[0])*k)/W,(cy+(q[1]-c[1])*k)/H)
            for j in range(nc):
                n=(j+1)%nc;F.append((i*nc+j,i*nc+n,m));U+=[pt(Q[i,j]),pt(Q[i,n]),pt(c)]
    print('LOW',name,len(F),'px',round(run[-1]*k),'x',round(arc[-1]*k),'at',x0,y0)
    me=bpy.data.meshes.new('low_'+name);me.from_pydata(V,[],F);me.uv_layers.new(name='UVMap').data.foreach_set('uv',np.array(U,'f').ravel());me.update()
    import bmesh
    bm=bmesh.new();bm.from_mesh(me);c=np.mean(V,0);out=sum((f.calc_center_median()-type(f.normal)(c)).dot(f.normal)*f.calc_area()*(abs(f.normal.z)<.6) for f in bm.faces)
    if out<0: bmesh.ops.reverse_faces(bm,faces=bm.faces)
    bmesh.ops.triangulate(bm,faces=bm.faces);bm.to_mesh(me);bm.free();me.shade_smooth();o=bpy.data.objects.new('low_'+name,me);S.collection.objects.link(o);return o
li=lambda a,b,n:[int(round(v)) for v in np.linspace(a,b,n)]
B=grid('Machete_Blade',237);sd=[0,6,20,34,40,46,60,84,107,111,115,118];cols=sd+[236-i for i in sd[:-1][::-1]]
blade=low('Machete_Blade',B,[0,2,4]+li(40,1104,44)+li(1112,len(B)-1,26),cols,12,10,True)
P=grid('Machete_Handle',420);PS=soft(P,4,5);PS[:46]=P[:46];hc=li(0,420,31)[:-1]
handle=low('Machete_Handle',PS,[34,43,45,48,52,60]+li(76,725,46)+[745,770,790,796,801],hc,12,430,True,fan=((1330,520),(1330,700)))
def ring(name,rows,y): G=grid(name,460);return low(name,G,rows,li(0,460,33)[:-1],1460,y,False)
R=[ring('Machete_Collar_1',li(0,66,11),430),ring('Machete_Collar_2',li(0,66,11),570),ring('Machete_Band_Rear',[78,0,4,8,13,25,37,49,60,65,69,73,74],690)]
LOW=[blade,handle]+R
# ---------------------------------------------------------------- the bake
S.render.engine='CYCLES';S.cycles.device='CPU';S.cycles.use_denoising=False;b=S.render.bake;b.use_selected_to_active=True;b.cage_extrusion=.0016;b.max_ray_distance=.005;b.margin=10;b.use_clear=False
for o in S.objects: o.hide_render=o.name.startswith('Set')
img={k:bpy.data.images.new('b_'+k,W,H,float_buffer=False) for k in('diff','nor','arm')}
for k in('nor','arm'): img[k].colorspace_settings.name='Non-Color'
img['diff'].generated_color=(.05,.045,.04,1);img['nor'].generated_color=(.5,.5,1,1);img['arm'].generated_color=(1,.6,.5,1)
bm_=bpy.data.materials.new('bake');t=bm_.node_tree
if t is None: bm_.use_nodes=True;t=bm_.node_tree
tn=t.nodes.new('ShaderNodeTexImage');t.nodes.active=tn
for o in LOW: o.data.materials.append(bm_)
mats=[m for m in bpy.data.materials if m.name.startswith('Machete_')];em={}
for m in mats:
    nt=m.node_tree;p=next(n for n in nt.nodes if n.type=='BSDF_PRINCIPLED');out=next(n for n in nt.nodes if n.type=='OUTPUT_MATERIAL');e=nt.nodes.new('ShaderNodeEmission');cc=nt.nodes.new('ShaderNodeCombineColor');cc.inputs[0].default_value=1
    def take(sock,dst):
        if sock.links: nt.links.new(sock.links[0].from_socket,dst)
        else: dst.default_value=sock.default_value
    take(p.inputs['Roughness'],cc.inputs[1]);take(p.inputs['Metallic'],cc.inputs[2]);em[m]=(nt,p,out,e,cc)
def go(kind):
    for m,(nt,p,out,e,cc) in em.items():
        if kind=='nor': nt.links.new(p.outputs[0],out.inputs[0]);continue
        nt.links.new(p.inputs['Base Color'].links[0].from_socket if kind=='diff' else cc.outputs[0],e.inputs[0]);nt.links.new(e.outputs[0],out.inputs[0])
    tn.image=img[kind];S.cycles.samples=6 if kind=='nor' else 4
    for l in LOW:
        bpy.ops.object.select_all(action='DESELECT');h=bpy.data.objects[l.name[4:]];h.select_set(True);l.select_set(True);bpy.context.view_layer.objects.active=l
        bpy.ops.object.bake(type='NORMAL' if kind=='nor' else 'EMIT')
    im=img[kind];im.filepath_raw=os.path.join(OUT,f'machete_{kind}.jpg');im.file_format='JPEG';S.render.image_settings.quality=93;im.save(quality=93);print('BAKED',kind)
if 'nobake' not in sys.argv:
    for k in('diff','arm','nor'): go(k)
# ---------------------------------------------------------------- the mesh
VV,NN,UU,II={},[],[],[];pos=[]
for o in LOW:
    me=o.data;uv=me.uv_layers[0].data
    for tri in me.polygons:
        for li_ in tri.loop_indices:
            v=me.loops[li_].vertex_index;u=uv[li_].uv;key=(o.name,v,round(u[0],5),round(u[1],5))
            if key not in VV: c=me.vertices[v].co;n=me.vertices[v].normal;VV[key]=len(VV);pos.append((c.z*100,c.y*100,-c.x*100));NN.append((n.z,n.y,-n.x));UU.append(tuple(u))
            II.append(VV[key])
with open(os.path.join(OUT,'machete.bin'),'wb') as f:
    f.write(b'IRM1'+struct.pack('<III',len(pos),len(II),1)+struct.pack('<III',0,len(II),0));f.write(np.array(pos,'<f4').tobytes());f.write(np.array(NN,'<f4').tobytes());f.write(np.array(UU,'<f4').tobytes());f.write(np.array(II,'<u4').tobytes())
print('MESH verts',len(pos),'tris',len(II)//3,'bounds cm',np.min(pos,0).round(1),np.max(pos,0).round(1))
