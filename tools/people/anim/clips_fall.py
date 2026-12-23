"""Going down and getting up. Frame: he stands at the origin facing +z; the ones that are pushed back go to -z. The game carries the body on with the speed it has
(a blast, a car, a moving motorbike), so in here it only goes as far as his own legs and the fall take it. Events 'land' (s: how hard) thud and raise dust;
meta 'face': how he ends up lying. Either side: the game mirrors them at will."""
import math
from kit import Actor, SGN
from clips_car import get_up, SEAT_Y, rim, tie

S0 = dict(hips=(0, .945, 0), hr=(0, 0, 0), spin=0, lean=2, bend=0, turn=0, look=(2, 0, 0), lookw=1, armL=(1, 7, 0, 16), armR=(0, 7, 0, 16), cl=(0, 0), f='relax', wr=(0, 0, 0), fk=0, legL=(4, 5, 0, 10), legR=(4, 5, 0, 10), foot=(0, 0, 0), sink=0)
LIMP = {'look': (1.9, .4), 'arm': (2.4, .42)}


def new(sk, name, dur, face, alive=0.0, lag=LIMP):
    a = Actor(sk, name, dur); a.alive = alive; a.key(0, **S0); a.meta['face'] = face; a.lag = dict(lag or {}); return a


def back(a, t, x, z, yaw=0, hard=False, **c):      # on his back, the head away from where he faced
    a.key(t, hard, **{**dict(hips=(x, .13, z), hr=(-90, yaw, 0), lean=0, bend=0, turn=0, look=(-76, yaw + 24, 0), lookw=.6, sink=1, fk=1, armL=(8, 62, 0, 26), armR=(-4, 44, 0, 34), legL=(2, 13, 0, 4), legR=(8, 15, 0, 12), foot=(24, 14, 0), f='limp', cl=(2, 0), wr=(0, 0, 0)), **c})


def front(a, t, x, z, yaw=0, hard=False, **c):     # on his face, one arm up by the head, a knee drawn a little
    a.key(t, hard, **{**dict(hips=(x, .13, z), hr=(90, yaw, 0), lean=0, bend=0, turn=0, look=(86, yaw - 46, 0), lookw=.6, sink=1, fk=1, armL=(142, 58, 0, 84), armR=(14, 30, 0, 24), legL=(-2, 12, 0, 8), legR=(16, 18, 0, 34), foot=(46, 12, 0), f='limp', cl=(4, 0), wr=(0, 0, 0)), **c})


def topple(sk):
    """Hit in the chest: thrown off his heels, two steps that do not catch him, seat, back, head."""
    a = new(sk, 'fall_topple', 2.2, 'back')
    a.key(.08, hips=(0, .93, -.05), hr=(-4, 0, 0), lean=-16, look=(8, 6, 0), armL=(44, 24, 0, 48), armR=(34, 26, 0, 56), cl=(6, 16), f='splay', hard=True)
    a.step('R', .10, .30, -.17, -.40, -14, lift=.08, heel=10, strike=24); a.key(.34, hips=(0, .895, -.30), hr=(-12, 6, 0), lean=-8, look=(14, 4, 0), armL=(70, 42, 0, 36), armR=(52, 50, 0, 40))
    a.step('L', .34, .52, .15, -.66, 12, lift=.07, heel=10, strike=24); a.key(.60, hips=(.02, .78, -.66), hr=(-26, 4, 0), lean=2, look=(16, 0, 0), armL=(64, 56, 0, 30), armR=(46, 60, 0, 34)); a.key(.56, fk=0)
    a.key(.78, hips=(.02, .46, -.92), hr=(-46, 2, 0), lean=20, look=(16, 0, 0), fk=1, legL=(64, 9, 0, 70), legR=(50, 11, 0, 52), armL=(-34, 34, 0, 18), armR=(-40, 30, 0, 16))
    a.key(.90, hips=(.02, .155, -1.06), hr=(-60, 0, 0), lean=28, look=(14, 0, 0), legL=(74, 10, 0, 44), legR=(62, 12, 0, 26), armL=(-30, 46, 0, 26), armR=(-34, 44, 0, 26), hard=True)
    back(a, 1.10, .02, -1.12, hard=True, lean=4, look=(-44, 4, 0), legL=(52, 12, 0, 34), legR=(44, 14, 0, 20), armL=(36, 74, 0, 34), armR=(24, 70, 0, 30), f='splay')
    back(a, 1.34, .02, -1.14, legL=(10, 14, 0, 10), legR=(40, 18, 0, 62), look=(-70, 14, 0)); back(a, 1.75, .02, -1.14, legR=(26, 30, 0, 58)); back(a, 2.2, .02, -1.14, legR=(25, 31, 0, 58), look=(-74, 30, 0))
    return a.event(.88, 'land', s=.9).event(1.08, 'land', s=1.0)


