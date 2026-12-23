"""The unarmed combat set, on top of clips_fight.py (the guard loop, jab, cross, left hook, uppercut and the kicks). Named for the library:

    COMBAT_Stance_Enter / _Exit     from standing into the guard and back out of it
    COMBAT_Punch_Heavy              a loaded overhand right: weight back, step in, the hip through, the fist over the top
    COMBAT_Hook_Right               the rear hook: the right heel turns out, the hips drive, the elbow comes up level with the fist
    COMBAT_Block                    the high cover: forearms up by the temples, a blow taken on them, back to the guard
    COMBAT_Block_Hold               the cover held (loop)
    COMBAT_Dodge_Left / _Right      a slip and a step off the line (root motion)
    COMBAT_Hit_Reaction             a punch to the jaw: the head snaps round, the knees take it, the guard comes back
    COMBAT_Stagger                  a heavy blow: three steps back that only just catch him (root motion)
    COMBAT_Knockdown                caught clean: the legs go, seat, back, head (root motion; ends as COMBAT_Recovery starts)
    COMBAT_Recovery                 from flat on his back up into the guard (root motion)
    COMBAT_Move_Forward / _Backward / _Left / _Right    guard footwork, step and drag, made in place like the walks (meta 'stride')

The guard (clips_fight.G) is the first and last pose of every clip that starts and ends in it, so they all chain through it.
Root motion: curves 'rootx' / 'rootz' (metres, the clip's frame: x to his left, z ahead) say how far the clip itself carries him; the game moves the
man by their change and takes it off the hips, so the pose at the end is the guard again on the spot he has reached (meta 'root' = the total)."""
import math
from kit import Actor, SGN, ss, lerp
from clips_fight import G, DOWN, RIDE
from clips_fall import back as lie_back

TAU = 2 * math.pi
GL, GR = G['handL'], G['handR']
# standing at ease: the first key of the idle clip (clips_move.base / idle)
STAND = dict(hips=(-.028, .937, 0), hr=(-1, 3, -2.2), lean=2, bend=1.6, turn=-3, look=(1, 2, 0), armL=(1, 7, -6, 17), armR=(-3, 8, -8, 14), clL=(0, 0), clR=(-2, 0),
             kneeL=14, kneeR=7, f='relax', ik=0, ori=0, wr=(0, 0, 0), plantL=(.125, .045, 14), plantR=(-.095, -.015, -9), pitch=0, lift=0)


def add(p, d): return tuple(a + b for a, b in zip(p, d))


def new(sk, name, dur, alive=.5):
    a = Actor(sk, name, dur); a.alive = alive; a.ride_ref = RIDE; a.key(0, **G); a.key(dur, **G); return a


def root(a, xs=None, zs=None):
    """Root motion keys (t, metres) for x and z; meta 'root' is where it ends."""
    for c, ks in (('rootx', xs), ('rootz', zs)):
        a.curve(c, ks or [(0, 0), (a.dur, 0)])
    a.meta['root'] = [round((xs or [(0, 0)])[-1][1], 3), round((zs or [(0, 0)])[-1][1], 3)]
    return a


def shifted(dx=0.0, dz=0.0):
    """The guard moved by (dx, dz) over the ground."""
    g = dict(G)
    g['hips'] = add(G['hips'], (dx, 0, dz)); g['handL'] = add(GL, (dx, 0, dz)); g['handR'] = add(GR, (dx, 0, dz))
    g['plantL'] = add(G['plantL'], (dx, dz, 0)); g['plantR'] = add(G['plantR'], (dx, dz, 0))
    return g


