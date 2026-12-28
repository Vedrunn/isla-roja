"""The approved weapon sounds (WEAPON_AUDIO/Final_Delivery: WAV, 48 kHz, 24 bit) into the game's assets/audio/weapons/*.ogg and weapons.json (src/weaponsound.js plays them).

   blender -b --factory-startup --python tools/weaponsounds/convert.py -- <WEAPON_AUDIO folder> <game folder>

Nothing is cut, normalised or changed in loudness: how loud the sounds are against each other is part of what was approved. Only a sound marked KEEP in My_Decisions.json goes in, and
only a file that is still the one that was approved (its md5). weapons.json: { 'K98-015': { t: [{ l: length s, k: when it is used, if not at random }], u: loudness LUFS, m: marker s, p: priority, r: heard to (m), s: reverb send } }."""
import sys, os, json, csv, hashlib, aud, numpy as np
SRC, GAME = sys.argv[sys.argv.index('--') + 1:][:2]
LIB, OUT = os.path.join(SRC, 'Final_Delivery'), os.path.join(GAME, 'assets', 'audio', 'weapons'); os.makedirs(OUT, exist_ok=True)
picks = json.load(open(os.path.join(SRC, 'My_Decisions.json'), encoding='utf8'))['sounds']; index, made, size, worst, low = {}, set(), 0, 0, (1, '')
for r in csv.DictReader(open(os.path.join(LIB, 'DOCUMENTS', 'Sound_Manifest.csv'), encoding='utf-8-sig')):
    code = r['sound_id']; assert picks[code]['decision'] == 'KEEP', code
    path = os.path.join(LIB, r['file']); assert hashlib.md5(open(path, 'rb').read()).hexdigest() == r['md5'], path
    ch = 2 if r['channels'] == 'stereo' else 1; x = np.array(aud.Sound.file(path).data(), np.float32).reshape(-1, ch)
    e = index.setdefault(code, {'t': [], 'u': float(r['loudness_lufs']), 'm': round(float(r['marker_ms'] or 0) / 1000, 4), 'p': int(r['priority']), 'r': int(float(r['max_distance_m'] or 0)), 's': {'full': 1, 'low': .25}.get(r['reverb_send'], 0)})
    t = {'l': round(len(x) / 48000, 3)}
    if r['use_when'] != 'random': t['k'] = r['use_when']
    e['t'].append(t); f = f"{code.replace('-', '_')}_{len(e['t'])}.ogg"; made.add(f); out = os.path.join(OUT, f)
    rate = 192000 if ch == 2 else 160000 if e['p'] >= 95 else 112000                     # (the shots and the echoes finer)
    snd = aud.Sound.buffer(np.ascontiguousarray(np.concatenate([x, np.zeros((1024, ch), np.float32)])), 48000)   # (the writer drops the last few samples: let it drop silence)
    snd.write(out, 48000, ch, aud.FORMAT_FLOAT32, aud.CONTAINER_OGG, aud.CODEC_VORBIS, rate, 4096); size += os.path.getsize(out)
    y = np.array(aud.Sound.file(out).data(), np.float64).reshape(-1, ch); n = min(len(x), len(y)); worst = max(worst, abs(20 * np.log10(np.sqrt((y[:n]**2).mean()) / np.sqrt((x[:n].astype(np.float64)**2).mean()))))
    a, b = x[:n].astype(np.float64).ravel(), y[:n].ravel(); same = float((a * b).sum() / np.sqrt((a * a).sum() * (b * b).sum())); low = min(low, (same, f))   # (in step with the original, sample for sample?)
    if len(y) < len(x): print('cut short:', f, len(x), len(y))
for f in os.listdir(OUT):
    if f.endswith('.ogg') and f not in made: os.remove(os.path.join(OUT, f))
json.dump(index, open(os.path.join(OUT, 'weapons.json'), 'w', encoding='utf8', newline='\n'), separators=(',', ':'), ensure_ascii=False)
print(len(index), 'sounds,', len(made), 'files,', round(size / 1e6, 2), 'MB; loudness changed by at most', round(worst, 2), 'dB; least like its original:', low)
