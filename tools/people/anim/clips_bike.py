"""Motorbikes: getting on, getting off, and shoving the rider off first. Frame: the ground under the rider's hips, x out of the bike's left side, z forward.
The measures are the roadster's; the game lays hands and feet on the real grips and pegs with the curves gripL/R and pegL/R."""
from kit import Actor, SGN
from clips_car import tie

SIT_Y = .90
GRIP = {'L': (.42, 1.155, .41), 'R': (-.42, 1.155, .41)}
PEG = {'L': (.31, .37, 6), 'R': (-.31, .37, -6)}
PEG_Y, KERB = .225, (.40, .18, 14)              # the sole on the peg; his left foot on the road while it stands
RIDE = dict(hips=(0, SIT_Y, 0), hr=(0, 0, -2), lean=22, bend=0, turn=0, look=(2, 0, 0), armL=(50, 14, 0, 40), armR=(50, 14, 0, 40))
BESIDE = dict(hips=(.70, .945, -.12), hr=(0, -24, 0), lean=3, bend=0, turn=0, look=(14, -30, 0), armL=(4, 8, 0, 20), armR=(4, 8, 0, 20), f='relax')


def beside(a, t=0):
    a.key(t, plantL=(.80, -.02, -18), plantR=(.62, -.20, -32), **BESIDE)


def on_grip(a, s, keys):
    sg = SGN[s]; tie(a, s, lambda t: GRIP[s], keys, n=(0, -.75, .65), e=(-sg * .10, .62, .78)); a.curve('grip' + s, ([(0, keys[0][1])] if keys[0][0] > 0 else []) + keys + ([(a.dur, keys[-1][1])] if keys[-1][0] < a.dur else []))


def mount(sk):
    """On from the left: up to it, a hand on the grip, the other on the tank, the right leg back and over the seat, down onto it, the bike up off its stand."""
    a = Actor(sk, 'mount', 1.95); a.alive = .6; a.lag = {'look': (3.4, .75)}; beside(a)
    a.step('L', .04, .30, .42, .16, 6, lift=.10); a.key(.30, plantR=(.62, -.20, -32), liftR=0, pitchR=0)
    a.key(.22, hips=(.60, .935, -.02), hr=(2, -20, 0), lean=12, look=(24, -34, 0), armL=(34, 12, 0, 44), armR=(30, 12, 0, 46), fL='open', fR='open')
    a.key(.44, hips=(.45, .925, .04), hr=(4, -16, -4), lean=16, bend=4, look=(26, -20, 0), kneeL=12)
    on_grip(a, 'L', [(.12, 0), (.34, 1), (1.95, 1)]); a.key(.36, fL='wheel'); a.key(1.95, fL='wheel')
    tie(a, 'R', lambda t: (-.02, .985, .24), [(.22, 0), (.42, 1), (.78, 1), (.92, 0)], n=(.1, -1, .1), e=(-.45, -.05, .9)); a.key(.42, fR='flat'); a.key(.94, fR='open', armR=(30, 36, 0, 50))
    # the right leg: off the toe, back and up, over the seat with the knee out, down to its peg
    a.key(.28, pitchR=0); a.key(.40, kneeR=12, pitchR=22); a.key(.50, plantR=(.60, -.26, -34), liftR=.05, pitchR=46, kneeR=30)
    a.key(.64, plantR=(.46, -.66, -46), liftR=.50, pitchR=58, kneeR=66); a.key(.78, plantR=(.06, -.76, -50), liftR=.93, pitchR=52, kneeR=78)
    a.key(.90, plantR=(-.30, -.50, -40), liftR=.82, pitchR=40, kneeR=66); a.key(1.04, plantR=(-.42, -.06, -20), liftR=.44, pitchR=14, kneeR=34)
    a.key(1.22, plantR=(-.34, .32, -8), liftR=.26, pitchR=-8, kneeR=14); a.key(1.32, plantR=PEG['R'], liftR=PEG_Y, pitchR=-4, kneeR=10)
    a.key(.64, hips=(.40, .945, .03), hr=(8, -20, -16), lean=16, bend=8, look=(26, -10, 8)); a.key(.80, hips=(.31, .965, .02), hr=(10, -18, -24), lean=18, bend=12, look=(22, -4, 12))
    a.key(.96, hips=(.17, .960, .01), hr=(8, -8, -14), lean=18, bend=6, look=(20, -4, 6)); a.key(1.12, hips=(.06, .920, .01), hr=(4, -2, -5), lean=22, bend=0, look=(22, -6, 0))
    a.key(1.24, hips=(.03, SIT_Y - .022, -.01), hr=(0, 0, -3), lean=18)             # down on the springs
    a.key(.70, plantL=(.42, .16, 6), liftL=0, pitchL=0); a.key(1.2, plantL=KERB, kneeL=20)
    on_grip(a, 'R', [(0, 0), (1.10, 0), (1.34, 1), (1.95, 1)]); a.key(1.36, fR='wheel')
    a.key(1.40, hips=(.02, SIT_Y + .006, .02), hr=(2, 0, 2), lean=26, bend=-4, look=(8, 10, 0))     # and it comes up off its stand
    a.key(1.62, hr=(0, 0, -3), bend=2, look=(0, -8, 0)); a.key(1.95, **RIDE); a.key(1.95, plantL=KERB, liftL=0, pitchL=0, plantR=PEG['R'], liftR=PEG_Y, pitchR=-4)
    a.curve('seat', [(0, 0), (.8, 0), (1.22, 1), (1.95, 1)]); a.curve('pegR', [(0, 0), (1.10, 0), (1.32, 1), (1.95, 1)]); a.curve('kerbL', [(0, 0), (.9, 0), (1.3, 1), (1.95, 1)])
    return a.event(.30, 'foot', s=.5).event(.22, 'in').event(1.22, 'sit').event(1.56, 'control')


