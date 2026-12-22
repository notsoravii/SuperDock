/* SuperDock themes: the values. engine.js turns them into CSS variables, themes.css and the component styles only read those.
   To add a theme, add an entry here. Nothing else knows theme names.
   base: panel colour. cap: how bright the blurred desktop may get behind a dark panel (0 to 1). lift: [contrast, brightness] that keeps it light behind a light one.
   own: the mode the theme is designed for. gloss: strongest white highlight laid over the panel. t, b, r, s: default transparency %, blur px, corner %, shadow %. */
const W=a=>['#ffffff',a], K=a=>['#141a28',a], D=a=>['#05070c',a];
const THEMES={
  minimal:{name:'Ultra Minimalism',desc:'Flat, quiet and quick. No blur at all.',place:'Notch',accent:'#3b8cff',kind:'flat',t:0,b:0,r:100,s:60,
    dark:{base:'#000000',text:'#f5f5f7',dim:'#a1a1a6',faint:'#8e8e94',s:[['#161617',1],['#242426',1],['#343437',1]]},
    light:{base:'#ffffff',text:'#161617',dim:'#55555b',faint:'#5f5f66',s:[['#f3f3f5',1],['#e8e8eb',1],['#dedee2',1]]}},
  glass:{name:'Glassmorphism',desc:'Frosted panels that float, with soft edges and depth.',place:'Floating',accent:'#5aa2ff',kind:'glass',t:100,b:22,r:110,s:110,sat:2.2,gloss:.04,
    dark:{base:'#1a2340',cap:.36,text:'#ffffff',dim:'#f1f4f9',faint:'#e8ecf3',s:[W(.04),W(.07),W(.1)]},
    light:{base:'#f7f9fc',lift:[.4,1.3],text:'#10141d',dim:'#262c37',faint:'#2c333f',s:[W(.45),W(.65),K(.1)]}},
  liquid:{name:'Liquid Glass',desc:'Clear glass that bends the desktop at its rim and catches the light.',place:'Floating',accent:'#4d9bff',kind:'liquid',t:100,b:3,r:125,s:90,sat:1.7,gloss:.02,
    dark:{base:'#0b0e14',cap:.42,text:'#ffffff',dim:'#eceff4',faint:'#e3e7ee',s:[D(.22),D(.34),D(.46)]},
    light:{base:'#ffffff',lift:[.42,1.35],text:'#0c1018',dim:'#272d38',faint:'#2e3541',s:[W(.35),W(.55),K(.08)]}},
  acrylic:{name:'Acrylic',desc:'The Windows material: deep blur, a tint and a fine grain.',place:'Notch',accent:'#4cc2ff',kind:'acrylic',t:60,b:32,r:50,s:80,sat:1.25,gloss:.03,
    dark:{base:'#202020',cap:.4,text:'#ffffff',dim:'#dedede',faint:'#d6d6d6',s:[W(.055),W(.09),W(.14)]},
    light:{base:'#f3f3f3',lift:[.45,1.3],text:'#1a1a1a',dim:'#474747',faint:'#4c4c4c',s:[W(.6),W(.8),K(.08)],accent:'#005fb8'}},
  frost:{name:'Frosted Glass',desc:'Milky and calm. The desktop is only a soft glow behind it.',place:'Notch',accent:'#6aa9ff',kind:'glass',t:85,b:38,r:90,s:90,sat:1.35,gloss:.06,
    dark:{base:'#2a3038',cap:.34,text:'#ffffff',dim:'#eef1f5',faint:'#e4e8ee',s:[W(.05),W(.08),W(.12)]},
    light:{base:'#eef2f7',lift:[.35,1.35],text:'#12161e',dim:'#2a303b',faint:'#303744',s:[W(.5),W(.7),K(.09)]}},
  soft:{name:'Soft Depth',desc:'Rounded floating panels, soft gradients and colourful icons.',place:'Floating',accent:'#2f8bff',kind:'soft',t:70,b:30,r:135,s:140,sat:1.9,gloss:.05,own:'Light',
    dark:{base:'#23242b',cap:.36,text:'#ffffff',dim:'#eceef3',faint:'#e2e5ec',s:[W(.05),W(.08),W(.12)]},
    light:{base:'#f4f5f9',lift:[.42,1.35],text:'#17181d',dim:'#2f323b',faint:'#343842',s:[W(.55),W(.75),K(.09)]}}
};
const ACCENTS={Blue:'#3b8cff',Teal:'#2bb7b0',Green:'#3fbf6a',Orange:'#ff9f3d',Pink:'#ff6b9d',Graphite:'#9a9aa2'};
// one colour per kind of activity: [on dark panels, on light panels, the deep card behind it]. engine.js adjusts the first two until they read at 4.5 to 1
const HUES={orange:['#ff9f0a','#9a5200','#4a2500'],red:['#ff6b62','#c4302b','#560f0b'],green:['#30d158','#1c7a38','#07401b'],blue:['#5aa8ff','#0a62c9','#0b2c5c'],
  purple:['#b594ff','#6a3fd0','#2b135a'],teal:['#4ad9d0','#0b726c','#0a3c3d'],pink:['#ff85b5','#b02462','#4c0f2e'],yellow:['#ffd60a','#766000','#3f3300']};
