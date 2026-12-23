"""All of Calvin's clips, from the keys (clips_*.py) to the game:
    blender -b --factory-startup -P tools/people/anim/build.py -- [out .blend]
bakes every clip, writes it as an Action on Calvin's armature (or the other man's: rig 'people') in a .blend that can be opened and changed by hand, and
exports assets/people/calvin.anim.bin from those actions. To export again from a .blend changed by hand:
    blender -b calvin_anims.blend -P tools/people/anim/build.py -- export"""
import sys, os, time
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
import bpy, stage, skel, importlib
OUT = os.path.normpath(os.path.join(HERE, '..', '..', '..', 'assets', 'people', 'calvin.anim.bin'))
arg = sys.argv[sys.argv.index('--') + 1] if '--' in sys.argv and len(sys.argv) > sys.argv.index('--') + 1 else None
cal, ppl = skel.calvin(), skel.people()
if arg == 'export':
    stage.export({cal.name: (cal, bpy.data.objects['Calvin']), ppl.name: (ppl, bpy.data.objects['People'])}, OUT); sys.exit(0)
t0 = time.time(); stage.clean()
arms = {cal.name: (cal, stage.character(cal, 1)), ppl.name: (ppl, stage.armature(ppl, 'People'))}
for _, a in arms.values(): a['size'] = 1.0
first = None
for m in ('clips_move', 'clips_fight', 'clips_combat', 'clips_blade', 'clips_car', 'clips_fall', 'clips_bike', 'clips_stealth', 'clips_stealth2'):
    if not os.path.exists(os.path.join(HERE, m + '.py')): continue
    for a in importlib.import_module(m).build(cal, ppl):
        act = stage.write_action(arms[a.sk.name][1], a.sk, a, a.bake())
        if a.name == 'idle': first = act
    print(m, round(time.time() - t0, 1), 's')
stage.export(arms, OUT)
if arg:
    ob = arms[cal.name][1]; ob.animation_data_create(); ob.animation_data.action = first; ob.animation_data.action_slot = first.slots[0]
    bpy.context.scene.render.fps = 30; bpy.context.scene.frame_end = int(first.frame_end); bpy.ops.wm.save_as_mainfile(filepath=os.path.abspath(arg), compress=True)
print('done', round(time.time() - t0, 1), 's')