def clutch(sk):
    """Takes it, a hand to the wound, looks at it; the legs go from under him, he kneels a moment and goes down on his face."""
    a = new(sk, 'fall_clutch', 3.3, 'front', alive=.8)
    a.key(.08, hips=(0, .925, -.05), lean=-9, bend=3, look=(6, 0, 0), armL=(26, 18, 0, 60), armR=(22, 18, 0, 58), cl=(6, 8), hard=True)
    a.step('R', .12, .38, -.15, -.30, -16, lift=.06); a.key(.36, hips=(-.03, .905, -.20), lean=12, bend=-4, look=(30, 0, 0), armL=(50, 22, -32, 104), armR=(40, 20, -18, 104), f='claw', cl=(2, 14))
    a.step('L', .56, .84, .16, -.42, 14, lift=.04); a.key(.85, hips=(.05, .855, -.34), lean=20, bend=5, look=(48, 4, 0), armL=(48, 16, -38, 116), armR=(16, 16, 0, 44), hr=(2, 4, 2))
    a.key(1.0, fk=0); a.key(1.12, hips=(.03, .74, -.34), lean=18, look=(26, -4, -4), armR=(6, 36, 0, 30), fR='limp')
    a.key(1.34, hips=(.02, .495, -.22), hr=(6, 4, 0), fk=1, legL=(16, 8, 0, 102), legR=(10, 8, 0, 100), foot=(40, 0, 0), lean=14, look=(30, 0, 0), hard=True)         # on his knees
    a.key(1.75, hips=(.0, .50, -.22), hr=(2, 6, 2), lean=4, bend=4, look=(-14, 8, 6), armL=(46, 16, -36, 112), legL=(8, 8, 0, 100), legR=(5, 8, 0, 98))
    a.key(2.05, hips=(0, .485, -.18), hr=(10, 6, -2), lean=20, look=(34, 4, 0), armL=(26, 10, -14, 70), armR=(0, 28, 0, 18))
    a.key(2.36, hips=(0, .30, .10), hr=(60, 4, 0), lean=12, look=(70, 0, 0), legL=(-12, 8, 0, 56), legR=(-14, 8, 0, 52), armL=(20, 22, 0, 50), armR=(-8, 22, 0, 16))
    front(a, 2.48, 0, .26, 4, hard=True, armL=(16, 26, -10, 66), armR=(-10, 34, 0, 20), legL=(-8, 10, 0, 34), legR=(-6, 10, 0, 28), look=(80, -10, 0)); front(a, 2.75, 0, .28, 4, armL=(14, 28, -10, 60), armR=(-6, 40, 0, 26), legL=(-2, 12, 0, 8), legR=(6, 14, 0, 16)); front(a, 3.3, 0, .28, 4, armL=(14, 28, -10, 60), armR=(-6, 42, 0, 28), legL=(-2, 12, 0, 6), legR=(8, 15, 0, 18))
    return a.event(1.32, 'land', s=.6).event(2.46, 'land', s=1)


def sit(sk):
    """The legs fold: he sits down hard, looks at nothing, and goes over backwards."""
    a = new(sk, 'fall_sit', 2.9, 'back', alive=.5)
    a.key(.08, hips=(0, .92, -.06), lean=-12, look=(6, 0, 0), armL=(34, 20, 0, 52), armR=(28, 22, 0, 50), cl=(6, 10), hard=True); a.step('L', .10, .28, .15, -.28, 10, lift=.06, heel=8, strike=18)
    a.key(.34, fk=0, hips=(0, .74, -.30), hr=(-8, -4, 0), lean=14, look=(20, 0, 0), armL=(52, 44, 0, 34), armR=(44, 48, 0, 34)); a.key(.52, fk=1, hips=(0, .40, -.50), hr=(-22, -5, 0), lean=22, legL=(74, 10, 0, 88), legR=(80, 12, 0, 78), armL=(-20, 34, 0, 22), armR=(-24, 34, 0, 20))
    a.key(.66, hips=(0, .13, -.58), hr=(-14, -6, 0), lean=34, look=(34, -4, 0), legL=(74, 12, 0, 40), legR=(78, 14, 0, 28), armL=(-16, 40, 0, 26), armR=(-20, 38, 0, 24), hard=True)
    a.key(.95, hips=(0, .125, -.60), hr=(-14, -6, 2), lean=22, bend=3, look=(12, 2, 4), legL=(70, 14, 0, 22), legR=(74, 16, 0, 12), armL=(4, 22, 0, 30), armR=(0, 24, 0, 26), f='limp'); a.key(1.40, hr=(-20, -6, 2), lean=26, look=(34, 8, 10), armL=(14, 14, 0, 26), armR=(8, 18, 0, 22))
    a.key(1.75, hr=(-40, -6, 0), hips=(0, .13, -.60), lean=16, look=(0, 6, 14), legL=(58, 14, 0, 20), legR=(60, 16, 0, 10)); back(a, 2.02, 0, -.64, -6, hard=True, legL=(22, 14, 0, 14), legR=(16, 18, 0, 8), look=(-56, 20, 10)); back(a, 2.3, 0, -.64, -6, look=(-74, 44, 0)); back(a, 2.9, 0, -.64, -6, look=(-74, 50, 0))
    return a.event(.64, 'land', s=.9).event(2.0, 'land', s=.8)


def headshot(sk):
    """The strings are cut: the head goes back, and everything under it comes straight down."""
    a = new(sk, 'fall_headshot', 1.8, 'back'); a.lag = {'look': (2.6, .4), 'arm': (2.0, .4)}
    a.key(.05, look=(-42, 10, 8), lean=-5, hips=(0, .94, -.02), hard=True); a.key(.14, hips=(0, .89, -.04), lean=-6, look=(-30, 12, 14), f='limp', fk=0)
    a.key(.34, hips=(.03, .60, -.06), hr=(-8, 10, 2), fk=1, legL=(58, 18, 0, 98), legR=(66, 20, 0, 112), lean=10, look=(20, 14, 18), armL=(14, 18, 0, 22), armR=(10, 18, 0, 20), foot=(20, 0, 0))
    a.key(.52, hips=(.06, .24, -.22), hr=(-36, 18, -6), legL=(74, 28, 0, 112), legR=(48, 40, 0, 96), lean=18, look=(10, 20, 20), armL=(30, 34, 0, 26), armR=(20, 40, 0, 22))
    back(a, .70, .08, -.36, 20, hard=True, lean=6, legL=(50, 34, 0, 96), legR=(34, 40, 0, 88), look=(-40, 40, 10), armL=(30, 66, 0, 30), armR=(16, 60, 0, 40)); back(a, .98, .08, -.38, 20, legL=(44, 48, 0, 98), legR=(8, 18, 0, 22), look=(-70, 60, 0), armL=(20, 70, 0, 50)); back(a, 1.8, .08, -.38, 20, legL=(40, 54, 0, 98), legR=(6, 18, 0, 18), look=(-72, 66, 0), armL=(18, 70, 0, 50))
    return a.event(.50, 'land', s=.6).event(.68, 'land', s=1)


