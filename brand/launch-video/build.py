"""Writes the scene files. The parts scenes share (sky, creature, pointer, laptop) are written once here."""
import re,sys,os
H=os.path.dirname(os.path.abspath(__file__));sys.stdout.reconfigure(encoding='utf8')
W=lambda s:' '.join(f'<span>{w}</span>' for w in s.split())
STAR='<path d="M13 0C13.9 8.2 17.8 12.1 26 13C17.8 13.9 13.9 17.8 13 26C12.1 17.8 8.2 13.9 0 13C8.2 12.1 12.1 8.2 13 0Z" fill="#fff"/>'
def star(p,n,x,y,s,o):return f'<svg id="{p}-st{n}" class="star" style="left:{x}px;top:{y}px;width:{s}px;height:{s}px;opacity:{o}" viewBox="0 0 26 26" aria-hidden="true">{STAR}</svg>'
def world(p,cre=True):
    return f'''<div class="sky"></div>
  {star(p,1,262,148,26,.55)}{star(p,2,1700,250,30,.7)}{star(p,3,1530,424,16,.45)}{star(p,4,806,206,15,.4)}{star(p,5,46,642,18,.4)}
  <img id="{p}-cb" class="cloud" style="top:470px" src="assets/cloud-back.png" alt="">
  <img id="{p}-cm" class="cloud" style="top:520px" src="assets/cloud-mid.png" alt="">'''+(f'''
  <div id="{p}-cre" class="cre" data-layout-allow-overflow style="top:560px"><img src="assets/creature.png" alt=""><img id="{p}-shut" style="opacity:0" src="assets/creature-shut.png" alt=""></div>''' if cre else '')+f'''
  <img id="{p}-cf" class="cloud" style="top:580px" src="assets/cloud-front.png" alt="">'''
def cur(p,x,y):return f'<svg id="{p}-cur" class="cur" viewBox="0 0 26 35" aria-hidden="true"><path d="M2 1.6v26.2l6.3-5.6 4 9.6 5-2.1-4-9.4h8.5z" fill="#fff" stroke="#111" stroke-width="1.9" stroke-linejoin="round"/></svg>'
def pane(p,n,f=None):
    from PIL import Image
    f=f or n;im=Image.open(f'{H}/assets/ui/{f}.png');w,h=im.size;return f'<img id="{p}-{n}" class="pane" style="width:{w}px;height:{h}px;margin-left:{-w/2:g}px" src="assets/ui/{f}.png" alt="">'
def lap(p):return f'''<div id="{p}-lap" class="lap"><div class="lid"></div><img class="scr" src="assets/wall.jpg" alt=""><div class="base"></div><div class="lip"></div></div>'''
LAP='''.lap{position:absolute;inset:0}.lid{position:absolute;left:442px;top:232px;width:1036px;height:606px;border-radius:26px 26px 6px 6px;background:#0b0b0c;box-shadow:inset 0 0 0 2px #3d3d3f,0 40px 90px rgb(0 0 0/.20)}
.scr{position:absolute;left:460px;top:250px;width:1000px;height:562.5px;display:block}
.base{position:absolute;left:340px;top:838px;width:1240px;height:30px;border-radius:3px 3px 26px 26px;background:linear-gradient(#d9d9db,#a9a9ac 45%,#7c7c80)}.lip{position:absolute;left:850px;top:838px;width:220px;height:11px;border-radius:0 0 12px 12px;background:#98989b}'''
def scene(name,css,html,js):
    open(f'{H}/compositions/{name}.html','w',encoding='utf8',newline='\n').write(f'''<template>
  <style>
#root{{position:absolute;inset:0;overflow:hidden}}
{css.strip()}
  </style>
  <div id="root" data-composition-id="{name}" data-width="1920" data-height="1080">
  {html.strip()}
  </div>
  <script>
  (() => {{
    const tl = gsap.timeline({{ paused: true }}), K = window.K;
{js.strip(chr(10))}
    window.__timelines["{name}"] = tl;
  }})();
  </script>
</template>
''')

# ---------------------------------------------------------------- 0 to 4: the empty top of the screen
scene('open','#root{background:#f1f1f2}\n'+LAP+'''
#o-row{position:absolute;left:0;top:478px;width:1920px;height:120px;display:flex;align-items:center;justify-content:center;gap:28px}
#o-logo{width:104px;height:104px}#o-line{position:static}
#o-big{top:392px;font-size:230px;line-height:270px;letter-spacing:-.05em;font-weight:700}''',f'''
  <div id="o-row"><img id="o-logo" src="assets/logo.png" alt="SuperDock"><h2 id="o-line" class="t dark">{W('The top of your screen is')}</h2></div>
  <h1 id="o-big" class="t dark mid"><span id="o-word">empty.</span></h1>
  {lap('o')}''','''
    tl.fromTo("#o-logo", { scale: .86 }, { scale: 1, duration: .45, ease: K.spring }, 0); // on screen from the first frame, which is the thumbnail
    tl.fromTo("#o-line span:not(:first-child)", { opacity: 0, y: 22, filter: "blur(10px)" }, { opacity: 1, y: 0, filter: "blur(0px)", duration: .34, ease: "power3.out", stagger: .16 }, .1);
    // one line gives way to one word, on the beat
    tl.to("#o-row", { opacity: 0, filter: "blur(16px)", scale: .94, duration: .16, ease: "power2.in" }, 1.86);
    tl.fromTo("#o-word", { opacity: 0, filter: "blur(26px)", scale: 1.16 }, { opacity: 1, filter: "blur(0px)", scale: 1, duration: .24, ease: "power4.out" }, 1.98);
    tl.to("#o-big", { y: -408, scale: .6, duration: .6, ease: "power3.out" }, 2.56);
    tl.fromTo("#o-lap", { x: 0, y: 900, scale: 1, transformOrigin: "0 0" }, { y: 0, duration: .62, ease: "power3.out" }, 2.56);
    tl.to("#o-big", { y: -760, filter: "blur(6px)", duration: .5, ease: "power2.in" }, 3.2);
    tl.to("#o-lap", { x: -883.2, y: -480, scale: 1.92, duration: .78, ease: "power3.inOut" }, 3.2);
''')

