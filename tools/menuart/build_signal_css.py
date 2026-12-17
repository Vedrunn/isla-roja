"""Writes the bad-television-signal block of style.css (the opening's load-in: src/intro.js, index.html #loading).

    python tools/menuart/build_signal_css.py      (Blender's Python works too)

The damage is keyframes with random numbers in them, drawn once here (seed 1970) and pasted between the block's markers. Change the
strengths below and run it again. Times are seconds from the player's key; at LOCK the signal is clean.
"""
import os
import random
import re

R = random.Random(1970)
LOCK = 5.2
RGB, DAMAGE = 0.5, 0.5              # the colours slipping apart, and everything else the bad reception does (1 = the first version)
FIVE = 1.4                          # all of it starts this long after the key (the star becomes five stars first: style.css)
CSS = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'style.css')
START, END = '/* the picture and the title come in over a bad television signal', '@keyframes ld-out { to { opacity: 0; } }'


def A(t):                            # how bad the signal is, 0..1
    if t < 1.8: return 1.0
    if t < 2.8: return .85
    if t < 3.6: return .6
    if t < 4.4: return .38
    if t < 5.0: return .2
    if t < 5.15: return .75          # the last fit before it locks
    return 0


def pc(t): return f"{max(0, min(100, t / LOCK * 100)):.2f}%"
def kf(name, frames): return f"@keyframes {name} {{ " + " ".join(frames) + " }"


ts = [i * 0.07 for i in range(int(LOCK / 0.07) + 1)]
rgb_r, rgb_b, flick, hjit = [], [], [], []
for t in ts:
    a = A(t); kick = 2.6 if R.random() < .14 else 1
    dx = RGB * a * (0.35 + R.random() * 0.9) * kick; dy = RGB * a * (R.random() - .5) * 0.5
    rgb_r.append(f"{pc(t)} {{ transform: translate({dx:.2f}%, {dy:.2f}%); }}")
    dx2 = RGB * a * (0.35 + R.random() * 0.9) * kick
    rgb_b.append(f"{pc(t)} {{ transform: translate({-dx2:.2f}%, {-dy:.2f}%); }}")
    o = 1 - DAMAGE * a * (0.5 * R.random() if R.random() < .35 else 0.12 * R.random())
    flick.append(f"{pc(t)} {{ opacity: {o:.2f}; }}")
    hjit.append(f"{pc(t)} {{ transform: translateX({(R.random() - .5) * 0.5 * a:.2f}%); }}")   # the lines not quite holding still
rgb_r.append("100% { transform: none; }"); rgb_b.append("100% { transform: none; }"); flick.append("100% { opacity: 1; }"); hjit.append("100% { transform: none; }")
hold = [(0, 0), (.5, 0), (.52, 42), (.9, 0), (1.3, 0), (1.32, -7), (1.39, -7), (1.41, 0), (1.95, 0), (1.97, -28), (2.35, 0), (3.0, 0), (3.02, 5),
        (3.1, 5), (3.12, 0), (3.9, 0), (3.92, -2.5), (3.98, -2.5), (4.0, 0), (5.0, 0), (5.02, 3.5), (5.08, -2), (5.14, 0), (LOCK, 0)]
vhold = [f"{pc(t)} {{ translate: 0 {y * DAMAGE:.1f}%; }}" for t, y in hold]
tears = []
for n in range(4):
    k, t = ["0% { opacity: 0; transform: none; }"], 0.6 + R.random() * 0.4
    while t < 5.1:
        a = A(t); dur = 0.05 + R.random() * 0.14; dx = (R.random() * 2 - 1) * (2 + 6 * a) * DAMAGE
        k += [f"{pc(t)} {{ opacity: 1; transform: translateX({dx:.2f}%); }}", f"{pc(t + dur / 2)} {{ opacity: 1; transform: translateX({dx * -0.4:.2f}%); }}", f"{pc(t + dur)} {{ opacity: 0; transform: none; }}"]
        t += dur + 0.4 + R.random() * (0.8 + 1.6 * (1 - a))
    k.append("100% { opacity: 0; transform: none; }")
    tears.append(k)
snow = ["0% { opacity: 0; }", f"{pc(.5)} {{ opacity: 0; }}"]
for t in [i * 0.06 + 0.56 for i in range(int((LOCK - .56) / .06) + 1)]:
    lvl = {1.0: .5, .85: .4, .6: .28, .38: .17, .2: .08, .75: .34}.get(A(t), 0) * DAMAGE
    snow.append(f"{pc(t)} {{ opacity: {lvl * (0.8 + 0.4 * R.random()):.2f}; }}")