def spin(sk):
    """Hit in the shoulder: it goes back, the rest of him after it, right round and down on his front."""
    a = new(sk, 'fall_spin', 2.0, 'front')
    a.key(.07, turn=30, hr=(-2, 10, 0), lean=-6, hips=(.02, .93, -.04), look=(6, 12, 0), armL=(-30, 46, 0, 30), armR=(50, 22, 0, 40), clL=(6, -12), hard=True)
    a.step('R', .12, .34, -.30, .30, 74, lift=.08, heel=20, strike=0); a.key(.32, hr=(2, 62, 4), turn=34, lean=4, hips=(.06, .89, -.06), look=(14, 104, 4), armL=(-10, 64, 0, 24), armR=(56, 40, 0, 34), f='splay')
    a.step('L', .34, .56, .10, -.46, 150, lift=.06, heel=20, strike=0); a.key(.56, hr=(14, 136, 4), turn=16, lean=16, hips=(.10, .80, -.28), look=(26, 168, 4), armL=(44, 58, 0, 30), armR=(62, 50, 0, 30)); a.key(.60, fk=0)
    a.key(.80, fk=1, hips=(.14, .46, -.50), hr=(52, 172, 0), turn=0, lean=8, look=(40, 176, 0), legL=(26, 10, 0, 62), legR=(10, 12, 0, 48), armL=(112, 34, 0, 30), armR=(60, 46, 0, 40))
    front(a, .97, .16, -.74, 180, hard=True, look=(70, 190, 0), lean=-4, armL=(136, 58, 0, 60), armR=(96, 54, 0, 84), legL=(-4, 18, 0, 34), legR=(4, 22, 0, 26)); front(a, 1.25, .16, -.80, 182); front(a, 2.0, .16, -.80, 182, look=(86, 134, 0))
    return a.event(.95, 'land', s=1.1)


def gut(sk):
    """Doubled up over it, a few small steps, down on one knee, and round it on his side."""
    a = new(sk, 'fall_gut', 3.4, 'side', alive=1.2); a.lag = {'look': (2.6, .6)}
    a.key(.09, hips=(0, .91, -.14), hr=(6, 0, 0), lean=26, look=(24, 0, 0), armL=(48, 16, 0, 60), armR=(46, 16, 0, 62), cl=(0, 18), hard=True)
    a.key(.24, hips=(0, .86, -.12), hr=(18, 0, 0), lean=44, look=(52, 0, 0), armL=(52, 22, -12, 96), armR=(48, 30, -12, 100), f='claw')
    a.step('R', .30, .52, -.16, -.26, -18, lift=.04, heel=12, strike=0); a.step('L', .62, .86, .18, .06, 16, lift=.04, heel=12, strike=0); a.key(.90, hips=(.02, .77, -.10), hr=(22, 8, 2), lean=48, look=(58, 8, 4), armL=(50, 46, -12, 90), armR=(50, 32, -12, 102))
    a.key(1.0, fk=0); a.key(1.30, hips=(0, .50, -.10), hr=(22, 12, 4), fk=1, legL=(52, 10, 0, 100), legR=(20, 8, 0, 112), foot=(30, 0, 0), lean=46, look=(62, 14, 8), armL=(100, 30, 0, 22), fL='flat', hard=True)          # (the left hand down on the road)
    a.key(1.70, hips=(.02, .49, -.08), hr=(30, 16, 8), spin=0, lean=48, look=(66, 20, 10), lookw=1, armL=(108, 30, 0, 20))
    a.key(2.02, hips=(-.12, .24, .04), hr=(62, 24, 0), spin=-46, lean=40, look=(60, 30, 0), legL=(36, 22, 0, 40), legR=(0, 34, 0, 20), armL=(110, 50, 0, 40), armR=(96, 54, 0, 30))
    c = dict(hips=(-.20, .16, .10), hr=(90, 30, 0), spin=-86, lean=40, bend=0, turn=0, sink=1, legL=(70, 16, 0, 56), legR=(-4, 16, 0, 16), look=(30, 0, 0), lookw=0, armL=(70, 46, 0, 60), armR=(100, 62, 0, 30), f='claw')
    a.key(2.16, hard=True, **c); a.key(2.6, **{**c, 'legL': (76, 16, 0, 64), 'legR': (-2, 16, 0, 20), 'lean': 46}); a.key(3.0, **{**c, 'legL': (70, 16, 0, 56), 'lean': 38, 'f': 'limp', 'lay': 0}); a.key(3.4, **{**c, 'legL': (66, 16, 0, 52), 'legR': (-4, 16, 0, 14), 'lean': 34, 'f': 'limp', 'lay': 0, 'look': (14, 0, 0)})
    return a.event(1.28, 'land', s=.5).event(2.14, 'land', s=.8)


