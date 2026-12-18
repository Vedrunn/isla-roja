"""Quick look at the exported level 0 (vertex colours, flat studio light): front, side, back and close-ups of the head and the right hand.
blender -b hero_lod0.blend --python-exit-code 1 -P hero_preview.py -- <out dir>"""
import bpy, sys, os, math
from mathutils import Vector

out = sys.argv[sys.argv.index("--") + 1]
os.makedirs(out, exist_ok=True)
sc = bpy.context.scene
hero = bpy.data.objects["Hero_LOD0"]
for ob in sc.objects:
    ob.hide_render = ob is not hero
sc.render.engine = 'BLENDER_WORKBENCH'
sh = sc.display.shading
sh.light = 'STUDIO'; sh.color_type = 'VERTEX'; sh.show_cavity = False; sh.show_shadows = False
sc.display_settings.display_device = 'sRGB'
sc.view_settings.view_transform = 'Standard'
sc.render.resolution_x, sc.render.resolution_y = 720, 1080
sc.render.film_transparent = False
sc.world.color = (0.25, 0.25, 0.25) if sc.world else None
cam_data = bpy.data.cameras.new("pv"); cam = bpy.data.objects.new("pv", cam_data); sc.collection.objects.link(cam); sc.camera = cam


def shot(name, loc, target, ortho=None, lens=50, res=(720, 1080)):
    sc.render.resolution_x, sc.render.resolution_y = res
    cam.location = Vector(loc)
    cam.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
    if ortho:
        cam_data.type = 'ORTHO'; cam_data.ortho_scale = ortho
    else:
        cam_data.type = 'PERSP'; cam_data.lens = lens
    sc.render.filepath = os.path.join(out, name + ".png")
    bpy.ops.render.render(write_still=True)


shot("front", (0, -5, 0.9), (0, 0, 0.9), ortho=2.0)
shot("side", (5, 0, 0.9), (0, 0, 0.9), ortho=2.0)
shot("back", (0, 5, 0.9), (0, 0, 0.9), ortho=2.0)
shot("head", (0.25, -0.75, 1.62), (0, 0, 1.58), lens=85, res=(800, 800))
shot("hand", (-0.55, -0.35, 0.85), (-0.26, -0.05, 0.85), lens=85, res=(800, 800))
shot("belt", (0.9, 0.9, 1.05), (0, 0, 0.97), lens=60, res=(800, 800))
shot("beltR", (-0.8, -0.5, 1.0), (-0.08, 0, 0.97), lens=70, res=(800, 800))
shot("beltB", (-0.7, 0.8, 1.0), (-0.08, 0, 0.97), lens=70, res=(800, 800))
shot("beltTop", (-0.25, 0.75, 1.45), (0, 0.08, 0.97), lens=60, res=(800, 800))
shot("hair", (0.45, 0.35, 1.95), (0, 0, 1.62), lens=70, res=(800, 800))
shot("hairfront", (-0.3, -0.75, 1.75), (0, 0, 1.64), lens=85, res=(800, 800))
print("previews in", out)
