// Preview-only, local counters. Frame intervals reflect the device's display loop,
// not CPU cost. A capped histogram avoids allocating an array on every volley.
class FrameIntervals {
  private readonly bins=new Uint32Array(501);
  private count=0;
  private cached: string | undefined;
  add(ms:number) {
    this.bins[Math.min(500,Math.round(ms))]++;
    this.count++;
    this.cached=undefined;
  }
  p95():string {
    if (this.count<20) return '—';
    if (this.cached) return this.cached;
    let remaining=Math.ceil(this.count*.95);
    for (let i=0;i<this.bins.length;i++) {
      remaining-=this.bins[i]!;
      if (remaining<=0) return this.cached=i===500?'≥500':String(i);
    }
    return '—';
  }
}

export class WxTrialStats {
  private readonly all=new FrameIntervals();
  private readonly dense=new FrameIntervals();
  private previousAt=0;
  private previousBalls=0;
  private peak=0;
  private firstPaint?: number;
  private warnings=0;
  constructor(private readonly start=Date.now()) {}
  painted(now:number) { this.firstPaint ??= Math.max(0,now-this.start); }
  warn() { this.warnings++; }
  pause() { this.previousAt=0; }
  sample(now:number, balls:number) {
    if (this.previousAt && now>this.previousAt) {
      this.all.add(now-this.previousAt);
      if(this.previousBalls>=48) this.dense.add(now-this.previousAt);
    }
    this.previousBalls=balls;
    this.peak=Math.max(this.peak,balls);
    this.previousAt=now;
  }
  lines():string[] {
    return [
      '首帧 '+(this.firstPaint ?? '—')+' ms  ·  峰值 '+this.peak+' 球  ·  内存告警 '+this.warnings,
      '帧间隔 P95  '+this.all.p95()+' ms   ·   48 球以上 '+this.dense.p95()+' ms',
    ];
  }
}
