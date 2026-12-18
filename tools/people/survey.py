"""Print what the hero .blend holds (objects, parents, materials, vertex counts, rig joints in rest pose)."""
import bpy, json

arm = bpy.data.objects["Rig"]
arm.animation_data.action = None
for pb in arm.pose.bones:
    pb.matrix_basis.identity()
bpy.context.view_layer.update()
out = {"objects": [], "bones": {}}
for ob in bpy.data.collections["Character"].all_objects:
    d = dict(name=ob.name, type=ob.type, parent=ob.parent.name if ob.parent else None, pbone=ob.parent_bone or None,
             mats=[m.name for m in getattr(ob.data, "materials", []) if m], mods=[m.type for m in getattr(ob, "modifiers", [])])
    if ob.type == 'MESH':
        d["verts"] = len(ob.data.vertices)
        d["groups"] = len(ob.vertex_groups)
    if ob.type == 'CURVES':
        d["curves"] = len(ob.data.curves)
    out["objects"].append(d)
mw = arm.matrix_world
for b in arm.data.bones:
    out["bones"][b.name] = [[round(v, 4) for v in (mw @ b.head_local)], [round(v, 4) for v in (mw @ b.tail_local)],
                            b.parent.name if b.parent else None]
print("SURVEY" + json.dumps(out))
