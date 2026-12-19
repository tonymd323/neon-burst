// Menu presses are committed on release, never while the finger is still
// travelling. Hits are recreated on every paint, so use layout + page identity
// (not object identity); a week rollover must invalidate a held row as well.
type Rect = { x:number; y:number; w:number; h:number };
type Finger = { identifier:number; clientX:number; clientY:number };
export function buttonKey(hits: readonly Rect[], x:number, y:number): string | null {
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
  const i = hits.findIndex(b=>x>=b.x && y>=b.y && x<b.x+b.w && y<b.y+b.h);
  if (i < 0) return null;
  const b = hits[i]!;
  return [i,b.x,b.y,b.w,b.h].join(':');
}
export interface GuestButtons {
  buttonAt(x:number,y:number): string | null;
  tap(x:number,y:number): boolean;
}
export class GuestPress {
  private active: { finger: Finger; source: GuestButtons; hit: string } | null = null;
  get held() { return this.active !== null; }
  get feedbackPoint():{x:number;y:number}|null {
    const a=this.active;
    if(!a)return null;
    const f=a.finger;
    return a.source.buttonAt(f.clientX,f.clientY)===a.hit?{x:f.clientX,y:f.clientY}:null;
  }
  begin(source: GuestButtons, finger: Finger): boolean {
    const hit = source.buttonAt(finger.clientX,finger.clientY);
    if (!hit) return false;
    const {identifier,clientX,clientY} = finger;
    this.active = {finger:{identifier,clientX,clientY},source,hit};
    return true;
  }
  cancel() { this.active = null; }
  move(touches: readonly Finger[]) {
    if (!this.active) return;
    const {finger,source,hit}=this.active;
    const t=touches.find(v=>v.identifier===finger.identifier);
    if (!t || touches.length!==1 || Math.hypot(t.clientX-finger.clientX,t.clientY-finger.clientY)>14 ||
        source.buttonAt(t.clientX,t.clientY)!==hit) this.cancel();
  }
  release(changed: readonly Finger[]) {
    if (!this.active) return;
    this.move(changed);
    if (!this.active) return;
    const {source}=this.active;
    this.cancel();
    const t=changed[0]!;
    source.tap(t.clientX,t.clientY);
  }
}
