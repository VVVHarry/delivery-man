"""Build the offline phone soundbank. python3 scripts/call_voice.py [--local]
Fish Audio S3 Pro Free; the optional macOS preview needs no account."""
import hashlib
import json
import os
import re
import subprocess as sp
import sys
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from phone_takes import TAKES

preview = '--local' in sys.argv
env = Path('.env.local')
key = os.getenv('FISH_API_KEY')
if not key and env.exists():
    for row in env.read_text().splitlines():
        if row.startswith('FISH_API_KEY='):
            key = row.split('=', 1)[1].strip().strip('"\'')
if not preview and not re.fullmatch('[A-Za-z0-9_-]+', key or ''):
    sys.exit('Set FISH_API_KEY in the environment or .env.local.')

voices = {
    'rider': ('308d37b3e49e48fb995b50a684f69359', 'Eddy'),
    'counter': ('41aafb356afe4d46925ab37fbb588c79', 'Reed'),
    'girl': ('a6919549875543e5ad584e9860a63623', 'Flo'),
    'guy': ('4094f6cef28a452f933eeaa670b93e52', 'Rocko'),
    'woman': ('160ebd05eb704f5cb8a0878289faa8c4', 'Sandy'),
    'man': ('977af520574542dbaa4a4b06ee7a1967', 'Reed'),
    'aunt': ('dd26ed675add401b94ffd77dd69133e3', 'Grandma'),
    'uncle': ('1b5b32867bd8456db8dcad2aef5f7780', 'Grandpa'),
}
rider = {
    'shop': '[friendly]老板您好，外卖这单做好了吗？',
    'wrap': '[in a hurry tone]好，麻烦把汤分开装，谢谢！',
    'hello': '[friendly]您好，我是给您送餐的骑手。',
    'confirm': '[calm]到门口是直接放下，还是按门铃？',
    'gate': '[apologetic]门岗不让进，方便来大门取一下吗？',
    'lobby': '[apologetic]楼里不让上去，能到单元门口接一下吗？',
    'meet': '[anxious]电梯有点挤，能按消息里的位置碰个面吗？',
    'quiet': '[soft tone]喂？您好，能听见我说话吗？',
    'spill': '[nervous]实在抱歉，刚才车摔了，您的餐洒出来了一些。',
    'compensate': '[apologetic]我把照片发给您，您看能收吗？要不我赔餐费？',
}
counter = {
    'ready': '[confident]好了好了，过来核对一下取餐号。',
    'wait': '[in a hurry tone]还要一会儿，师傅手上还有两单呢。',
    'bye': '[friendly]行，我给你盯一下，路上慢点。',
}
customer = {
    'patient': '[warm]哎，你好，路上慢点，不着急。',
    'urgent': '[in a hurry tone]我等会儿就要出门了，还得多久啊？',
    'strict': '[angry]怎么还没到？我已经等了好久了！',
    'door': '[whispering]家里有人在睡觉，放门口就好，千万别按铃。',
    'bell': '[calm]到门口按一下门铃，我出来拿。',
    'photo': '[friendly]放门垫旁边，拍张照给我就行。',
    'meet': '[calm]那行，我现在就过去。',
    'worried': '[worried]啊？你人没事吧？洒得多吗？',
    'upset': '[frustrated]什么？我等了这么久，餐还洒了？',
    'replace': '[upset]那你赔我餐费吧，我重新点。',
    'keep': '[empathetic]一点点没关系，还能吃的话送来吧。',
}
cache = Path('.voice-cache') / ('preview' if preview else 'fish')
cache.mkdir(parents=True, exist_ok=True)


def subtitle(text):
    return re.sub(r'\[.*?\]', '', text)


