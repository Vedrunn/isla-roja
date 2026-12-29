"""Makes assets/audio/bank from CC0 recordings: cut, pitched, layered and set to the level of the made-up sound each replaces.

The recordings are the `public/sounds` folder of the npm package game-sound-effects 0.2.6, which says they are all CC0 and lists
where each came from in more-sounds.json (github.com/ChrisWu132/game-sfx). To build:

    mkdir src && cd src && npm pack game-sound-effects@0.2.6 && tar -xzf *.tgz && cd ..
    python3 -I tools/banksounds/make.py src/package/public/sounds

Needs ffmpeg, numpy and node. Also writes assets/audio/bank/CREDITS.md."""
import json
import os
import subprocess
import sys

import numpy as np

SR = 44100
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
SRC = os.path.abspath(sys.argv[1])
OUT = os.path.join(ROOT, 'assets', 'audio', 'bank')
used = {}          # output name -> set of source files
now = None


def ff(args, data=None):
    return subprocess.run(['ffmpeg', '-v', 'error', '-nostdin' if data is None else '-hide_banner', *args], input=data, capture_output=True, check=True).stdout


def load(name):
    used.setdefault(now, set()).add(name)
    folder, leaf = name.split('/')
    path = os.path.join(SRC, folder, leaf + '.mp3')
    return np.frombuffer(ff(['-i', path, '-f', 'f32le', '-ac', '1', '-ar', str(SR), '-']), np.float32).astype(np.float64)


def filt(x, what):
    """Any ffmpeg audio filter over samples."""
    raw = x.astype(np.float32).tobytes()
    out = ff(['-f', 'f32le', '-ac', '1', '-ar', str(SR), '-i', 'pipe:0', '-af', what, '-f', 'f32le', '-ac', '1', '-ar', str(SR), 'pipe:1'], raw)
    return np.frombuffer(out, np.float32).astype(np.float64)


def lp(x, f):
    return filt(x, f'lowpass=f={f}')


def hp(x, f):
    return filt(x, f'highpass=f={f}')


def pitch(x, k):
    """Played at k times the speed: lower and longer under 1."""
    n = int(len(x) / k)
    return np.interp(np.arange(n) * k, np.arange(len(x)), x)


def norm(x, peak=1.0):
    m = np.max(np.abs(x)) if len(x) else 0
    return x * (peak / m) if m > 0 else x


