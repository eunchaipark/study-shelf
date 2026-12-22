// Zero-dependency PNG icon generator for the 서재 PWA.
// Draws the app's three-books mark (same geometry as .lib-logo in src/components/ui/Logo.jsx)
// on a warm cream background, encodes raw RGBA -> PNG manually (no canvas/deps).
import { deflateSync } from "node:zlib";
import { writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const ICONS_DIR = join(__dirname, "..", "public", "icons");
mkdirSync(ICONS_DIR, { recursive: true });

/* ---------- palette (mirrors :root tokens + .lib-logo fills) ---------- */
const BG_LIGHT = [252, 249, 245]; // warm cream top
const BG_DEEP = [236, 229, 220];  // slightly deeper cream bottom
const EDGE = [210, 200, 188];     // soft edge highlight on rounded variants
const BOOK_TERRACOTTA = [201, 122, 69]; // #C97A45
const BOOK_SAGE = [125, 154, 126];      // #7D9A7E
const BOOK_SLATE = [94, 122, 153];      // #5E7A99
const SHELF = [63, 58, 52];             // --text-900 #3F3A34

const lerp = (a, b, t) => a + (b - a) * t;
const lerpColor = (c1, c2, t) => [lerp(c1[0], c2[0], t), lerp(c1[1], c2[1], t), lerp(c1[2], c2[2], t)];

/* ---------- geometry helpers ---------- */
function insideRoundedRect(x, y, halfW, halfH, r) {
  const qx = Math.abs(x) - (halfW - r);
  const qy = Math.abs(y) - (halfH - r);
  if (qx <= 0 && qy <= 0) return true;
  const ex = Math.max(qx, 0), ey = Math.max(qy, 0);
  return ex * ex + ey * ey <= r * r;
}

// Axis-aligned rounded rect in SVG/logo space (top-left origin).
function insideRoundRectTL(px, py, x, y, w, h, rx) {
  const r = Math.min(rx, w / 2, h / 2);
  return insideRoundedRect(px - (x + w / 2), py - (y + h / 2), w / 2, h / 2, r);
}

function rotatePoint(px, py, cx, cy, deg) {
  const rad = (deg * Math.PI) / 180;
  const cos = Math.cos(rad), sin = Math.sin(rad);
  const dx = px - cx, dy = py - cy;
  return [cx + dx * cos - dy * sin, cy + dx * sin + dy * cos];
}

/* ---------- logo (SVG viewBox 0 0 28 28 → canvas, origin at icon center) ----------
   Matches:
     <rect x="4" y="7" width="5" height="16" rx="1.2" fill="#C97A45"/>
     <rect x="10.5" y="4" width="5" height="19" rx="1.2" fill="#7D9A7E"/>
     <rect x="17.4" y="6.4" width="5" height="16.6" rx="1.2" fill="#5E7A99"
           transform="rotate(12 19.9 14.7)"/>
     <rect x="3" y="23" width="22" height="1.8" rx="0.9"/>
*/
function logoColorAt(sx, sy) {
  // tilted right book first (drawn on top in the SVG)
  const [ux, uy] = rotatePoint(sx, sy, 19.9, 14.7, -12);
  if (insideRoundRectTL(ux, uy, 17.4, 6.4, 5, 16.6, 1.2)) return BOOK_SLATE;
  if (insideRoundRectTL(sx, sy, 10.5, 4, 5, 19, 1.2)) return BOOK_SAGE;
  if (insideRoundRectTL(sx, sy, 4, 7, 5, 16, 1.2)) return BOOK_TERRACOTTA;
  if (insideRoundRectTL(sx, sy, 3, 23, 22, 1.8, 0.9)) return SHELF;
  return null;
}

/* ---------- rasterizer (supersampled coverage AA) ---------- */
function render(size, draw, { opaque = false } = {}) {
  const SS = 4;
  const hs = size / 2;
  const buf = Buffer.alloc(size * size * 4);
  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      let r = 0, g = 0, b = 0, a = 0;
      for (let sy = 0; sy < SS; sy++) {
        for (let sx = 0; sx < SS; sx++) {
          const x = px + (sx + 0.5) / SS - hs;
          const y = py + (sy + 0.5) / SS - hs;
          const c = draw(x, y, hs);
          r += c[0]; g += c[1]; b += c[2]; a += c[3];
        }
      }
      const n = SS * SS;
      const idx = (py * size + px) * 4;
      buf[idx] = Math.round(r / n);
      buf[idx + 1] = Math.round(g / n);
      buf[idx + 2] = Math.round(b / n);
      buf[idx + 3] = opaque ? 255 : Math.round(a / n);
    }
  }
  return buf;
}