def plant(sk):
    """Hit from behind at a walk: the chest goes first, the feet cannot catch up, flat on his face."""
    a = new(sk, 'fall_plant', 1.9, 'front')
    a.key(.07, hips=(0, .935, .07), hr=(6, 0, 0), lean=-12, look=(-24, 0, 0), armL=(-40, 26, 0, 30), armR=(-44, 28, 0, 28), cl=(6, -14), f='splay', hard=True)
    a.step('L', .08, .28, .10, .46, 4, lift=.07, heel=30, strike=0); a.key(.30, hips=(0, .86, .40), hr=(20, 0, 0), lean=6, look=(4, 0, 0), armL=(-20, 40, 0, 30), armR=(10, 42, 0, 34))
    a.step('R', .30, .48, -.10, .78, -4, lift=.03, heel=40, strike=20); a.key(.50, hips=(0, .64, .80), hr=(46, 0, 0), lean=8, look=(22, 0, 0), armL=(76, 36, 0, 40), armR=(88, 34, 0, 40), fk=0)
    a.key(.64, fk=1, hips=(0, .36, 1.08), hr=(74, 0, 0), lean=-4, look=(46, 0, 0), legL=(2, 8, 0, 40), legR=(14, 8, 0, 52), armL=(122, 34, 0, 50), armR=(128, 30, 0, 46), foot=(30, 0, 0))
    front(a, .76, 0, 1.28, hard=True, lean=-7, look=(64, 0, 0), armL=(136, 44, 0, 80), armR=(140, 40, 0, 74), legL=(-10, 10, 0, 30), legR=(-4, 10, 0, 40)); front(a, 1.0, 0, 1.36, armR=(130, 50, 0, 88), legR=(4, 14, 0, 16)); front(a, 1.9, 0, 1.36, armR=(124, 54, 0, 92), legR=(8, 16, 0, 20))
    return a.event(.74, 'land', s=1.3)


def crumple(sk):
    """Hit from behind: the knees go first. He comes down on them, sways there, and tips over forward."""
    a = new(sk, 'fall_crumple', 2.3, 'front')
    a.key(.07, hips=(0, .92, .05), lean=-14, look=(-20, 4, 0), armL=(-24, 24, 0, 34), armR=(-20, 26, 0, 32), cl=(8, -10), f='splay', hard=True); a.key(.14, fk=0)
    a.key(.28, fk=1, hips=(0, .74, .08), hr=(-8, 0, 0), lean=-6, look=(0, 0, 0), legL=(44, 8, 0, 76), legR=(36, 8, 0, 70), foot=(24, 0, 0), armL=(6, 30, 0, 26), armR=(2, 32, 0, 26))
    a.key(.44, hips=(0, .495, .10), hr=(-4, 0, 0), legL=(4, 9, 0, 96), legR=(0, 9, 0, 94), foot=(44, 0, 0), lean=14, look=(22, 0, 0), armL=(8, 14, 0, 22), armR=(6, 14, 0, 20), f='limp', hard=True)
    a.key(.80, hips=(.01, .50, .10), hr=(-2, 2, 2), lean=2, bend=3, look=(-6, 6, 8), armL=(0, 10, 0, 14), armR=(2, 10, 0, 14)); a.key(1.04, hips=(.01, .48, .14), hr=(14, 2, 0), lean=12, look=(24, 6, 6))
    a.key(1.30, hips=(.02, .28, .40), hr=(66, 4, 0), lean=4, look=(60, 10, 0), legL=(-12, 9, 0, 50), legR=(-12, 9, 0, 46), armL=(4, 20, 0, 14), armR=(6, 22, 0, 16))
    front(a, 1.40, .02, .56, 4, hard=True, look=(74, 24, 0), armL=(4, 30, 0, 18), armR=(10, 34, 0, 26), legL=(-8, 10, 0, 34), legR=(-8, 12, 0, 30)); front(a, 1.7, .02, .58, 4, look=(84, 54, 0), armL=(2, 36, 0, 24), armR=(16, 44, 0, 40), legR=(6, 16, 0, 14)); front(a, 2.3, .02, .58, 4, look=(84, 56, 0), armL=(2, 36, 0, 24), armR=(16, 45, 0, 42), legR=(8, 17, 0, 18))
    return a.event(.42, 'land', s=.6).event(1.38, 'land', s=1)


def fly(sk):
    """The blast takes him off the ground: the trunk goes, the limbs trail after, over in the air and down on the shoulders."""
    a = new(sk, 'fall_fly', 2.4, 'back'); a.lag = {'look': (2.4, .45), 'arm': (2.6, .4), 'leg': (3, .5)}
    a.key(.05, hips=(0, .95, -.10), hr=(8, 0, 0), lean=22, look=(16, 0, 0), armL=(66, 30, 0, 22), armR=(60, 34, 0, 26), fk=1, legL=(24, 8, 0, 18), legR=(30, 8, 0, 22), f='splay', hard=True)
    a.key(.28, hips=(0, 1.42, -.36), hr=(-34, 8, 4), lean=20, look=(0, 8, 0), armL=(84, 48, 0, 30), armR=(70, 56, 0, 34), legL=(50, 14, 0, 34), legR=(34, 12, 0, 26))
    a.key(.52, hips=(0, 1.34, -.62), hr=(-82, 14, 8), lean=8, look=(-50, 14, 0), armL=(96, 64, 0, 26), armR=(84, 66, 0, 34), legL=(36, 18, 0, 46), legR=(52, 14, 0, 40))
    a.key(.80, hips=(0, .44, -.86), hr=(-112, 20, 4), lean=16, look=(-80, 20, 0), armL=(70, 76, 0, 30), armR=(60, 74, 0, 36), legL=(46, 14, 0, 40), legR=(62, 14, 0, 46))
    a.key(.88, hips=(0, .33, -.92), hr=(-108, 20, 2), lean=22, legL=(58, 14, 0, 44), legR=(70, 14, 0, 50), hard=True); back(a, 1.02, 0, -1.02, 20, hard=True, look=(-64, 30, 0), legL=(30, 14, 0, 22), legR=(40, 16, 0, 30), armL=(30, 84, 0, 36), armR=(24, 80, 0, 40))
    a.key(1.16, hips=(0, .20, -1.12), sink=.3); back(a, 1.30, 0, -1.20, 20, hard=True, legL=(12, 16, 0, 10), legR=(26, 20, 0, 40), armL=(26, 84, 0, 46), armR=(10, 66, 0, 44)); back(a, 1.7, 0, -1.22, 20, armL=(26, 84, 0, 46), armR=(8, 62, 0, 46), legR=(18, 30, 0, 44), look=(-74, 60, 0)); back(a, 2.4, 0, -1.22, 20, armL=(26, 84, 0, 46), armR=(8, 62, 0, 46), legR=(16, 32, 0, 44), look=(-74, 64, 0))
    return a.event(.86, 'land', s=1.4).event(1.28, 'land', s=.7)