# ---------------------------------------------------------------- into the guard and out of it
def stance_enter(sk):
    """Standing to the guard: the weight onto the left leg, the right foot back and turned out, the hips sink and turn, the fists come up to the chin."""
    a = Actor(sk, 'COMBAT_Stance_Enter', .6); a.alive = .5
    a.key(0, **STAND)
    a.key(.10, hips=(.012, .928, .004), hr=(0, 1, 1.5), bend=-1, look=(3, 2, 0))                          # the weight goes over the left foot
    a.step('R', .08, .32, -.125, -.21, -50, lift=.045, heel=10, strike=20)                                   # (backwards: down on the ball)
    a.step('L', .28, .44, .105, .20, -12, lift=.025, heel=6, strike=-2)
    a.key(.30, hips=(.004, .900, -.012), hr=(2, -22, 0), lean=7, bend=0, turn=-5, look=(4, 2, 0), kneeL=10, kneeR=10)
    # the arms: FK hanging -> IK at the guard; the hands are aimed at it from the start of the blend, and close as they rise
    a.key(0, handL=add(GL, (.04, -.10, -.08)), handR=add(GR, (-.04, -.10, -.06)), nL=G['nL'], nR=G['nR'], eL=G['eL'], eR=G['eR'], poleL=G['poleL'], poleR=G['poleR'])
    a.key(.08, ik=0, ori=0, f='relax', cl=(0, 0)); a.key(.36, ik=1, ori=1, cl=G['cl'], handL=add(GL, (0, .015, -.01)), handR=add(GR, (0, .015, -.01)))
    a.key(.24, f=('relax', 'fist', .5)); a.key(.36, f='fist')
    a.key(.60, **G)
    return root(a)


def stance_exit(sk):
    """Out of the guard: the fists open and drop, the right foot comes up beside the left, he straightens."""
    a = Actor(sk, 'COMBAT_Stance_Exit', .7); a.alive = .5
    a.key(0, **G)
    a.key(.06, ik=1, ori=1, f='fist', cl=G['cl'])
    a.key(.20, f=('fist', 'relax', .6), handL=add(GL, (.03, -.12, -.06)), handR=add(GR, (-.03, -.12, -.04)))
    a.key(.34, ik=0, ori=0, f='relax', cl=(0, 0))
    a.key(.12, hips=(.006, .905, .0), hr=(2, -20, 0), lean=6)                                               # the weight onto the front foot
    a.step('R', .14, .40, -.095, -.015, -9, lift=.04, heel=22, strike=-8)
    a.step('L', .36, .52, .125, .045, 14, lift=.02, heel=6, strike=-2)
    a.key(.40, hips=(-.01, .925, .0), hr=(0, -4, 0), lean=3, turn=-3, look=(2, 2, 0))
    a.key(.70, **STAND)
    return root(a)


# ---------------------------------------------------------------- blows
def heavy(sk):
    """A loaded overhand right. Anticipation: the weight rocks back onto the right leg and the right shoulder draws back while the jab hand measures;
    then the front foot steps in, the right heel turns out, the hips and shoulders fire through and the fist comes over the top, a little down onto the
    target. It stays out a beat (the weight is in it), and he steps the front foot back and comes home."""
    a = new(sk, 'COMBAT_Punch_Heavy', 1.0)
    a.key(.20, hips=(-.035, .868, -.085), hr=(2, -46, 0), lean=5, turn=-22, look=(6, 6, 0), clR=(-2, -8),
          handR=GR, rideR=1, eR=(.2, .9, .3), handL=(.075, 1.44, .46), pitchR=4, kneeR=14)
    a.step('L', .20, .36, .105, .36, -8, lift=.03, heel=6, strike=-6)                                       # the step in
    a.key(.07, rideR=1); a.key(.24, handR=add(GR, (-.02, .01, .07)), rideR=1); a.key(.29, handR=add(GR, (-.01, .04, .17)), rideR=1)                                                        # (the fist goes forward first, then over)
    a.key(.38, hips=(.025, .845, .14), hr=(8, 10, 0), lean=17, turn=30, look=(8, -2, 4), clR=(4, 24),
          handR=(.005, 1.50, .93), rideR=0, nR=(.15, -1, .35), eR=(0, .25, 1), handL=GL, rideL=1, nL=G['nL'], eL=G['eL'],
          pitchR=50, plantR=(-.125, -.21, -14), kneeR=2, hard=True)
    a.key(.50, hips=(.03, .842, .155), hr=(8, 12, 0), lean=18, turn=32, clR=(4, 24), handR=(.012, 1.46, .91), nR=(.15, -1, .35), eR=(0, .2, 1),
          handL=GL, rideL=1, pitchR=50, plantR=(-.125, -.21, -14))
    a.key(.72, hips=(.0, .875, .05), hr=(4, -22, 0), lean=10, turn=0, clR=(3, 9), handR=add(GR, (.01, 0, .07)), nR=G['nR'], eR=G['eR'], pitchR=22, plantR=(-.125, -.21, -40), rideL=.3)
    a.key(.85, rideL=0)
    a.step('L', .62, .80, .105, .20, -12, lift=.025, heel=8, strike=0)
    a.lag = {'look': (3.0, .7)}
    return root(a).event(.38, 'hit')


