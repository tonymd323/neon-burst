// Pure Canvas 2D SVG-path tracer (M/L/H/V/Q/C/Z) so WeChat native Canvas 2D
// works identically to Web without relying on Path2D(svgPathString).
const pathCache = new Map<string, (number | string)[]>();
export function traceSvgPath(c: CanvasRenderingContext2D, d: string): void {
  let tokens = pathCache.get(d);
  if (!tokens) {
    tokens = (d.match(/[a-zA-Z]|-?\d*\.?\d+/g) ?? []).map((t) => (/[a-zA-Z]/.test(t) ? t : Number(t)));
    pathCache.set(d, tokens);
  }
  c.beginPath();
  let i = 0;
  let cmd = '';
  let cx = 0;
  let cy = 0;
  const num = (): number => tokens[i++] as number;
  while (i < tokens.length) {
    if (typeof tokens[i] === 'string') {
      cmd = tokens[i++] as string;
    }
    switch (cmd) {
      case 'M':
        cx = num();
        cy = num();
        c.moveTo(cx, cy);
        cmd = 'L';
        break;
      case 'm':
        cx += num();
        cy += num();
        c.moveTo(cx, cy);
        cmd = 'l';
        break;
      case 'L':
        cx = num();
        cy = num();
        c.lineTo(cx, cy);
        break;
      case 'l':
        cx += num();
        cy += num();
        c.lineTo(cx, cy);
        break;
      case 'H':
        cx = num();
        c.lineTo(cx, cy);
        break;
      case 'h':
        cx += num();
        c.lineTo(cx, cy);
        break;
      case 'V':
        cy = num();
        c.lineTo(cx, cy);
        break;
      case 'v':
        cy += num();
        c.lineTo(cx, cy);
        break;
      case 'Q': {
        const qx = num(),
          qy = num();
        cx = num();
        cy = num();
        c.quadraticCurveTo(qx, qy, cx, cy);
        break;
      }
      case 'q': {
        const qx = cx + num(),
          qy = cy + num();
        cx += num();
        cy += num();
        c.quadraticCurveTo(qx, qy, cx, cy);
        break;
      }
      case 'C': {
        const x1 = num(),
          y1 = num(),
          x2 = num(),
          y2 = num();
        cx = num();
        cy = num();
        c.bezierCurveTo(x1, y1, x2, y2, cx, cy);
        break;
      }
      case 'c': {
        const x1 = cx + num(),
          y1 = cy + num(),
          x2 = cx + num(),
          y2 = cy + num();
        cx += num();
        cy += num();
        c.bezierCurveTo(x1, y1, x2, y2, cx, cy);
        break;
      }
      case 'Z':
      case 'z':
        c.closePath();
        break;
      default:
        i++;
        break;
    }
  }
}
