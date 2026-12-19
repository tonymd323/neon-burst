import { BOARD_WIDTH, LAUNCH_Y, type Ball, type GameSnapshot, type StarterCoreId } from '../game/types';

type Ctx = CanvasRenderingContext2D;
type Core = StarterCoreId | null;
const palettes = {
  thunder_core: { hue: 192, edge: '#00cfff', light: '#9cffff', dark: '#083354' },
  phantom_core: { hue: 285, edge: '#c65aff', light: '#ffd0ff', dark: '#42116e' },
  fusion_core: { hue: 22, edge: '#ff602d', light: '#ffdf60', dark: '#711d14' },
};
export function coreLight(core: Core) { return palettes[core ?? 'thunder_core']; }

// All animation clocks are visual only. Keep the bright center the physical ball radius.
export function drawChargedBall(c: Ctx, b: Ball, core: Core, simple: boolean) {
  const p = coreLight(core);
  c.save();
  c.translate(b.x,b.y);
  c.rotate(Math.atan2(b.vy,b.vx));
  c.scale(b.radius/5.5,b.radius/5.5);
  c.lineJoin='round';
  c.fillStyle=p.dark;
  c.strokeStyle=p.light;
  c.lineWidth=1.6;
  c.beginPath();
  c.moveTo(10,0); c.lineTo(3,-8); c.lineTo(-6,-7);
  c.lineTo(simple?-11:-19,0); c.lineTo(-6,7); c.lineTo(3,8); c.closePath();
  c.fill();c.stroke();
  c.fillStyle=p.edge;
  c.beginPath();c.arc(0,0,6.6,0,Math.PI*2);c.fill();
  c.fillStyle='#fffef0';
  c.beginPath();c.arc(0,0,4.6,0,Math.PI*2);c.fill();
  if (!simple) {
    c.strokeStyle=p.light;c.lineWidth=2;
    c.beginPath();
    for(const sign of [-1,1]) {
      c.moveTo(1,10*sign);c.lineTo(-9,9*sign);c.lineTo(-16,5*sign);
    }
    c.stroke();
  }
  c.restore();
}

export class OverdriveArt {
  private burst: {x:number;y:number;core:Core;start:number}|null=null;
  private cast = -10;
  reset() { this.burst=null; this.cast=-10; }
  prime(now:number) { this.cast=now; }
  impact(x:number,y:number,core:Core,now:number) { this.burst={x,y,core,start:now}; }

  draw(c:Ctx, s:GameSnapshot, now:number, simple:boolean) {
    if (!s.protocol || (s.phase!=='AIMING' && s.phase!=='FIRING')) {
      this.reset(); return;
    }
    if (s.overdriveBoost) {
      const p=coreLight(s.starterCore);
      const age=now-this.cast;
      c.save();
      // Paired chevrons stay on the rails, away from wall warnings and target numbers.
      for (const side of [0,1]) {
        c.save();
        if (side) { c.translate(BOARD_WIDTH,0); c.scale(-1,1); }
        const glow=c.createLinearGradient(0,0,26,0);
        glow.addColorStop(0,p.edge+'a8'); glow.addColorStop(1,p.edge+'00');
        c.fillStyle=glow;c.fillRect(0,36,26,LAUNCH_Y-36);
        c.strokeStyle=p.light;c.lineWidth=2.5;
        c.beginPath();
        for(let k=0;k<12;k++) {
          const y=LAUNCH_Y-((k*48+(simple?0:now*88))%576);
          if(y<55)continue;
          c.moveTo(3,y);c.lineTo(8,y-6);c.lineTo(13,y);
        }
        c.stroke(); c.restore();
      }
      c.translate(s.launchX,LAUNCH_Y);
      c.strokeStyle=p.light;c.lineWidth=3;
      c.rotate(simple?0:now*2.3);
      for(let i=0;i<3;i++) {
        c.beginPath();c.arc(0,0,27,i*2.094,i*2.094+1.28);c.stroke();
      }
      c.restore();
      if(!simple && age>=0 && age<.48) {
        const y=LAUNCH_Y*(1-age/.48);
        c.save();c.globalAlpha=1-age/.48;c.fillStyle=p.light;
        for(const x of [2,BOARD_WIDTH-8]) c.fillRect(x,y,6,54);
        c.restore();
      }
    }
    const hit=this.burst;
    if (!hit) return;
    const t=(now-hit.start)/.54;
    if(t>=1) { this.burst=null; return; }
    const p=coreLight(hit.core);
    const k=1-(1-t)**3;
    c.save();c.translate(hit.x,hit.y);
    c.globalAlpha=1-t*t;c.lineCap='round';c.lineJoin='round';
    c.strokeStyle=p.light;c.lineWidth=3;
    if(simple) {
      c.beginPath();c.arc(0,0,23+8*k,0,Math.PI*2);c.stroke();
    } else if(hit.core==='fusion_core') {
      // The shock front spans the detonated neighborhood.
      for(let j=0;j<2;j++) {
        const r=14+k*(j?45:58);
        c.strokeStyle=j?p.light:p.edge;c.lineWidth=(j?4:9)*(1-t)+1;
        c.beginPath();c.arc(0,0,r,0,Math.PI*2);c.stroke();
      }
      for(let i=0;i<12;i++) {
        c.rotate(Math.PI/6);c.fillStyle=i%2?p.edge:p.light;
        c.beginPath();c.moveTo(31*k,-3);c.lineTo(80*k,0);c.lineTo(31*k,3);c.fill();
      }
    } else if(hit.core==='phantom_core') {
      for(const sign of [-1,1]) {
        c.save();c.rotate(sign*.78);
        c.scale(.45+.65*k,1-t*.8);
        c.beginPath();c.moveTo(-77,0);c.quadraticCurveTo(12,-19,77,0);
        c.quadraticCurveTo(0,-3,-77,0);c.fillStyle=p.edge;c.fill();
        c.strokeStyle=p.light;c.lineWidth=2;c.stroke();c.restore();
      }
    } else {
      for(let i=0;i<5;i++) {
        c.rotate(Math.PI*2/5);c.beginPath();c.moveTo(11,0);
        c.lineTo(28*k+8,-9);c.lineTo(23*k+6,3);c.lineTo(58*k+5,-4);
        c.lineWidth=6;c.strokeStyle=p.edge;c.stroke();
        c.lineWidth=2;c.strokeStyle='#efffff';c.stroke();
      }
    }
    c.restore();
  }
}
