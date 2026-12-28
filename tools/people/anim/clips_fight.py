"""Fists and feet. The guard, and seven blows out of it and back. The moment of each blow (event 'hit') is the one combat.js counts on (melee.js MOVES:
len x hit); after it the clip goes on into the recovery, which the next click may cut short."""
import math
from kit import Actor, SGN
from skel import D

TAU = 2 * math.pi
def add(p, d): return tuple(a + b for a, b in zip(p, d))
GL, GR = (.055, 1.425, .36), (-.11, 1.44, .26)          # where the fists live (the right just off the chin: any nearer, and the forearm goes into his chest)
G = dict(hips=(0, .892, -.02), hr=(3, -30, 0), lean=9, bend=0, turn=-6, look=(5, 2, 0), knee=10, f='fist', ik=1, ori=1, cl=(3, 8), fk=0,
         plantL=(.105, .20, -12), plantR=(-.125, -.21, -50), pitchL=0, pitchR=16, lift=0,
         handL=GL, handR=GR, nL=(-.85, .1, -.45), nR=(.85, .1, -.45), eL=(-.15, .86, .5), eR=(.15, .9, .42), poleL=(1, -1, .3), poleR=(1, -1, .3),
         legR=(20, 4, 0, 60), legL=(20, 4, 0, 60), foot=(0, 0, 0), armL=(60, 16, 0, 110), armR=(50, 18, 0, 118))
DOWN = dict(n=(0, -1, .55), e=(0, .55, 1))
RIDE = {k: G[k] for k in ('hips', 'hr', 'lean', 'turn', 'bend')}       # (the stance a riding hand's target is set in: kit.py ride)


def new(sk, name, dur):
    a = Actor(sk, name, dur); a.alive = .5; a.ride_ref = RIDE; a.key(0, **G); a.key(dur, **G); return a


def guard(sk):
    a = Actor(sk, 'guard', 1.6, loop=True); a.alive = .6; a.key(0, **G)

    def h(t, v):       # on his toes: a small bounce, the fists never still
        p = TAU * t / 1.6; b = math.sin(2 * p)
        v['hips'][1] += .011 * b; v['hips'][0] += .010 * math.sin(p); v['hips'][2] += .006 * math.cos(p); v['turn'][0] += 1.6 * math.sin(p + .6)
        for s, o in (('L', 0), ('R', 1.7)):
            v['hand' + s][1] += .011 * math.sin(2 * p - .7) + .008 * math.sin(p + o); v['hand' + s][2] += .014 * math.sin(p + o + .8); v['hand' + s][0] += .006 * math.sin(2 * p + o)
        v['pitchR'][0] += 5 * b
    a.hook.append(h); return a


def jab(sk):
    a = new(sk, 'jab', .46)
    a.key(.045, hips=(0, .888, -.03), turn=-2, handL=(.06, 1.42, .32))
    a.key(.12, hips=(.01, .880, .06), hr=(4, -36, 0), lean=10, turn=-20, clL=(3, 20), handL=(.0, 1.46, .87), nL=DOWN['n'], eL=DOWN['e'], handR=GR, rideR=1, hard=True)
    a.key(.155, hips=(.01, .880, .06), turn=-20, handL=(.0, 1.46, .865), nL=DOWN['n'], eL=DOWN['e'], clL=(3, 20), rideR=1); a.key(.30, handL=(.05, 1.44, .40), nL=G['nL'], eL=G['eL'], turn=-9, clL=(3, 9), rideR=.5); a.key(.40, rideR=0)
    a.step('L', .02, .12, .10, .30, -8, lift=.025, heel=8, strike=-4); a.step('L', .26, .40, .105, .20, -12, lift=.02, heel=6, strike=0)
    return a.event(.12, 'hit')


def cross(sk):
    a = new(sk, 'cross', .62)
    a.key(.085, hips=(0, .870, -.05), hr=(3, -42, 0), turn=-16, handR=add(GR, (-.03, -.02, -.02)), rideR=1, clR=(2, -4), pitchR=10, rideL=1)
    a.key(.184, hips=(.02, .862, .11), hr=(7, 8, 0), lean=14, turn=32, look=(4, 0, 3), clR=(2, 22), handR=(.01, 1.46, .92), rideR=0, nR=DOWN['n'], eR=DOWN['e'], handL=GL, rideL=1, pitchR=48, plantR=(-.125, -.21, -16), kneeR=2, hard=True)
    a.key(.225, hips=(.02, .862, .115), hr=(7, 9, 0), turn=33, clR=(2, 22), handR=(.01, 1.46, .915), nR=DOWN['n'], eL=G['eL'], eR=DOWN['e'], handL=GL, rideL=1, pitchR=48, plantR=(-.125, -.21, -16))
    a.key(.42, hips=(0, .88, .02), hr=(4, -20, 0), turn=2, handR=(-.06, 1.43, .30), nR=G['nR'], eR=G['eR'], clR=(3, 9), pitchR=22, plantR=(-.125, -.21, -42), rideL=.4)
    a.key(.52, rideL=0)
    return a.event(.184, 'hit')


