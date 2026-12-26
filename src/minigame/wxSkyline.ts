import { getArtImage } from '../render/artAssets';
import type { CourtLook } from '../render/cohesionArt';
import { traceRoundedRect } from '../render/tileArt';
import { palette } from './wxChrome';

type Ctx = CanvasRenderingContext2D;
export interface MotionFrame {
  time: number;
  lean: number;
  enter: number;
  quiet: boolean;
}

/** All presentation clocks are local to the HUD. The user can disable motion
 * immediately. No accelerometer permission, engine clock or random stream. */
export class MenuMotion {
  private page = '';
  private since = 0;
  private last = 0;
  private lean = 0;
  private age = 0;

  sample(now: number, page: string, quiet: boolean, touchX: number | undefined, width: number): MotionFrame {
    if (page !== this.page) { this.page = page; this.since = now; }
    const dt = Math.min(.08, Math.max(0,(now-this.last)/1000));
    this.last = now;
    const target = touchX === undefined ? 0 : Math.max(-1,Math.min(1,2*touchX/width-1));
    this.lean = quiet ? 0 : this.lean + (target-this.lean)*(1-Math.exp(-dt*9));
    if (!quiet) this.age += dt;
    const p = Math.min(1,Math.max(0,(now-this.since)/225));
    return { time:quiet?0:this.age, lean:this.lean, enter:quiet?1:1-(1-p)**3, quiet };
  }
}

// Indices correspond to the three contiguous panels in the packaged atlas.
const band = {crisis:0, zen:1, protocol:2};
export function district(c:Ctx, look:CourtLook, x:number, y:number, w:number, h:number, radius:number, drift=0) {
  const art=getArtImage('districts');
  if (!art || art.height<6) return false;
  const row=art.height/3;
  // Clip 1.5 source pixels of bleed on either side of each seam.
  const iw = Math.max(w+10,h*4.42), anchor = look==='zen' ? .71 : .675;
  const left = Math.min(x-4,Math.max(x+w-iw+4,x+w*.65-iw*anchor));
  c.save();traceRoundedRect(c,x,y,w,h,radius);c.clip();
  c.drawImage(art,0,row*band[look]+1.5,art.width,row-3,left+drift,y,iw,h);
  const shade=c.createLinearGradient(x,y,x+w,y);
  shade.addColorStop(0,'#080d24b8');shade.addColorStop(.4,'#0a0d24be');
  shade.addColorStop(.58,'#0b0e2700');shade.addColorStop(.76,'#0a0e2400');shade.addColorStop(1,'#06112788');
  c.fillStyle=shade;c.fillRect(x,y,w,h);
  c.restore();
  return true;
}

function star(c:Ctx,x:number,y:number,r:number) {
  c.moveTo(x,y-r);c.lineTo(x+r*.2,y-r*.2);c.lineTo(x+r,y);
  c.lineTo(x+r*.2,y+r*.2);c.lineTo(x,y+r);c.lineTo(x-r*.2,y+r*.2);
  c.lineTo(x-r,y);c.lineTo(x-r*.2,y-r*.2);c.closePath();
}