def dismount(sk):
    """Off to the left: the weight onto the left foot, the right leg back over the seat, down beside it, a last hand on the grip, and away from it."""
    a = Actor(sk, 'dismount', 1.75); a.alive = .6; a.lag = {'look': (3.4, .75)}
    a.key(0, f='wheel', **RIDE); a.key(0, plantL=KERB, liftL=0, pitchL=0, plantR=PEG['R'], liftR=PEG_Y, pitchR=-4, kneeL=20, kneeR=10)
    on_grip(a, 'L', [(0, 1), (.80, 1), (.98, 0)]); on_grip(a, 'R', [(0, 1), (.22, 1), (.36, 0)])
    tie(a, 'R', lambda t: (-.02, .985, .24), [(.50, 0), (.62, 1), (.76, 1), (.90, 0)], n=(.1, -1, .1), e=(-.45, -.05, .9)); a.key(.36, fR='open', armR=(34, 38, 0, 50)); a.key(.62, fR='flat'); a.key(.90, fR='relax')
    a.key(.16, hips=(.05, SIT_Y + .012, .02), hr=(2, 2, -4), lean=24, look=(16, 24, 0))
    a.key(.12, plantR=PEG['R'], liftR=PEG_Y, pitchR=-4); a.key(.28, plantR=(-.42, -.02, -18), liftR=.42, pitchR=16, kneeR=36)
    a.key(.42, plantR=(-.30, -.50, -40), liftR=.82, pitchR=40, kneeR=66); a.key(.54, plantR=(.06, -.76, -50), liftR=.93, pitchR=52, kneeR=78)
    a.key(.68, plantR=(.40, -.64, -30), liftR=.48, pitchR=46, kneeR=58); a.key(.84, plantR=(.34, -.24, -6), liftR=.07, pitchR=6, kneeR=20); a.key(.90, plantR=(.30, -.21, -4), liftR=0, pitchR=0, kneeR=8)
    a.key(.30, hips=(.15, .955, .02), hr=(6, -6, -13), lean=18, bend=6, look=(20, 8, 6)); a.key(.46, hips=(.28, .968, .02), hr=(10, -14, -24), lean=18, bend=12, look=(22, 4, 12))
    a.key(.64, hips=(.40, .940, .02), hr=(8, -10, -14), lean=16, bend=6, look=(20, 10, 6)); a.key(.90, hips=(.38, .925, .00), hr=(4, 2, 0), lean=14, bend=0, look=(12, 24, 0), kneeL=10)
    a.step('L', .98, 1.20, .86, .10, 24, lift=.06); a.step('R', 1.20, 1.42, .66, .04, 12, lift=.05)
    a.key(.98, armL=(20, 16, 0, 34)); a.key(1.14, hips=(.60, .935, .00), hr=(1, 12, 0), lean=7, look=(6, 26, 0), fL='open', armR=(-6, 9, 0, 22)); a.key(1.24, armL=(12, 12, 0, 26), fL='relax')
    a.key(1.44, hips=(.78, .940, .03), hr=(0, 16, 0), lean=3, look=(2, 16, 0)); a.key(1.75, hips=(.79, .945, .03), hr=(0, 16, 0), lean=2, bend=0, turn=0, look=(0, 8, 0), armL=(2, 7, 0, 16), armR=(2, 7, 0, 16), f='relax')
    a.curve('pegR', [(0, 1), (.10, 1), (.22, 0), (1.75, 0)]); a.curve('kerbL', [(0, 1), (.10, 1), (.5, 0), (1.75, 0)])
    return a.event(.88, 'foot', s=.6).event(1.20, 'foot', s=.4).event(1.42, 'foot', s=.4).event(.84, 'off').event(1.30, 'free')