def hook_r(sk):
    """The rear hook. The right hip and shoulder open a little (anticipation), then the right heel turns out and lifts, the hips drive round to the left,
    the elbow comes up level with the fist so the forearm is flat, and the fist sweeps across into the jaw in front of him; it carries on past and the
    shoulder brings it home."""
    a = new(sk, 'COMBAT_Hook_Right', .76)
    a.key(.12, hips=(-.03, .866, -.03), hr=(3, -40, 3), lean=11, turn=-24, look=(5, 6, 0), clR=(2, -6),
          handR=(-.27, 1.37, .20), poleR=(1, -.3, 0), eR=(.1, .5, .9), nR=(.8, -.2, .2), plantR=(-.125, -.21, -48), pitchR=12, rideL=1)
    a.key(.26, hips=(.03, .866, .05), hr=(4, 16, -2), lean=10, turn=30, look=(5, -2, 3), clR=(10, 20),
          handR=(.09, 1.50, .58), poleR=(1, .15, .1), eR=(1, .05, .15), nR=(-.1, -.5, -.9), handL=GL, rideL=1,
          plantR=(-.125, -.21, -4), pitchR=46, pitchL=4, kneeR=-2, hard=True)
    a.key(.35, hips=(.03, .866, .045), hr=(4, 20, -2), turn=36, clR=(10, 16), handR=(.27, 1.48, .43), poleR=(1, .15, .1), eR=(1, .05, -.3), nR=(-.3, -.5, -.8),
          plantR=(-.125, -.21, 0), pitchR=46, rideL=1)
    a.key(.54, hips=(.0, .884, .0), hr=(3, -20, 0), turn=4, handR=add(GR, (0, 0, .06)), poleR=G['poleR'], nR=G['nR'], eR=G['eR'], clR=(3, 8),
          plantR=(-.125, -.21, -36), pitchR=24, pitchL=0, rideL=.4)
    a.key(.66, rideL=0)
    a.lag = {'look': (3.0, .7)}
    return root(a).event(.26, 'hit')


# ---------------------------------------------------------------- defence
COVER = dict(hips=(0, .868, -.035), hr=(4, -26, 0), lean=12, turn=-4, look=(16, 1, 0), cl=(5, 10),
             handL=(.11, 1.50, .31), handR=(-.11, 1.51, .29), eL=(-.04, 1, .18), eR=(.04, 1, .18), nL=(-1, 0, -.25), nR=(1, 0, -.25),
             poleL=(1, -1, .5), poleR=(1, -1, .5), kneeL=13, kneeR=13, pitchR=12)


def block(sk):
    """Up into the cover (forearms by the temples, elbows in front of the ribs, chin down behind the fists), a blow taken on the arms at 0.4 s that drives
    them back into his head and rocks the weight onto the back foot, and back down into the guard."""
    a = new(sk, 'COMBAT_Block', 1.0)
    a.key(.11, **COVER); a.key(.34, **COVER)
    a.key(.40, hips=(0, .874, -.085), lean=5, look=(9, 5, 2), handL=(.12, 1.52, .25), handR=(-.115, 1.525, .235), pitchR=4, kneeR=16, hard=True)
    a.key(.54, hips=(0, .864, -.05), lean=11, look=(15, 2, 0), handL=(.115, 1.51, .29), handR=(-.11, 1.51, .275), pitchR=10)
    a.key(.68, **COVER)
    a.lag = {'look': (3.4, .55)}
    return root(a).event(.40, 'impact')


def block_hold(sk):
    a = Actor(sk, 'COMBAT_Block_Hold', 1.6, loop=True); a.alive = .5; a.key(0, **G); a.key(0, **COVER)

    def h(t, v):
        p = TAU * t / 1.6
        v['hips'][1] += .006 * math.sin(2 * p); v['hips'][0] += .007 * math.sin(p)
        for s, o in (('L', 0), ('R', 1.9)): v['hand' + s][1] += .006 * math.sin(p + o); v['hand' + s][2] += .006 * math.sin(2 * p + o)
    a.hook.append(h); return root(a)


