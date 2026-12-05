# Renders previews of the Capitolio (Workbench, fast) from the photographs' viewpoints, for checking the model by eye.
import bpy, math, os
from mathutils import Vector

OUT = os.environ.get('CAP_PREVIEW', r'C:\Users\Solevski\AppData\Local\Temp\claude\s\543600397650\scratchpad')
sc = bpy.context.scene
sc.render.engine = 'BLENDER_WORKBENCH'
sh = sc.display.shading
sh.light = 'STUDIO'; sh.color_type = 'MATERIAL'; sh.show_shadows = True; sh.show_cavity = True; sh.cavity_type = 'BOTH'
sh.show_object_outline = False
sc.display.shadow_focus = 0.9
sc.render.resolution_x, sc.render.resolution_y = 1400, 900
sc.render.film_transparent = False
w = sc.world or bpy.data.worlds.new('W'); sc.world = w; w.color = (0.45, 0.62, 0.85)
cam = bpy.data.objects.get('PrevCam')
if not cam:
    cam = bpy.data.objects.new('PrevCam', bpy.data.cameras.new('PrevCam')); sc.collection.objects.link(cam)
sc.camera = cam
cam.data.lens = 35; cam.data.clip_end = 3000
VIEWS = {
    'front34': ((150, -170, 70), (5, 20, 30)),      # like the aerial photograph: from the front, off to one side, above
    'front': ((0, -190, 14), (0, 0, 40)),           # down the axis from the street
    'side': ((-190, -60, 25), (0, 20, 35)),         # the hemicycle end and the garden side
    'back': ((-140, 200, 60), (0, 30, 30)),
}
done = []
for name, (eye, at) in VIEWS.items():
    cam.location = eye
    d = Vector(at) - Vector(eye)
    cam.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()
    sc.render.filepath = os.path.join(OUT, f'cap_{name}.png')
    bpy.ops.render.render(write_still=True)
    done.append(sc.render.filepath)
result = {'files': done}
