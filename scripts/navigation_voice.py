"""Generate the offline Mandarin prompts. Set FISH_API_KEY only at build time.
Run python3 scripts/navigation_voice.py <temporary clip directory>. Needs ffmpeg.
"""
import json
import os
import re
import subprocess
import sys
import time
from pathlib import Path

cache = Path(sys.argv[1])
cache.mkdir(parents=True, exist_ok=True)
index = Path('src/core/voice-clips.json')
phrases = json.loads(index.read_text())
rate = 24000
sprite = bytearray()


def synthesize(text):
    key = os.environ['FISH_API_KEY']
    if not re.fullmatch(r'[A-Za-z0-9_-]+', key):
        raise ValueError('Invalid FISH_API_KEY format')
    body = {'text': text, 'reference_id': '69d84321981d43ef87a486b819738340', 'format': 'mp3'}
    for attempt in range(5):
        result = subprocess.run([
            'curl', '-sS', '--max-time', '55', '-X', 'POST', 'https://api.fish.audio/v1/tts',
            '-H', '@-', '-H', 'Content-Type: application/json', '-H', 'model: s3-pro-free',
            '-d', json.dumps(body, ensure_ascii=False), '-w', '%{http_code}'
        ], input=f'Authorization: Bearer {key}\n'.encode(), stdout=subprocess.PIPE)
        if result.returncode in (6, 7, 28, 35, 52, 56):
            time.sleep(2 * (attempt + 1))
            continue
        result.check_returncode()
        data, status = result.stdout[:-3], result.stdout[-3:]
        if status == b'200' and len(data) > 500:
            return data
        if status != b'429' and not status.startswith(b'5'):
            raise RuntimeError(f'Fish Audio HTTP {status.decode()}')
        time.sleep(5 * (attempt+1))
    raise RuntimeError('Fish Audio generation unavailable. Resume using the same cache.')


for name, (_, _, text) in phrases.items():
    path = cache / f'fish-{name}.mp3'
    if not path.exists():
        path.write_bytes(synthesize(text))
    pcm = subprocess.check_output([
        'ffmpeg', '-v', 'error', '-i', str(path), '-af',
        'silenceremove=start_periods=1:start_silence=0.06:start_threshold=-50dB,'
        'areverse,silenceremove=start_periods=1:start_silence=0.12:start_threshold=-50dB,'
        'areverse,loudnorm=I=-18:TP=-2:LRA=8', '-ar', str(rate), '-ac', '1', '-f', 's16le', '-'
    ])
    length = len(pcm)/(rate*2)
    if not .36 < length < 10:
        raise ValueError(f'Unexpected audio duration for {name}: {length}')
    phrases[name] = [round(len(sprite)/(rate*2), 5), round(length, 5), text]
    sprite += pcm + bytes(rate//2)

audio = subprocess.check_output([
    'ffmpeg', '-v', 'error', '-f', 's16le', '-ar', str(rate), '-ac', '1', '-i', 'pipe:0',
    '-b:a', '72k', '-f', 'mp3', 'pipe:1'
], input=sprite)
Path('assets/sound/directions.mp3').write_bytes(audio)
index.write_text(json.dumps(phrases, ensure_ascii=False, indent=2)+'\n')
print(f'{len(phrases)} clips, {len(sprite)/(rate*2):.2f}s')
