"""Step 1 of the hero export: swap the 64-bone Unity rig of the realistic Calvin for MakeHuman's 137-bone "default_no_toes" skeleton.
blender -b <character_final.blend> --python-exit-code 1 -P hero_rig.py -- <out.blend>

Everything is left in the rest (A) pose, in world space, with no armature modifiers: the next step (hero_export.py) reads the meshes and
the MPFB weights from here and does the posing and fitting in numpy.
"""
import bpy, sys, json
from bl_ext.blender_org.mpfb.services.humanservice import HumanService

out_path = sys.argv[sys.argv.index("--") + 1]
old = bpy.data.objects["Rig"]
if old.animation_data:
    old.animation_data.action = None
for pb in old.pose.bones:
    pb.matrix_basis.identity()
bpy.context.view_layer.update()

# free every object of the old rig, keeping where it is; drop the old deform modifiers and weights
for ob in list(bpy.data.objects):
    if ob.parent == old:
        mw = ob.matrix_world.copy()
        ob.parent = None
        ob.parent_type = 'OBJECT'
        ob.matrix_world = mw
    for m in list(getattr(ob, "modifiers", [])):
        if m.type == 'ARMATURE':
            ob.modifiers.remove(m)
    if ob.type == 'MESH':
        for g in list(ob.vertex_groups):
            if g.name.startswith("mixamorig:"):
                ob.vertex_groups.remove(g)
bpy.data.objects.remove(old)
bpy.context.view_layer.update()

body = bpy.data.objects["Body"]
bpy.ops.object.select_all(action='DESELECT')
bpy.context.view_layer.objects.active = body
body.select_set(True)
rig = HumanService.add_builtin_rig(body, "default_no_toes", import_weights=True)
rig.name = "Hero"
rig.data.name = "Hero"
bpy.context.view_layer.update()
# the body stays put in the world (MPFB parents it to the new rig)
mods = [m for m in body.modifiers if m.type == 'ARMATURE']
for m in mods:
    body.modifiers.remove(m)

mw = rig.matrix_world
bones = {b.name: [[round(v, 4) for v in mw @ b.head_local], [round(v, 4) for v in mw @ b.tail_local], b.parent.name if b.parent else None]
         for b in rig.data.bones}
names = set(bones)
have = {g.name for g in body.vertex_groups}
weighted = sorted(n for n in names if n in have)
print("HERO bones", len(bones), "weighted on the body", len(weighted), "no weights:", sorted(names - have))
print("HEROJOINTS" + json.dumps(bones))
bpy.ops.wm.save_as_mainfile(filepath=out_path)
print("saved", out_path)
