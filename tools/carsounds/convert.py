"""Turns the car sound library (VintageCarAudio: WAV, 48 kHz, 24 bit, all synthesised) into the game's own files, assets/audio/cars/*.ogg and
cars.json. Only sounds marked Keep on its listening page (My_Picks.json) are taken, and those the user asked for since (ASKED), and of those only what src/carsound.js can play.

   blender -b --factory-startup --python tools/carsounds/convert.py -- <VintageCarAudio folder> <game folder>

Blender is used for its Ogg encoder alone. A loop is written with PAD seconds of itself before and after, and played between the two (loopStart,
loopEnd), so that nothing the encoder does at the ends of a file is ever heard at the join. Engine loops with nothing above 9 kHz are kept at 24 kHz:
half the memory once they are decoded."""
import sys, os, json, re, tempfile, wave
from concurrent.futures import ThreadPoolExecutor
import aud, numpy as np
SRC, GAME = sys.argv[sys.argv.index('--') + 1:][:2]
OUT = os.path.join(GAME, 'assets', 'audio', 'cars'); PAD = 0.12
# what the game plays: name pattern -> views, takes at most
USE = [
    (r'Engine_(Load|Coast)_.*', 'Exh Eng Int', 1), (r'Engine_Idle_(V8|I4|Cold_V8|Cold_I4|Worn_V8)', 'Exh Eng Int', 1), (r'Engine_(Lug|HillClimb)_.*', 'Exh Int', 1),
    (r'Damaged_(Idle|Drive)_Misfire_.*', 'Exh Int', 1), (r'Damaged_Exhaust_Hole_.*', 'Ext Int', 1), (r'Damaged_Seize_V8', 'Ext Int', 2), (r'Engine_Stall_UnderLoad_.*', 'Ext Int', 3),
    (r'Engine_Start_(Warm|Cold)_I4', 'Ext Int', 3), (r'Engine_Fail_.*', 'Ext Int', 3), (r'Starter_(Solenoid_Engage|Disengage)', 'Ext', 4),
    (r'Engine_Shutdown_.*|Engine_Dieseling_V8', 'Ext Int', 3), (r'Engine_Cooling_Tick', 'Ext', 8), (r'Exhaust_.*', 'Exh', 6), (r'Throttle_LiftOff_Settle', 'Int', 3),
    (r'Cabin_.*', 'Int', 1), (r'Clutch_.*|Shift_Manual_.*|Shift_Auto_KickThrough', 'Int', 4), (r'Shift_Auto_(N|P|R).*', 'Ext Int', 3),
    (r'Axle_.*', 'Int', 1), (r'Driveline_Clunk', 'Ext Int', 5), (r'Reverse_Whine_.*', 'Ext Int', 1), (r'Approach_Footstep_.*', 'Ext', 8),
    (r'Door_Close_.*|Door_Open_(US|EU)', 'Ext Int Dist', 5), (r'Seat_SitDown', 'Ext Int', 5), (r'Seat_Shift_Small|Wheel_Grip|Choke_.*|Key_.*|Radio_Knob|Switch_Toggle', 'Int', 8),
    (r'Horn_US_(Tap|Long|Hold)', 'Ext Int Dist', 3), (r'Handbrake_Slide', 'Ext Int', 5), (r'Brake_Servo_Hiss', 'Int', 4),
    (r'Tyre_Skid.*', 'Ext Int Dist', 6), (r'Road_(Puddle|Start_Roll_Gravel)', 'Ext Int', 4), (r'Pothole', 'Ext Int', 5),
    (r'Crash_.*', 'Ext Int Dist', 6), (r'Scrape_.*', 'Ext Int', 4), (r'Radiator_.*|Electrical_Spark|Engine_Fire', 'Ext', 5), (r'Tyre_Flat_Flap|Wheel_Rim_Grind', 'Ext Int', 1),
]
ASKED = r'Door_Open_(US|EU)|Crash_.*'   # (the doors were marked Skip at first, but the user wants new ones opening as well; the crashes by force, kit 26, were made on request: 2026-12-24)
picks = json.load(open(os.path.join(SRC, 'My_Picks.json'), encoding='utf8'))['sounds']; manifest = json.load(open(os.path.join(SRC, 'manifest.json'), encoding='utf8'))
def read(path):
    with wave.open(path, 'rb') as w: n, ch, sr = w.getnframes(), w.getnchannels(), w.getframerate(); b = np.frombuffer(w.readframes(n), np.uint8).reshape(-1, 3).astype(np.int32)
    x = (b[:, 0] | b[:, 1] << 8 | b[:, 2] << 16); return ((x ^ 0x800000) - 0x800000).reshape(n, ch).astype(np.float32) / 8388608, sr
