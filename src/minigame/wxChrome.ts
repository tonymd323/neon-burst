import { traceRoundedRect } from '../render/tileArt';
import { traceSvgPath } from '../render/vector';

type Ctx = CanvasRenderingContext2D;
export const palette = {
  bg: '#080e21', panel: '#111c38', tile: '#1b2b4b', border: '#38537a',
  text: '#f5f9ff', muted: '#b1c6e4', ink: '#081329', aqua: '#67f4ed',
  lime: '#ceff58', pink: '#ff85bd', orange: '#ffab69', gold: '#ffda69',
};

// Hand drawn on a 24-unit grid. The silhouettes are useful without color,
// including at 16 px on the in-game rail. Paths are parsed once by vector.ts.
const marks = {
  trophy: ['M6 4H18V9C18 17 6 17 6 9Z M6 6H2Q2 12 7 12 M18 6H22Q22 12 17 12 M12 15V19 M7 21L9 19H15L17 21Z',
    'M12 5L13 7L15.5 7.5L13.6 9.4L14 12L12 10.6L10 12L10.4 9.4L8.5 7.5L11 7Z'],
  workshop: ['M3 9L12 4L21 9V19Q12 23 3 19Z M8 6V3H16V6 M3 10L12 14L21 10 M12 14V21',
    'M9 11L12 9L15 11L12 14Z'],
  collection: ['M2 6L10 3L14 5L7 9V19L2 17Z M9 10L17 6L22 8V18L14 22L9 20Z M14 12L22 8 M14 12V22',
    'M18 11L19 13L21 13L19 15L18 18L17 16L15 16L17 14Z'],
  settings: ['M10 2H14L15 5L17 6L20 5L22 9L20 11V13L22 15L20 19L17 18L15 19L14 22H10L9 19L7 18L4 19L2 15L4 13V11L2 9L4 5L7 6L9 5Z',
    'M12 8C17.4 8 17.4 16 12 16C6.6 16 6.6 8 12 8Z'],
  friends: ['M9 4C14.5 4 14.5 12 9 12C3.5 12 3.5 4 9 4Z M2 20Q2 14 9 14Q16 14 16 20Z M16 6Q21 6 20 10Q19.5 12 17 12 M18 15Q22 16 22 20H19'],
  profile: ['M12 3C18 3 18 12 12 12C6 12 6 3 12 3Z M3 21Q3 14 12 14Q21 14 21 21Z'],
  verified: ['M12 2L21 6V12Q21 18 12 22Q3 18 3 12V6Z','M6 11L10 15L18 7L16 12L10 18Z'],
  retry: ['M19 8C15 1 4 4 4 12C4 21 16 23 20 15 M19 3V9H13'],
  play: ['M7 4Q7 2.5 9 3.6L21 10.8Q23 12 21 13.2L9 20.4Q7 21.5 7 20Z'],
  lock: ['M7 10V7C7 0.5 17 0.5 17 7V10 M5 10H19V21H5Z','M11 13H13V18H11Z'],
  next: ['M9 5L16 12L9 19'],
  close: ['M6 6L18 18M6 18L18 6'],
  pause: ['M6 5H9V19H6Z M15 5H18V19H15Z'],
  book: ['M12 7Q8 4 2 5V19Q8 18 12 21Q16 18 22 19V5Q16 4 12 7V21 M6 10L9 11 M6 14L9 15'],
  build: ['M2 7L12 2L22 7L12 12Z M2 12L12 17L22 12 M2 17L12 22L22 17'],
  sound: ['M3 9H7L12 4V20L7 15H3Z M16 8Q20 12 16 16 M19 5Q26 12 19 19'],
  muted: ['M3 9H7L12 4V20L7 15H3Z M16 9L22 15 M16 15L22 9'],
  music: ['M9 17V5L21 3V15 M9 9L21 7 M9 17C9 13 2 14 2 18C2 22 9 21 9 17Z M21 15C21 11 14 12 14 16C14 20 21 19 21 15Z'],
  stars: ['M9 4Q10 13 17 13Q10 14 9 22Q8 14 1 13Q8 12 9 4Z M18 1L19 5L23 6L19 7L18 11L17 7L13 6L17 5Z'],
  bolt: ['M12 2L3 14H11L9 22L21 9H13L17 2Z'],
  heart: ['M12 21L4 13C-2 6 7 0 12 7C17 0 26 6 20 13Z'],
  shield: ['M12 2L21 6V12Q21 18 12 22Q3 18 3 12V6Z','M12 6L17 8V12Q17 15 12 18Z'],
  coin: ['M12 2C25.3 2 25.3 22 12 22C-1.3 22-1.3 2 12 2Z','M12 5L14 9.6L19 10L15 13.5L16.2 18L12 15.5L7.8 18L9 13.5L5 10L10 9.6Z'],
  aim: ['M3 21L11 5L14 10L20 3M14 3H20V9 M4 15L7 16'],
  wave: ['M2 8Q6 4 12 8Q18 12 22 8 M2 15Q6 11 12 15Q18 19 22 15'],
  fire: ['M14 2Q13 6 18 9C24 14 19 22 12 22C4 22 1 14 7 8L8 12Q12 10 10 5Z','M12 12Q19 19 12 20Q6 19 12 12Z'],
  chain: ['M10 15L15 10 M13 6L16 3C21-1 26 6 21 10L18 13 M11 18L8 21C3 25-2 18 3 14L6 11'],
} as const;
export type Mark = keyof typeof marks;

