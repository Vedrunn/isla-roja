"""Records every line the car radio says (src/radionews.js) with the Kokoro-82M neural voices, into assets/audio/radio/.

    <python with kokoro_onnx and soundfile> tools/radio/voices.py [model.onnx voices.bin]

Kokoro-82M is Apache-2.0 (https://huggingface.co/hexgrad/Kokoro-82M). The model is not in the repository; without arguments it is looked
for where HyperFrames' `tts` command keeps it (~/.cache/hyperframes/tts). Needs node (for the list of lines) and ffmpeg.
"""
import json
import os
import re
import subprocess
import sys
import tempfile

import kokoro_onnx
import soundfile as sf

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..'))
OUT = os.path.join(ROOT, 'assets', 'audio', 'radio')
CACHE = os.path.expanduser('~/.cache/hyperframes/tts')

VOICES = {'news': ('af_heart', 1.0), 'dj': ('am_michael', 1.08)}   # who reads what, and how fast
# Spanish names: read as English they come out wrong, so their sounds are written here (IPA)
SAY = {
    'Malecón': 'mˌɑlɛkˈoʊn', 'Monte Verde': 'mˈɔnteɪ vˈɛɹdeɪ', 'Miramar': 'mˌiɹəmˈɑɹ', 'Vedado': 'veɪdˈɑdoʊ', 'La Víbora': 'lɑ vˈibɔɹə',
    'Playa del Este': 'plˈɑjə dɛl ˈɛsteɪ', 'El Morro': 'ɛl mˈɔɹoʊ', 'Aeropuerto': 'ˌɛɹoʊpwˈɛɹtoʊ', 'Coppelia': 'koʊpˈɛljə', 'Sesenta': 'sɛsˈɛntə',
    'Noche de Bolero': 'nˈoʊtʃeɪ deɪ boʊlˈɛɹoʊ', 'Rumba Libre': 'ɹˈumbə lˈibɹeɪ', 'Minuto': 'mɪnˈutoʊ', 'Varadero': 'vˌɑɹədˈɛɹoʊ',
    'en La Rampa': 'ɛn lɑ ɹˈɑmpə', 'del Puerto': 'dɛl pwˈɛɹtoʊ', 'Radio Son': 'ɹˈeɪdioʊ sˈoʊn', 'Cerro': 'sˈɛɹoʊ',
}
NAMES = re.compile('(' + '|'.join(map(re.escape, sorted(SAY, key=len, reverse=True))) + ')')


def lines():
    js = ("import { allLines, clipName } from './src/radionews.js'; import { SONGS } from './src/radiosongs.js';"
          "import { QUARTERS, hudName } from './src/districts.js';"
          "const names = [...new Set(QUARTERS.map((d) => hudName(d.id)))];"
          "console.log(JSON.stringify(allLines(names, SONGS.map((s) => s.title)).map((l) => ({ ...l, file: clipName(l.line) }))))")
    out = subprocess.run(['node', '--input-type=module', '-e', js], cwd=ROOT, capture_output=True, check=True, encoding='utf-8')
    return json.loads(out.stdout)


def phonemes(voice, line):
    """The line as sounds: the English by the model's own reading, the Spanish names as written above."""
    out = []
    for k, part in enumerate(NAMES.split(line)):
        if k % 2:
            out.append(SAY[part])
        elif re.search(r'\w', part):
            lead = re.match(r'^[\s.,!?]*', part).group().strip()
            tail = re.search(r'[\s.,!?]*$', part).group().strip()
            out.append(lead + voice.tokenizer.phonemize(part.strip(' .,!?'), 'en-us') + tail)
        else:
            out.append(part.strip())
    return re.sub(r'\s+([.,!?])', r'\1', ' '.join(p for p in out if p))


def main():
    model, voices = sys.argv[1:3] if len(sys.argv) > 2 else (os.path.join(CACHE, 'models', 'kokoro-v1.0.onnx'), os.path.join(CACHE, 'voices', 'voices-v1.0.bin'))
    voice = kokoro_onnx.Kokoro(model, voices)
    os.makedirs(OUT, exist_ok=True)
    todo = lines()
    keep = {l['file'] + '.mp3' for l in todo}
    for old in os.listdir(OUT):                       # recordings of lines that are not said any more
        if old.endswith('.mp3') and old not in keep:
            os.remove(os.path.join(OUT, old))
    with tempfile.TemporaryDirectory() as tmp:
        wav = os.path.join(tmp, 'line.wav')
        for n, l in enumerate(todo):
            name, speed = VOICES[l['voice']]
            samples, rate = voice.create(phonemes(voice, l['line']), voice=name, speed=speed, is_phonemes=True)
            sf.write(wav, samples, rate)
            subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', wav, '-af', 'loudnorm=I=-17:TP=-2:LRA=7', '-ar', '24000', '-ac', '1', '-b:a', '48k',
                            os.path.join(OUT, l['file'] + '.mp3')], check=True)
            if n % 20 == 0:
                print(n, '/', len(todo), flush=True)
    total = sum(os.path.getsize(os.path.join(OUT, f)) for f in keep)
    print(len(todo), 'lines,', round(total / 1e6, 2), 'MB')


if __name__ == '__main__':
    main()