def car(sk):
    """The bumper takes his legs: he folds over the bonnet, is thrown round and comes down rolling."""
    a = new(sk, 'fall_car', 2.8, 'back'); a.lag = {'look': (2.4, .45), 'arm': (2.8, .4), 'leg': (3, .5)}
    a.key(.05, fk=1, hips=(0, .98, -.06), hr=(14, 0, 0), lean=20, look=(10, 0, 0), legL=(-24, 6, 0, 20), legR=(-10, 8, 0, 34), armL=(60, 36, 0, 36), armR=(64, 34, 0, 34), f='splay', hard=True)
    a.key(.20, hips=(0, 1.16, -.10), hr=(64, 0, 0), spin=0, lean=22, look=(50, 0, 0), lookw=1, legL=(-28, 10, 0, 40), legR=(10, 10, 0, 50), armL=(96, 44, 0, 30), armR=(90, 46, 0, 34))
    a.key(.44, hips=(.06, 1.46, -.26), hr=(96, 10, 0), spin=110, lean=10, look=(20, 0, 0), lookw=.2, legL=(30, 16, 0, 50), legR=(-8, 14, 0, 30), armL=(70, 62, 0, 34), armR=(60, 66, 0, 34), sink=0)
    a.key(.72, hips=(.10, 1.02, -.46), hr=(104, 24, 0), spin=230, lean=14, lookw=0, look=(10, 0, 0), legL=(16, 14, 0, 46), legR=(40, 14, 0, 56), armL=(80, 50, 0, 50), armR=(64, 58, 0, 44))
    a.key(.96, hips=(.12, .24, -.62), hr=(92, 34, 0), spin=300, lean=10, sink=.6, legL=(34, 12, 0, 44), legR=(20, 10, 0, 40), armL=(40, 62, 0, 50), armR=(40, 62, 0, 50), hard=True)
    a.key(1.30, hips=(.10, .22, -.90), hr=(90, 40, 0), spin=460, sink=.8, legL=(20, 10, 0, 30), legR=(30, 10, 0, 44), armL=(36, 62, 0, 50), armR=(40, 60, 0, 50)); a.key(1.62, hips=(.06, .14, -1.08), spin=560, sink=1, legL=(8, 12, 0, 16), legR=(20, 14, 0, 34), armL=(30, 60, 0, 40), armR=(20, 60, 0, 46))
    a.key(1.95, hips=(.05, .13, -1.12), hr=(90, 42, 0), spin=540, lean=0, sink=1, look=(-4, 24, 0), lookw=0, armL=(14, 66, 0, 34), armR=(4, 56, 0, 40), legL=(2, 14, 0, 6), legR=(14, 22, 0, 40), foot=(24, 14, 0), f='limp')
    return a.event(.04, 'land', s=1).event(.94, 'land', s=1.4).event(1.30, 'land', s=.5)


def tumble(sk):
    """Knocked off his feet: down on seat and hands, rolls onto his back, the breath gone, an arm over his ribs, the head clearing."""
    a = new(sk, 'fall_tumble', 2.6, 'back', alive=1.2); a.lag = {'look': (2.4, .6)}
    a.key(.07, hips=(.02, .92, -.08), hr=(-6, 6, 0), lean=12, look=(16, 0, 0), armL=(48, 34, 0, 40), armR=(40, 38, 0, 44), cl=(6, 10), f='splay', hard=True); a.step('R', .08, .26, -.16, -.40, -16, lift=.07, heel=10, strike=20); a.key(.32, fk=0)
    a.key(.34, hips=(.02, .76, -.46), hr=(-22, 8, 0), lean=16, look=(20, 4, 0), armL=(10, 48, 0, 26), armR=(-10, 44, 0, 22)); a.key(.50, fk=1, hips=(.02, .34, -.74), hr=(-44, 8, 0), lean=26, look=(20, 4, 0), legL=(70, 12, 0, 66), legR=(62, 12, 0, 50), armL=(-40, 40, 0, 18), armR=(-44, 38, 0, 16))
    a.key(.58, hips=(.02, .15, -.82), hr=(-52, 8, 0), lean=30, look=(16, 4, 0), legL=(84, 12, 0, 60), legR=(76, 12, 0, 40), armL=(-38, 46, 0, 22), armR=(-40, 44, 0, 20), hard=True)
    back(a, .80, .02, -.92, 8, lean=12, look=(-30, 10, 0), legL=(84, 12, 0, 70), legR=(70, 12, 0, 46), armL=(20, 64, 0, 40), armR=(10, 60, 0, 40), lookw=1); a.key(.96, armL=(40, 42, -14, 70)); back(a, 1.10, .02, -.94, 8, legL=(50, 14, 0, 84), legR=(12, 14, 0, 14), armL=(46, 16, -34, 96), armR=(14, 58, 0, 40), look=(-66, 30, 0), f='claw', lookw=1)
    back(a, 1.7, .02, -.94, 8, legL=(48, 16, 0, 86), legR=(26, 14, 0, 40), armL=(46, 16, -34, 98), armR=(60, 40, 0, 110), look=(-70, -26, 0), f='claw', lookw=1, lean=3); back(a, 2.6, .02, -.94, 8, legL=(46, 14, 0, 84), legR=(44, 14, 0, 78), armL=(36, 16, -26, 80), armR=(20, 52, 0, 60), look=(-56, 4, 0), f='relax', lookw=1, lean=6)
    return a.event(.56, 'land', s=1).event(.76, 'land', s=.5)