# ---------------------------------------------------------------- 4 to 40.5: one island, one desktop
E1=[pane('d',n) for n in ('closed','nook1','edit1','edit2','edit3','edit4','nook2','drop1','drop2','conv1','conv2','conv4')]
VOL=''.join(pane('d',f'vol{v}') for v in range(46,63,2));BRI=''.join(pane('d',f'bri{v}') for v in range(40,73,4))
LOOKS=['minimal','acrylic','frost','glass','liquid','soft'];NAMES=['Ultra Minimalism','Acrylic','Frosted Glass','Glassmorphism','Liquid Glass','Soft Depth']
rows=[['p-timer','p-trip','p-event'],['p-buds','p-focus','p-charge'],['p-low','p-rec','p-usb'],['p-quiet','p-vol','p-done'],['p-watch','p-bri','p-music']]
from PIL import Image
pills=[];y=176
for r in rows:
    ims=[(n,)+Image.open(f'{H}/assets/ui/{n}.png').size for n in r];hh=max(i[2] for i in ims);x=960-(sum(i[1] for i in ims)+2*26)/2
    for n,w,h in ims:pills.append((n,round(x),y+round((hh-h)/2),w,h));x+=w+26
    y+=hh+24
PH=''.join(f'<img id="d-{n}" class="pill" style="left:{x}px;top:{yy}px;width:{w}px;height:{h}px" src="assets/ui/{n}.png" alt="">' for n,x,yy,w,h in pills)
order=[p[0] for p in pills[::-1]]
scene('desk','''.pill{position:absolute;opacity:0}
#d-part{position:absolute;left:0;top:0;width:430px;height:207px;border-radius:26px;opacity:0;z-index:40;box-shadow:0 0 0 3px #fff,0 30px 60px rgb(0 0 0/.5)}
.file{position:absolute;left:0;top:0;width:248px;height:140px;border-radius:14px;opacity:0;z-index:40;box-shadow:0 0 0 4px #fff,0 26px 50px rgb(0 0 0/.35)}
#d-tray{position:absolute;left:1090px;top:560px;width:529px;height:225px;z-index:30;opacity:0}#d-tray img{position:absolute;left:0;top:0}
.look{position:absolute;inset:0;width:1920px;height:1080px;opacity:0}
.eq{position:absolute;left:50%;top:0;width:60px;height:46px;margin-left:108px;background:#000;opacity:0}.eq i{position:absolute;bottom:14px;width:4.6px;height:25px;border-radius:3px;background:#30d158;transform-origin:50% 50%}''',f'''
  <div id="d-world" class="full">{world('d')}</div>
  <div id="d-looks" class="full">{''.join(f'<img id="d-l{k}" class="look" src="assets/ui/look-{n}.jpg" alt="">' for k,n in enumerate(LOOKS))}</div>
  <h2 id="d-t1" class="t lite mid clip" data-start="0.9" data-duration="6.8" style="top:628px">{W('Make it yours.')}</h2>
  <p id="d-s1" class="s lite mid clip" data-start="0.9" data-duration="6.8" style="top:720px">{W('Pick what it shows, then drag it where you want.')}</p>
  <h2 id="d-t2" class="t lite clip" data-start="7.9" data-duration="5" style="left:110px;top:300px;width:600px">{W('Drop it')}<br>{W('up here.')}</h2>
  <p id="d-s2" class="s lite clip" data-start="7.9" data-duration="5" style="left:112px;top:512px">{W('Convert it, shrink it, zip it,')}<br>{W('or turn it into a PDF.')}</p>
  <h2 id="d-t3" class="t lite clip" data-start="12.9" data-duration="3.6" style="left:110px;top:300px">{W('Or shake it.')}</h2>
  <p id="d-s3" class="s lite clip" data-start="12.9" data-duration="3.6" style="left:112px;top:412px">{W('The Tray comes to your pointer.')}</p>
  <h2 id="d-t4" class="t lite clip" data-start="16.5" data-duration="5.4" style="left:110px;top:452px;font-size:104px;line-height:116px">{W('Live, at a glance.')}</h2>
  <p id="d-s4" class="s lite clip" data-start="16.5" data-duration="5.4" style="left:114px;top:584px">{W('Volume, brightness and your earbuds,')}<br>{W('right at the top.')}</p>
  <h2 id="d-t5" class="t lite clip" data-start="21.9" data-duration="5" style="left:110px;top:270px">{W('Answer your')}<br>{W('coding agent.')}</h2>
  <p id="d-s5" class="s lite clip" data-start="21.9" data-duration="5" style="left:112px;top:482px">{W('It asks. You click Allow.')}<br>{W('Your work stays in front.')}</p>
  <h2 id="d-t6" class="t lite mid clip" data-start="26.9" data-duration="5.1" style="top:446px;font-size:120px;line-height:132px">{W('Six looks.')}</h2>
  {''.join(f'<p id="d-n{k}" class="s lite mid" style="top:592px;font-size:40px;line-height:52px;opacity:0">{n}</p>' for k,n in enumerate(NAMES))}
  <h2 id="d-t7" class="t lite mid clip" data-start="32.2" data-duration="4.3" style="top:716px;font-size:96px;line-height:108px">{W("If it's happening, it's up here.")}</h2>
  {PH}
  <div id="d-isl" class="isl" style="--w:357;--h:54;--r:24"><div class="in">{''.join(E1)}{VOL}{BRI}{pane('d','buds')}{pane('d','ag-work')}{pane('d','ag-panel1')}{pane('d','ag-done')}{pane('d','nook2b')}<div id="d-eq" class="eq"><i id="d-e1" style="left:4px"></i><i id="d-e2" style="left:12px"></i><i id="d-e3" style="left:20px"></i><i id="d-e4" style="left:28px"></i></div></div></div>
  <div id="d-tray"><img id="d-ft1" src="assets/ui/ftray1.png" alt=""><img id="d-ft2" style="opacity:0" src="assets/ui/ftray2.png" alt=""></div>
  <img id="d-part" src="assets/ui/music-part.png" alt=""><img id="d-file" class="file" src="assets/wall.jpg" alt="">
  {cur('d',0,0)}''',f'''
    const T = t => t - 4, I = "#d-isl", C = "#d-cur", ease = "power2.inOut";   // T turns film time into this scene's time
    const at = (px, py, w) => [960 - w / 2 + px, py];                          // a point inside a panel of width w
    for (const [n, p] of [[1, 0], [2, 1.3], [3, .6], [4, 2], [5, 1.7]]) tl.fromTo(`#d-st${{n}}`, {{ scale: .82, rotation: -6 }}, {{ scale: 1.08, rotation: 6, duration: 2.6, ease: "sine.inOut", yoyo: true, repeat: 13 }}, p - 1.3 < 0 ? 0 : p - 1.3);

    [[1, .55], [2, .7], [3, .45], [4, .4], [5, .4]].forEach(([n, o]) => tl.fromTo(`#d-st${{n}}`, {{ opacity: 0 }}, {{ opacity: o, duration: .9, ease: "none" }}, .1 * n));
    // 4.0 the island drops in with music
    tl.fromTo(I, {{ y: -80 }}, {{ y: 0, duration: .5, ease: K.spring }}, T(4));
    tl.set("#d-closed", {{ opacity: 1, filter: "blur(0px)", scale: 1 }}, 0); tl.set("#d-eq", {{ opacity: 1 }}, 0);
    [[1, .35, 1, .17], [2, .95, .3, .21], [3, .5, 1.05, .15], [4, 1, .25, .19]].forEach(([n, a, b, d]) => tl.fromTo(`#d-e${{n}}`, {{ scaleY: a }}, {{ scaleY: b, duration: d, ease: "sine.inOut", yoyo: true, repeat: 5 }}, 0));
    K.swap(tl, ["#d-closed", "#d-eq"], "#d-nook1", T(4.5)); K.size(tl, I, T(4.48), 1224, 323, 48);
    K.words(tl, "#d-t1", T(5)); K.words(tl, "#d-s1", T(5.22), {{ each: .035 }});
    K.sink(tl, "d", T(4.5), 118, 1);
    tl.fromTo("#d-cre", {{ x: 90, y: 430 }}, {{ x: 0, y: 78, duration: .7, ease: K.spring }}, T(5));
    for (const b of [6.5, 8.7, 8.95, 10.9]) K.blink(tl, "#d-shut", T(b));

    // 6.0 Edit, 7.0 Add section, 8.0 PC stats, 9.0 to 9.5 the music goes across, 10.5 Done
    tl.fromTo(C, {{ x: 1500, y: 1130, scale: 1, transformOrigin: "8% 5%" }}, {{ x: at(564 * 1.7, 0, 1224)[0] + 18, y: 24 * 1.7 + 11, duration: .72, ease: "power3.inOut" }}, T(5.22));
    K.press(tl, C, T(6)); K.cut(tl, "#d-nook1", "#d-edit1", T(6)); K.size(tl, I, T(6), 1224, 612, 48);
    K.move(tl, C, T(6.4), at(644.5 * 1.7, 0, 1224)[0] + 50, 218 * 1.7 + 12, .5); K.press(tl, C, T(7));
    K.swap(tl, "#d-edit1", "#d-edit2", T(7)); K.size(tl, I, T(7), 1697, 612, 48);
    K.move(tl, C, T(7.4), at(775 * 1.7, 0, 1697)[0] + 38, 262 * 1.7 + 12, .5); K.press(tl, C, T(8)); K.swap(tl, "#d-edit2", "#d-edit3", T(8), true);
    K.move(tl, C, T(8.3), at(120 * 1.7, 0, 1697)[0], 118 * 1.7, .55); K.press(tl, C, T(8.95));
    const a = at(9 * 1.7, 56 * 1.7, 1697);
    tl.set("#d-part", {{ x: a[0], y: a[1], opacity: 1 }}, T(8.96)); tl.to("#d-part", {{ scale: 1.05, rotation: -2.5, duration: .18, ease: "power2.out" }}, T(8.97));
    tl.to("#d-part", {{ x: a[0] + 1217, y: a[1] + 6, duration: .5, ease }}, T(9)); tl.to(C, {{ x: "+=1217", y: "+=6", duration: .5, ease }}, T(9));
    tl.to("#d-part", {{ scale: 1, rotation: 0, duration: .1 }}, T(9.46)); K.cut(tl, "#d-edit3", "#d-edit4", T(9.5)); tl.set("#d-part", {{ opacity: 0 }}, T(9.57));
    K.move(tl, C, T(9.85), at(843 * 1.7, 0, 1697)[0] + 18, 24 * 1.7 + 11, .55); K.press(tl, C, T(10.5));
    K.cut(tl, "#d-edit4", "#d-nook2", T(10.5)); K.size(tl, I, T(10.5), 1697, 323, 48);
    tl.to(C, {{ x: 1980, y: 760, duration: .7, ease: "power2.in" }}, T(10.9));
    K.leave(tl, "#d-t1", T(11.4)); K.leave(tl, "#d-s1", T(11.4)); tl.to("#d-cre", {{ y: 470, duration: .45, ease: "power2.in" }}, T(11.4));
    K.swap(tl, "#d-nook2", "#d-closed", T(11.5)); K.size(tl, I, T(11.5), 357, 54, 24);

    // 12.0 the picture goes up to the island
    K.pan(tl, "d", T(11.6), 300, .9);
    K.words(tl, "#d-t2", T(12)); K.words(tl, "#d-s2", T(12.3), {{ each: .035 }});
    tl.set(C, {{ x: 760, y: 1140 }}, T(12.1)); tl.set("#d-file", {{ x: 640, y: 1090, rotation: -7 }}, T(12.1)); tl.set("#d-file", {{ opacity: 1 }}, T(12.15));
    tl.to(C, {{ x: 1260, y: 34, duration: .9, ease: "power2.inOut" }}, T(12.15)); tl.to("#d-file", {{ x: 1140, y: -10, rotation: 3, scale: .72, duration: .9, ease: "power2.inOut" }}, T(12.15));
    K.swap(tl, "#d-closed", "#d-drop1", T(13)); K.size(tl, I, T(13), 1088, 384, 45);
    const tile = [1260 - 544 + 285 * 1.6, 99 * 1.6];
    tl.to(C, {{ x: tile[0] + 34, y: tile[1] + 46, duration: .42, ease }}, T(13.34)); tl.to("#d-file", {{ x: tile[0] - 66, y: tile[1] + 8, rotation: 0, scale: .46, duration: .42, ease }}, T(13.34));
    K.cut(tl, "#d-drop1", "#d-drop2", T(13.68)); K.press(tl, C, T(14)); tl.to("#d-file", {{ opacity: 0, scale: .2, duration: .12, ease: "power2.in" }}, T(13.97));
    K.swap(tl, "#d-drop2", "#d-conv1", T(14)); K.size(tl, I, T(14), 1088, 603, 45);
    K.move(tl, C, T(14.32), 716 + 164.5 * 1.6 + 18, 92.5 * 1.6 + 11, .36); K.press(tl, C, T(14.75)); K.swap(tl, "#d-conv1", "#d-conv2", T(14.75), true);
    K.move(tl, C, T(14.98), 716 + 77 * 1.6 + 60, 345 * 1.6 + 11, .42); K.press(tl, C, T(15.5)); K.swap(tl, "#d-conv2", "#d-conv4", T(15.56), true); K.size(tl, I, T(15.52), 1088, 669, 45);
    tl.to(C, {{ x: 1500, y: 1130, duration: .6, ease: "power2.in" }}, T(16.1));
    K.leave(tl, "#d-t2", T(16.55)); K.leave(tl, "#d-s2", T(16.55)); K.swap(tl, "#d-conv4", "#d-closed", T(16.6)); K.size(tl, I, T(16.6), 357, 54, 24);

    // 17.0 or shake it
    K.words(tl, "#d-t3", T(17)); K.words(tl, "#d-s3", T(17.25), {{ each: .035 }});
    tl.fromTo("#d-cre", {{ y: 470 }}, {{ y: 30, duration: .6, ease: K.spring, immediateRender: false }}, T(17.1)); K.blink(tl, "#d-shut", T(18.9));
    tl.set("#d-file", {{ x: 1010, y: 1100, scale: 1, rotation: 5, opacity: 1 }}, T(17)); tl.set(C, {{ x: 1150, y: 1180 }}, T(17));
    tl.to("#d-file", {{ x: 1190, y: 330, rotation: 0, duration: .56, ease: "power3.out" }}, T(17.02)); tl.to(C, {{ x: 1330, y: 410, duration: .56, ease: "power3.out" }}, T(17.02));
    [[-105, 13], [105, -13], [-95, 11], [85, -10], [-40, 5], [0, 0]].forEach(([dx, r], n) => {{ const t = T(17.62 + n * .1); tl.to("#d-file", {{ x: 1190 + dx, rotation: r, duration: .1, ease: "sine.inOut" }}, t); tl.to(C, {{ x: 1330 + dx, duration: .1, ease: "sine.inOut" }}, t); }});
    tl.fromTo("#d-tray", {{ opacity: 0, scale: .4, y: -60, transformOrigin: "50% 0%" }}, {{ opacity: 1, scale: 1, y: 0, duration: .5, ease: K.spring }}, T(18.25));
    tl.to("#d-file", {{ x: 1310, y: 616, scale: .5, duration: .36, ease }}, T(18.62)); tl.to(C, {{ x: 1450, y: 700, duration: .36, ease }}, T(18.62));
    K.press(tl, C, T(19)); tl.to("#d-file", {{ opacity: 0, scale: .25, duration: .1 }}, T(18.98)); K.cut(tl, "#d-ft1", "#d-ft2", T(19));
    tl.to("#d-tray", {{ scale: 1.045, duration: .09, ease: "power2.out" }}, T(19)); tl.to("#d-tray", {{ scale: 1, duration: .25, ease: "power2.out" }}, T(19.09));
    tl.to(C, {{ x: 1980, y: 900, duration: .55, ease: "power2.in" }}, T(19.4));
    K.leave(tl, "#d-t3", T(20.2)); K.leave(tl, "#d-s3", T(20.2)); tl.to("#d-tray", {{ opacity: 0, scale: .8, filter: "blur(8px)", duration: .2, ease: "power2.in" }}, T(20.2)); tl.to("#d-cre", {{ y: 480, duration: .4, ease: "power2.in" }}, T(20.15));

    // 20.5 close to the island: only sky is left
    K.pan(tl, "d", T(20.25), 0, .8); K.sink(tl, "d", T(20.25), 680, .9);
    K.words(tl, "#d-t4", T(20.7)); K.words(tl, "#d-s4", T(20.95), {{ each: .03 }});
    const lv = [46, 48, 50, 52, 54, 56, 58, 60, 62], br = [40, 44, 48, 52, 56, 60, 64, 68, 72];
    K.swap(tl, "#d-closed", "#d-vol46", T(21)); K.size(tl, I, T(20.98), 1088, 109, 45);
    lv.slice(1).forEach((v, n) => K.cut(tl, `#d-vol${{lv[n]}}`, `#d-vol${{v}}`, T(21.5 + n * .067)));
    K.swap(tl, "#d-vol62", "#d-bri40", T(22.5)); br.slice(1).forEach((v, n) => K.cut(tl, `#d-bri${{br[n]}}`, `#d-bri${{v}}`, T(23 + n * .067)));
    K.swap(tl, "#d-bri72", "#d-buds", T(24)); K.size(tl, I, T(23.98), 1139, 205, 60);
    K.leave(tl, "#d-t4", T(25.55)); K.leave(tl, "#d-s4", T(25.55));

    // 26.0 the agent asks
    K.swap(tl, "#d-buds", "#d-ag-work", T(25.8)); K.size(tl, I, T(25.78), 680, 68, 28); K.pan(tl, "d", T(25.7), 300, .9); K.sink(tl, "d", T(25.6), 54, 1);
    K.words(tl, "#d-t5", T(26)); K.words(tl, "#d-s5", T(26.4), {{ each: .035 }});
    K.swap(tl, "#d-ag-work", "#d-ag-panel1", T(27)); K.size(tl, I, T(27), 1088, 714, 45);
    tl.set(C, {{ x: 1100, y: 1130 }}, T(27)); tl.to(C, {{ x: 716 + 61.5 * 1.6 + 18, y: 300 * 1.6 + 11, duration: .8, ease: "power3.inOut" }}, T(27.5)); K.press(tl, C, T(28.5));
    K.swap(tl, "#d-ag-panel1", "#d-ag-work", T(28.55)); K.size(tl, I, T(28.55), 680, 68, 28); tl.to(C, {{ x: 900, y: 1140, duration: .6, ease: "power2.in" }}, T(28.8));
    K.swap(tl, "#d-ag-work", "#d-ag-done", T(29.5)); tl.to(I, {{ scale: 1.05, duration: .1, ease: "power2.out", transformOrigin: "50% 0%" }}, T(29.5)); tl.to(I, {{ scale: 1, duration: .3, ease: "power2.out" }}, T(29.6));
    K.leave(tl, "#d-t5", T(30.55)); K.leave(tl, "#d-s5", T(30.55));

    // 31.0 six looks: the same desktop, photographed in each
    K.pan(tl, "d", T(30.5), 0, .85); K.sink(tl, "d", T(30.5), 0, .85); K.swap(tl, "#d-ag-done", "#d-nook2b", T(31)); K.size(tl, I, T(31), 1796, 342, 50, .5);
    K.words(tl, "#d-t6", T(31)); tl.fromTo("#d-n0", {{ opacity: 0, filter: "blur(8px)" }}, {{ opacity: 1, filter: "blur(0px)", duration: .2 }}, T(31.35));
    tl.to([1, 2, 3, 4, 5].map(n => `#d-st${{n}}`), {{ opacity: 0, duration: .25 }}, T(31.2));
    tl.set("#d-l0", {{ opacity: 1 }}, T(31.7)); tl.set(I, {{ opacity: 0 }}, T(31.7));
    [32, 32.5, 33, 33.5, 34.5].forEach((t, k) => {{ tl.fromTo(`#d-l${{k + 1}}`, {{ opacity: 0 }}, {{ opacity: 1, duration: .13, ease: "none" }}, T(t)); tl.set(`#d-n${{k}}`, {{ opacity: 0 }}, T(t)); tl.fromTo(`#d-n${{k + 1}}`, {{ opacity: 0, filter: "blur(7px)" }}, {{ opacity: 1, filter: "blur(0px)", duration: .13 }}, T(t) + .02); }});
    K.leave(tl, "#d-t6", T(35.72)); tl.to("#d-n5", {{ opacity: 0, filter: "blur(8px)", duration: .16 }}, T(35.72)); 

    // 36.0 everything that can be up there, falling out of it
    tl.set(I, {{ y: -90, "--w": 357, "--h": 54, "--r": 24 }}, T(34)); tl.set("#d-nook2b", {{ opacity: 0 }}, T(34)); tl.set("#d-closed", {{ opacity: 1, filter: "blur(0px)", scale: 1 }}, T(34));
    tl.to("#d-looks", {{ opacity: 0, duration: .2, ease: "none" }}, T(35.86)); tl.set(I, {{ opacity: 1 }}, T(35.9)); tl.to(I, {{ y: 0, duration: .45, ease: K.spring }}, T(36));
    K.sink(tl, "d", T(35.9), 230, .9);
    K.words(tl, "#d-t7", T(36.4), {{ each: .09 }});
    {order!r}.forEach((n, k) => {{ const t = T(36.25 + k * .125); tl.fromTo("#d-" + n, {{ y: -260, scale: .55, filter: "blur(8px)" }}, {{ y: 0, scale: 1, filter: "blur(0px)", duration: .62, ease: K.spring }}, t); tl.to("#d-" + n, {{ opacity: 1, duration: .1 }}, t + .02); }});
    K.leave(tl, "#d-t7", T(40.1)); {order!r}.forEach((n, k) => tl.to("#d-" + n, {{ y: -120, opacity: 0, filter: "blur(8px)", duration: .2, ease: "power2.in" }}, T(40.08 + k * .012)));
''')