function makeDrawFn({ size, fullBleed, cornerFrac, logoScaleFrac, logoYOffsetFrac = 0 }) {
  const cr = fullBleed ? 0 : size * cornerFrac;
  const bgHalf = size / 2;
  // SVG units → canvas pixels; 28 is the logo viewBox side
  const unit = (size * logoScaleFrac) / 28;
  const yOff = size * logoYOffsetFrac;

  return function draw(x, y) {
    const bgOn = fullBleed ? true : insideRoundedRect(x, y, bgHalf, bgHalf, cr);
    if (!bgOn) return [0, 0, 0, 0];

    const t = (y + bgHalf) / size;
    const bg = lerpColor(BG_LIGHT, BG_DEEP, Math.min(1, t * 1.15));

    // canvas (center origin) → SVG logo space
    const sx = x / unit + 14;
    const sy = (y - yOff) / unit + 14;
    const mark = logoColorAt(sx, sy);
    if (mark) return [mark[0], mark[1], mark[2], 255];

    if (!fullBleed) {
      const edge = !insideRoundedRect(x, y, bgHalf - 1.1, bgHalf - 1.1, Math.max(0, cr - 1.1));
      if (edge) {
        const line = lerpColor(bg, EDGE, 0.55);
        return [line[0], line[1], line[2], 255];
      }
    }
    return [bg[0], bg[1], bg[2], 255];
  };
}

/* ---------- minimal PNG encoder ---------- */
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, "ascii");
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}
function encodePNG(width, height, rgba, hasAlpha) {
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const channels = hasAlpha ? 4 : 3;
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = hasAlpha ? 6 : 2;
  const stride = width * channels;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0;
    for (let x = 0; x < width; x++) {
      const srcIdx = (y * width + x) * 4;
      const dstIdx = y * (stride + 1) + 1 + x * channels;
      raw[dstIdx] = rgba[srcIdx];
      raw[dstIdx + 1] = rgba[srcIdx + 1];
      raw[dstIdx + 2] = rgba[srcIdx + 2];
      if (hasAlpha) raw[dstIdx + 3] = rgba[srcIdx + 3];
    }
  }
  const idat = chunk("IDAT", deflateSync(raw, { level: 9 }));
  return Buffer.concat([sig, chunk("IHDR", ihdr), idat, chunk("IEND", Buffer.alloc(0))]);
}

/* ---------- generate the set ---------- */
function writeIcon(name, size, opts) {
  const draw = makeDrawFn({ size, ...opts });
  const rgba = render(size, draw, { opaque: opts.opaque });
  const png = encodePNG(size, size, rgba, !opts.opaque);
  writeFileSync(join(ICONS_DIR, name), png);
  console.log("wrote", name, `${size}x${size}`, opts.opaque ? "(opaque)" : "(alpha)");
}

// standard "any" icons: rounded-square card, transparent corners
writeIcon("icon-192.png", 192, {
  fullBleed: false, cornerFrac: 0.22, logoScaleFrac: 0.62, logoYOffsetFrac: -0.01, opaque: false,
});
writeIcon("icon-512.png", 512, {
  fullBleed: false, cornerFrac: 0.22, logoScaleFrac: 0.62, logoYOffsetFrac: -0.01, opaque: false,
});

// maskable: full-bleed background, glyph kept inside the ~80% safe-zone circle
writeIcon("icon-maskable-512.png", 512, {
  fullBleed: true, cornerFrac: 0, logoScaleFrac: 0.48, logoYOffsetFrac: -0.01, opaque: false,
});

// apple-touch-icon: iOS applies its own rounding, wants a full-bleed opaque square
writeIcon("apple-touch-icon.png", 180, {
  fullBleed: true, cornerFrac: 0, logoScaleFrac: 0.58, logoYOffsetFrac: -0.01, opaque: true,
});

// favicon-sized icon for the browser tab (slightly larger mark so it reads at 32px)
writeIcon("icon-32.png", 32, {
  fullBleed: false, cornerFrac: 0.28, logoScaleFrac: 0.72, logoYOffsetFrac: -0.02, opaque: false,
});