def dodge(sk, s):
    """Off the line to side s: a dip and a push off the far foot, the near foot steps out, the head and shoulders slip under and across (the trunk bends
    that way and turns a little), the other foot follows, and he is back in his guard 0.36 m to the side."""
    sg = SGN[s]; o = 'R' if s == 'L' else 'L'; d = .36 * sg
    a = new(sk, f"COMBAT_Dodge_{'Left' if s == 'L' else 'Right'}", .66)
    gp = {'L': G['plantL'], 'R': G['plantR']}
    a.key(.06, hips=(-.015 * sg, .872, -.02), lean=11, look=(6, 2, 0), ride=1)                                       # (anticipation: down and the other way)
    a.step(s, .07, .24, gp[s][0] + d, gp[s][1] + .01, gp[s][2] - 2 * sg, lift=.04, heel=12, strike=-4)
    a.key(.22, hips=(d * .7, .835, .0), hr=(5, -30 + 6 * sg, 5 * sg), lean=17, bend=-11 * sg, turn=-6 + 10 * sg, look=(12, 2 - 6 * sg, -8 * sg),
          handL=GL, handR=GR)
    a.step(o, .24, .42, gp[o][0] + d, gp[o][1], gp[o][2], lift=.03, heel=12, strike=0)
    a.key(.42, hips=(d, .865, -.02), hr=(4, -30, 1 * sg), lean=11, bend=-3 * sg, turn=-6, look=(6, 2, 0), handL=GL, handR=GR)
    a.key(.56, ride=1, handL=GL, handR=GR)
    a.key(.66, ride=0, **shifted(d))
    return root(a, [(0, 0), (.06, -.01 * sg), (.22, d * .72), (.40, d * .98), (.66, d)])


def dodge_l(sk): return dodge(sk, 'L')
def dodge_r(sk): return dodge(sk, 'R')


# ---------------------------------------------------------------- taking it
def hit(sk):
    """A punch to the jaw from the front, on his left side: the head snaps back and round to the right, the trunk follows a little, the fists are knocked
    loose, the knees and the back foot take it; he shakes it off and the guard comes back up."""
    a = new(sk, 'COMBAT_Hit_Reaction', .8)
    a.lag = {'look': (3.2, .7), 'hand': (5, .65)}
    a.key(.05, hips=(-.012, .884, -.055), hr=(0, -24, -2), lean=3, turn=-16, look=(-9, -32, -10), handL=add(GL, (.07, -.06, -.06)), handR=add(GR, (-.05, -.03, -.03)),
          clL=(8, 0), pitchR=6, hard=True)
    a.key(.16, hips=(-.016, .872, -.07), lean=0, turn=-14, look=(-11, -30, -12), handL=add(GL, (.09, -.11, -.08)), handR=add(GR, (-.07, -.08, -.04)),
          f=('fist', 'loose', .6), pitchR=2, kneeL=16, kneeR=16)
    a.key(.36, hips=(-.004, .875, -.04), lean=11, turn=-6, look=(10, -6, 2), handL=add(GL, (.02, -.03, -.02)), handR=add(GR, (-.02, -.02, 0)), f='fist', clL=G['cl'], pitchR=12)
    a.key(.55, **G)
    return root(a).event(.05, 'hit')