def bail(sk):
    """Out of the door of a moving car (the seat's frame, x out): the shoulder to the door, knees up, out and down on the near arm, and over and over along the road."""
    a = Actor(sk, 'bail', 2.5); a.alive = .2; a.meta.update(face='front', exit=.46); a.lag = {'look': (3.4, .6)}
    a.key(0, **{**S0, **dict(hips=(0, SEAT_Y, .03), hr=(-9, 0, 0), lean=-3, look=(2, 0, 0), fk=1, legL=(83, 3, 0, 43), legR=(83, 3, 0, 43), armL=(49, 10, 0, 40), armR=(49, 5, 0, 36), f='wheel', k=.95)})
    a.key(.13, hips=(.04, SEAT_Y + .01, .02), hr=(-6, 24, -4), turn=10, lean=4, look=(14, 62, 0), armL=(66, 40, 0, 30), clL=(6, 14), fL='flat')
    a.key(.26, hips=(.38, SEAT_Y + .17, 0), hr=(10, 48, -14), lean=26, turn=0, look=(20, 66, 0), legL=(92, 14, 0, 92), legR=(96, 6, 0, 100), armL=(84, 30, 0, 24), armR=(50, 14, 0, 60), k=.97, f='open')
    a.key(.40, hips=(1.02, SEAT_Y + .30, -.06), hr=(34, 74, -10), spin=0, lean=34, look=(50, 80, 0), lookw=1, sink=0, legL=(92, 8, 0, 112), legR=(98, 6, 0, 118), armL=(92, 24, -12, 62), armR=(74, 20, -12, 92), k=1, cl=(6, 14))
    a.key(.58, hips=(1.66, .72, -.08), hr=(72, 88, 0), spin=-20, lean=40, lookw=.3, look=(40, 40, 0), legL=(74, 6, 0, 96), legR=(80, 6, 0, 100), armL=(84, 36, -16, 100), armR=(72, 32, -16, 110), f='fist')
    a.key(.74, hips=(2.10, .26, -.06), hr=(90, 92, 0), spin=-76, lean=36, lookw=0, look=(26, 0, 0), sink=.7, legL=(60, 4, 0, 84), legR=(66, 4, 0, 88), armL=(72, 36, -16, 110), armR=(70, 32, -16, 112), hard=True)
    a.key(.94, hips=(2.26, .30, 0), spin=-230, lean=34, sink=.75); a.key(1.14, hips=(2.36, .24, .04), spin=-400, lean=26, sink=.9, legL=(46, 4, 0, 70), legR=(52, 4, 0, 76), armR=(58, 38, -10, 86)); a.key(1.38, hips=(2.42, .20, .06), spin=-560, lean=14, legL=(26, 8, 0, 44), legR=(34, 8, 0, 52), armL=(60, 34, -10, 96), armR=(64, 32, -10, 98))
    a.key(1.62, hips=(2.45, .15, .07), hr=(90, 94, 0), spin=-672, lean=4, sink=1, legL=(8, 12, 0, 20), legR=(16, 14, 0, 30), armL=(96, 40, 0, 96), armR=(44, 56, 0, 40), f='open', foot=(0, 0, 0))
    a.key(1.85, hips=(2.46, .13, .07), hr=(90, 95, 0), spin=-720, lean=0, sink=1, look=(0, 46, 0), lookw=0, armL=(124, 50, 0, 98), armR=(22, 42, 0, 26), legL=(0, 12, 0, 8), legR=(14, 18, 0, 34), foot=(44, 8, 0), f='limp', lay=.2)
    tie(a, 'R', lambda t: rim(150), [(0, 1), (.14, 1), (.24, 0)], n=(.7, -.1, .5), e=(.25, .4, .85))
    a.curve('door', [(0, 0), (.10, 0), (.22, .7), (.32, 1.2), (2.5, 1.2)])
    return a.event(.10, 'open').event(.72, 'land', s=1.3).event(1.04, 'land', s=.5).event(1.40, 'land', s=.35)


# ---------------------------------------------------------------- off a motorbike
RIDE = dict(hips=(0, .80, 0), hr=(8, 0, 0), lean=20, look=(-6, 0, 0), fk=1, legL=(72, 19, 0, 72), legR=(72, 19, 0, 72), armL=(62, 14, 0, 26), armR=(62, 14, 0, 26), f='grip', cl=(2, 10))


def ride(sk, name, dur, face):
    a = new(sk, name, dur, face); a.lag = {'look': (2.6, .5), 'leg': (3.2, .5)}; a.key(0, **{**S0, **RIDE}); return a