def unseat(sk):
    """Both hands into the rider's shoulder, the weight of a step behind them: he goes off the far side."""
    a = Actor(sk, 'unseat', 1.0); a.alive = .6; beside(a)
    a.key(.20, hips=(.74, .915, -.16), hr=(-2, -44, 0), lean=-2, turn=-12, look=(2, -70, 0), armL=(44, 10, 0, 108), armR=(40, 10, 0, 112), f='open')          # drawn back
    a.step('L', .14, .36, .46, .16, -52, lift=.07); a.key(.36, pitchR=0, plantR=(.62, -.20, -32)); a.key(.44, pitchR=26, plantR=(.62, -.20, -40))
    for s, z in (('L', .17), ('R', -.17)):
        tie(a, s, lambda t, z=z: (.22 - .34 * min(1, max(0, (t - .30) / .14)), 1.36, z), [(.16, 0), (.30, 1), (.44, 1), (.60, 0)], n=(-1, 0, 0), e=(-.15, 1, .1))
    a.key(.16, pole=(1, -.6, .2)); a.key(.60, pole=(1, -.6, .2)); a.key(.74, pole=(1, -1, -.2)); a.key(.32, fL='flat', fR='flat'); a.key(.40, hips=(.50, .895, -.02), hr=(6, -66, 0), lean=26, turn=0, bend=0, look=(4, -80, 0)); a.key(.50, hips=(.49, .90, -.01), lean=28)
    a.key(.60, pitchR=20); a.step('L', .62, .82, .80, -.02, -18, lift=.05); a.key(.74, pitchR=0, plantR=(.62, -.20, -32))
    a.key(.72, hips=(.60, .925, -.08), hr=(2, -46, 0), lean=10, look=(14, -70, 0), armL=(20, 12, 0, 50), armR=(18, 12, 0, 52), f='relax'); beside(a, 1.0)
    return a.event(.33, 'hit').event(.36, 'foot', s=.6)


def build(cal, ppl): return [mount(cal), dismount(cal), unseat(cal)]