def stagger(sk):
    """A heavy blow to the head: thrown back off his heels, the arms fly open, three steps back (right, left, right) that only just catch the weight, hunched
    over for a moment with the guard down, and the fists come back up on the new spot, 0.8 m back."""
    a = new(sk, 'COMBAT_Stagger', 1.6, alive=.3)
    a.lag = {'look': (2.2, .5)}
    a.key(.06, hips=(0, .892, -.09), hr=(-4, -16, 0), lean=-14, turn=6, look=(-26, 12, 8), handL=(.27, 1.36, .22), handR=(-.25, 1.40, .08), ori=.4,
          eL=(.2, .5, .8), eR=(-.2, .5, .8), f='claw', cl=(8, 12), hard=True)
    a.step('R', .08, .30, -.15, -.56, -34, lift=.07, heel=8, strike=22)
    a.key(.30, hips=(-.01, .862, -.30), hr=(-10, -8, 0), lean=-7, look=(-12, 8, 4), handL=(.30, 1.30, .05), handR=(-.28, 1.33, -.10))
    a.step('L', .20, .46, .12, -.58, -6, lift=.06, heel=8, strike=18)
    a.key(.52, hips=(.015, .835, -.60), hr=(-2, -20, 0), lean=6, look=(6, 0, 0), handL=(.18, 1.20, -.18), handR=(-.20, 1.22, -.32))
    a.step('R', .55, .78, -.125, -1.01, -50, lift=.04, heel=10, strike=16)
    a.key(.80, hips=(.0, .845, -.76), hr=(4, -28, 0), lean=15, look=(14, 0, 0), handL=(.15, 1.22, -.30), handR=(-.17, 1.22, -.38), ori=.6, f=('fist', 'loose', .5), cl=(0, 4))
    a.key(1.05, hips=(0, .868, -.80), lean=11, handL=add(GL, (0, -.03, -.81)), handR=add(GR, (0, -.03, -.81)), ori=1, f='fist', cl=G['cl'], eL=G['eL'], eR=G['eR'], look=(6, 2, 0))
    a.key(1.6, **shifted(0, -.82))
    return root(a, zs=[(0, 0), (.06, -.07), (.30, -.30), (.52, -.60), (.80, -.77), (1.05, -.81), (1.6, -.82)]).event(.06, 'hit').event(.30, 'foot', side='R').event(.52, 'foot', side='L').event(.78, 'foot', side='R')


LYING = dict(lean=4, look=(-72, 22, 0), legL=(12, 14, 0, 12), legR=(26, 30, 0, 58), armL=(36, 74, 0, 34), armR=(24, 70, 0, 30), f='limp')
KD_Z = -1.12


def knockdown(sk):
    """Caught clean on the jaw: the head goes back, a step back that cannot catch him, the knees go, he sits down hard, the back and then the head hit the
    ground, a leg comes up and drops. Ends flat on his back 1.1 m back, as COMBAT_Recovery starts."""
    a = Actor(sk, 'COMBAT_Knockdown', 1.9); a.alive = 0; a.key(0, **G); a.meta['face'] = 'back'
    a.lag = {'look': (1.9, .4), 'arm': (2.4, .42)}
    a.key(.06, hips=(0, .905, -.06), hr=(-6, -18, 0), lean=-18, look=(-34, 14, 8), turn=0, handL=(.24, 1.40, .18), handR=(-.24, 1.42, .06), hard=True)
    a.key(0, ik=1, ori=1, armL=(60, 16, 0, 110), armR=(50, 18, 0, 118)); a.key(.06, ik=1, ori=1); a.key(.20, ik=0, ori=0, armL=(40, 34, 0, 56), armR=(34, 40, 0, 60), f='splay', cl=(6, 16))
    a.step('R', .08, .28, -.17, -.52, -26, lift=.07, heel=8, strike=24)
    a.key(.30, hips=(-.01, .865, -.32), hr=(-12, -8, 0), lean=-10, look=(12, 6, 0), armL=(52, 44, 0, 40), armR=(40, 50, 0, 44))
    a.step('L', .16, .46, .13, -.68, 6, lift=.06, heel=8, strike=22)
    a.key(.56, hips=(.01, .75, -.70), hr=(-24, -4, 0), lean=2, look=(16, 0, 0), armL=(64, 56, 0, 30), armR=(46, 60, 0, 34)); a.key(.54, fk=0)
    a.key(.74, hips=(.02, .46, -.95), hr=(-46, 0, 0), lean=20, look=(16, 0, 0), fk=1, legL=(64, 9, 0, 70), legR=(50, 11, 0, 52), armL=(-34, 34, 0, 18), armR=(-40, 30, 0, 16))
    a.key(.86, hips=(.02, .155, -1.07), hr=(-60, 0, 0), lean=28, look=(14, 0, 0), legL=(74, 10, 0, 44), legR=(62, 12, 0, 26), armL=(-30, 46, 0, 26), armR=(-34, 44, 0, 26), hard=True)
    lie_back(a, 1.06, .02, KD_Z, hard=True, lean=4, look=(-44, 4, 0), legL=(52, 12, 0, 34), legR=(44, 14, 0, 20), armL=(36, 74, 0, 34), armR=(24, 70, 0, 30), f='splay')
    lie_back(a, 1.30, .02, KD_Z, legL=(10, 14, 0, 10), legR=(40, 18, 0, 62), look=(-70, 14, 0))
    lie_back(a, 1.9, .02, KD_Z, **LYING)
    root(a, zs=[(0, 0), (.06, -.05), (.30, -.31), (.56, -.68), (.74, -.93), (.86, -1.05), (1.06, KD_Z), (1.9, KD_Z)])
    return a.event(.06, 'hit').event(.86, 'land', s=.9).event(1.04, 'land', s=1.0)


