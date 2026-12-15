/**
 * Converts HSL(A) to standard `rgb(r,g,b)` / `rgba(r,g,b,a)`.
 * WeChat Minigame native Canvas 2D on Android throws on `hsl`/`hsla` in
 * `CanvasGradient.addColorStop` and ignores them in `fillStyle`/`strokeStyle`.
 */
export function hsla(h: number, s: number, l: number, a = 1): string {
  const hue = (((Number.isFinite(h) ? h : 0) % 360) + 360) % 360;
  const sat = Math.max(0, Math.min(100, s)) / 100;
  const lig = Math.max(0, Math.min(100, l)) / 100;
  const c = (1 - Math.abs(2 * lig - 1)) * sat;
  const x = c * (1 - Math.abs(((hue / 60) % 2) - 1));
  const m = lig - c / 2;
  let r = 0;
  let g = 0;
  let b = 0;
  if (hue < 60) {
    r = c;
    g = x;
  } else if (hue < 120) {
    r = x;
    g = c;
  } else if (hue < 180) {
    g = c;
    b = x;
  } else if (hue < 240) {
    g = x;
    b = c;
  } else if (hue < 300) {
    r = x;
    b = c;
  } else {
    r = c;
    b = x;
  }
  const ri = Math.round((r + m) * 255);
  const gi = Math.round((g + m) * 255);
  const bi = Math.round((b + m) * 255);
  const alpha = Math.max(0, Math.min(1, Number.isFinite(a) ? a : 1));
  return alpha >= 0.999
    ? `rgb(${ri},${gi},${bi})`
    : `rgba(${ri},${gi},${bi},${Number(alpha.toFixed(3))})`;
}

export function hsl(h: number, s: number, l: number): string {
  return hsla(h, s, l, 1);
}