def hook(sk):
    a = new(sk, 'hook', .66)
    a.key(.11, hips=(.03, .865, -.02), hr=(4, -14, -3), lean=11, turn=18, handL=(.26, 1.36, .26), poleL=(1, -.3, 0), eL=(-.1, .5, .9), nL=(-.8, -.2, .2), plantL=(.105, .20, -6), handR=GR, rideR=1)
    a.key(.21, hips=(-.02, .868, .05), hr=(4, -60, 2), lean=10, turn=-26, look=(5, 0, -3), clL=(10, 20), handL=(-.08, 1.50, .60), poleL=(.1, .22, -1), eL=(-1, .05, .15), nL=(.1, -.5, -.9), handR=GR, rideR=1, plantL=(.105, .20, -54), pitchL=34, pitchR=4, hard=True)
    a.key(.30, hips=(-.02, .868, .04), hr=(4, -64, 2), turn=-32, clL=(10, 16), handL=(-.26, 1.48, .44), poleL=(.1, .22, -1), eL=(-1, .05, -.3), nL=(.3, -.5, -.8), plantL=(.105, .20, -58), pitchL=34, rideR=1)
    a.key(.48, hr=(3, -38, 0), turn=-10, handL=(.04, 1.43, .34), poleL=(.4, -1, -.1), nL=G['nL'], eL=G['eL'], clL=(3, 8), plantL=(.105, .20, -20), pitchL=8, rideR=.4)
    a.key(.58, rideR=0)
    return a.event(.21, 'hit')


def uppercut(sk):
    a = new(sk, 'uppercut', .70)
    a.key(.12, hips=(-.03, .770, -.03), hr=(6, -38, 0), lean=20, turn=-18, look=(-4, 0, 0), handR=add(GR, (-.07, -.32, .02)), rideR=1, nR=(.3, .9, .1), eR=(.1, -.1, 1), poleR=(1, -.6, -.6), handL=GL, rideL=1, pitchR=26)
    a.key(.23, hips=(.03, .930, .08), hr=(0, 8, 0), lean=0, turn=30, look=(-4, 0, 0), clR=(14, 18), handR=(.0, 1.60, .54), rideR=0, nR=(0, .1, -1), eR=(.05, 1, .1), poleR=(1, -1, .2), handL=GL, rideL=1, pitchR=50, plantR=(-.125, -.21, -14), hard=True)
    a.key(.30, hips=(.03, .935, .08), hr=(-1, 10, 0), lean=-2, turn=32, clR=(16, 18), handR=(.01, 1.70, .47), nR=(0, .1, -1), eR=(.05, 1, 0), pitchR=52, plantR=(-.125, -.21, -14), rideL=1)
    a.key(.50, hips=(0, .885, 0), hr=(3, -22, 0), lean=8, turn=0, handR=(-.07, 1.45, .25), nR=G['nR'], eR=G['eR'], clR=(3, 8), pitchR=20, plantR=(-.125, -.21, -44), poleR=G['poleR'], rideL=.4)
    a.key(.60, rideL=0)
    return a.event(.23, 'hit')


KA = dict(ik=0, ori=0)


def kick(sk):
    """The sole of the right foot into his belly: the knee comes up first, the hip goes in behind it."""
    a = new(sk, 'kick', .92)
    a.key(.06, hips=(.02, .875, 0), ikR=.6, ikL=.6)
    a.key(.16, hips=(.06, .925, .05), hr=(-8, -12, 0), lean=6, turn=0, fkR=1, legR=(92, 2, 0, 112), footR=(-6, 0, 0), armL=(46, 30, 0, 88), armR=(28, 40, 0, 80), **KA)
    a.key(.285, hips=(.07, .925, .17), hr=(-24, -4, 0), lean=-4, look=(6, 0, 0), legR=(74, 0, 0, 4), footR=(-16, 0, 0), armL=(34, 42, 0, 72), armR=(4, 52, 0, 60), plantL=(.105, .20, 14), pitchL=10, clL=(6, 4), clR=(6, -4), hard=True)
    a.key(.35, hips=(.07, .925, .18), hr=(-24, -4, 0), legR=(74, 0, 0, 5), footR=(-12, 0, 0), plantL=(.105, .20, 14), pitchL=10)
    a.key(.50, hips=(.06, .915, .10), hr=(-8, -12, 0), lean=8, legR=(72, 2, 0, 92), footR=(4, 0, 0), armL=(50, 26, 0, 96), armR=(36, 34, 0, 92), pitchL=2, fkR=1)
    a.key(.60, liftR=.10, plantR=(-.125, -.14, -44), fkR=.6, ikL=.5, ikR=.5, oriL=.5, oriR=.5); a.key(.70, fkR=0, liftR=.02, plantR=(-.125, -.21, -50)); a.key(.74, liftR=0)
    return a.event(.285, 'hit').event(.72, 'foot', side='R')


