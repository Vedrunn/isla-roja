"""Turns the impact sound library (ImpactAudio: WAV, 48 kHz, 24 bit, all synthesised) into the game's own files, assets/audio/impacts/*.ogg and
impacts.json. Only sounds marked Keep on its listening page (My_Picks.json) are taken.

   blender -b --factory-startup --python tools/impactsounds/convert.py -- <ImpactAudio folder> <game folder>

Blender is used for its Ogg encoder alone. A sound that tells a whole story (the blow, the fall, the landing) is cut where it is quiet anyway, so that the
game can play the landing when the post or the man really lands (src/impactsound.js). Every piece starts at its contact, and the index gives its
loudness as it is heard in the game (LUFS, both speakers, ears.json, the loudest 0.2 s of a blow or a fall, 0.4 s of metal), so the game can set it by force."""
import sys, os, json, wave, glob
import aud, numpy as np
SRC, GAME = sys.argv[sys.argv.index('--') + 1:][:2]
OUT = os.path.join(GAME, 'assets', 'audio', 'impacts')
# what the game's 3D panner does to the loudness of each piece, heard from the front (dB): written down from trims() in tests/impactsound-harness.js. Measured again if a sound changes.
EARS = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'ears.json'); ears = json.load(open(EARS, encoding='utf8')) if os.path.exists(EARS) else {}
# code -> [(piece, from s, to s (None: the end))]
CUT = {
    'A01': [('hit', 0, .645), ('land', .652, None)],
    'A02': [('bend', .02, .885), ('break', .90, 2.005), ('land', 2.012, None)],
    'A07': [('hit', 0, .725), ('land', .735, None)],
    'B01': [('clang', 0, .335), ('hit', 0, 1.255), ('land', 1.262, None)],
    'B06': [('hit', 0, 1.775), ('land', 1.782, None)],
    'C01': [('all', .033, None), ('slap', .262, None)],
    'C04': [('steps', 0, .865), ('land', .875, None)],
    'C05': [('all', .206, None)],                       # (from the seat hitting the ground: the flat of the back follows in a tenth of a second, then the arms)
    'C06': [('all', .05, None), ('soft', .92, None)],
    'D01': [('all', .034, None)], 'D02': [('all', .036, None)],
    'D03': [('shove', 0, .195), ('steps', .204, None)],
    'D05': [('hit', 0, .44), ('land', .552, None)],
    'D06': [('all', .155, None)],
}
def read(path):
    with wave.open(path, 'rb') as w: n, ch, sr = w.getnframes(), w.getnchannels(), w.getframerate(); b = np.frombuffer(w.readframes(n), np.uint8).reshape(-1, 3).astype(np.int32)
    assert sr == 48000; x = (b[:, 0] | b[:, 1] << 8 | b[:, 2] << 16); return ((x ^ 0x800000) - 0x800000).reshape(n, ch).astype(np.float64) / 8388608
def loud(x, win):  # ITU-R BS.1770, K weighting done in the frequency domain, the loudest window; a mono sound comes out of both speakers
    if x.shape[1] == 1: x = np.repeat(x, 2, 1)
    n = 1 << int(np.ceil(np.log2(len(x) + 48000))); z = np.exp(-2j * np.pi * np.arange(n // 2 + 1) / n); w = int(win * 48000)
    H = (1.53512485958697 - 2.69169619 * z + 1.19839281 * z**2) / (1 - 1.69065929 * z + .73248077 * z**2) * (1 - 2 * z + z**2) / (1 - 1.99004745 * z + .99007225 * z**2)
    e = sum(np.fft.irfft(np.fft.rfft(x[:, c], n) * H, n)[:len(x) + w]**2 for c in (0, 1)); c = np.concatenate([[0], np.cumsum(e)]); return -.691 + 10 * np.log10((c[w:] - c[:-w]).max() / w + 1e-12)
picks = json.load(open(os.path.join(SRC, 'My_Picks.json'), encoding='utf8'))['sounds']
os.makedirs(OUT, exist_ok=True); index, size, left = {}, 0, []
for path in sorted(glob.glob(os.path.join(SRC, 'Sounds', '*', '*.wav'))):
    _, code, name = os.path.basename(path)[:-4].split('_', 2)
    if picks.get(code) != 'keep': left.append(f'{code} {name}'); continue
    whole = read(path); e = index[name] = {}
    for piece, a, b in CUT.get(code, [('all', 0, None)]):
        x = whole[int(a * 48000):int(b * 48000) if b else None].copy(); i, o = (int(.0015 * 48000) if a else 24), int((.03 if b else .005) * 48000)
        x[:i] *= np.linspace(0, 1, i)[:, None]; x[-o:] *= np.cos(np.linspace(0, np.pi / 2, o))[:, None]
        out = os.path.join(OUT, f'{name}_{piece}.ogg'); ch = x.shape[1]
        aud.Sound.buffer(np.ascontiguousarray(np.clip(x, -1, 1), np.float32), 48000).write(out, 48000, ch, aud.FORMAT_FLOAT32, aud.CONTAINER_OGG, aud.CODEC_VORBIS, 112000 if ch == 1 else 160000, 4096)
        e[piece] = {'lufs': round(float(loud(x, .4 if code[0] in 'AB' else .2)) + ears.get(f'{name}_{piece}', 0), 1), 'peak': round(float(np.abs(x).max()), 2), 'len': round(len(x) / 48000, 3)}; size += os.path.getsize(out)
made = {f'{n}_{p}.ogg' for n, e in index.items() for p in e}
for f in os.listdir(OUT):
    if f.endswith('.ogg') and f not in made: os.remove(os.path.join(OUT, f))
json.dump(index, open(os.path.join(OUT, 'impacts.json'), 'w', encoding='utf8'), separators=(',', ':'))
print(f'{len(index)} sounds in {len(made)} files, {size / 1e6:.2f} MB; left out: {", ".join(left)}'); print(json.dumps(index))