export function icon(c: Ctx, name: Mark, cx: number, cy: number, size: number, tint: string, solid = false, cut = palette.ink) {
  const [line, detail] = marks[name];
  c.save();
  c.translate(cx - size / 2, cy - size / 2);
  c.scale(size / 24, size / 24);
  c.lineJoin = c.lineCap = 'round';
  c.lineWidth = solid ? 1 : 2;
  c.fillStyle = c.strokeStyle = tint;
  traceSvgPath(c, line);
  if (solid) c.fill();
  c.stroke();
  if (detail) {
    traceSvgPath(c, detail);
    c.fillStyle = solid ? cut : tint;
    c.fill();
  }
  c.restore();
}

export function surface(c: Ctx, x: number, y: number, w: number, h: number, radius: number,
  fill: string | CanvasGradient, edge?: string, weight = 1) {
  traceRoundedRect(c, x, y, w, h, radius);
  c.fillStyle = fill;
  c.fill();
  if (edge) { c.strokeStyle = edge; c.lineWidth = weight; c.stroke(); }
}

/** Shared raised material. The lit edge stays within the touch target. */
export function keycap(c: Ctx, x: number, y: number, w: number, h: number, fill: string,
  edge: string, radius = 11, bright = false) {
  surface(c, x, y, w, h, radius, fill, edge);
  const gloss = c.createLinearGradient?.(0, y, 0, y+h);
  if(!gloss)return; // Some lightweight Canvas adapters expose solid fills only.
  gloss.addColorStop(0, bright ? '#ffffff66' : '#bfe4ff17');
  gloss.addColorStop(.45, '#ffffff00');
  gloss.addColorStop(1, bright ? '#1a075a24' : '#00072130');
  surface(c, x+.75, y+.75, w-1.5, h-1.5, radius-.75, gloss);
  c.lineWidth = 1;
  c.strokeStyle = bright ? '#ffffff99' : '#d3f4ff30';
  c.beginPath(); c.moveTo(x+radius,y+1); c.lineTo(x+w-radius,y+1); c.stroke();
}

export function sheetSurface(c: Ctx, x: number, y: number, w: number, h: number, hue: string) {
  const g = c.createLinearGradient(x, y, x+w*.36, y+h);
  g.addColorStop(0,'#20375b'); g.addColorStop(.32,'#132140'); g.addColorStop(1,'#0b132b');
  surface(c,x,y+4,w,h,19,'#050921a6');
  surface(c,x,y,w,h,18,g,'#48638c',1.1);
  const glow=c.createLinearGradient(x,y,x+w,y+36);
  glow.addColorStop(0,hue+'21'); glow.addColorStop(.78,hue+'00');
  surface(c,x+1,y+1,w-2,Math.min(h-2,72),17,glow);
  surface(c,x+19,y,Math.min(w*.23,83),2,1,hue);
}

export function segments(c: Ctx, x: number, y: number, w: number, h: number, count: number, filled: number, tone: string) {
  const gap = 2, unit = (w - (count-1)*gap)/count;
  if (unit < 1) return;
  for (let i=0; i<count; i++) {
    c.fillStyle = i<filled ? tone : '#445578';
    c.fillRect(x+i*(unit+gap),y,unit,h);
  }
}
