#!/usr/bin/env python3
"""Neon Burst — original note scores and deterministic subtractive/FM instruments.
No recordings, loops, melody libraries or samples are used. Render gets all music
from the written forms, then prints both a listening master and game mix.
"""
from dataclasses import dataclass, asdict
from pathlib import Path
import argparse, hashlib, json, math, re, subprocess, sys, wave
import numpy as np
from scipy.signal import butter, sosfilt

SR=44100
MAJ=(0,2,4,5,7,9,11); MIN=(0,2,3,5,7,8,10); DOR=(0,2,3,5,7,9,10)
LYD=(0,2,4,6,7,9,11); PHR=(0,1,3,5,7,8,10); HARM=(0,2,3,5,7,8,11)
M9=(0,4,7,11,14); m9=(0,3,7,10,14); D7=(0,4,7,10); SUS=(0,5,7,10,14)
A6=(0,4,7,9,14); m6=(0,3,7,9,14); m7=(0,3,7,10); dim=(0,3,6,9)
# Each phrase lists (beat, scale degree, written duration in beats). Each theme
# has a refrain and an independently voiced second phrase. Section harmony,
# rhythm, texture and meter change by composition rather than cycling stems.
@dataclass(frozen=True)
class Score:
 id:str; title:str; en:str; mode:str; purpose:str; bpm:int; meter:float; key:int;
 scale:tuple; form:tuple; chord_a:tuple; chord_b:tuple; motif_a:tuple; motif_b:tuple;
 lead:str; counter:str; harmony:str; bass:str; rhythm:str; color:str; note:str