def fetch(speaker, text):
    ref, voice = voices[speaker]
    name = hashlib.sha256((ref + text).encode()).hexdigest()[:20]
    path = cache / (name + ('.aiff' if preview else '.mp3'))
    if path.is_file() and path.stat().st_size > 500:
        return path
    if preview:
        speed = 172 if voice.startswith('Grand') else 190
        if text.startswith(('[angry]', '[in a hurry', '[frustrated]')):
            speed = 218
        sp.run([
            'say', '-v', f'{voice} (中文（中国大陆）)', '-r', str(speed), '-o', str(path), subtitle(text)
        ], check=True)
        return path
    body = json.dumps(dict(text=text, reference_id=ref, format='mp3'), ensure_ascii=False)
    for attempt in range(6):
        r = sp.run([
            'curl', '-sS', '--max-time', '65', '-H', '@-', '-H', 'Content-Type: application/json',
            '-H', 'model: s3-pro-free', '-d', body, '-w', '%{http_code}', 'https://api.fish.audio/v1/tts'
        ], input=f'Authorization: Bearer {key}\n'.encode(), stdout=sp.PIPE)
        data, status = r.stdout[:-3], r.stdout[-3:]
        if r.returncode == 0 and status == b'200' and len(data) > 500:
            path.write_bytes(data)
            return path
        if not r.returncode and status != b'429' and not status.startswith(b'5'):
            sys.exit(f'Fish rejected {speaker}: HTTP {status.decode()}')
        time.sleep((attempt + 1) * 4)
    sys.exit('Connection failed; rerun with the same cache.')


rate = 24000
sprite = bytearray()
clips = {}
# Each response has three takes with different wording, not just different voices.
alternates = {
    'shop': ('老板，我到附近了，这份还差几分钟？', '您好，来取外卖，我先来还是再绕一家？'),
    'wrap': ('麻烦帮我把盖子扣紧，我车上还有几份。', '行，我到柜台报尾号，别和旁边那份弄混了。'),
    'hello': ('您好，我是周禾，跟您确认一下怎么送。', '打扰了，外卖快到了，您方便接电话吗？'),
    'confirm': ('我看见您的备注了，还照上面写的送吗？', '快到单元门了，最后跟您核一下交付方式。'),
    'gate': ('保安说骑手进不去，我在门卫旁边等您。', '门岗这边要业主来接，您走过来方便吗？'),
    'lobby': ('我在楼下，刷不了门禁，能下来接一下吗？', '前台不让送上去，我就在单元门旁边。'),
    'quiet': ('喂？听得见吗？我好像听到什么声音了。','您好？那我先到门口，见面再核对。'),
    'spill': ('刚才摔了一跤，打开箱子才看见您的餐洒了。', '对不起，这袋餐在路上翻了，我先跟您说清楚。'),
    'compensate': ('您看看受损情况，要是不能吃，我赔给您。', '您想留下还是重新点？餐费这边我来承担。'),
    'ready': ('在取餐架上，麻烦对一下号码再拿。','已经装袋了，您到了直接来柜台。'),
    'wait': ('前面还有一锅，你到了我给你喊号。','灶上正做着，先别点取餐，再等一会儿。'),
    'bye': ('好嘞，我给你分开装，回头见。','知道了，出锅我马上封袋。'),
    'patient': ('没事，你先看路，我在家。','听得清，不用赶，慢慢说。'),
    'urgent': ('我马上有个会，能告诉我送到哪儿了吗？','我得赶着出门，你那边还顺利吗？'),
    'strict': ('我看定位半天没动，你能解释一下吗？','我已经催过了，别让我再白等。'),
    'door': ('别敲门啊，孩子刚睡着，搁门边就行。','放门垫旁就好，门铃声音太大了。'),
    'bell': ('麻烦按铃，我听见就来开门。','到了按一下门铃吧，敲门我听不清。'),
    'photo': ('放好了拍一张，带上门牌，我好找。','餐放门边，给我留个照片就行。'),
    'meet': ('可以，我现在往那儿走。','好，就在说好的地方见，你稍等我一下。'),
    'worried': ('你摔伤了吗？先看看餐袋破没破。','人要紧，慢点说，哪一份洒了？'),
    'upset': ('怎么会这样？我午饭就等这一份呢。','等这么久又洒了，这单现在怎么算？'),
    'replace': ('这份我没法收，你赔了我再点一份。','那麻烦把餐费退给我，我得重新下单。'),
    'keep': ('一点汤漏了没事，剩下的送来就好。','知道了，轻微的话我就收下，谢谢先说一声。'),
}
for script in (rider, counter, customer):
    for name, text in list(script.items()):
        variants = alternates[name]
        if script is rider and name == 'meet':
            variants = ('您看消息里的碰面地点，我把餐当面给您。', '咱们按刚约的位置见吧，我手上拿着餐袋。')
        for i, line in enumerate(variants, 2):
            script[f'{name}.{i}'] = text.split(']', 1)[0] + ']' + line