def recovery(sk):
    """From flat on his back (as COMBAT_Knockdown leaves him) up into the guard: the knees come up, over onto the right elbow and hand, the left foot
    under him, a push up off the hand, the right foot steps back into the stance and the fists come up."""
    a = Actor(sk, 'COMBAT_Recovery', 2.6); a.alive = .4; a.meta['face'] = 'back'; a.ride_ref = RIDE; a.key(0, **G)
    a.key(0, ik=0, ori=0)
    lie_back(a, 0, .02, 0, **LYING)
    lie_back(a, .30, .02, 0, legL=(46, 14, 0, 84), legR=(44, 14, 0, 78), armL=(36, 12, -26, 80), armR=(20, 52, 0, 60), look=(-56, 4, 0), lookw=1, lean=6, f='relax')
    a.key(.62, hips=(.02, .135, 0), hr=(-76, -6, -10), lean=26, turn=-12, look=(-10, 0, 0), armL=(84, 10, 0, 40), armR=(-24, 46, 0, 70), legL=(60, 10, 0, 92), legR=(40, 16, 0, 64), sink=.8, fL='open', fR='flat')
    a.key(.98, hips=(.02, .13, .03), hr=(-36, -20, -14), lean=34, turn=-14, look=(8, -10, 0), armL=(60, 14, 0, 40), armR=(-44, 34, 0, 26), legL=(84, 8, 0, 104), legR=(62, 26, 0, 86), sink=.6, wrR=(-50, 0, 0))
    a.key(1.34, hips=(.04, .30, .14), hr=(6, -46, -16), lean=34, turn=-10, look=(20, -40, 0), armL=(52, 42, 0, 62), armR=(16, 30, 0, 12), legL=(104, 10, 0, 112), legR=(22, 26, 0, 110), sink=0, foot=(0, 0, 0))
    a.key(0, plantL=(.16, .46, -20), plantR=(-.04, -.12, -50), pitchR=40, pitchL=0, lift=0); a.key(1.40, fk=1); a.key(1.62, fk=0, pitchR=40)
    a.key(1.66, hips=(.05, .50, .22), hr=(16, -34, -4), lean=32, turn=0, look=(14, -26, 0), armL=(56, 36, 0, 56), armR=(34, 14, 0, 30), wrR=(0, 0, 0), f='relax')
    a.step('R', 1.76, 2.06, -.125, .09, -50, lift=.08, heel=40, strike=14)
    a.key(1.98, hips=(.03, .80, .27), hr=(10, -28, 0), lean=20, look=(8, -6, 0), armL=(40, 14, 0, 80), armR=(30, 16, 0, 84), f=('relax', 'fist', .5))
    a.step('L', 1.98, 2.20, .105, .50, -12, lift=.025, heel=8, strike=0)
    g = shifted(0, .30)
    a.key(1.90, ik=0, ori=0); a.key(2.20, ik=1, ori=1, f='fist', cl=G['cl'], handL=GL, handR=GR, ride=1)      # (the fists ride the trunk up: it is still bent over them)
    a.key(2.6, ride=0, **g)
    return root(a, zs=[(0, 0), (1.34, .10), (1.66, .18), (2.06, .27), (2.6, .30)])