snow.append("100% { opacity: 0; }")
jit = [f"{i * 100 / 6:.2f}% {{ transform: translate({R.uniform(-24, 0):.1f}%, {R.uniform(-24, 0):.1f}%); }}" for i in range(6)]
# tape dropouts: thin white streaks across a line, there for a frame or two
drops = []
for n in range(5):
    k, t = ["0% { opacity: 0; }"], 0.6 + R.random() * 0.8
    while t < 5.0:
        y, x, w = R.uniform(4, 96), R.uniform(-10, 70), R.uniform(.25, 1)
        k += [f"{pc(t)} {{ opacity: .85; transform: translate({x:.1f}vw, {y:.1f}vh) scaleX({w:.2f}); }}", f"{pc(t + 0.05)} {{ opacity: 0; transform: translate({x:.1f}vw, {y:.1f}vh) scaleX({w:.2f}); }}"]
        t += 0.25 + R.random() * 1.1
    k.append("100% { opacity: 0; }")
    drops.append(k)

block = f"""/* the picture comes in over a bad television signal: the set comes on out of the stars' light, and the picture is pulled about by
   the bad reception (intro.js draws it into copies of its red, green and blue, a ghost, and a few bands, and lays them over the real
   one): the colours slipping apart, the ghost of a second path, the lines jittering, the vertical hold rolling and catching, bands torn sideways, tape dropouts,
   snow, the hum bars and the interference bar rolling, the brightness pumping, all on the rounded, dark-cornered, tinted screen of an
   old set. The signal gets better every second or so and at 5.2 s it locks: the copies are gone, the screen opens to the whole frame,
   the real picture is there. Written by tools/menuart/build_signal_css.py (random numbers, drawn once; its strengths at the
   top); strength by time: bad 0.5-1.8 s, then .85, .6, .38, .2, one last fit at 5 s, locked */
.ld-sig {{ position: absolute; inset: 0; isolation: isolate; opacity: 0; }}
.ld-sig {{ background: #000; }}
.ld-sig canvas {{ position: absolute; display: block; }}
.ld-ch {{ inset: 0; width: 100%; height: 100%; mix-blend-mode: screen; }}
.ld-ghost {{ inset: 0; width: 100%; height: 100%; mix-blend-mode: screen; opacity: .2; transform: translateX(2.4%); }}
.ld-tear {{ left: 0; width: 100%; opacity: 0; }}
.ld.ld-on .ld-sig {{ animation: ld-sigflick {LOCK}s steps(1, end) both, ld-hjit {LOCK}s steps(1, end) both, ld-out .01s {LOCK}s forwards; }}
.ld.ld-on .ld-cr {{ animation: ld-rgb-r {LOCK}s steps(1, end) both; }}
.ld.ld-on .ld-cb {{ animation: ld-rgb-b {LOCK}s steps(1, end) both; }}
""" + "".join(f".ld.ld-on .ld-tear{i + 1} {{ animation: ld-tear{i + 1} {LOCK}s linear both; }}\n" for i in range(4)) + f"""\
.ld-snow {{ position: absolute; left: -12%; top: -12%; width: 150%; height: 150%; pointer-events: none; opacity: 0; }}
.ld.ld-on .ld-snow {{ animation: ld-snowlvl {LOCK}s steps(1, end) both, ld-snowjit .3s steps(1, end) infinite; }}
.ld-scan {{ position: absolute; inset: 0; pointer-events: none; opacity: 0;
  background: repeating-linear-gradient(to bottom, rgba(0, 0, 0, .55) 0 1px, transparent 1px 3px); }}
.ld.ld-on .ld-scan {{ animation: ld-scan 5.8s linear both; }}
@keyframes ld-scan {{ 0%, 8% {{ opacity: 0; }} 10% {{ opacity: .9; }} 85% {{ opacity: .5; }} 100% {{ opacity: 0; }} }}
.ld-band {{ position: absolute; left: 0; right: 0; top: 0; height: 22vh; pointer-events: none; opacity: 0; mix-blend-mode: screen;
  background: linear-gradient(to bottom, transparent, rgba(220, 220, 210, .1) 40%, rgba(255, 255, 245, .18) 50%, rgba(220, 220, 210, .1) 60%, transparent); }}
.ld.ld-on .ld-band {{ animation: ld-band 1.55s linear .6s 3; }}
@keyframes ld-band {{ 0% {{ opacity: 1; transform: translateY(-25vh); }} 100% {{ opacity: 1; transform: translateY(105vh); }} }}
/* the hum bars: two broad dark bands drifting up the screen, the mains getting into the picture */
.ld-hum {{ position: absolute; left: 0; right: 0; top: 0; height: 200vh; pointer-events: none; opacity: 0;
  background: repeating-linear-gradient(to bottom, transparent 0, rgba(0, 0, 0, .3) 25vh, transparent 50vh); }}
.ld.ld-on .ld-hum {{ animation: ld-humroll 2.6s linear infinite, ld-humlvl {LOCK + .8:g}s linear both; }}
@keyframes ld-humroll {{ from {{ transform: translateY(0); }} to {{ transform: translateY(-50vh); }} }}
@keyframes ld-humlvl {{ 0%, 9% {{ opacity: 0; }} 11% {{ opacity: .9; }} 70% {{ opacity: .45; }} 100% {{ opacity: 0; }} }}
/* tape dropouts */
.ld-drop {{ position: absolute; left: 0; top: 0; width: 40vw; height: 2px; pointer-events: none; opacity: 0; transform-origin: 0 50%;
  background: linear-gradient(90deg, transparent, rgba(255, 255, 255, .9) 15%, #fff 50%, rgba(255, 255, 255, .7) 85%, transparent); }}
""" + "".join(f".ld.ld-on .ld-drop{i + 1} {{ animation: ld-drop{i + 1} {LOCK}s steps(1, end) both; }}\n" for i in range(5)) + f"""\
/* the screen of the set: rounded, dark in the corners, its colours gone a little green and soft; it opens to the whole frame at the lock */
.ld-tube {{ position: absolute; inset: 1.6vh 1.3vw; border-radius: 4.5vw / 7vh; pointer-events: none; opacity: 0;
  box-shadow: 0 0 0 40vmax #000, inset 0 0 9vw 1.5vw rgba(0, 0, 0, .85), inset 0 0 2vw rgba(0, 0, 0, .9); }}
.ld.ld-on .ld-tube {{ animation: ld-tube {LOCK + .9:g}s ease-in both; }}
@keyframes ld-tube {{ 0%, 8% {{ opacity: 0; }} 10% {{ opacity: 1; }} {LOCK / (LOCK + .9) * 100:.1f}% {{ opacity: 1; }} 100% {{ opacity: 0; }} }}
.ld-tint {{ position: absolute; inset: 0; pointer-events: none; opacity: 0; mix-blend-mode: soft-light; background: linear-gradient(rgba(70, 150, 120, .9), rgba(60, 120, 110, .9)); }}
.ld.ld-on .ld-tint {{ animation: ld-tint {LOCK + .9:g}s ease-in both; }}
@keyframes ld-tint {{ 0%, 9% {{ opacity: 0; }} 11% {{ opacity: .55; }} 85% {{ opacity: .3; }} 100% {{ opacity: 0; }} }}
.ld-lockflash {{ position: absolute; inset: 0; pointer-events: none; opacity: 0; background: rgba(255, 246, 228, .5); mix-blend-mode: screen; }}
.ld.ld-on .ld-lockflash {{ animation: ld-lockflash .5s ease-out {LOCK - .02}s both; }}
@keyframes ld-lockflash {{ 0% {{ opacity: 0; }} 15% {{ opacity: .3; }} 100% {{ opacity: 0; }} }}
.ld.ld-on .ld-shake {{ animation: ld-vhold {LOCK}s linear both, ld-kick 7.3s 8.7s infinite; }}
""" + "\n".join([kf('ld-rgb-r', rgb_r), kf('ld-rgb-b', rgb_b), kf('ld-sigflick', flick), kf('ld-hjit', hjit), kf('ld-vhold', vhold)]
                + [kf(f'ld-tear{i + 1}', t) for i, t in enumerate(tears)] + [kf('ld-snowlvl', snow), kf('ld-snowjit', jit)]
                + [kf(f'ld-drop{i + 1}', d) for i, d in enumerate(drops)]) + "\n"