def roundhouse(sk):
    """Round from the hip with the shin: the standing foot turns, the trunk tips away to balance it."""
    a = new(sk, 'roundhouse', 1.12)
    a.key(.07, hips=(.02, .87, 0), turn=-12, ik=.6)
    a.key(.21, hips=(.06, .925, .03), hr=(2, 14, -8), lean=4, bend=6, turn=-8, look=(4, 0, 0), fkR=1, legR=(52, 46, 0, 108), footR=(30, 0, 0), armL=(52, 34, 0, 84), armR=(34, 46, 0, 76), plantL=(.105, .20, 38), pitchL=14, **KA)
    a.key(.36, hips=(.06, .935, .12), hr=(2, 76, -28), lean=0, bend=12, turn=-34, look=(4, 0, 6), legR=(26, 66, 0, 10), footR=(34, 0, 0), armL=(58, 38, 0, 80), armR=(-38, 40, 0, 24), plantL=(.105, .20, 104), pitchL=22, clR=(4, -8), hard=True)
    a.key(.45, hips=(.06, .935, .11), hr=(2, 100, -22), turn=-40, legR=(34, 58, 0, 26), footR=(30, 0, 0), armR=(-40, 34, 0, 26), plantL=(.105, .20, 112), pitchL=20)
    a.key(.62, hips=(.04, .91, .06), hr=(2, 62, -8), lean=6, bend=0, turn=-22, legR=(50, 30, 0, 78), footR=(10, 0, 0), armR=(16, 28, 0, 80), armL=(54, 28, 0, 96), plantL=(.105, .20, 78), pitchL=16)
    a.key(.80, hips=(.02, .89, 0), hr=(3, 4, 0), turn=-8, fkR=1, legR=(24, 12, 0, 70), plantL=(.105, .20, 20), pitchL=10, ik=.5, ori=.5); a.key(.90, fkR=0, plantR=(-.125, -.21, -50), liftR=.03); a.key(.95, liftR=0, pitchL=0, plantL=G['plantL'])
    return a.event(.36, 'hit').event(.93, 'foot', side='R')


def stomp(sk):
    a = new(sk, 'stomp', .86)
    a.key(.15, hips=(.06, .935, .04), hr=(-6, -10, 0), lean=14, look=(40, 0, 0), fkR=1, legR=(96, 4, 0, 104), footR=(-6, 0, 0), armL=(46, 44, 0, 60), armR=(26, 54, 0, 56), clL=(10, 0), clR=(10, 0), **KA)
    a.key(.28, hips=(.02, .80, .17), hr=(14, -6, 0), lean=26, look=(52, 0, 0), fkR=0, plantR=(-.06, .46, -6), pitchR=-4, liftR=.10, armL=(22, 40, 0, 44), armR=(-14, 46, 0, 40), clL=(-2, 0), clR=(-2, 0), pitchL=24, hard=True)
    a.key(.14, plantR=(-.10, .30, -10), liftR=.4, pitchR=0); a.key(.37, hips=(.02, .785, .17), lean=23, look=(50, 0, 0), plantR=(-.06, .46, -6), liftR=.10, pitchR=-4, pitchL=26)
    a.key(.50, liftR=.18, plantR=(-.09, .20, -20), pitchR=16, hips=(.04, .87, .07), lean=16, look=(26, 0, 0), armL=(44, 28, 0, 88), armR=(34, 32, 0, 92), ik=.3, ori=.3, pitchL=8)
    a.key(.66, plantR=(-.125, -.21, -50), liftR=0, pitchR=16)
    return a.event(.28, 'hit').event(.66, 'foot', side='R')


def build(cal, ppl): return [guard(cal), jab(cal), cross(cal), hook(cal), uppercut(cal), kick(cal), roundhouse(cal), stomp(cal)]
