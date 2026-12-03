import { nativeImage, type NativeImage } from 'electron';
import type { TrayIconStyle } from '../../shared/types';

// Clean 5x7 bitmap font for digits 0-9
const FONT_5X7: Record<string, string[]> = {
  '0': ['01110', '10001', '10011', '10101', '11001', '10001', '01110'],
  '1': ['00100', '01100', '00100', '00100', '00100', '00100', '01110'],
  '2': ['01110', '10001', '00001', '00110', '01000', '10000', '11111'],
  '3': ['11110', '00001', '00001', '01110', '00001', '00001', '11110'],
  '4': ['00010', '00110', '01010', '10010', '11111', '00010', '00010'],
  '5': ['11111', '10000', '11110', '00001', '00001', '10001', '01110'],
  '6': ['01110', '10000', '11110', '10001', '10001', '10001', '01110'],
  '7': ['11111', '00001', '00010', '00100', '01000', '01000', '01000'],
  '8': ['01110', '10001', '10001', '01110', '10001', '10001', '01110'],
  '9': ['01110', '10001', '10001', '01111', '00001', '00001', '01110'],
};

interface RGB {
  r: number;
  g: number;
  b: number;
}

function blendPixel(
  buf: Buffer,
  size: number,
  x: number,
  y: number,
  color: RGB,
  alpha01: number
): void {
  if (x < 0 || y < 0 || x >= size || y >= size || alpha01 <= 0) return;
  const idx = (y * size + x) * 4;
  const srcA = Math.max(0, Math.min(1, alpha01));
  const dstA = buf[idx + 3] / 255;
  const outA = srcA + dstA * (1 - srcA);
  if (outA <= 0) return;

  // BGRA premultiplied for Windows nativeImage
  const dstB = buf[idx];
  const dstG = buf[idx + 1];
  const dstR = buf[idx + 2];

  const outR = Math.round(color.r * srcA + dstR * (1 - srcA));
  const outG = Math.round(color.g * srcA + dstG * (1 - srcA));
  const outB = Math.round(color.b * srcA + dstB * (1 - srcA));

  buf[idx] = Math.min(255, outB);
  buf[idx + 1] = Math.min(255, outG);
  buf[idx + 2] = Math.min(255, outR);
  buf[idx + 3] = Math.min(255, Math.round(outA * 255));
}

function drawRect(
  buf: Buffer,
  size: number,
  x: number,
  y: number,
  w: number,
  h: number,
  color: RGB,
  alpha = 1
): void {
  for (let py = y; py < y + h; py++) {
    for (let px = x; px < x + w; px++) {
      blendPixel(buf, size, px, py, color, alpha);
    }
  }
}

function drawCircleFilled(
  buf: Buffer,
  size: number,
  cx: number,
  cy: number,
  r: number,
  color: RGB
): void {
  const minX = Math.floor(cx - r - 1);
  const maxX = Math.ceil(cx + r + 1);
  const minY = Math.floor(cy - r - 1);
  const maxY = Math.ceil(cy + r + 1);
  for (let py = minY; py <= maxY; py++) {
    for (let px = minX; px <= maxX; px++) {
      const d = Math.hypot(px + 0.5 - cx, py + 0.5 - cy) - r;
      const a = Math.max(0, Math.min(1, 0.5 - d));
      if (a > 0) blendPixel(buf, size, px, py, color, a);
    }
  }
}

function drawDigits(
  buf: Buffer,
  size: number,
  text: string,
  centerX: number,
  centerY: number,
  scaleX: number,
  scaleY: number,
  gap: number,
  color: RGB
): void {
  const chars = text.split('');
  const charW = 5 * scaleX;
  const charH = 7 * scaleY;
  const totalW = chars.length * charW + (chars.length - 1) * gap;
  let startX = Math.round(centerX - totalW / 2);
  const startY = Math.round(centerY - charH / 2);

  for (const ch of chars) {
    const glyph = FONT_5X7[ch];
    if (glyph) {
      for (let row = 0; row < 7; row++) {
        for (let col = 0; col < 5; col++) {
          if (glyph[row][col] === '1') {
            drawRect(
              buf,
              size,
              startX + col * scaleX,
              startY + row * scaleY,
              scaleX,
              scaleY,
              color
            );
          }
        }
      }
    }
    startX += charW + gap;
  }
}

