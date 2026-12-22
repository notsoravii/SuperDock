"""Builds the playground: the real interface from ui/ in a browser, on the pretend PC in play/desk.js and play/pc.js.
Run it again after every change in ui/. It never changes ui/ itself. Needs Pillow and ffmpeg."""
import base64, io, json, re, shutil, subprocess, tempfile
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
UI, SITE = ROOT / 'ui', ROOT / 'Web Page/webpage/superdock'
PLAY = SITE / 'play'
OURS = {'desk.js', 'pc.js', 'desk.css', 'data.js', 'small.html', 'lib'}

for old in PLAY.iterdir():  # what a build before this one copied
    if old.name not in OURS:
        shutil.rmtree(old) if old.is_dir() else old.unlink()
for f in UI.iterdir():
    if f.name.startswith('effects.') or f.name in ('index.html', 'logo.png'):
        continue
    shutil.copytree(f, PLAY / f.name) if f.is_dir() else shutil.copy2(f, PLAY / f.name)

page = (UI / 'index.html').read_text('utf8')
first = '<script src="host.js"></script>'
assert page.count(first) == 1 and page.count('<title>SuperDock</title>') == 1
page = page.replace(first, '<script src="lib/qrcode.js"></script>\n<script src="data.js"></script>\n<script src="desk.js"></script>\n<script src="pc.js"></script>\n' + first)
page = page.replace('<title>SuperDock</title>', '<title>Try SuperDock on a practice PC</title>\n<meta name="description" content="The real SuperDock interface on a pretend Windows PC in your browser. Nothing you do here is uploaded.">\n<link rel="icon" href="../favicon.png">\n<script>if(!new URLSearchParams(location.search).has("any")&&(innerWidth<900||innerHeight<540))location.replace("small.html")</script>')
(PLAY / 'index.html').write_text(page, 'utf8', newline='\n')

b64 = lambda b: base64.b64encode(b).decode()
# inside the script, because a picture from a file of its own may not be drawn into a screenshot when the page is opened from disk
brand = (UI / 'brand.js').read_text('utf8')
assert brand.count('src="logo.png"') == 1
(PLAY / 'brand.js').write_text(brand.replace('src="logo.png"', 'src="data:image/png;base64,' + b64((UI / 'logo.png').read_bytes()) + '"'), 'utf8', newline='\n')
pics, big = {}, {}
for name, file in {'Morning ridge': 'day-dawn', 'Golden hour': 'day-gold', 'Sunset': 'day-sunset', 'Dusk': 'day-dusk', 'Night': 'day-night', 'Blue hour': 'day-blue'}.items():
    im = Image.open(SITE / f'shots/{file}.webp').convert('RGB')
    out = io.BytesIO()
    im.save(out, 'JPEG', quality=88)
    pics[name], big[name] = b64(out.getvalue()), im
# a clip of a slow move over two of the drawings, with a quiet tone
with tempfile.TemporaryDirectory() as t:
    for n, k in enumerate(['Golden hour', 'Sunset']):
        big[k].resize((1280, 800), Image.LANCZOS).save(f'{t}/{n}.png')
    subprocess.run(['ffmpeg', '-y', '-v', 'error', '-loop', '1', '-t', '8', '-i', f'{t}/0.png', '-loop', '1', '-t', '8', '-i', f'{t}/1.png', '-f', 'lavfi', '-t', '8', '-i', 'sine=frequency=220:sample_rate=44100',
                    '-filter_complex', '[0][1]blend=all_expr=A*(1-T/8)+B*T/8:shortest=1,crop=1120:630:20*t:80,scale=960:540,format=yuv420p[v];[2]volume=0.15,afade=t=out:st=6:d=2[a]', '-map', '[v]', '-map', '[a]',
                    '-r', '30', '-c:v', 'libx264', '-crf', '30', '-preset', 'slow', '-c:a', 'aac', '-b:a', '64k', '-movflags', '+faststart', f'{t}/v.mp4'], check=True)
    clip = b64(Path(f'{t}/v.mp4').read_bytes())
fx = (UI / 'effects.html').read_text('utf8')
fx = fx.replace('<script src="effects.js"></script>', '<script>window.__TAURI__={event:{listen:(n,f)=>{parent.PC.fx=f}}};\n' + (UI / 'effects.js').read_text('utf8') + '</script>')
assert 'src="effects.js"' not in fx
data = {'pics': pics, 'clip': clip, 'fx': fx, 'css': (PLAY / 'desk.css').read_text('utf8'), 'version': re.search(r'^version = "(.+?)"', (ROOT / 'Cargo.toml').read_text('utf8'), re.M)[1]}
(PLAY / 'data.js').write_text('/* Made by tools/build-play.py */\nwindow.PC_DATA=' + json.dumps(data).replace('</', '<\\/') + ';\n', 'utf8', newline='\n')
print('version', data['version'], 'data', (PLAY / 'data.js').stat().st_size // 1024, 'KB, all', sum(f.stat().st_size for f in PLAY.rglob('*') if f.is_file()) // 1024, 'KB', {k: v.size for k, v in big.items()})
