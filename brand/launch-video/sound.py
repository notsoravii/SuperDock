"""Makes the two sound files: the music, cut to the film, and every effect placed so its loudest moment lands one frame after its picture."""
import subprocess,os,sys,numpy as np
H=os.path.dirname(os.path.abspath(__file__));L=os.path.expanduser('~/.claude/skills/sound-effects/sfx/');SR=48000;END=66.5
def load(f):return np.frombuffer(subprocess.run(['ffmpeg','-v','error','-i',f,'-ac','2','-ar',str(SR),'-f','f32le','-'],capture_output=True,check=True).stdout,'f4').reshape(-1,2).copy()
def save(f,x):subprocess.run(['ffmpeg','-v','error','-y','-f','f32le','-ac','2','-ar',str(SR),'-i','-','-c:a','pcm_s16le',f],input=x.astype('f4').tobytes(),check=True)
db=lambda v:10**(v/20)
SND={'whoosh':['whoosh/fs-683101-quick-woosh','whoosh/fs-264777-swoosh','whoosh/fs-169867-swoosh'],'soft':['transition/fs-816262-broomstick-whoosh-3-quiet-okm1'],
 'pop':['pop/fs-824189-pop-in-sfx','pop/fs527522','pop/fs202230'],'click':['click/fs788933','kit/click','click/kenney-interface-select-001'],'tick':['tick/fs528561','tick/fs384187','tick/fs721514'],
 'riser':['kit/riser'],'hit':['kit/impact']}
C=[(2.0,'hit',-15),(2.75,'soft',-17),(3.62,'whoosh',-14),(4.08,'pop',-14),(4.6,'pop',-17),(11.6,'soft',-22),(12.6,'soft',-20),(13.05,'pop',-15),(17.7,'soft',-20),(17.95,'soft',-21),(18.3,'pop',-13),
 (20.6,'soft',-19),(24.05,'pop',-16),(27.05,'pop',-14),(29.52,'pop',-15),(30.9,'soft',-19),(36.05,'whoosh',-18),(40.5,'whoosh',-18),(42.2,'whoosh',-17),(42.5,'pop',-18),(46.1,'whoosh',-13),(46.52,'hit',-12),
 (49.1,'soft',-18),(50.95,'soft',-19),(51.62,'whoosh',-14),(52.2,'soft',-20),(54.0,'whoosh',-17),(54.3,'pop',-15),(57.62,'whoosh',-14),(58.1,'pop',-17),(61.15,'whoosh',-15),(62.0,'riser',-19),(62.02,'hit',-9)]
C+=[(t,'click',-12) for t in (6,7,8,8.95,10.5,14,14.75,15.5,19,28.5,51.5,53.5)]+[(9.5,'pop',-15),(41.94,'click',-13),(42.0,'tick',-17)]
C+=[(21.5+n*.067,'tick',-23) for n in range(0,8,2)]+[(23+n*.067,'tick',-23) for n in range(0,8,2)]+[(t,'tick',-15) for t in (32,32.5,33,33.5,34.5)]+[(36.42+k*.125,'tick',-20+(k%3)) for k in range(15)]
mix=np.zeros((int(END*SR),2),'f4');use={}
for t,k,g in sorted(C):
    n=use.get(k,0);use[k]=n+1;x=load(L+SND[k][n%len(SND[k])]+'.ogg');pk=np.abs(x).max();i=int(np.abs(x).max(1).argmax());x*=db(g)/pk
    if k!='riser':x=x[:int(SR*2.2)];f=min(len(x),int(SR*.25));x[-f:]*=np.linspace(1,0,f)[:,None]**1.5
    else:  # the riser stops where the hit starts
        x=x[:i+int(.05*SR)];x[-int(.05*SR):]*=np.linspace(1,0,int(.05*SR))[:,None]
    s=int((t+1/30)*SR)-i;a=max(0,-s);s=max(0,s);e=min(len(mix),s+len(x)-a);mix[s:e]+=x[a:a+e-s]
print('effects',len(C),'peak dB',round(20*np.log10(np.abs(mix).max()),1));save(H+'/assets/sfx/effects.wav',mix)
m=load(H+'/assets/sfx/music-source.mp3')[:len(mix)];v=np.full(len(m),db(-7.5),'f4');T=np.arange(len(m))/SR
v*=np.interp(T,[0,.02,1.88,2.0,3.95,4.0,20.3,20.9,25.5,25.9,45.9,46.1,46.45,46.5,58,58.3,60.6,62,64,66.4],[0,.55,.55,.75,.75,1,1,.88,.88,1,1,.5,.5,1.06,1.0,.8,.8,1.06,.85,0]).astype('f4')
save(H+'/assets/sfx/music.wav',m*v[:,None])
open(H+'/audio.html','w').write('''      <audio id="music" src="assets/sfx/music.wav" data-start="0" data-duration="66.5" data-track-index="8" data-volume="1"></audio>
      <audio id="effects" src="assets/sfx/effects.wav" data-start="0" data-duration="66.5" data-track-index="9" data-volume="1"></audio>''')