# ---------------------------------------------------------------- 40.5 to 46.5: clipboard
scene('clips','''#root{background:#f1f1f2}
#c-line{position:absolute;left:0;top:0;font-size:150px;line-height:176px;letter-spacing:-.045em;padding:0 24px;white-space:nowrap}
#c-sel{position:absolute;left:0;top:14px;bottom:10px;width:100%;background:#c9c9cc;border-radius:10px}#c-txt{position:relative}
#c-keys{position:absolute;left:0;top:640px;width:1920px;display:flex;justify-content:center;gap:16px}
.key{height:84px;min-width:84px;padding:0 26px;border-radius:18px;background:#fff;box-shadow:inset 0 -5px 0 #d5d5d8,0 0 0 2px #d5d5d8;font:600 34px/78px Onest,sans-serif;color:#161616;text-align:center}''',f'''
  <div id="c-line" class="t dark"><div id="c-sel"></div><span id="c-txt">Copied it once?</span></div>
  <div id="c-keys"><div id="c-k1" class="key">Ctrl</div><div id="c-k2" class="key">C</div></div>
  <h2 id="c-t" class="t dark mid clip" data-start="2.1" data-duration="3.3" style="top:560px;font-size:120px;line-height:136px">{W("It's still here.")}</h2>
  <p id="c-s" class="s dark mid clip" data-start="2.1" data-duration="3.3" style="top:712px">{W('Text, links, pictures, files and colours, ready to use again.')}</p>
  <div id="c-isl" class="isl" style="--w:357;--h:54;--r:24"><div class="in" style="box-shadow:0 30px 80px rgb(0 0 0/.22)">{pane('c','closed')}{pane('c','clips')}</div></div>
  {cur('c',0,0)}''','''
    const L = "#c-line", C = "#c-cur", I = "#c-isl", w = 1093, x0 = 960 - w / 2;
    tl.set("#c-closed", { opacity: 1 }, 0); tl.fromTo(I, { y: -80 }, { y: 0, duration: .45, ease: K.spring }, 0);
    tl.fromTo(L, { x: x0, y: 400, opacity: 0, filter: "blur(20px)", scale: 1, transformOrigin: "0 0" }, { opacity: 1, filter: "blur(0px)", duration: .22, ease: "power3.out" }, .02);
    tl.fromTo("#c-sel", { clipPath: "inset(0 100% 0 0)" }, { clipPath: "inset(0 0% 0 0)", duration: .55, ease: "power2.inOut" }, .72);
    tl.fromTo(C, { x: x0 - 260, y: 880, scale: 1, transformOrigin: "8% 5%" }, { x: x0 + 14, y: 492, duration: .5, ease: "power2.inOut" }, .16);
    tl.to(C, { x: x0 + w - 12, y: 500, duration: .55, ease: "power2.inOut" }, .72);
    tl.fromTo(".key", { opacity: 0, y: 40 }, { opacity: 1, y: 0, duration: .3, ease: K.spring, stagger: .05 }, 1.05);
    tl.to(".key", { y: 7, duration: .06, ease: "power2.in" }, 1.44); tl.to(".key", { y: 0, duration: .14, ease: "power2.out" }, 1.56);
    tl.to(".key", { opacity: 0, filter: "blur(8px)", duration: .16 }, 1.82); tl.to(C, { x: 1990, y: 860, duration: .5, ease: "power2.in" }, 1.6);
    // the words fly up into the first card, where the app keeps them
    K.swap(tl, "#c-closed", "#c-clips", 1.9); K.size(tl, I, 1.88, 1482, 422, 53);
    tl.to("#c-sel", { opacity: 0, duration: .2 }, 1.75); tl.to("#c-txt", { color: "#ffffff", duration: .22 }, 1.92);
    tl.to(L, { x: 960 - 741 + 22, y: 108, scale: .17, duration: .55, ease: "power3.inOut" }, 1.74); tl.to(L, { opacity: 0, duration: .09 }, 2.24);
    K.words(tl, "#c-t", 2.3, { each: .1 }); K.words(tl, "#c-s", 2.62, { each: .035 });
    K.leave(tl, "#c-t", 5.3); K.leave(tl, "#c-s", 5.3);
    // the island grows until it is the whole frame
    tl.to("#c-clips", { opacity: 0, filter: "blur(16px)", scale: 1.12, transformOrigin: "50% 0%", duration: .24, ease: "power2.in" }, 5.46);
    K.size(tl, I, 5.46, 2100, 1240, 10, .62, "power3.inOut");
''')