# ---------------------------------------------------------------- footwork
def footwork(sk, way):
    """Guard footwork, step and drag, in place: the foot on the side he goes steps first, the other follows and restores the stance; while a foot is down
    it goes back exactly as fast as he goes, so nothing slides when the game plays it by the ground covered (meta 'stride')."""
    T, S = .56, .44
    dirn = {'Forward': (0, 1), 'Backward': (0, -1), 'Left': (1, 0), 'Right': (-1, 0)}[way]
    first = {'Forward': 'L', 'Backward': 'R', 'Left': 'L', 'Right': 'R'}[way]; second = 'R' if first == 'L' else 'L'
    a = Actor(sk, f'COMBAT_Move_{way}', T, loop=True); a.alive = .5; a.key(0, **G)
    a.meta.update(stride=S, speed=round(S / T, 3))
    side = way in ('Left', 'Right')
    base = {'L': (G['plantL'][0] + (.05 if side else 0), G['plantL'][1]), 'R': (G['plantR'][0] - (.05 if side else 0), G['plantR'][1])}
    SW, D = .32, .68                       # each foot's swing (fraction of the cycle) and how long it is down
    when = {first: 0.0, second: .42}
    # where each foot is put down relative to its own place: centred so the stance breathes evenly about the guard
    lead = 1 if way in ('Forward', 'Left') else -1
    cen = {first: -.04 * S * lead, second: .04 * S * lead}

    def foot(s, p):
        """Offset along the way, lift, pitch of foot s at phase p of the cycle."""
        u = (p - when[s]) % 1.0
        z0, z1 = cen[s] + S * D / 2, cen[s] - S * D / 2      # (down at z0, comes off at z1)
        if u < SW:
            w = u / SW; v = -S * SW
            h00, h10, h01, h11 = 2 * w ** 3 - 3 * w * w + 1, w ** 3 - 2 * w * w + w, 3 * w * w - 2 * w ** 3, w ** 3 - w * w
            z = h00 * z1 + h10 * v + h01 * z0 + h11 * v
            lift = .034 * math.sin(math.pi * w) ** 1.4
            return z, lift, 10 * math.sin(math.pi * min(1, w * 1.6)) - 4 * ss(w, .7, 1)
        return z0 - S * (u - SW), 0.0, 0.0

    def hook(t, v):
        p = t / T
        off = []
        for s in 'LR':
            z, lift, pitch = foot(s, p); off.append(z)
            bx, bz = base[s]
            v['plant' + s] = [bx + dirn[0] * z, bz + dirn[1] * z, G['plant' + s][2]]
            v['lift' + s] = [lift]
            v['pitch' + s] = [(G['pitchR'] if s == 'R' else 0) + pitch]
        # the hips ride between the feet, low just after each foot lands, and lead a little into each step
        m = sum(off) / 2
        land = sum(math.exp(-((((p - when[s] - SW) % 1.0) - .04) / .07) ** 2) for s in 'LR')
        hx, hz = dirn[0] * m * .55, dirn[1] * m * .55
        v['hips'] = [v['hips'][0] + hx, v['hips'][1] - .012 * land + .004, v['hips'][2] + hz]
        v['turn'] = [v['turn'][0] + 2.5 * math.sin(TAU * p) * (1 if side else .5)]
        for s, o in (('L', 0), ('R', 1.7)):
            hd = v['hand' + s]
            v['hand' + s] = [hd[0] + hx + .005 * math.sin(TAU * p + o), hd[1] - .008 * land + .006 * math.sin(TAU * p + o), hd[2] + hz + .008 * math.sin(TAU * p + o + .8)]
    a.hook.append(hook)
    for s in 'LR': a.event(round((when[s] + SW) * T, 3), 'foot', side=s)
    return root(a)


def build(cal, ppl):
    return [stance_enter(cal), stance_exit(cal), heavy(cal), hook_r(cal), block(cal), block_hold(cal), dodge_l(cal), dodge_r(cal), hit(cal), stagger(cal),
            knockdown(cal), recovery(cal)] + [footwork(cal, w) for w in ('Forward', 'Backward', 'Left', 'Right')]


# the library's names for the clips that clips_fight.py already makes (the game knows them by these)
ALIASES = {'COMBAT_Idle': 'guard', 'COMBAT_Punch_Light': 'jab', 'COMBAT_Hook_Left': 'hook', 'COMBAT_Punch_Cross': 'cross', 'COMBAT_Uppercut': 'uppercut'}
