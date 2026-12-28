# Preview shots of the park kit (parkkit.py): each piece on its own -> renders/park-<piece>.png. usage: blender -b --factory-startup --python renderpark.py   (env ONLY=marti,bust; LEVEL=1; OUT=<dir>)
import bpy, sys, os, math
from mathutils import Vector
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
import parkkit as K
for o in list(bpy.data.objects): bpy.data.objects.remove(o)
OUT, L, only = os.environ.get('OUT', os.path.join(HERE, 'renders')), int(os.environ.get('LEVEL', '0')), [v for v in os.environ.get('ONLY', '').split(',') if v]
sc = bpy.context.scene; sc.render.engine = 'BLENDER_WORKBENCH'; sc.render.resolution_x = sc.render.resolution_y = 480; sc.view_settings.view_transform = 'Standard'
sh = sc.display.shading; sh.light = 'STUDIO'; sh.color_type = 'MATERIAL'; sh.show_cavity = True; sh.cavity_type = 'BOTH'; sh.show_shadows = True; sc.display.light_direction = (0.5, 0.4, 0.75)
cam = bpy.data.objects.new('c', bpy.data.cameras.new('c')); sc.collection.objects.link(cam); sc.camera = cam; cam.data.lens = 60
for name, fn in K.PIECES:
    if only and name not in only: continue
    k = K.Kit(L); fn(k); obs = []; pts = []
    for (mat, col), mb in k.mb.items():
        m = bpy.data.materials.new('m'); m.diffuse_color = (*col, 1)
        ob = mb.build({mat: m}, angle=40); obs.append(ob); pts += [Vector(v) for v in mb.v if v[2] > -0.05]
    lo, hi = (Vector(tuple(f(p[i] for p in pts) for i in range(3))) for f in (min, max)); c = (lo + hi) / 2; r = (hi - lo).length / 2
    d = Vector((0.55, -1, 0.42)).normalized(); cam.location = c + d * r * 3.7; cam.rotation_euler = (-d).to_track_quat('-Z', 'Y').to_euler(); cam.data.clip_end = 500
    sc.render.filepath = os.path.join(OUT, f'park-{name}.png'); bpy.ops.render.render(write_still=True)
    for o in obs: bpy.data.objects.remove(o)