# ---------------------------------------------------------------- 46.5 to 52: every tool
scene('tools','''#root{background:#000}
#t-num{left:0;width:1920px;top:150px;text-align:center;font-size:600px;line-height:600px;letter-spacing:-.06em;font-weight:700}
#t-sub{top:770px;font-size:112px;line-height:126px}
#t-list{position:absolute;left:238px;top:0;width:1444px;height:4079px}
#t-over{position:absolute;left:481px;top:456px;width:958px;height:168px;border-radius:46px;background:rgb(255 255 255/.13);opacity:0}#t-hot{position:absolute;inset:0;background:#f1f1f2;clip-path:circle(0px at 1018px 568px)}''',f'''
  <div id="t-cam" class="full" style="overflow:visible"><img id="t-list" src="assets/ui/apps-all.png" alt="Every tool in SuperDock"></div>
  <div id="t-head" class="full"><h1 id="t-num" class="t lite"><span>109</span></h1><h2 id="t-sub" class="t lite mid">{W('tools. One island.')}</h2></div>
  <div id="t-over"></div><div id="t-hot"></div>
  {cur('t',0,0)}''','''
    const C = "#t-cur", s = 2.1, cx = 492.6, cy = 273.7;
    tl.fromTo("#t-num span", { opacity: 0, scale: 1.25, filter: "blur(30px)" }, { opacity: 1, scale: 1, filter: "blur(0px)", duration: .3, ease: "power4.out" }, .02);
    K.words(tl, "#t-sub", .3, { each: .12 });
    // the list runs down past the number and stops at its first line
    tl.to("#t-head", { y: 1180, duration: .9, ease: "power3.in" }, 1.5);
    tl.fromTo("#t-list", { y: -4240 }, { y: 0, duration: 2.55, ease: "power3.inOut" }, 1.62);
    tl.fromTo("#t-cam", { x: 0, y: 0, scale: 1, transformOrigin: "0 0" }, { x: 960 - cx * s, y: 540 - cy * s, scale: s, duration: .7, ease: "power3.inOut" }, 4.1);
    tl.fromTo(C, { x: 1560, y: 1130, scale: 1, transformOrigin: "8% 5%" }, { x: 1010, y: 560, duration: .7, ease: "power3.inOut" }, 4.22);
    tl.to("#t-over", { opacity: 1, duration: .12 }, 4.82); K.press(tl, C, 5);
    tl.fromTo("#t-hot", { clipPath: "circle(0px at 1018px 568px)" }, { clipPath: "circle(1240px at 1018px 568px)", duration: .4, ease: "power2.in" }, 5.02);
    tl.to(C, { opacity: 0, duration: .12 }, 5.3);
''')