def cut(x, at, dur, fade=0.012):
    i = int(at * SR)
    y = x[i:i + int(dur * SR)].copy()
    n = min(int(fade * SR), len(y) // 2)
    if n:
        y[-n:] *= np.linspace(1, 0, n)
        m = min(n, int(0.002 * SR))
        y[:m] *= np.linspace(0, 1, m)
    return y


def hit(name, dur, pre=0.006, thresh=0.25):
    """From just before the first thing in it that is loud."""
    x = load(name)
    i = int(np.argmax(np.abs(x) > thresh * np.max(np.abs(x))))
    return norm(cut(x, max(0, i / SR - pre), dur))


def peak_of(name, dur, pre=0.03):
    """Round its loudest moment."""
    x = load(name)
    i = int(np.argmax(np.abs(x)))
    return norm(cut(x, max(0, i / SR - pre), dur))


def mix(dur, *layers):
    """Layers of (samples, at seconds, gain)."""
    out = np.zeros(int(dur * SR))
    for x, at, gain in layers:
        i = int(at * SR)
        n = min(len(x), len(out) - i)
        if n > 0:
            out[i:i + n] += x[:n] * gain
    return out


def seamless(x, fade=0.14):
    n = int(fade * SR)
    out = x[:len(x) - n].copy()
    u = np.linspace(0, 1, n)
    out[:n] = x[:n] * np.sqrt(u) + x[len(x) - n:] * np.sqrt(1 - u)
    return out


def bed(x, dur, grain, rng):
    """A steady noise of any length from a short one: overlapping pieces from all over it."""
    g = int(grain * SR)
    if len(x) <= g:
        x = np.tile(x, g // max(1, len(x)) + 2)
    w = np.hanning(g)
    out = np.zeros(int(dur * SR) + g)
    for i in range(0, int(dur * SR), g // 3):
        j = int(rng.integers(0, len(x) - g))
        piece = x[j:j + g]
        rms = np.sqrt(np.mean(piece ** 2)) or 1
        out[i:i + g] += piece * w * min(4, 0.2 / rms)
    return out[int(0.0 * SR):int(dur * SR)]


# ---------------------------------------------------------------- the recipes: name -> make(take, rng)
RPG, IMP, OGA, CAS, FS = 'rpg-audio/', 'impact-sounds/', 'opengameart/', 'casino-audio/', 'freesound/'


def dial_tick(t, r):
    x = load(OGA + 'clock_tick-1')
    loud = np.abs(x) > 0.3 * np.max(np.abs(x))
    starts, last = [], -SR
    for i in np.flatnonzero(loud):
        if i - last > 0.3 * SR:
            starts.append(i)
        last = i
    return hp(norm(cut(x, max(0, starts[t % len(starts)] / SR - 0.003), 0.06)), 1100)


def tumbler(t, r):
    a = [peak_of(OGA + 'unlock-4', 0.3), peak_of(OGA + 'unlock-1', 0.3), peak_of(OGA + 'unlock-3', 0.3), pitch(peak_of(OGA + 'unlock-4', 0.3), 0.9)][t]
    return mix(0.36, (a, 0, 1), (lp(pitch(hit(OGA + 'lever-2', 0.15), 0.6), 900), 0.075, 0.6))


def ratchet(t, r):
    a = [hit(OGA + 'lever-1', 0.14), hit(OGA + 'lever-2', 0.14), hit(RPG + 'metalLatch', 0.14), hit(RPG + 'metalClick', 0.12)][t]
    return mix(0.17, (pitch(a, 0.85), 0, 1), (lp(pitch(hit(IMP + f'impactMetal_light_00{t}', 0.1), 0.7), 2000), 0.004, 0.35))


def gears(t, r):
    dur = 1.76
    ticks = [hit(OGA + 'lever-1', 0.08), hit(OGA + 'lever-2', 0.08), hit(RPG + 'metalClick', 0.06)]
    layers, at = [], 0.02
    while at < dur - 0.1:
        layers.append((pitch(ticks[int(r.integers(0, 3))], r.uniform(0.62, 0.82)), at, r.uniform(0.35, 0.8)))
        at += r.uniform(0.065, 0.095)
    rumble = lp(bed(pitch(load(FS + 'gate-2'), 0.6), dur, 0.25, r), 420)
    return seamless(mix(dur, (rumble, 0, 1.1), *layers))


def bolts(t, r):
    layers, at = [], 0.02
    for i in range(4):
        layers.append((pitch(hit(OGA + f'lever-{1 + (i + t) % 2}', 0.16), r.uniform(0.52, 0.64)), at, 0.75 + i * 0.07))
        layers.append((lp(pitch(hit(IMP + f'impactMetal_heavy_00{(i + t) % 5}', 0.3), 0.8), 3000), at + 0.004, 0.45))
        at += r.uniform(0.15, 0.19)
    layers.append((lp(pitch(hit(OGA + f'clang-{1 + t % 2}', 0.7), 0.5), 1400), at + 0.05, 0.7))
    layers.append((pitch(hit(IMP + f'impactPlate_heavy_00{t}', 0.5), 0.55), at + 0.05, 0.9))
    return mix(1.55, *layers)


def groan(t, r):
    dur = 2.76
    gate = pitch(load(FS + 'gate-3'), [0.46, 0.5, 0.43, 0.53][t])
    body = lp(cut(gate, 0.3 + 0.25 * t, dur, 0.001), 1500)
    creaks, at = [], 0.1
    while at < dur - 0.7:
        creaks.append((lp(pitch(load(RPG + f'creak{1 + int(r.integers(0, 3))}'), r.uniform(0.36, 0.5)), 1100), at, r.uniform(0.12, 0.25)))
        at += r.uniform(0.6, 0.95)
    low = lp(bed(pitch(load(FS + 'gate-2'), 0.45), dur, 0.3, r), 160)
    return seamless(mix(dur, (norm(body), 0, 0.8), (low, 0, 1.2), *creaks))


def damped(x, hold, fall):
    """The ring taken out of a blow: left alone for `hold` s, then dying away (a long tail of struck steel is heard as echo)."""
    return x * np.exp(-np.maximum(0, np.arange(len(x)) / SR - hold) / fall)


def boom(t, r):
    return damped(mix(0.9,
               (lp(pitch(hit(IMP + f'impactPlate_heavy_00{t}', 0.6), 0.45), 1800), 0, 1.0),
               (lp(pitch(hit(OGA + f'clang-{1 + t % 4}', 1.0), 0.42), 800), 0.004, 0.75),
               (lp(pitch(hit(IMP + f'impactSoft_heavy_00{t}', 0.5), 0.45), 400), 0, 0.9),
               (pitch(hit(OGA + 'lever-2', 0.18), 0.55), r.uniform(0.11, 0.16), 0.22)), 0.12, 0.16)


def seal(t, r):
    air = lp(hp(pitch(load(RPG + f'cloth{1 + t}'), 0.35), 300), 2600)
    return damped(mix(0.7,
               (lp(pitch(hit(IMP + f'impactSoft_heavy_00{t}', 0.45), 0.42), 300), 0, 1.0),
               (lp(pitch(peak_of(RPG + f'doorOpen_{1 + t % 2}', 0.6, 0.08), 0.6), 1400), 0.03, 0.55),
               (norm(air), 0.1, 0.22)), 0.2, 0.14)


def handle(t, r):
    a = [hit(RPG + 'beltHandle1', 0.22), hit(RPG + 'beltHandle2', 0.22), hit(RPG + 'metalClick', 0.24), pitch(hit(RPG + 'metalLatch', 0.2), 1.12)][t]
    return mix(0.25, (a, 0, 1))


def sliding(t, r, speed, top, ticks_gain):
    dur = 1.5
    x = np.concatenate([norm(load(CAS + f'card-slide-{1 + (t * 2 + i) % 8}')) for i in range(4)])
    body = lp(hp(bed(pitch(x, speed), dur, 0.16, r), 110), top)
    knee = 2.2 * np.sqrt(np.mean(body ** 2))
    body = knee * np.tanh(body / knee)        # (the snap of a card would come round as a click every loop)
    layers, at = [(body, 0, 1)], 0.02
    tick = lp(pitch(hit(OGA + 'lever-1', 0.05), 1.5), top)
    while at < dur - 0.08:
        layers.append((tick, at, r.uniform(0.3, 1) * ticks_gain))
        at += r.uniform(0.025, 0.055)
    return seamless(mix(dur, *layers), 0.1)


def slide(t, r):
    return sliding(t, r, 0.55, 5200, 0.14)


def slide_wood(t, r):
    return sliding(t, r, 0.36, 2200, 0.05)


def stop_open(t, r):
    return mix(0.42, (pitch(hit(OGA + f'lever-{1 + t % 2}', 0.16), 0.75 + 0.05 * t), 0, 0.8), (pitch(hit(IMP + f'impactMetal_light_00{t}', 0.3), 0.8), 0.003, 0.8))


def shut(t, r):
    return mix(0.62, (pitch(hit(IMP + f'impactMetal_medium_00{t}', 0.45), 0.72), 0, 1), (lp(pitch(hit(IMP + f'impactSoft_medium_00{t}', 0.2), 0.8), 700), 0, 0.6), (hit(RPG + 'metalLatch', 0.2), r.uniform(0.055, 0.08), 0.45))


def stop_wood(t, r):
    return mix(0.3, (lp(hit(IMP + f'impactWood_light_00{t}', 0.25), 3500), 0, 1))


def shut_wood(t, r):
    return mix(0.46, (lp(hit(IMP + f'impactWood_medium_00{t}', 0.35), 2800), 0, 1), (lp(hit(RPG + f'bookPlace{1 + t % 3}', 0.25), 2500), 0.012, 0.5), (hit(RPG + 'metalClick', 0.05), r.uniform(0.04, 0.06), 0.12))


def bundle_pick(t, r):
    a = [hit(OGA + 'paper-1', 0.34, 0.05, 0.3), hit(OGA + 'paper-3', 0.34, 0.08, 0.3), hit(OGA + 'page_turn-1', 0.34, 0.05, 0.3), pitch(hit(OGA + 'paper-2', 0.34, 0.1, 0.4), 0.92)][t]
    return mix(0.36, (hp(a, 350), 0, 1))


def bundle_drop(t, r):
    return mix(0.45,
               (lp(hit(RPG + f'bookPlace{1 + t % 3}', 0.3), 3200), 0, 1),
               (lp(hit(IMP + f'impactSoft_medium_00{t}', 0.2), 600), 0, 0.8),
               (peak_of(OGA + f'paper-{1 + (t + 2) % 5}', 0.22, 0.04), 0.03, 0.28))


def riffle(t, r):
    layers, at = [(load(RPG + 'bookFlip2'), 0, 0.5)], 0.02
    i = t
    while at < 0.7:
        layers.append((hp(pitch(peak_of(OGA + f'page_turn-{1 + i % 5}', 0.2, 0.08), r.uniform(1.15, 1.4)), 700), at, r.uniform(0.5, 0.85)))
        at += r.uniform(0.13, 0.17)
        i += 1
    return mix(0.95, *layers)


def zip_(t, r):
    x = load(OGA + 'zipper-1')
    i = int(np.argmax(np.abs(x)))
    run = norm(cut(x, max(0, i / SR - 0.14), 0.32))
    run = filt(run, 'atempo=0.62')
    if t == 3:
        run = run[::-1].copy()
    run = pitch(run, [1.0, 0.94, 1.06, 0.98][t])
    return mix(0.56, (run, 0, 1), (hit(RPG + 'metalClick', 0.05), min(0.5, len(run) / SR - 0.02), 0.18))


def bag_lift(t, r):
    return mix(0.65,
               (load(RPG + f'cloth{1 + t}'), 0, 0.6),
               (load(RPG + ('handleSmallLeather' if t % 2 == 0 else 'handleSmallLeather2')), 0.08, 0.9),
               (hit(RPG + 'beltHandle1', 0.08), r.uniform(0.18, 0.28), 0.14),
               (lp(pitch(hit(IMP + f'impactSoft_medium_00{t}', 0.2), 0.7), 400), 0.2, 0.3))


def bag_down(t, r):
    return mix(0.68,
               (lp(pitch(hit(IMP + f'impactSoft_heavy_00{t}', 0.4), 0.75), 900), 0, 1),
               (load(RPG + 'dropLeather'), 0.0, 0.7),
               (load(RPG + f'cloth{1 + (t + 1) % 4}'), 0.08, 0.3),
               (hit(RPG + 'beltHandle2', 0.08), r.uniform(0.11, 0.18), 0.12))


def cloth(t, r):
    return mix(0.45, (norm(load(RPG + f'cloth{1 + t}')), 0, 1))


def twine(t, r):
    return mix(0.8,
               (pitch(load(RPG + 'handleSmallLeather2'), 0.7), 0, 0.8),
               (hp(pitch(load(RPG + f'creak{1 + t % 3}'), 1.7), 900), 0.1, 0.16),
               (load(RPG + f'cloth{1 + t}'), 0.38, 0.8))


def sack(t, r):
    return mix(0.6, (norm(pitch(load(RPG + f'cloth{1 + t}'), 0.66)), 0, 1), (pitch(load(OGA + f'paper-{1 + t % 3}'), 0.55), 0.04, 0.35))


def slip(t, r):
    a = [hit(OGA + 'paper-3', 0.3, 0.05), pitch(hit(OGA + 'page_turn-2', 0.3, 0.1, 0.35), 1.1), hit(OGA + 'paper-4', 0.3, 0.05), pitch(hit(OGA + 'paper-5', 0.3, 0.05), 1.05)][t]
    return mix(0.42, (hp(a, 900), 0, 1))


def step(t, r):
    return mix(0.3, (hit(IMP + f'footstep_concrete_00{t}', 0.28), 0, 1), (hp(hit(IMP + f'footstep_wood_00{t}', 0.1), 1200), 0.002, 0.15))


def typing(t, r):
    keys = [hit(OGA + f'typewriter-{i}', 0.14) for i in range(1, 6)]
    layers, at = [], 0.02
    for _ in range(int(r.integers(8, 15))):
        if at > 1.45:
            break
        layers.append((keys[int(r.integers(0, 5))], at, r.uniform(0.6, 1)))
        at += r.uniform(0.08, 0.18)
    return mix(1.62, *layers)


def stamp(t, r):
    at = r.uniform(0.3, 0.42)
    return mix(0.7, (lp(hit(IMP + f'impactWood_heavy_00{t}', 0.25), 1500), 0, 1), (hit(RPG + f'bookPlace{1 + t % 3}', 0.2), 0.0, 0.4), (lp(hit(IMP + f'impactWood_light_00{t}', 0.2), 2500), at, 0.6))


def relay(t, r):
    return mix(0.3, (pitch(hit(OGA + f'lever-{1 + t % 2}', 0.2), [1.0, 1.0, 0.9, 0.9][t]), 0, 1))


RECIPES = {f.__name__.rstrip('_'): f for f in [
    ratchet, gears, bolts, groan, boom, dial_tick, tumbler, seal, handle, slide, slide_wood, stop_open, shut, stop_wood, shut_wood,
    bundle_pick, bundle_drop, riffle, zip_, bag_lift, bag_down, cloth, twine, sack, slip, step, typing, stamp, relay]}
LOOPS = {'gears', 'groan', 'slide', 'slide_wood'}


def loudness(x):
    """The loudest twentieth of a second, and the peak."""
    n = int(0.05 * SR)
    p = np.concatenate([np.zeros(1), np.cumsum(np.pad(x, (0, n)) ** 2)])
    return float(np.sqrt(np.max(p[n:] - p[:-n]) / n)), float(np.max(np.abs(x)))


def synth_levels():
    """What bankaudio.js makes for each name, so that the recording comes in as loud and the mix holds."""
    js = f"""const A = await import({json.dumps('file://' + os.path.join(ROOT, 'src', 'bankaudio.js'))});
      const out = {{}};
      for (const name of Object.keys(A.SOUNDS)) {{
        const x = A.renderSound(name, 0, {SR}), n = {int(0.05 * SR)};
        let sum = 0, best = 0;
        for (let i = 0; i < x.length + n; i++) {{ if (i < x.length) sum += x[i] * x[i]; if (i >= n) sum -= x[i - n] * x[i - n]; best = Math.max(best, sum); }}
        out[name] = Math.sqrt(best / n);
      }}
      console.log(JSON.stringify(out));"""
    return json.loads(subprocess.run(['node', '--input-type=module', '-e', js], capture_output=True, check=True, text=True).stdout)


def credits():
    lines = ['# The bank\'s recorded sounds', '',
             'Made by `tools/banksounds/make.py` from the `public/sounds` folder of the npm package `game-sound-effects` 0.2.6, whose',
             'licence file says those sounds are CC0 1.0 (no credit required). Its list of where each one came from is `more-sounds.json`',
             'in github.com/ChrisWu132/game-sfx. `rpg-audio`, `impact-sounds` and `casino-audio` are by Kenney (kenney.nl); `opengameart`',
             'are from OpenGameArt authors; `freesound` are from Freesound through the FSD50K dataset (gate-2: freesound.org/s/399449,',
             'gate-3: freesound.org/s/399453, both by celadon_noise). Cut, pitched, layered and levelled for the game.', '',
             '| sound | made from |', '|---|---|']
    for name in sorted(used):
        lines.append(f"| {name} | {', '.join(sorted(used[name]))} |")
    open(os.path.join(OUT, 'CREDITS.md'), 'w').write('\n'.join(lines) + '\n')


def main():
    global now
    os.makedirs(OUT, exist_ok=True)
    want = synth_levels()
    for name, make in RECIPES.items():
        now = name
        for take in range(4):
            r = np.random.default_rng(1000 + take * 131 + sum(map(ord, name)))
            x = make(take, r)
            if name not in LOOPS:
                x = x - 0.0
                n = int(0.008 * SR)
                x[-n:] *= np.linspace(1, 0, n)
            rms, peak = loudness(x)
            gain = min(want[name] / (rms or 1), 0.96 / (peak or 1))
            raw = (x * gain).astype(np.float32).tobytes()
            ff(['-f', 'f32le', '-ac', '1', '-ar', str(SR), '-i', 'pipe:0', '-c:a', 'libvorbis', '-q:a', '5', '-y', os.path.join(OUT, f'{name}_{take}.ogg')], raw)
        print(f'{name:12} {len(x) / SR:5.2f}s  level {loudness(x * gain)[0]:.3f} (wanted {want[name]:.3f})')
    credits()


main()