def ride_over(sk):
    """Over the bars: hands out for the road, the head tucked, over a shoulder and over again."""
    a = ride(sk, 'ride_over', 2.9, 'front')
    a.key(.12, hips=(0, .92, .16), hr=(24, 0, 0), lean=22, look=(4, 0, 0), armL=(78, 16, 0, 20), armR=(78, 16, 0, 20), legL=(52, 22, 0, 60), legR=(48, 22, 0, 56), hard=True)
    a.key(.34, hips=(0, 1.26, .56), hr=(62, 4, 4), lean=6, look=(44, 0, 0), armL=(118, 22, 0, 24), armR=(112, 24, 0, 28), legL=(8, 16, 0, 46), legR=(-4, 16, 0, 38), f='splay')
    a.key(.58, hips=(.03, 1.06, .98), hr=(102, 8, 6), lean=10, look=(84, 6, 0), lookw=1, armL=(128, 24, 0, 22), armR=(120, 22, 0, 26), legL=(14, 14, 0, 50), legR=(2, 14, 0, 40))
    a.key(.80, hips=(.05, .74, 1.28), hr=(142, 10, 4), lean=30, lookw=0, look=(40, 0, 0), armL=(134, 24, 0, 70), armR=(120, 14, 0, 96), legL=(40, 12, 0, 64), legR=(30, 12, 0, 60), hard=True)
    a.key(.98, hips=(.06, .50, 1.58), hr=(214, 12, 6), lean=42, look=(44, 0, 0), sink=0, armL=(90, 10, -20, 100), armR=(84, 6, -20, 108), legL=(76, 10, 0, 90), legR=(70, 10, 0, 94)); a.key(1.14, hips=(.06, .15, 1.80), hr=(292, 14, 2), lean=30, sink=.5, legL=(70, 12, 0, 50), legR=(78, 12, 0, 66), armL=(40, 50, 0, 50), armR=(44, 48, 0, 54), hard=True)
    a.key(1.36, hips=(.06, .52, 2.06), hr=(376, 16, 10), lean=34, sink=0, look=(26, 0, 0), legL=(50, 16, 0, 84), legR=(60, 14, 0, 88), armL=(76, 40, 0, 50), armR=(64, 46, 0, 56)); a.key(1.58, hips=(.05, .24, 2.30), hr=(436, 16, 6), lean=10, lookw=0, look=(-10, 0, 0), armL=(126, 36, 0, 60), armR=(116, 40, 0, 70), legL=(10, 12, 0, 44), legR=(20, 12, 0, 50), sink=.5, hard=True)
    a.key(1.78, hips=(.05, .13, 2.42), hr=(450, 16, 0), lean=-2, sink=1, look=(0, -44, 0), armL=(140, 54, 0, 84), armR=(96, 56, 0, 92), legL=(-2, 12, 0, 12), legR=(12, 16, 0, 30), foot=(46, 10, 0), f='limp')
    return a.event(.78, 'land', s=1.2).event(1.12, 'land', s=1.2).event(1.56, 'land', s=.8)


def ride_side(sk):
    """The wheels go from under him: down on the left hip and forearm with the machine, along the road on his side, and over onto his back."""
    a = ride(sk, 'ride_side', 2.6, 'back')
    a.key(.14, hips=(.10, .72, .02), hr=(6, -6, -24), lean=14, bend=8, look=(4, 4, -6), armL=(56, 34, 0, 34), armR=(64, 20, 0, 24), legL=(60, 34, 0, 60), legR=(66, 30, 0, 66), hard=True)
    a.key(.34, hips=(.36, .34, .08), hr=(0, -12, -62), lean=12, bend=14, look=(10, 10, -16), armL=(40, 60, 0, 60), armR=(70, 40, 0, 30), legL=(52, 12, 0, 70), legR=(50, 36, 0, 70), f='splay', sink=0)
    a.key(.44, hips=(.44, .17, .10), hr=(-4, -14, -80), sink=.6, bend=10, armL=(34, 62, 0, 84), armR=(58, 52, 0, 36), legL=(40, 8, 0, 60), legR=(36, 32, 0, 60), hard=True)
    a.key(.80, hips=(.52, .155, .16), hr=(-14, -24, -84), sink=.9, bend=8, lean=10, look=(16, 16, -30), lookw=1, legL=(30, 10, 0, 44), legR=(38, 24, 0, 66), armL=(40, 60, 0, 90), armR=(40, 60, 0, 40))
    a.key(1.20, hips=(.56, .14, .20), hr=(-40, -52, -78), sink=1, bend=2, lean=4, look=(-20, -10, -30), lookw=.5, legL=(20, 12, 0, 30), legR=(30, 22, 0, 60), armL=(30, 66, 0, 70), armR=(30, 66, 0, 44))
    a.key(1.60, hips=(.58, .13, .22), hr=(-84, -84, -10), sink=1, bend=0, lean=0, look=(-70, -70, 0), lookw=.6, legL=(4, 14, 0, 10), legR=(20, 24, 0, 46), armL=(16, 70, 0, 44), armR=(6, 54, 0, 40), f='limp', foot=(24, 14, 0))
    return a.event(.42, 'land', s=1.1).event(1.45, 'land', s=.4)


def ride_back(sk):
    """Off over the back wheel: the bars pull out of his hands and the road comes up behind him."""
    a = ride(sk, 'ride_back', 2.4, 'back')
    a.key(.14, hips=(0, .90, -.16), hr=(-28, 0, 0), lean=26, look=(6, 0, 0), armL=(84, 12, 0, 6), armR=(84, 12, 0, 6), legL=(84, 22, 0, 60), legR=(84, 22, 0, 60), hard=True)
    a.key(.36, hips=(0, .78, -.56), hr=(-62, 4, 0), lean=22, look=(-20, 0, 0), lookw=1, sink=0, armL=(98, 38, 0, 24), armR=(86, 42, 0, 26), legL=(78, 20, 0, 50), legR=(70, 20, 0, 40), f='splay')
    a.key(.56, hips=(0, .22, -.86), hr=(-82, 6, 0), lean=18, look=(-40, 4, 0), legL=(66, 16, 0, 50), legR=(56, 16, 0, 38), armL=(40, 70, 0, 26), armR=(30, 66, 0, 28), sink=.4, hard=True)
    a.key(.78, hips=(0, .26, -1.10), hr=(-110, 8, 0), lean=26, lookw=.4, sink=.2, legL=(86, 14, 0, 60), legR=(78, 14, 0, 50), armL=(50, 78, 0, 34), armR=(40, 74, 0, 36)); back(a, 1.04, 0, -1.28, 8, hard=True, legL=(34, 14, 0, 30), legR=(26, 16, 0, 20), armL=(30, 80, 0, 40), armR=(22, 76, 0, 44))
    back(a, 1.4, 0, -1.32, 8, legR=(30, 26, 0, 62)); back(a, 2.4, 0, -1.32, 8, legR=(29, 27, 0, 62), look=(-74, 40, 0))
    return a.event(.54, 'land', s=1.2).event(1.02, 'land', s=.7)