# ---------------------------------------------------------------- 52 to 58: capture and draw
scene('capture','''#root{background:#f1f1f2}
#s-card{position:absolute;left:820px;top:234px;width:980px;height:551px;border-radius:22px;overflow:hidden;box-shadow:0 40px 90px rgb(0 0 0/.24)}#s-card img{position:absolute;inset:0;width:100%;height:100%}
#s-dim{position:absolute;inset:0;background:rgb(0 0 0/.34);opacity:0}
#s-area{position:absolute;left:828px;top:242px;width:calc(var(--aw)*1px);height:calc(var(--ah)*1px);border:3px solid #f4f4f5;background:rgb(255 255 255/.12);opacity:0}
#s-flash{position:absolute;inset:0;background:#fff;opacity:0}
#s-cross{position:absolute;left:-24px;top:-24px;width:48px;height:48px;opacity:0;z-index:40}
#s-panel{position:absolute;left:314px;top:0;width:1292px;height:519px}#s-panel img{position:absolute;left:0;top:0}
#s-box{position:absolute;left:457px;top:315px;width:175px;height:152px;border:4px solid #ffd60a;opacity:0}''',f'''
  <h2 id="s-t1" class="t dark clip" data-start="0" data-duration="2.3" style="left:110px;top:404px">{W('Capture')}<br>{W('anything.')}</h2>
  <p id="s-s1" class="s dark clip" data-start="0" data-duration="2.3" style="left:112px;top:614px">{W('Area, window')}<br>{W('or full screen.')}</p>
  <div id="s-card"><img src="assets/wall.jpg" alt=""><div id="s-dim"></div><div id="s-flash"></div></div>
  <div id="s-area" style="--aw:0;--ah:0"></div>
  <svg id="s-cross" viewBox="0 0 48 48" aria-hidden="true"><path d="M24 3v42M3 24h42" stroke="#111" stroke-width="6"/><path d="M24 4v40M4 24h40" stroke="#fff" stroke-width="2.6"/></svg>
  <h2 id="s-t2" class="t dark mid clip" data-start="2.2" data-duration="3.4" style="top:650px;font-size:120px;line-height:136px">{W('Then draw on it.')}</h2>
  <p id="s-s2" class="s dark mid clip" data-start="2.2" data-duration="3.4" style="top:804px">{W('Arrows, boxes, text and blackout.')}</p>
  <div id="s-cam" class="full" style="overflow:visible"><div id="s-panel"><img id="s-m1" src="assets/ui/mark1.png" alt=""><img id="s-m2" style="opacity:0" src="assets/ui/mark2.png" alt=""><img id="s-m3" style="opacity:0" src="assets/ui/mark3.png" alt=""><img id="s-m4" style="opacity:0" src="assets/ui/mark4.png" alt=""><div id="s-box"></div><img id="s-clean" style="left:35px;top:147px;width:607px;height:341.5px;opacity:0" src="assets/wall.jpg" alt=""></div></div>
  {cur('s',0,0)}''','''
    const C = "#s-cur", X = "#s-cross", S = 1920 / 607;
    K.words(tl, "#s-t1", .02, { each: .1 }); K.words(tl, "#s-s1", .3, { each: .04 });
    tl.fromTo("#s-card", { y: 760, scale: .9 }, { y: 0, scale: 1, duration: .6, ease: "power3.out" }, .02);
    tl.to("#s-dim", { opacity: 1, duration: .14 }, .55); tl.fromTo(X, { x: 1240, y: 640 }, { x: 828, y: 242, duration: .34, ease: "power2.inOut" }, .4); tl.set(X, { opacity: 1 }, .5);
    tl.set("#s-area", { opacity: 1 }, .77); tl.to("#s-area", { "--aw": 964, "--ah": 535, duration: .66, ease: "power2.inOut" }, .78); tl.to(X, { x: 828 + 964, y: 242 + 535, duration: .66, ease: "power2.inOut" }, .78);
    tl.set(["#s-area", X, "#s-dim"], { opacity: 0 }, 1.5); tl.set("#s-flash", { opacity: .95 }, 1.5); tl.to("#s-flash", { opacity: 0, duration: .3, ease: "power2.out" }, 1.53);
    // the picture goes up into the island, and the island opens with it
    tl.to("#s-card", { x: -350, y: -640, scale: .3, duration: .55, ease: "power3.in" }, 1.75); K.leave(tl, "#s-t1", 1.85); K.leave(tl, "#s-s1", 1.85);
    tl.fromTo("#s-panel", { y: -540 }, { y: 0, duration: .6, ease: K.spring }, 2.24);
    K.words(tl, "#s-t2", 2.5, { each: .09 }); K.words(tl, "#s-s2", 2.85, { each: .04 });
    tl.fromTo(C, { x: 1500, y: 1130, scale: 1, transformOrigin: "8% 5%" }, { x: 314 + 457, y: 315, duration: .62, ease: "power3.inOut" }, 2.8);
    tl.set("#s-m2", { opacity: 1 }, 3.2);
    tl.set("#s-box", { opacity: 1 }, 3.5); tl.fromTo("#s-box", { scaleX: .02, scaleY: .02, transformOrigin: "0 0" }, { scaleX: 1, scaleY: 1, duration: .42, ease: "power2.inOut" }, 3.5); tl.to(C, { x: 314 + 632, y: 467, duration: .42, ease: "power2.inOut" }, 3.5);
    tl.set("#s-m3", { opacity: 1 }, 3.94); tl.set("#s-box", { opacity: 0 }, 3.97);
    K.move(tl, C, 4.02, 314 + 289, 248, .38); tl.set("#s-m4", { opacity: 1 }, 4.5); tl.fromTo("#s-m4", { clipPath: "inset(0px 1003px 0px 0px)" }, { clipPath: "inset(0px 834px 0px 0px)", duration: .36, ease: "power2.inOut" }, 4.5); tl.set("#s-m4", { clipPath: "inset(0px 0px 0px 0px)" }, 4.88); K.move(tl, C, 4.5, 314 + 458, 352, .36);
    tl.to(C, { x: 1400, y: 1140, duration: .5, ease: "power2.in" }, 4.95);
    // through the picture, back to the desktop it shows
    K.leave(tl, "#s-t2", 5.2); K.leave(tl, "#s-s2", 5.2);
    tl.fromTo("#s-cam", { x: 0, y: 0, scale: 1, transformOrigin: "0 0" }, { x: -(314 + 35) * S, y: -147 * S, scale: S, duration: .7, ease: "power3.inOut" }, 5.26); tl.to("#s-clean", { opacity: 1, duration: .22 }, 5.42); tl.fromTo("#s-clean", { borderRadius: 12 }, { borderRadius: 0, duration: .3 }, 5.62);
''')