SCORES=(
 Score('01','霓虹余光','Afterglow Arcade','lobby','大厅',110,4,54,DOR,(8,8,8),
  ((0,m9),(5,D7),(3,M9),(7,SUS)),((8,M9),(5,A6),(3,M9),(7,D7)),
  (((.5,4,.48),(1.25,6,.7),(2.5,7,.44),(3.25,11,.56)),((.25,9,.73),(1.5,6,.4),(2.25,4,.5),(3,2,.7)),
   ((0,3,.52),(.75,4,.55),(1.75,9,.9),(3,8,.56)),((0,7,.78),(1,6,.72),(2.75,4,.68))),
  (((0,11,.5),(.75,9,.5),(1.5,8,.47),(2.25,6,.65),(3.25,4,.6)),((.5,7,1.13),(2,9,.43),(3,10,.7)),
   ((0,9,.65),(1,8,.42),(1.75,6,.73),(3,2,.66)),((.5,4,.84),(2.25,6,.8))),
  'electric','mallet','organ','round','arcade','#c9fb55','F♯ 多利亚；有切分的电钢和明亮短合成器，引出三种玩法。'),
 Score('02','墨落玻璃','Ink on Glass','zen','禅意 · 一',72,4,50,LYD,(4,8,4),
  ((0,M9),(4,m7),(9,A6),(2,A6)),((6,dim),(7,M9),(2,A6),(0,M9)),
  (((0,8,1.62),(2.5,10,1.13)),((.5,11,.95),(1.75,8,.45),(2.75,4,1.2)),((0,6,1.72),(3,9,.9)),((0,11,1.73),(2.75,7,1.07))),
  (((0,12,1.4),(1.75,10,1.14),(3.5,9,.45)),((.5,13,1.1),(2,11,1.3)),
   ((0,10,.58),(1,8,1.51),(3.25,7,.65)),((.5,4,2.27),)),
  'glass','felt','air','soft','breath','#81f0df','D 利底亚；玻璃琴和空气长音以留白承接瞄准。'),
 Score('03','纸灯浮流','Lantern Drift','zen','禅意 · 二',82,3,57,MIN,(8,8,8),
  ((0,m9),(8,M9),(3,A6),(10,SUS)),((5,m9),(8,M9),(10,A6),(0,m9)),
  (((0,7,.58),(.75,9,.48),(1.5,11,1.09)),((.25,12,.45),(1,11,.42),(1.75,9,.94)),
   ((0,7,.44),(.5,5,.65),(1.5,4,.55),(2.5,6,.42)),((0,9,1.32),(2,7,.72))),
  (((0,4,.57),(.75,5,.45),(1.25,7,1.28)),((.5,8,.48),(1.25,10,.59),(2,12,.72)),
   ((0,11,1.11),(1.5,9,.81)),((.5,6,.54),(1.5,4,.94))),
  'stringpluck','flute','felt','soft','waltz','#ffc995','A 小调，6/8 摇曳律动；拨弦与低音长笛回答彼此。'),
 Score('04','雨后蓝线','Blue Lines after Rain','zen','禅意 · 三',80,4,53,MAJ,(4,8,4),
  ((0,M9),(9,m9),(2,m9),(7,D7)),((10,M9),(5,M9),(2,m7),(7,SUS)),
  (((.5,7,.6),(1.5,9,1.11),(3.25,12,.58)),((0,11,.78),(1.75,9,.8),(3.5,8,.41)),
   ((0,8,1.37),(2,10,.55),(3,11,.84)),((.5,9,1.45),(2.75,6,1.11))),
  (((0,14,.77),(1.25,13,1.24),(3,10,.86)),((.25,9,.7),(1.5,7,.92),(3.25,12,.61)),
   ((.5,11,.58),(1.25,8,.7),(2.5,5,1.13)),((0,4,2.4),)),
  'felt','quartz','electric','soft','rain','#86c7ff','F 大调；雨声由合成颗粒构成，柔软电钢与短促亮点。'),
 Score('05','泼彩上场','Paint the Grid','rogue','肉鸽 · 开局',128,4,55,DOR,(8,8,8),
  ((0,m9),(3,M9),(5,D7),(10,M9)),((7,m7),(10,M9),(5,A6),(0,m9)),
  (((0,7,.36),(.5,9,.33),(1,10,.74),(2.5,12,.41),(3.25,9,.55)),((.25,11,.42),(1,10,.37),(1.5,7,.53),(2.75,6,.56),(3.5,5,.42)),
   ((0,4,.65),(1,7,.38),(1.75,8,.44),(2.5,11,.95)),((0,10,.7),(1.5,8,.38),(2.25,6,.44),(3.25,4,.55))),
  (((0,14,.4),(.5,12,.4),(1.25,11,.66),(2.5,9,.44),(3.25,7,.6)),((.5,5,.52),(1.5,6,.47),(2.5,9,1.04)),
   ((0,7,.44),(.75,8,.48),(1.5,11,.7),(3,13,.67)),((0,12,.5),(1,9,.45),(2,7,1.37))),
  'squarepop','electrichigh','stab','rubber','drive','#ff80bf','G 多利亚；弹性贝斯与短合成铜管。B 段分拍后回到原节奏。'),
 Score('06','连锁引擎','Chain Reaction Engine','rogue','肉鸽 · 构筑成型',118,4,56,MIN,(8,8,8),
  ((0,m9),(3,M9),(5,m7),(8,M9)),((10,A6),(8,M9),(7,SUS),(0,m9)),
  (((0,9,.63),(1.25,8,.43),(1.75,7,.53),(2.75,11,.9)),((.25,10,.38),(.75,6,.75),(2,5,.44),(3,8,.71)),
   ((0,7,.4),(.5,8,.47),(1.25,11,.61),(2.5,13,.96)),((0,12,.87),(1.5,10,.64),(2.75,7,.45),(3.5,8,.4))),
  (((.25,6,1.04),(1.75,9,.58),(2.5,12,.73),(3.5,13,.4)),((.5,12,.78),(2,10,.39),(2.5,8,.95)),
   ((0,11,.43),(.5,10,.41),(1,9,.51),(2.25,6,.71),(3.25,4,.6)),((0,5,.62),(.75,7,.62),(2.5,7,.46),(3.25,6,.57))),
  'plasma','mallet','electric','pulse','break','#cdb6ff','G♯ 小调；交错碎拍及应答短线，跟上构筑和连锁。'),
 Score('07','无尽的另一面','Beyond Wave Fifteen','rogue','肉鸽 · 首领与无尽',111,4,48,DOR,(8,8,8),
  ((0,m9),(5,m7),(8,M9),(7,D7)),((3,M9),(10,A6),(5,m9),(7,SUS)),
  (((0,7,1.36),(1.75,11,1.12),(3.25,10,.68)),((.25,8,1.25),(2.25,5,1.51)),
   ((0,4,1.43),(1.75,8,.9),(3,12,.83)),((0,11,.63),(1,10,.65),(2.5,7,1.19))),
  (((0,14,.82),(1.25,13,.75),(2.75,11,1.06)),((.25,9,1.15),(2,10,1.43)),
   ((0,12,1.16),(1.5,11,.6),(2.5,8,1.24)),((0,7,2.62),)),
  'horizon','glass','strings','round','half','#f5bd72','C 小调色彩；半拍低鼓和合成弦逐步展开，不用急促鼓噪推强度。'),
 Score('08','逆向钥匙','Reverse Key','protocol','逆火 · 拆印',108,3.5,50,PHR,(8,12,8),
  ((0,m9),(1,M9),(5,m7),(7,SUS)),((8,M9),(3,M9),(1,A6),(0,m7)),
  (((0,7,.32),(.75,8,.54),(1.75,11,.8),(3,9,.37)),((.25,7,.7),(1.5,4,.43),(2.25,6,.4),(3,7,.42)),
   ((0,9,.42),(.75,10,.5),(1.75,12,.48),(2.5,11,.84)),((.5,10,.7),(1.5,6,.6),(2.75,5,.64))),
  (((0,11,.87),(1.25,13,.54),(2.5,12,.83)),((.25,8,1.05),(1.75,9,.5),(2.5,7,.77)),
   ((0,4,.49),(.75,5,.55),(2,10,.56),(3,8,.44)),((.25,7,1.64),(2.5,6,.72))),
  'signal','quartz','dark','magnet','odd','#ff9b76','D 弗里吉亚；7/8 按 2+2+3 推进，金属拨击回应拆印。'),
 Score('09','契约越界','Contract Overrun','protocol','逆火 · 路线承压',124,4,52,HARM,(8,8,8),
  ((0,m9),(8,M9),(5,m9),(7,D7)),((1,dim),(3,M9),(8,M9),(7,D7)),
  (((.25,7,.48),(1,8,.34),(1.5,11,.54),(2.75,12,1.01)),((0,10,.42),(.75,9,.56),(1.75,8,.51),(2.75,6,.78)),
   ((.25,5,.46),(1,7,.46),(1.75,10,.63),(3,11,.67)),((0,9,.84),(1.75,6,.48),(2.5,8,1.02))),
  (((0,12,.41),(.5,14,.5),(1.25,13,.52),(2.5,10,.9)),((.25,9,.51),(1,6,.75),(2.25,7,.51),(3.25,11,.52)),
   ((0,11,1.29),(1.5,8,.41),(2.25,5,.65),(3.25,4,.6)),((0,6,.78),(1.5,7,.41),(2.5,8,.91))),
  'razor','signal','dark','pulse','tech','#f091a9','E 和声小调；明暗合成器和反拍机械节奏，突出选路的紧张感。'),
 Score('10','反击临界','Counterfire Threshold','protocol','逆火 · 首领',100,4,47,HARM,(8,8,8),
  ((0,m9),(8,M9),(1,dim),(7,D7)),((5,m9),(3,M9),(8,A6),(7,D7)),
  (((0,7,.77),(1.5,6,.56),(2.75,9,.81)),((0,10,.89),(1.75,8,.73),(3.5,7,.4)),
   ((0,4,.6),(1,5,.47),(1.75,6,.65),(3,10,.77)),((.25,11,.95),(2,9,.81),(3.25,6,.65))),
  (((0,12,1.05),(1.75,14,.63),(3,16,.7)),((.25,15,.72),(1.5,13,.55),(2.75,12,.93)),
   ((0,10,.63),(1.25,9,.66),(2.25,11,.55),(3.25,8,.6)),((0,7,1.2),(2.25,6,1.34))),
  'horizon','razor','strings','magnet','boss','#ffbf65','B 和声小调；低弦、远处的信号与三连脉冲，把空间留给首领提示音。'),
 # These three forms each last an integral number of 1024-sample AAC frames
 # at 32 kHz. A quarter note spans 16,000, 15,360 and 21,333 1/3 frames.
 Score('11','天际弹道','Skyline Slingshot','lobby','大厅 · 启程',120,4,51,LYD,(4,8,4),
  ((0,A6),(2,A6),(7,M9),(9,m9)),((4,m7),(9,m9),(2,D7),(7,M9),(11,m7),(4,m9),(2,SUS),(7,A6)),
  (((.25,4,.38),(.75,8,.58),(1.5,9,.54),(2.5,11,.83),(3.62,8,.25)),
   ((0,10,.76),(1.25,8,.42),(2.25,6,.46),(3,5,.66)),
   ((.5,4,.3),(.88,6,.26),(1.25,8,.82),(2.75,11,.37),(3.25,13,.5)),
   ((0,12,.9),(1.5,9,.32),(2,8,.48),(2.75,7,.97))),
  (((0,9,1.04),(1.5,11,.45),(2.25,13,.85),(3.25,11,.43)),
   ((.25,12,.42),(.75,9,.45),(1.75,7,.86),(3,5,.68)),
   ((0,3,.55),(.75,5,.45),(1.75,8,.51),(2.5,10,1.14)),
   ((0,11,.38),(.75,8,.42),(1.5,6,.83),(3.25,4,.45))),
  'comet','electric','air','rubber','lift','#69f6ef','E♭ 利底亚。短促的玻璃拨弦沿升四级滑进副歌，电钢与低音以反拍接力。'),
 Score('12','裂隙鼓阵','Faultline Parade','siege','破阵进阶 · 链锁与首领',125,4,49,MIN,(4,4,4),
  ((0,m7),(8,M9),(5,m9),(7,SUS)),((3,M9),(10,A6),(8,M9),(7,D7)),
  (((0,7,.43),(.75,4,.31),(1.5,7,.52),(2.25,9,.42),(3.5,8,.34)),
   ((0,5,.52),(.75,7,.37),(1.75,9,.38),(2.5,12,.93)),
   ((.25,10,.54),(1,9,.35),(1.5,7,.37),(2.25,5,.46),(3,3,.69)),
   ((0,4,.59),(.75,6,.41),(1.5,8,1.11),(3.25,6,.48))),
  (((.5,11,.52),(1.25,9,.46),(2,13,.8),(3,11,.63)),
   ((0,13,.61),(.75,11,.4),(1.75,8,1.11),(3.25,6,.51)),
   ((.25,5,.37),(1,9,.4),(1.75,12,.4),(2.5,14,.74),(3.5,12,.35)),
   ((0,11,1.1),(1.5,8,.36),(2.25,6,.71),(3.25,4,.6))),
  'alloy','quartz','dark','magnet','fault','#ff9665','C♯ 小调。脉冲铜管与低音按 3+3+2 分组，留出金属敲击的回答和短暂空拍。'),
 Score('13','星屑回信','Postcard in Starlight','results','战报 · 收束',90,3,56,MAJ,(4,4,4),
  ((0,M9),(9,m9),(5,A6),(7,SUS)),((4,m7),(9,m7),(2,m9),(7,D7)),
  (((0,9,.88),(1.33,11,.41),(2,12,.68)),
   ((.33,11,.69),(1.33,9,.35),(2,7,.92)),
   ((0,5,.47),(.66,7,.29),(1,10,1.31)),
   ((.33,8,.95),(1.66,6,.45),(2.33,4,.47))),
  (((0,11,.44),(.67,9,.36),(1.33,6,.46),(2,4,.8)),
   ((.33,5,.61),(1.33,7,1.35)),
   ((0,8,.97),(1.33,10,.53),(2,12,.77)),
   ((.33,11,.85),(1.66,8,.4),(2.33,6,.54))),
  'velvet','glass','felt','soft','postcard','#ffdc81','A♭ 大调三拍子。柔软簧片与远处的玻璃钟交替，最后的长音回落至主和弦。'),
)