def ride_slump(sk):
    """Nothing left in him: down over the tank, and slowly off to one side."""
    a = ride(sk, 'ride_slump', 2.6, 'side')
    a.key(.22, hips=(0, .79, .04), hr=(12, 0, 0), lean=38, look=(40, 0, 6), armL=(66, 32, 0, 30), armR=(66, 32, 0, 30), f='limp'); a.key(.62, hips=(.04, .76, .08), hr=(14, 4, -10), lean=48, look=(62, 6, -6), lookw=1, sink=0, armL=(56, 36, 0, 24), armR=(58, 36, 0, 24))
    a.key(1.02, hips=(.24, .56, .12), hr=(16, 14, -46), lean=42, bend=4, look=(50, 10, -20), legL=(66, 24, 0, 66), legR=(52, 24, 0, 60), armL=(44, 34, 0, 30), armR=(20, 30, 0, 24))
    c = dict(hips=(.42, .16, .16), hr=(20, 24, -88), sink=1, lean=30, bend=0, look=(24, 0, 0), lookw=0, legL=(60, 4, 0, 74), legR=(40, 8, 0, 66), armL=(58, 20, 0, 50), armR=(30, 10, 0, 40)); a.key(1.28, hard=True, **c); a.key(1.75, **{**c, 'legL': (48, 4, 0, 62), 'legR': (28, 6, 0, 48), 'lean': 22, 'armR': (40, 4, 0, 30)})
    return a.event(1.26, 'land', s=.9)


# ---------------------------------------------------------------- up again
def getup_front(sk):
    a = Actor(sk, 'getup_front', 2.1); a.alive = .6; a.meta['face'] = 'front'; a.key(0, **S0); front(a, 0, 0, 0, armR=(108, 52, 0, 104), armL=(124, 50, 0, 98)); get_up(a, 0, 0, 0, 0); a.key(2.1, **{k: v for k, v in S0.items() if k not in ('hips',)}); return a


def getup_back(sk):
    """From flat on his back: the knees come up, over the right elbow to a hand, the left knee under him, and up with a push."""
    a = Actor(sk, 'getup_back', 2.7); a.alive = .6; a.meta['face'] = 'back'; a.key(0, **S0); back(a, 0, 0, 0, legL=(46, 14, 0, 84), legR=(44, 14, 0, 78), armL=(36, 16, -26, 80), armR=(20, 52, 0, 60), look=(-56, 4, 0), lookw=1, lean=6, f='relax')
    a.key(.34, hips=(0, .135, 0), hr=(-76, -6, -10), lean=26, turn=-12, look=(-10, 0, 0), armL=(84, 10, 0, 40), armR=(-24, 46, 0, 70), legL=(60, 10, 0, 92), legR=(40, 16, 0, 64), sink=.8, fL='open', fR='flat')
    a.key(.72, hips=(0, .13, .03), hr=(-36, -20, -14), lean=34, turn=-14, look=(8, -10, 0), armL=(60, 14, 0, 40), armR=(-44, 34, 0, 26), legL=(84, 8, 0, 104), legR=(62, 26, 0, 86), sink=.6, wrR=(-50, 0, 0))          # sitting, propped on the right hand
    a.key(1.10, hips=(.02, .30, .14), hr=(6, -46, -16), lean=34, turn=-10, look=(20, -40, 0), armL=(52, 42, 0, 62), armR=(16, 30, 0, 12), legL=(104, 10, 0, 112), legR=(22, 26, 0, 110), sink=0, foot=(0, 0, 0))            # the weight on the hand, a knee under him
    a.key(0, plantL=(.16, .46, -20), plantR=(-.04, -.12, -50), pitchR=40, pitchL=0, lift=0); a.key(1.16, fk=1); a.key(1.40, fk=0, pitchR=40)
    a.key(1.46, hips=(.04, .50, .22), hr=(16, -34, -4), lean=32, turn=0, look=(14, -26, 0), armL=(56, 36, 0, 56), armR=(34, 26, 0, 30), wrR=(0, 0, 0), f='relax')
    a.step('R', 1.60, 1.94, -.06, .36, -14, lift=.09, heel=44); a.key(1.84, hips=(.06, .78, .36), hr=(12, -18, 0), lean=26, look=(4, -12, 0), armL=(26, 14, 0, 46), armR=(14, 16, 0, 40))
    a.key(2.30, hips=(.04, .94, .40), hr=(0, -8, 0), lean=5, look=(0, -4, 0), armL=(4, 8, 0, 20), armR=(2, 8, 0, 20)); a.key(2.7, hips=(.04, .945, .40), hr=(0, -8, 0), lean=2, look=(2, -4, 0), armL=(1, 7, 0, 16), armR=(0, 7, 0, 16))
    return a


def build(cal, ppl): return [f(cal) for f in (topple, clutch, sit, headshot, spin, gut, plant, crumple, fly, car, tumble, bail, ride_over, ride_side, ride_back, ride_slump, getup_front, getup_back)]