# ---------------------------------------------------------------- 58 to 66.5: works offline, and the name
scene('close','#root{background:#f1f1f2}\n'+LAP+'''
#e-tile{position:absolute;left:800px;top:270px;width:320px;height:320px}
#e-name{top:622px;font-size:150px;line-height:170px;letter-spacing:-.045em;font-weight:700}#e-sub{top:806px;font-size:36px;line-height:48px}''',f'''
  <div id="e-back" class="full" style="opacity:0">{lap('e')}</div>
  <div id="e-world" class="full">{world('e')}
  <h2 id="e-t" class="t lite mid clip" data-start="0" data-duration="3" style="top:372px;font-size:150px;line-height:166px">{W('Works offline.')}</h2>
  <p id="e-s" class="s lite mid clip" data-start="0" data-duration="3" style="top:558px;font-size:38px;line-height:52px">{W('No account. Your files stay on this PC.')}</p>
  <div id="e-isl" class="isl" style="--w:357;--h:54;--r:24"><div class="in">{pane('e','closed')}</div></div></div>
  <img id="e-tile" src="assets/logo.png" alt="SuperDock">
  <h1 id="e-name" class="t dark mid">{W('SuperDock')}</h1><p id="e-sub" class="s dark mid">{W('For Windows 11 and 10')}</p>''','''
    tl.set("#e-closed", { opacity: 1 }, 0); tl.fromTo("#e-isl", { y: -80 }, { y: 0, duration: .5, ease: K.spring }, .05);
    [[1, .55], [2, .7], [3, .45], [4, .4], [5, .4]].forEach(([n, o]) => tl.fromTo(`#e-st${n}`, { opacity: 0 }, { opacity: o, duration: .7, ease: "none" }, .08 * n));
    K.words(tl, "#e-t", .12, { each: .12 }); K.words(tl, "#e-s", .3, { each: .045 });
    tl.fromTo("#e-cre", { x: 90, y: 430 }, { x: 0, y: -20, duration: .7, ease: K.spring }, .35);
    for (const b of [1.25, 2.1, 2.32]) K.blink(tl, "#e-shut", b);
    K.leave(tl, "#e-t", 2.42); K.leave(tl, "#e-s", 2.42); tl.to("#e-cre", { y: 480, duration: .36, ease: "power2.in" }, 2.42); tl.to("#e-isl", { y: -90, duration: .3, ease: "power2.in" }, 2.45);
    tl.to([1, 2, 3, 4, 5].map(n => `#e-st${n}`), { opacity: 0, duration: .25 }, 2.5);
    // out of the laptop, which becomes the tile
    tl.set("#e-back", { opacity: 1 }, 2.8); tl.set("#e-world", { opacity: 0 }, 2.84);
    tl.fromTo("#e-lap", { x: -883.2, y: -480, scale: 1.92, transformOrigin: "0 0" }, { x: 0, y: -40, scale: 1, duration: .84, ease: "power3.inOut" }, 2.84);
    tl.to("#e-lap", { x: 960 - 960 * .2, y: 430 - 531 * .2, scale: .2, filter: "blur(9px)", duration: .32, ease: "power3.in" }, 3.72); tl.to("#e-lap", { opacity: 0, duration: .08 }, 3.98);
    tl.fromTo("#e-tile", { opacity: 0, scale: .62 }, { opacity: 1, duration: .07, ease: "none" }, 3.98); tl.fromTo("#e-tile", { scale: .62 }, { scale: 1, duration: .6, ease: K.spring, immediateRender: false }, 3.98);
    tl.fromTo("#e-name span", { clipPath: "inset(-10% 100% -20% 0%)", x: -40 }, { clipPath: "inset(-10% -4% -20% 0%)", x: 0, duration: .5, ease: "power3.out" }, 4.5);
    K.words(tl, "#e-sub", 5, { each: .07 });
''')

