"""Round trip: three test poses through Blender's action and back, with the joint positions Blender shows, to compare with the game's."""
import sys, os, json; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy, stage, skel, kit
from skel import *; from mathutils import Vector
out = sys.argv[sys.argv.index('--') + 1]
stage.clean(); sk = skel.calvin(); arm = stage.character(sk, 1); arm['size'] = 1.0
a = kit.Actor(sk, 'test', 2 / 30)
a.bake = None
R = lambda **k: {n: skel.Er(*v) for n, v in k.items()}
DRIVE = R(Spine=(-.07, 0, 0), LeftUpperArm=(-.85, -.12, .08), RightUpperArm=(-.85, .12, -.08), LeftForearm=(-.55, 0, 0), RightForearm=(-.55, 0, 0), LeftThigh=(-1.45, 0, .05), RightThigh=(-1.45, 0, -.05), LeftShin=(.75, 0, 0), RightShin=(.75, 0, 0))
GUARD = R(Hips=(0, -.28, 0), Spine=(.15, 0, 0), Chest=(.05, -.14, 0), Head=(.14, .32, 0), LeftUpperArm=(-.95, -.3, .22), LeftForearm=(-1.95, 0, 0), RightUpperArm=(-.85, .5, -.2), RightForearm=(-2.1, 0, 0), LeftThigh=(-.4, .06, .12), LeftShin=(.4, 0, 0))
fr = []
for i, (q, h) in enumerate(((DRIVE, (0, .96, 0)), (GUARD, (.1, .9, .2)), (GUARD | DRIVE, (-.3, .5, .4)))):
    fr.append(dict(q={n: q.get(n, Quaternion()) for n in sk.names[:21]}, hips=h, f={s: kit.SHAPES[('relax', 'grip', 'fist')[i]] for s in 'LR'}, jaw=0, k=1))
act = stage.write_action(arm, sk, a, fr)
arm.animation_data_create(); arm.animation_data.action = act; arm.animation_data.action_slot = act.slots[0]
res = []
for i in range(3):
    bpy.context.scene.frame_set(i + 1); dg = bpy.context.evaluated_depsgraph_get(); e = arm.evaluated_get(dg)
    P = {b.name: [round(x, 5) for x in (b.head.x, b.head.z, -b.head.y)] for b in e.pose.bones}
    R_, P_ = sk.fk(sk.follow(dict(fr[i]['q']), fr[i]['f']), fr[i]['hips'])
    err = max((Vector(P[n]) - P_[j]).length for j, n in enumerate(sk.names)); print("KIT vs BLENDER frame", i, "max error mm", round(err * 1000, 3)); res.append(P)
stage.export({'calvin': (sk, arm)}, os.path.join(out, 'test.anim.bin')); json.dump(res, open(os.path.join(out, 'test.json'), 'w'))