def half(x, wrap):  # 48 -> 24 kHz, a clean low-pass in the spectrum (a loop goes round, so it stays seamless)
    n = len(x); pad = 0 if wrap else 2048; y = np.pad(x, ((pad, pad + (n + 2 * pad) % 2), (0, 0))) if pad or n % 2 else x
    X = np.fft.rfft(y, axis=0); m = len(y) // 2; X = X[:m // 2 + 1]; f = np.arange(len(X)) / m * 24000; X *= np.clip((11900 - f) / 900, 0, 1)[:, None]
    z = np.fft.irfft(X, m, axis=0) / 2; return z[pad // 2: pad // 2 + n // 2] if pad else z
os.makedirs(OUT, exist_ok=True); index, jobs, seen = {}, [], set()
for m in manifest:
    name = m['set'][7:]; view = m['view']
    if picks.get(m['set']) != 'keep' and not re.fullmatch(ASKED, name): continue
    use = next((u for u in USE if re.fullmatch(u[0], name)), None)
    # (the doors from the seat are another kit with the same names: its view tells them apart)
    if not use or view not in use[1].split() or m['take'] > use[2]: continue
    e = index.setdefault(name, {}).setdefault(view, {'n': 0}); e['n'] += 1
    for k in ('rpm', 'kmh'):
        if k in m['meta']: e[k] = float(re.sub(r'[^0-9.]', '', str(m['meta'][k])) or 0)
    if m['loop']: e['loop'] = 1
    if name.startswith('Crash_'): e['lufs'] = round(e.get('lufs', 0) + (m['lufs'] - e.get('lufs', 0)) / e['n'], 1)   # (the mean of its takes: the game sets a crash's loudness by its force)
    for k, v in (m['markers'] or {}).items():
        if k in ('FirstFire', 'StarterRelease', 'IdleReady'): e.setdefault(k, []).append(round(float(v), 3))
    jobs.append((m, name, view, e['n'], e))
def one(j):
    m, name, view, n, e = j; x, sr = read(os.path.join(SRC, m['file'])); assert sr == 48000
    if m['loop'] and re.match('Engine_|Damaged_|Cabin_|Axle_|Reverse_', name):
        s = np.abs(np.fft.rfft(x.mean(1))) ** 2; f = np.arange(len(s)) * 48000 / len(x)
        if s[f > 9000].sum() < 1e-4 * s.sum() and len(x) % 2 == 0: x, sr = half(x, True), 24000
    if m['loop']: e['len'] = len(x) / sr; k = int(PAD * sr); x = np.concatenate([x[-k:], x, x[:k]])
    out = os.path.join(OUT, f'{name}_{view}_{n}.ogg'); ch = x.shape[1]; e['sr'] = sr
    aud.Sound.buffer(np.ascontiguousarray(np.clip(x, -1, 1), np.float32), sr).write(out, sr, ch, aud.FORMAT_FLOAT32, aud.CONTAINER_OGG, aud.CODEC_VORBIS, (56000 if sr == 24000 else 96000) * (1 if ch == 1 else 1.6).__trunc__() if ch == 1 else (88000 if sr == 24000 else 144000), 4096)
    return os.path.getsize(out), len(x) / sr, len(x) * ch * 4
with ThreadPoolExecutor(6) as p: r = list(p.map(one, jobs))
kept = {f'{n}_{v}_{i}.ogg' for _, n, v, i, _ in jobs}
for f in os.listdir(OUT):
    if f.endswith('.ogg') and f not in kept: os.remove(os.path.join(OUT, f))  # (an earlier run's file whose sound is no longer used)
json.dump({'pad': PAD, 'sounds': index}, open(os.path.join(OUT, 'cars.json'), 'w', encoding='utf8'), separators=(',', ':'))
keep = {s[7:] for s, v in picks.items() if v == 'keep'}
print(f'{len(jobs)} files of {len(index)} sounds, {sum(a for a, _, _ in r) / 1e6:.1f} MB, {sum(b for _, b, _ in r) / 60:.1f} min, {sum(c for _, _, c in r) / 1e6:.0f} MB decoded')
print('kept, but not used by the game:', ', '.join(sorted(keep - set(index))))