personal = {}
for speaker, name, lines in [
    ('girl','patient',('好呀，我在宿舍等你，楼下路窄，小心点。','没关系，我还在收拾书，你慢点来。')),
    ('guy','urgent',('我一会儿要去训练，你到哪儿了？','哥，我就快上课了，还来得及吗？')),
    ('uncle','patient',('小伙子，别急，我下楼要慢些。','你慢慢来，我把老花镜戴上看消息。')),
    ('aunt','bell',('你按一下，我从厨房出来给你开门。','门铃按久一点，我在屋里听着呢。')),
    ('woman','urgent',('我马上接孩子去，你到了就告诉我。','我得出门接人，咱们尽快碰个面吧。')),
    ('man','strict',('我休息时间马上结束了，这单怎么还在路上？','我等到现在还没吃上午饭，你说该怎么办？')),
]:
    for i,line in enumerate(lines,2):
        personal[speaker,f'{name}.{i}'] = customer[name].split(']',1)[0]+']'+line
for speaker in voices:
    lines = rider if speaker == 'rider' else counter if speaker == 'counter' else customer
    lines = {name:personal.get((speaker,name),text) for name,text in lines.items()}
    for name, pair in TAKES[speaker].items():
        for i, line in enumerate(pair,4):
            lines[f'{name}.{i}'] = lines[name].split(']',1)[0]+']'+line
    with ThreadPoolExecutor(max_workers=3) as pool:
        paths = list(pool.map(lambda text: fetch(speaker,text),lines.values()))
    for (name, text),path in zip(lines.items(),paths):
        pcm = sp.check_output([
            'ffmpeg', '-v', 'error', '-i', str(path), '-af',
            'silenceremove=start_periods=1:start_silence=0.06:start_threshold=-52dB,areverse,'
            'silenceremove=start_periods=1:start_silence=0.14:start_threshold=-52dB,areverse,'
            'highpass=f=160,lowpass=f=5400,loudnorm=I=-17:TP=-2:LRA=8',
            '-ar', str(rate), '-ac', '1', '-f', 's16le', '-'
        ])
        length = round(len(pcm) / 2 / rate, 4)
        if not .32 < length < 12:
            sys.exit(f'Check {name} ({length} s)')
        clips[f'{speaker}.{name}'] = [round(len(sprite) / 2 / rate, 4), length, subtitle(text)]
        sprite += pcm + bytes(rate // 2)
    print(speaker, len(clips), flush=True)

audio = sp.check_output([
    'ffmpeg', '-v', 'error', '-f', 's16le', '-ar', str(rate), '-ac', '1', '-i', 'pipe:0',
    '-b:a', '64k', '-f', 'mp3', 'pipe:1'
], input=sprite)
Path('assets/sound/phone.mp3').write_bytes(audio)
bank = dict(source='macOS' if preview else 'Fish Audio s3-pro-free', clips=clips)
Path('src/core/phone.json').write_text(json.dumps(bank, ensure_ascii=False, indent=2) + '\n')
print('Phone bank:', len(clips), 'lines', round(len(sprite) / 2 / rate, 1), 'seconds')