# ---------------------------------------------------------------- the film
hosts=[('open',0,4),('desk',4,36.5),('clips',40.5,6),('tools',46.5,5.5),('capture',52,6),('close',58,8.5)]
HOSTS='\n'.join(f'      <div id="{n}" data-composition-id="{n}" data-composition-src="compositions/{n}.html" data-start="{s:g}" data-duration="{d:g}" data-track-index="{1+k%2}" data-track-kind="graphics" data-width="1920" data-height="1080"></div>' for k,(n,s,d) in enumerate(hosts))
au=open(H+'/audio.html',encoding='utf8').read() if os.path.exists(H+'/audio.html') else ''
open(H+'/index.html','w',encoding='utf8',newline='\n').write(f'''<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=1920, height=1080" />
    <title>SuperDock launch</title>
    <script src="assets/gsap.min.js"></script>
    <link rel="stylesheet" href="assets/kit.css" />
    <script src="assets/kit.js"></script>
    <style>
      #root {{ position: relative; width: 1920px; height: 1080px; overflow: hidden; background: #f1f1f2; }}
    </style>
  </head>
  <body>
    <div id="root" data-composition-id="main" data-start="0" data-duration="66.5" data-width="1920" data-height="1080">
{HOSTS}
{au}
    </div>
    <script>
      window.__timelines["main"] = gsap.timeline({{ paused: true }});
    </script>
  </body>
</html>
''')
print('written')