export function skyline(c:Ctx,w:number,h:number,first:number,m:MotionFrame,modal:boolean) {
  const {time:t,lean,quiet}=m, photo=getArtImage('skyline');
  const skyH=Math.min(h,Math.max(first+26,Math.min(w*.63,h*.53)));
  const base=c.createLinearGradient(0,0,0,h);
  base.addColorStop(0,'#080e2b');base.addColorStop(.33,'#1e2470');
  base.addColorStop(.6,'#0c1132');base.addColorStop(1,'#060b1d');
  c.fillStyle=base;c.fillRect(0,0,w,h);
  const dx=Math.sin(t*.39)*3+lean*4;
  if(photo) {
    const sh=Math.min(photo.height,photo.width*skyH/(w+16));
    c.drawImage(photo,0,photo.height-sh,photo.width,sh,-8+dx,0,w+16,skyH);
  }
  const shade=c.createLinearGradient(0,0,0,skyH);
  shade.addColorStop(0,'#040824de');shade.addColorStop(.32,'#060b2d57');
  shade.addColorStop(.72,'#0b144200');shade.addColorStop(.91,'#09112b33');
  shade.addColorStop(1,'#0e1235');
  c.fillStyle=shade;c.fillRect(0,0,w,skyH);
  const floor=c.createLinearGradient(0,skyH,0,h);
  floor.addColorStop(0,'#0e1235');floor.addColorStop(.64,'#0a102b');floor.addColorStop(1,'#050a1d');
  c.fillStyle=floor;c.fillRect(0,skyH,w,h-skyH);
  // Vanishing rails, a slow plane of dust and much nearer angular motes.
  const center=w*.5-dx*1.8, van=skyH*.84;
  c.save();
  c.strokeStyle='#648dff21';c.lineWidth=.85;c.beginPath();
  for(let i=-8;i<=8;i++){
    c.moveTo(center,van);c.lineTo(w*.5+i*w*.22,h);
  }
  for(let i=0;i<10;i++){
    const y=skyH+(h-skyH)*((i+((t*.12)%1))/10)**1.8;
    c.moveTo(0,y);c.lineTo(w,y);
  }
  c.stroke();
  if(!quiet){
    for(let layer=0;layer<2;layer++){
      c.fillStyle=layer?'#97f2ff9c':'#d9e4ff85';c.beginPath();
      for(let i=0;i<(layer?12:24);i++){
        const x=(.015+(i*.618+layer*.21)%.97)*w+dx*(layer?-2.2:.65);
        const y=h*(1-((.373*i+.16+layer*.06+t*(layer ? .055 : .013))%1));
        if(layer)star(c,x,y,1.6+1.2*Math.sin(t*1.5+i));
        else c.rect(x,y,1.15,1.15);
      }
      c.fill();
    }
    // One travelling specular reflection per rail, not a full-screen pulse.
    for(const side of [-1,1]){
      const k=((t*.43+(side+1)*.22)%1)**2;
      c.globalAlpha=Math.sin(k*Math.PI)*.72;
      c.strokeStyle=side<0?'#95faff':'#ffb3ed';c.lineWidth=1.8;
      c.beginPath();c.moveTo(center+side*w*.52*k,van+k*(skyH-van)*.96);
      c.lineTo(center+side*w*.52*(k+.07),van+(k+.07)*(skyH-van)*.96);c.stroke();
    }
  }
  c.restore();
  if(modal){ c.fillStyle='#03091ed1';c.fillRect(0,0,w,h); }
}

export function wordmark(c:Ctx,w:number,room:number,m:MotionFrame){
  if(room<29)return;
  const art=getArtImage('wordmark'), ratio=650/210;
  const width=Math.min(w*.92,room*ratio*.87,365);
  const height=width/ratio, x=(w-width)/2-m.lean*3;
  const y=44+(room-height)*.39+Math.sin(m.time*1.55)*Math.min(2,room*.018)+(1-m.enter)*5;
  if(art && art.width>art.height*2){
    c.drawImage(art,x,y,width,height);
    if(!m.quiet){
      const twinkle=Math.max(0,Math.sin(m.time*2.1))**6;
      c.fillStyle='#f9ffff';c.beginPath();star(c,x+width*.96,y+height*.51,twinkle*8);c.fill();
    }
  }else{
    c.save();c.translate(w/2,y+height*.5);c.rotate(-.055);
    c.font='900 '+Math.round(height*.72)+'px sans-serif';c.textBaseline='middle';c.textAlign='center';
    c.strokeStyle=palette.ink;c.lineWidth=6;c.lineJoin='round';c.strokeText('霓虹爆裂',0,0);
    const g=c.createLinearGradient(-width*.4,0,width*.4,0);
    g.addColorStop(0,'#f3ffff');g.addColorStop(.49,palette.aqua);
    g.addColorStop(.5,'#fff535');g.addColorStop(1,'#ffaa28');
    c.fillStyle=g;c.fillText('霓虹爆裂',0,0);c.restore();
  }
}
