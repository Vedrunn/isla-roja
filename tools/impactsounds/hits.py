"""What bullets and the machete sound like on a car: from the weapon library (WEAPON_AUDIO: WAV) into assets/audio/hits/*.ogg and hits.json. Only sounds marked KEEP in My_Decisions.json.

   blender -b --factory-startup --python tools/impactsounds/hits.py -- <WEAPON_AUDIO folder> <game folder>

Every piece is cut to start at its contact and to 1.1 s, and is indexed with its loudness (LUFS, the loudest 0.2 s), so that src/impactsound.js can set it by force."""
import sys, os, json, glob, aud, numpy as np
SRC, GAME = sys.argv[sys.argv.index('--') + 1:][:2]
OUT = os.path.join(GAME, 'assets', 'audio', 'hits'); os.makedirs(OUT, exist_ok=True)
# the name in the game -> the code in the library
TAKE = {'K98_Hit_Metal': 'K98-024', 'K98_Hit_Glass': 'K98-027', 'C96_Hit_Metal': 'C96-027', 'C96_Hit_Glass': 'C96-030', 'TOM_Hit_Metal': 'TOM-027', 'TOM_Hit_Glass': 'TOM-030', 'MCH_Hit_Metal': 'MCH-018', 'MCH_Hit_Sheet': 'MCH-019', 'MCH_Hit_Glass': 'MCH-025B',
        'AK47_Hit_Metal': 'AK47-027', 'AK47_Hit_Glass': 'AK47-030', 'REM_Hit_Metal': 'REM-025', 'REM_Hit_Glass': 'REM-028', 'BER_Hit_Metal': 'BER-027', 'BER_Hit_Glass': 'BER-030'}
MOST, LEN = 4, 1.1
def loud(x, win=.2):  # ITU-R BS.1770, as in convert.py; one channel comes out of both speakers
    n = 1 << int(np.ceil(np.log2(len(x) + 48000))); z = np.exp(-2j * np.pi * np.arange(n // 2 + 1) / n); w = int(win * 48000)
    H = (1.53512485958697 - 2.69169619 * z + 1.19839281 * z**2) / (1 - 1.69065929 * z + .73248077 * z**2) * (1 - 2 * z + z**2) / (1 - 1.99004745 * z + .99007225 * z**2)
    c = np.concatenate([[0], np.cumsum(2 * np.fft.irfft(np.fft.rfft(x, n) * H, n)[:len(x) + w]**2)]); return -.691 + 10 * np.log10((c[w:] - c[:-w]).max() / w + 1e-12)
picks = json.load(open(os.path.join(SRC, 'My_Decisions.json'), encoding='utf8'))['sounds']; index, size, made = {}, 0, set()
for name, code in TAKE.items():
    if picks.get(code, {}).get('decision') != 'KEEP': print('left out:', code); continue
    files = sorted(glob.glob(os.path.join(SRC, '*', 'IMPACTS', code.replace('-', '_') + '_*.wav')))[:MOST]; assert files, code; e = index[name] = {}
    for i, path in enumerate(files, 1):
        s = aud.Sound.file(path).resample(48000, 3); x = np.array(s.data(), np.float64); x = x.reshape(len(x), -1).mean(1); top = np.abs(x).max()
        a = max(0, int(np.argmax(np.abs(x) > top * .12)) - 48); x = x[a:a + int(LEN * 48000)].copy(); x[:24] *= np.linspace(0, 1, 24); o = min(len(x) // 3, 9600); x[-o:] *= np.cos(np.linspace(0, np.pi / 2, o))**2
        f = f'{name}_{i}.ogg'; made.add(f); out = os.path.join(OUT, f); aud.Sound.buffer(np.ascontiguousarray(np.clip(x, -1, 1)[:, None], np.float32), 48000).write(out, 48000, 1, aud.FORMAT_FLOAT32, aud.CONTAINER_OGG, aud.CODEC_VORBIS, 112000, 4096)
        e[str(i)] = {'lufs': round(float(loud(x)), 1), 'peak': round(float(np.abs(x).max()), 2), 'len': round(len(x) / 48000, 3)}; size += os.path.getsize(out)
for f in os.listdir(OUT):
    if f.endswith('.ogg') and f not in made: os.remove(os.path.join(OUT, f))
json.dump(index, open(os.path.join(OUT, 'hits.json'), 'w', encoding='utf8'), separators=(',', ':')); print(len(index), 'sounds,', len(made), 'files,', round(size / 1e6, 2), 'MB'); print(json.dumps(index))