TAU=2*np.pi
def soft_env(t,d,a,r):
    return np.clip(t/a,0,1)**.7*np.clip((d-t)/r,0,1)**1.1
def noise_filtered(n,rng,freq,kind='lowpass'):
    return sosfilt(butter(2,freq,fs=SR,btype=kind,output='sos'), rng.standard_normal(n))
def oscillator(t,hz,wave_name,limit=12):
    phase=TAU*hz*t
    if wave_name=='tri':
        return sum(((-1)**j)/(2*j+1)**2*np.sin((2*j+1)*phase) for j in range(limit//2))
    if wave_name=='square':
        return sum(np.sin(j*phase)/(j**1.26) for j in range(1,limit+1,2))
    return sum((-1)**(i+1)/i**1.55*np.sin(i*phase) for i in range(1,limit+1))

def tone(patch,t,hz,d,rng):
    p=TAU*hz*t; n=len(t)
    e=lambda a,r:soft_env(t,d,a,r)
    harm=lambda k: np.sin(k*p)
    if patch=='comet':
        # Quick pick, a falling FM index, and a slow stereo-friendly unison.
        sig=.64*np.sin(p+.82*np.exp(-13*t)*harm(3.002))+.26*harm(.998)
        sig+=.21*harm(2.001)*np.exp(-6*t)+.10*harm(5.004)*np.exp(-19*t)
        return sig*e(.006,min(.18,d*.34))*np.exp(-1.68*t)
    if patch=='alloy':
        sweep=.91*np.exp(-16*t)+.22
        sig=.75*np.sin(p+sweep*harm(1.997))+.23*oscillator(t,hz*1.003,'square',8)
        sig+=.14*harm(.5)*np.exp(-2*t)
        return np.tanh(sig*1.16)*e(.013,min(.13,d*.35))*np.exp(-.97*t)
    if patch=='velvet':
        vibrato=.13*np.sin(TAU*5.3*t)*np.minimum(t*2.3,1)
        sig=.84*np.sin(p+vibrato)+.13*harm(3.001)+.11*harm(1.998)*np.exp(-3*t)
        return sig*e(.046,min(.23,d*.4))*np.exp(-.69*t)
    if patch in ('electric','electrichigh','felt'):
        if patch=='felt':
            sig=.81*harm(1)+.16*harm(2.001)*np.exp(-3*t)+.09*harm(3.005)*np.exp(-9*t)
            sig+=.08*noise_filtered(n,rng,1150)*np.exp(-100*t)
            return sig*e(.009,min(.16,d*.3))*np.exp(-1.75*t)
        index=(1.65 if patch=='electrichigh' else .95)*np.exp(-8.1*t)+.10
        return (.87*np.sin(p+index*np.sin(1.999*p))+.13*harm(1.0015)+.042*harm(4)*np.exp(-16*t))*e(.008,min(.12,d*.28))*np.exp(-1.09*t)
    if patch in ('glass','quartz','mallet'):
        ratios={'glass':(1,2.015,3.974,6.13),'quartz':(1,2.71,4.31,6.81),'mallet':(1,3.997,9.57,12.01)}[patch]
        vals=(.89,.32,.17,.085) if patch!='mallet' else (.94,.24,.08,.032)
        sig=sum(v*harm(k)*np.exp(-(1.6+j*4.3)*t) for j,(k,v) in enumerate(zip(ratios,vals)))
        if patch=='quartz':sig*=.88+.12*np.sin(TAU*4.2*t)
        return sig*e(.005,min(.14,d*.33))
    if patch in ('air','strings','dark','organ'):
        mults={'air':(.995,1.003),'strings':(.996,1.004),'dark':(.999,1.003),'organ':(.999,1.001)}[patch]
        slow=.87+.13*np.sin(TAU*(.39 if patch=='air' else .58)*t)
        p1=oscillator(t,hz*mults[0],'saw' if patch in ('strings','dark') else 'tri',8)
        p2=oscillator(t,hz*mults[1],'tri',8)
        sig=(.53*p1+.43*p2+.13*harm(2.002)*slow)
        if patch=='air':sig=.73*p2+.08*noise_filtered(n,rng,5400)*np.sin(.66*t)
        if patch=='organ':sig=.7*harm(1)+.21*harm(2)+.12*harm(3)
        return sig*slow*e(min(.24,d*.3),min(.32,d*.38))
    if patch=='stringpluck':
        sig=.6*oscillator(t,hz,'saw',12)*np.exp(-2.3*t)+.36*harm(1.002)+.10*harm(3.004)*np.exp(-8*t)
        return sig*e(.006,min(.17,d*.35))*np.exp(-1.1*t)
    if patch=='flute':
        return (.9*np.sin(p+.13*np.sin(TAU*4.7*t)*np.clip(t/.4,0,1))+.11*harm(2)+.08*noise_filtered(n,rng,3600))*e(.060,min(.21,d*.3))
    if patch in ('squarepop','plasma','signal','razor','horizon','stab'):
        kind={'squarepop':'square','plasma':'tri','signal':'tri','razor':'saw','horizon':'saw','stab':'saw'}[patch]
        det={'squarepop':.002,'plasma':.001,'signal':.003,'razor':.004,'horizon':.002,'stab':.003}[patch]
        bright={'squarepop':.29,'plasma':.45,'signal':.25,'razor':.36,'horizon':.27,'stab':.28}[patch]
        sig=.62*oscillator(t,hz,kind,8)+.34*oscillator(t,hz*(1+det),kind,7)
        sig+=bright*np.sin(p+(.15+.95*np.exp(-7*t))*np.sin(2*p))
        if patch=='signal':sig += .13*harm(2.99)*np.exp(-8*t)
        if patch=='horizon':sig*=.88+.12*np.sin(TAU*4.8*t)
        return sig*e(.029 if patch=='horizon' else .009,min(.19,d*.4))*np.exp(-(.5 if patch=='horizon' else 1.34)*t)
    if patch in ('soft','round','rubber','pulse','magnet'):
        upper={'soft':.06,'round':.15,'rubber':.31,'pulse':.24,'magnet':.21}[patch]
        sig=.81*harm(1)+upper*harm(2)+upper*.42*harm(3)*np.exp(-4*t)
        if patch=='rubber':sig += .17*np.sin(p+1.4*np.exp(-13*t)*np.sin(2*p))
        if patch=='pulse':sig *= .89+.11*np.sin(TAU*20*t)
        if patch=='magnet':sig += .14*np.sin(p+.89*np.exp(-4*t)*np.sin(3.03*p))
        return sig*e(.013,min(.12,d*.35))*np.exp(-1.1*t)
    raise ValueError(patch)

class Engine:
    def __init__(self,s,seed):
        self.s=s;self.beat=60/s.bpm;self.N=round(sum(s.form)*s.meter*self.beat*SR)
        self.mix=np.zeros((self.N,2),np.float32); self.drums=np.zeros_like(self.mix)
        self.rng=np.random.default_rng(seed); self.events=[]
    def add(self,at,signal,amp,pan,drum=False):
        target=self.drums if drum else self.mix
        i=int(round(at*self.beat*SR))%self.N
        p=(pan+1)*np.pi/4
        a=(np.array([np.cos(p),np.sin(p)],np.float32)*amp)
        data=signal.astype(np.float32)[:,None]*a
        first=min(len(data),self.N-i)
        target[i:i+first]+=data[:first]
        if first<len(data):target[:len(data)-first]+=data[first:]
    def note(self,at,n,d,patch,amp,pan=0,jitter=True):
        if jitter:
            at+=float(self.rng.uniform(-.012,.012))
            amp*=float(self.rng.uniform(.887,1.104))
        dur=max(.028,d*self.beat)
        t=np.arange(round(SR*dur),dtype=np.float64)/SR
        hz=440*2**((n-69)/12)
        self.add(at,tone(patch,t,hz,dur,self.rng),amp,pan)
        self.events.append((round(at,5),n,round(d,4),patch))
    def drum(self,at,patch,amp,pan=0):
        d={'kick':.24,'clap':.19,'rim':.105,'hat':.088,'open':.24,'swell':.38,'tom':.27,'shaker':.12}[patch]
        t=np.arange(round(SR*d))/SR;n=len(t)
        if patch=='kick':
            y=np.sin(TAU*(48*t+65*(1-np.exp(-53*t))/53))*np.exp(-16*t)
            y+=.16*np.exp(-90*t)*noise_filtered(n,self.rng,1800)
        elif patch=='tom':
            y=(.8*np.sin(TAU*(74*t+27*(1-np.exp(-33*t))/33))+.09*np.sin(TAU*148*t))*np.exp(-9.4*t)
        elif patch=='clap':
            y=.7*noise_filtered(n,self.rng,(780,6300),'bandpass')*(np.exp(-26*t)+.55*np.exp(-100*abs(t-.018))+.49*np.exp(-110*abs(t-.038)))
            y+=.3*np.sin(TAU*184*t)*np.exp(-45*t)
        elif patch=='rim':
            y=(.75*np.sin(TAU*537*t)*np.exp(-38*t)+.14*np.sin(TAU*881*t)*np.exp(-48*t)+.22*noise_filtered(n,self.rng,5350))*np.exp(-19*t)
        elif patch=='swell':
            y=noise_filtered(n,self.rng,(670,4800),'bandpass')*(t/d)**2
        else:
            y=noise_filtered(n,self.rng,(3700,11200),'bandpass')*np.exp(-t*({'hat':57,'open':23,'shaker':36}[patch]))
        y *= np.clip(t/.004,0,1)*np.clip((d-t)/.022,0,1)
        self.add(at,y,amp*float(self.rng.uniform(.86,1.10)),pan,True)
    def finish(self):
        # Dry center remains intelligible on one speaker. Circular short delays
        # put only music tails across the loop; their time domain is truly cyclic.
        b=self.mix
        for ms,g,swap in [(37,.10,True),(73,.10,False),(117,.079,True),(179,.036,False),(281,.032,True)]:
            b=b+np.roll(self.mix[:,::-1] if swap else self.mix,int(ms*.001*SR),axis=0)*g
        # Sub and kick are gently ducked, not clamped by aggressive compression.
        b=b+self.drums
        return np.tanh(b*1.03).astype(np.float32)

def degree(key,scale,d):return key+scale[d%7]+12*(d//7)
def voice(root,pts,prev=None):
    notes=[]
    for step in pts[1:]:
        n=root+step
        while n<53:n+=12
        while n>68:n-=12
        notes.append(n)
    notes=sorted(set(notes))
    if prev is None:return notes
    # Closest available inversion keeps inner lines coherent across the form.
    possibles=[notes]
    for i in range(1,len(notes)):
        a=notes[i:]+[x+12 for x in notes[:i]]
        while sum(a)/len(a)>66:a=[x-12 for x in a]
        if min(a)>48 and max(a)<76:possibles.append(a)
    return min(possibles,key=lambda a:sum(abs(x-y) for x,y in zip(a,prev))+.5*abs(sum(a)/len(a)-61))

def safe_tone(n,root,intervals,downbeat):
    if not downbeat:return n
    cs={(root+p)%12 for p in intervals}
    if n%12 in cs:return n
    near=[x for x in range(n-2,n+3) if x%12 in cs]
    return min(near,key=lambda x:(abs(n-x),x!=n,x)) if near else n

PATTERNS={
 'lift':([0,1.25,2.5],[1,3],[.5,1.75,2,2.75,3.5]),
 'fault':([0,.75,1.5,2.5,3],[1.5,3.5],[.25,1,1.75,2.25,2.75,3.75]),
 'postcard':([0],[2],[.66,1.66,2.66]),
 'arcade':([0,1.5,2,3.5],[1,3],[.5,1.5,2.5,3.5]),
 'drive':([0,1.5,2,2.75,3.5],[1,3],[.5,1.5,2.5,3.5]),
 'break':([0,1.75,2.5,3.25],[1,3],[.5,1.25,1.75,2.5,3.5,3.75]),
 'half':([0,1.5,3.25],[2],[.5,1.5,2.5,3.5]),
 'odd':([0,1.5,2.25,3.0],[1,2.5],[.5,1.5,2.5,3.0]),
 'tech':([0,1,2,2.75,3.25],[1,3],[.5,1.5,2.5,3.5]),
 'boss':([0,1.66,2.5,3.33],[2],[.666,1.333,2.666,3.666]),
 'breath':([0],[],[2.5]),
 'rain':([0,2.75],[2],[.5,1.5,2.5,3.5]),
 'waltz':([0],[1.75],[.5,1,2,2.5]),
}
PROGRESS={
 'lift':[(0,0,.47),(.75,1,.32),(1.25,0,.36),(2,2,.35),(2.5,0,.67),(3.5,1,.36)],
 'fault':[(0,0,.57),(.75,2,.33),(1.5,0,.52),(2.25,1,.39),(3,0,.40),(3.5,2,.26)],
 'postcard':[(0,0,1.23),(1.67,1,.58),(2.5,2,.33)],
 'arcade':[(0,0,.61),(.75,0,.34),(1.5,1,.46),(2.25,0,.42),(3.0,2,.48),(3.75,0,.21)],
 'drive':[(0,0,.42),(.75,0,.39),(1.5,1,.46),(2,0,.39),(2.75,0,.34),(3.25,2,.42)],
 'break':[(0,0,.49),(.75,1,.43),(1.5,0,.42),(2.25,2,.38),(3,0,.56)],
 'half':[(0,0,1.16),(1.5,2,.65),(2.5,0,.51),(3.25,1,.53)],
 'odd':[(0,0,.44),(.75,0,.29),(1.5,1,.4),(2.0,2,.39),(2.75,0,.47)],
 'tech':[(0,0,.82),(1,0,.67),(2,1,.44),(2.75,2,.38),(3.25,0,.55)],
 'boss':[(0,0,.81),(1.333,1,.64),(2,0,.47),(2.667,2,.41),(3.333,0,.43)],
 'breath':[(0,0,2.12),(2.75,1,.82)],'rain':[(0,0,1.4),(1.75,2,.5),(2.5,1,1.21)],
 'waltz':[(0,0,1.43),(1.75,1,.81)]
}
def score(s):
    e=Engine(s,20261217+int(s.id)*371)
    calm=s.mode in ('zen','results')
    total=sum(s.form)
    prev=None
    for b in range(total):
        at=b*s.meter
        sec=0 if b<s.form[0] else 1 if b<s.form[0]+s.form[1] else 2
        local=b if not sec else b-s.form[0] if sec==1 else b-s.form[0]-s.form[1]
        mx=s.chord_b if sec==1 else s.chord_a
        root_step,hh=mx[(local//2)%4] if s.rhythm in ('breath','boss') and len(mx)==4 else mx[local%len(mx)]
        root=s.key+root_step
        while root>53:root-=12
        # Home harmony at the return seam. The preceding bars cadence naturally.
        if b==total-1 and not calm:root=s.key-12 if s.key>53 else s.key;hh=s.chord_a[0][1]
        vo=voice(root,hh,prev);prev=vo
        if s.harmony in ('strings','air','dark','organ'):
            for j,k in enumerate(vo):
                e.note(at+.015*j,k,s.meter+.16,s.harmony,(.054 if calm else .047)*(1+.19*sec),
                       (-.57,-.17,.39,.62)[j%4])
        else:
            hits=(.05,1.25,2.5) if calm else (.5,1.5,2.25,3.5) if s.rhythm!='break' else (.25,1.75,2.75)
            for j,h in enumerate(hits):
                if h>=s.meter-.05:continue
                for k,n in enumerate(vo):
                    if calm and (j+k+b)%3==2:continue
                    e.note(at+h+.016*k,n,.64 if calm else .31,s.harmony,
                           (.053 if calm else .038)*([1,.75,.90,.64][j]),(-.58,-.20,.33,.58)[k%4])
        # Bass rhythm changes at each phrase's last bar; the octave spike is a setup, not a loop click.
        for i,(h,choice,d) in enumerate(PROGRESS[s.rhythm]):
            if calm and i and b%2==1:continue
            if sec==1 and local<2 and not calm and i%2:continue
            dest=root+[0,7,12][choice]
            while dest>53:dest-=12
            while dest<36:dest+=12
            if not calm and b%4==3 and i==len(PROGRESS[s.rhythm])-1:
                dest=min(57,dest+2)
            e.note(at+h,dest,d,s.bass,(.17 if calm else .255)*(1 if i==0 else .76),0)
        # Original motifs are retained in A, recomposed in B, then return with
        # answer, soft anticipation and selected register swaps in the coda.
        motif=s.motif_b if sec==1 else s.motif_a
        row=motif[local%4]
        if s.id=='11' and sec==1 and local>=4:
            # The last half of the bridge opens out into sustained answers.
            row=(((0,13,.83),(1.5,15,.75),(2.75,11,1.02)),
                 ((.25,9,.49),(1,11,.35),(1.75,13,1.28)),
                 ((0,12,1.1),(1.75,8,.45),(2.5,6,1.21)),
                 ((.5,4,.78),(1.75,6,.59),(2.75,8,.69),(3.5,6,.25)))[local-4]
        if sec==2 and local==3 and s.id in ('11','12','13'):
            row={'11':((0,11,.75),(1.25,8,.59),(2,7,1.35)),
                 '12':((0,7,.45),(.75,4,.55),(1.5,2,.40),(2.25,0,1.14)),
                 '13':((0,8,.59),(.67,7,1.86))}[s.id]
        for i,(h,delta,d) in enumerate(row):
            if (calm and b%8==7 and i==len(row)-1 and s.id not in ('04','13')) or (sec==1 and local==0 and i==0 and s.id in ('05','06','09')):continue
            n=degree(s.key,s.scale,delta)
            if n>91:n-=12
            if sec==2 and local in (3,6) and i==0:n-=12
            n=safe_tone(n,root,hh,i==0 and h<.15)
            lag=.035 if (s.rhythm in ('arcade','break','rain') and round(h*2)%2 and h%1>.2) else 0
            e.note(at+h+lag,n,d,s.lead,(.156 if calm else .138)*(1.08 if sec==1 else 1),-.13 if local%2 else .11)
            if sec==1 and not calm and i==1 and local%3==1:
                e.note(at+h+.023,n+12,min(.32,d),s.counter,.035,.59)
        if sec==1 or local%2:
            # The answer borrows guide tones from the current harmony, not the lead melody;
            # placement and register are scored differently for each rhythm.
            counter_steps={
             'lift':(.06,2.12),'fault':(.48,2.96),'postcard':(.91,2.58),
             'arcade':(.25,2.8),'breath':(1.43,3.12),'waltz':(.46,2.23),'rain':(.12,2.17),
             'drive':(.25,2.22),'break':(.19,2.76),'half':(.75,3.12),'odd':(.31,2.94),
             'tech':(.34,2.87),'boss':(.56,3.44),
            }[s.rhythm]
            for j,pos in enumerate(counter_steps):
                n=vo[(local+j+int(s.id))%len(vo)] + (12 if (local+j)%3 else 0)
                amp=.053 if calm else .055
                e.note(at+pos,n,.76 if (calm or s.rhythm in ('half','boss')) else .46,s.counter,amp,.45 if j else -.44)
        kicks,claps,hats=PATTERNS[s.rhythm]
        for j,k in enumerate(kicks):
            if calm and b%2==1 and (s.rhythm=='breath' or j==0):continue
            if sec==1 and local<2 and j>0 and s.rhythm in ('drive','break','tech'):continue
            e.drum(at+k,'kick',(.065 if calm else .22)*(1 if j==0 else .87))
        for k in claps:
            e.drum(at+k,'rim' if calm or s.rhythm=='odd' else 'clap',.056 if calm else .116, -.09)
        for j,k in enumerate(hats):
            if k<s.meter-.05:
                e.drum(at+k+(.035 if s.rhythm in ('arcade','break','rain') and j%2==0 else 0),
                       'shaker' if calm else 'open' if j==len(hats)-1 and b%2 else 'hat',
                       (.035 if calm else .080)*(.7 if j%2 else 1),.32 if j%2 else -.34)
        if not calm and (local+1)%4==0:
            for h in (s.meter-.72,s.meter-.35):e.drum(at+h,'tom',.095,.22 if h>s.meter-.50 else -.29)
            if sec==1 and (local+1)%8==0:e.drum(at+s.meter-.69,'swell',.12,.15)
    return e.finish(),e

def run(args,inp=None):return subprocess.run(args,input=inp,check=True,stdout=subprocess.PIPE,stderr=subprocess.PIPE)
def stats(path):
    p=run(['ffmpeg','-hide_banner','-nostats','-i',str(path),'-af','loudnorm=I=-17.5:LRA=9:TP=-1.5:print_format=json','-f','null','-'])
    tail=p.stderr.decode(errors='replace');return json.loads(tail[tail.rfind('{'):tail.rfind('}')+1])
def write_pcm(path,x):
    with wave.open(str(path),'wb') as f:
        f.setnchannels(2);f.setsampwidth(2);f.setframerate(SR);f.writeframes(np.asarray(np.clip(x,-1,.99997)*32768,dtype='<i2').tobytes())
def ff(dst,src,args):
    return run(['ffmpeg','-y','-v','error','-i',str(src),*args,str(dst)])
def render_one(s,dest):
    x,e=score(s)
    raw=dest/(''+s.id+'.wav')
    write_pcm(raw,x)
    original=stats(raw)
    gain=10**((-17.1-float(original['input_i']))/20)
    # Constant gain across the loop. Limiter does not learn an intro and pump at
    # the wrap. Soft-varying compression is confined to peaks above -3 dBFS.
    signal=x*gain
    cap=.70
    signal=np.where(abs(signal)>cap,np.sign(signal)*(cap+.13*np.tanh((abs(signal)-cap)/.13)),signal)
    start=signal[0].copy();end=signal[-1].copy()
    write_pcm(raw,signal)
    mix=stats(raw)
    album=dest/(s.id+'-'+s.en.lower().replace(' ','-')+'.mp3')
    game=dest/('nb-'+s.id+'.m4a')
    extra=int(s.id)>10
    ff(album,raw,['-c:a','libmp3lame','-q:a','2','-metadata','title='+s.title+' / '+s.en,'-metadata','album=Neon Burst / 霓虹爆裂·'+('天际线' if extra else '十景'),'-metadata','track='+s.id+('/13' if extra else '/10')])
    ff(game,raw,['-af','lowpass=f=13300','-ar','32000','-c:a','aac','-aac_coder','twoloop','-b:a','35k' if s.id in ('05','06','09') else '31k','-movflags','+faststart','-map_metadata','-1'])
    data=run(['ffmpeg','-v','error','-i',str(game),'-f','f32le','-ac','2','-']).stdout
    decode=np.frombuffer(data,dtype='<f4').reshape(-1,2)
    # Inspect the actual encoder result, not just source notes. Browser trim can
    # round the loop length by one AAC packet; source exact samples are in the manifest.
    m=stats(game)
    sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest()
    return {'id':s.id,'title':s.title,'english':s.en,'mode':s.mode,'purpose':s.purpose,'bpm':s.bpm,'barBeats':s.meter,'bars':sum(s.form),
            'seconds':round(e.N/SR,5),'album':album.name,'game':game.name,'album_bytes':album.stat().st_size,'game_bytes':game.stat().st_size,
            'wav_sha256':sha(raw),'game_sha256':sha(game),'mix_lufs':float(mix['input_i']),'game_lufs':float(m['input_i']),
            'game_true_peak_dbfs':float(m['input_tp']),'source_seam_peak':float(np.max(np.abs(end-start))),
            'decoded_samples':len(decode),'rendered_samples':e.N,'event_count':len(e.events),
            'event_hash':hashlib.sha256(repr(e.events).encode()).hexdigest(),
            'color':s.color,'notes':s.note}

def main():
    p=argparse.ArgumentParser();p.add_argument('--out',type=Path,default=Path('render'));p.add_argument('--id');a=p.parse_args()
    a.out.mkdir(parents=True,exist_ok=True)
    scores=[s for s in SCORES if a.id in (None,s.id)]
    works=[]
    for s in scores:
        r=render_one(s,a.out);works.append(r);print(f"{s.id} {s.title} | {r['seconds']:.1f}s | {r['game_lufs']:.1f} LUFS | {r['game_bytes']} B",flush=True)
    (a.out/('tracks-'+a.id+'.json' if a.id else 'tracks.json')).write_text(json.dumps(works,ensure_ascii=False,indent=2)+'\n')
if __name__=='__main__':main()
