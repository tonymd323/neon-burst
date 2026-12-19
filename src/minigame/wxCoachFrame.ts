import type { WxHudLayout } from './wxHud';
import type { AddHit } from './wxViews';

// The 400×640 court reserves space for both HUDs. A paused panel needs neither;
// a pick-one card only needs the top HUD. Reuse those margins on short phones
// rather than shrinking a 60-unit button to ~34 CSS px.
export function coachFrame(layout: WxHudLayout, height: number, keepTop: boolean) {
  const inset = Math.max(layout.safeTop, layout.menuBottom);
  const top = keepTop ? Math.max(inset + 42, layout.offsetY) : inset + 5;
  const room = Math.max(1, layout.cssHeight - layout.safeBottom - 5 - top);
  const scale = Math.min((layout.cssWidth - 8) / 400, room / height, 1.32);
  return {
    scale, left: (layout.cssWidth - 400 * scale) / 2,
    top: top + (room - height * scale) / 2,
  };
}

export function coachSheet(
  ctx: CanvasRenderingContext2D, layout: WxHudLayout, height: number, keepTop: boolean,
  addScreen: AddHit, draw: (hit:AddHit)=>void,
) {
  const {scale,left,top}=coachFrame(layout,height,keepTop);
  const ratio=scale*layout.dpr;
  ctx.save();
  ctx.setTransform(ratio,0,0,ratio,left*layout.dpr,top*layout.dpr);
  draw((x,y,w,h,fn)=>addScreen(left+x*scale,top+y*scale,w*scale,h*scale,fn));
  ctx.restore();
}