function getBatteryColors(
  pct: number,
  charging: boolean,
  sleeping: boolean,
  darkTaskbar: boolean
): { primary: RGB; track: RGB; text: RGB } {
  const text: RGB = darkTaskbar ? { r: 245, g: 248, b: 252 } : { r: 22, g: 25, b: 34 };
  const track: RGB = darkTaskbar ? { r: 120, g: 132, b: 150 } : { r: 110, g: 120, b: 138 };

  if (sleeping) {
    return { primary: { r: 148, g: 163, b: 184 }, track, text };
  }
  if (charging) {
    return { primary: { r: 16, g: 185, b: 129 }, track, text };
  }
  if (pct <= 20) {
    return { primary: { r: 239, g: 68, b: 68 }, track, text };
  }
  if (pct <= 49) {
    return { primary: { r: 245, g: 158, b: 11 }, track, text };
  }
  // Neko sky blue
  return {
    primary: darkTaskbar ? { r: 56, g: 189, b: 248 } : { r: 2, g: 132, b: 199 },
    track,
    text,
  };
}

export function createBatteryTrayIcon(opts: {
  level: number;
  charging: boolean;
  sleeping: boolean;
  style: TrayIconStyle;
  darkTaskbar: boolean;
}): NativeImage {
  const size = 32;
  const buf = Buffer.alloc(size * size * 4, 0);
  const pct = Math.max(0, Math.min(100, Math.round(opts.level)));
  const colors = getBatteryColors(pct, opts.charging, opts.sleeping, opts.darkTaskbar);

  if (opts.style === 'number') {
    const label = String(pct);
    // Large crisp digits for 1-2 chars, compact for "100"
    if (label.length <= 2) {
      drawDigits(buf, size, label, 16, 13, 2, 2, 2, colors.primary);
    } else {
      drawDigits(buf, size, label, 16, 13, 1, 2, 2, colors.primary);
    }
    // Bottom thin progress bar (x: 3..29, y: 25..28)
    const barW = 26;
    const fillW = Math.max(2, Math.round((barW * pct) / 100));
    drawRect(buf, size, 3, 25, barW, 3, colors.track, 0.32);
    drawRect(buf, size, 3, 25, fillW, 3, colors.primary, 1);

    if (opts.charging) {
      drawCircleFilled(buf, size, 28, 4, 2.6, { r: 16, g: 185, b: 129 });
    }
  } else {
    // Ring style: smooth AA ring + compact centered number
    const cx = 16;
    const cy = 16;
    const outerR = 14.5;
    const innerR = 11.2;
    const midR = (outerR + innerR) / 2;
    const halfW = (outerR - innerR) / 2;
    const targetAngle = (pct / 100) * Math.PI * 2;

    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const dx = x + 0.5 - cx;
        const dy = y + 0.5 - cy;
        const dist = Math.hypot(dx, dy);
        const ringAlpha = Math.max(0, Math.min(1, halfW + 0.5 - Math.abs(dist - midR)));
        if (ringAlpha <= 0) continue;

        // Angle clockwise starting from 12 o'clock
        let angle = Math.atan2(dy, dx) + Math.PI / 2;
        if (angle < 0) angle += Math.PI * 2;

        const isDashedTrack = opts.sleeping && Math.floor(angle * 6) % 2 === 1;
        if (pct > 0 && angle <= targetAngle) {
          blendPixel(buf, size, x, y, colors.primary, ringAlpha);
        } else if (!isDashedTrack) {
          blendPixel(buf, size, x, y, colors.track, ringAlpha * 0.34);
        }
      }
    }

    const label = String(pct);
    drawDigits(buf, size, label, 16, 16, 1, 1, 1, colors.text);

    if (opts.charging) {
      drawCircleFilled(buf, size, 27, 5, 2.5, { r: 16, g: 185, b: 129 });
    }
  }

  return nativeImage.createFromBitmap(buf, { width: size, height: size, scaleFactor: 2 });
}