# ---------------------------------------------------------------- every animation in the block starts FIVE s later (its delay moved)
TIME = re.compile(r'^-?\d*\.?\d+(m?s)$')
def split_top(s):
    out, depth, cur = [], 0, ''
    for ch in s:
        depth += (ch == '(') - (ch == ')')
        if ch == ',' and depth == 0: out.append(cur); cur = ''
        else: cur += ch
    out.append(cur); return out
def fmt(v): return (f"{v:.3f}".rstrip('0').rstrip('.') or '0') + 's'
def shift_anim(val, d):
    imp = '!important' in val; val = val.replace('!important', '').strip()
    parts = []
    for a in split_top(val):
        toks = re.findall(r'\S+\([^)]*\)|\S+', a.strip())
        idx = [i for i, t in enumerate(toks) if TIME.match(t)]
        sec = lambda t: float(t[:-2]) / 1000 if t.endswith('ms') else float(t[:-1])
        if len(idx) >= 2: toks[idx[1]] = fmt(sec(toks[idx[1]]) + d)
        elif len(idx) == 1: toks.insert(idx[0] + 1, fmt(d))
        parts.append(' '.join(toks))
    return ', '.join(parts) + (' !important' if imp else '')
def shift_css(css, d):
    def rule(m):
        if '.ld.ld-on' not in m.group(1): return m.group(0)
        return m.group(1) + '{' + re.sub(r'animation:\s*([^;]+);', lambda mm: f'animation: {shift_anim(mm.group(1), d)};', m.group(2)) + '}'
    return re.sub(r'([^{}]+)\{([^{}]*)\}', rule, css)

block = shift_css(block, FIVE)
css = open(CSS, encoding='utf-8').read()
a, b = css.index(START), css.index(END)
open(CSS, 'w', encoding='utf-8').write(css[:a] + block + css[b:])
print(f'build_signal_css: {len(block)} characters')
