// It Leans! — a tiny flour-dusted robot proudly presents its lopsided sourdough.
// Deterministic procedural illustration -> /output/entry.png (1024x1024).
// Node standard library only: no network, no clock, seeded pseudo-randomness.
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { deflateSync } from "node:zlib";

const W = 1024, H = 1024;
const px = new Uint8ClampedArray(W * H * 4);
type RGB = [number, number, number];
const C = (h: string): RGB => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const mix = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const clamp01 = (v: number) => v < 0 ? 0 : v > 1 ? 1 : v;

function blend(x: number, y: number, col: RGB, a: number) {
  if (x < 0 || y < 0 || x >= W || y >= H || a <= 0) return;
  const i = (y * W + x) * 4, ia = 1 - a;
  px[i] = col[0] * a + px[i] * ia;
  px[i + 1] = col[1] * a + px[i + 1] * ia;
  px[i + 2] = col[2] * a + px[i + 2] * ia;
  px[i + 3] = 255;
}

type Fill = RGB | [RGB, RGB];
interface Opt { a?: number; stroke?: RGB; sw?: number; gradY?: [number, number]; }
function paint(bbox: [number, number, number, number], sdf: (x: number, y: number) => number, fill: Fill, o: Opt = {}) {
  const [x0, y0, x1, y1] = bbox.map(Math.floor) as [number, number, number, number];
  const alpha = o.a ?? 1, sw = o.sw ?? 0;
  for (let y = Math.max(0, y0); y <= Math.min(H - 1, y1); y++)
    for (let x = Math.max(0, x0); x <= Math.min(W - 1, x1); x++) {
      const d = sdf(x + 0.5, y + 0.5);
      const cov = clamp01(0.5 - d);
      if (cov <= 0) continue;
      let col: RGB;
      if (Array.isArray(fill[0])) {
        const [gy0, gy1] = o.gradY ?? [y0, y1];
        col = mix(fill[0] as RGB, fill[1] as RGB, clamp01((y - gy0) / Math.max(1, gy1 - gy0)));
      } else col = fill as RGB;
      if (o.stroke && d > -sw) col = o.stroke;
      blend(x, y, col, cov * alpha);
    }
}
const ell = (cx: number, cy: number, rx: number, ry: number, rot = 0) => ({
  bbox: (() => { const ex = Math.hypot(rx * Math.cos(rot), ry * Math.sin(rot)) + 2, ey = Math.hypot(rx * Math.sin(rot), ry * Math.cos(rot)) + 2; return [cx - ex, cy - ey, cx + ex, cy + ey] as [number, number, number, number]; })(),
  sdf: (x: number, y: number) => {
    const dx = x - cx, dy = y - cy, cs = Math.cos(rot), sn = Math.sin(rot);
    const u = (dx * cs + dy * sn) / rx, v = (-dx * sn + dy * cs) / ry;
    return (Math.hypot(u, v) - 1) * Math.min(rx, ry);
  },
});
const rrect = (x: number, y: number, w: number, h: number, r: number) => ({
  bbox: [x - 2, y - 2, x + w + 2, y + h + 2] as [number, number, number, number],
  sdf: (pxx: number, pyy: number) => {
    const qx = Math.abs(pxx - (x + w / 2)) - (w / 2 - r);
    const qy = Math.abs(pyy - (y + h / 2)) - (h / 2 - r);
    return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r;
  },
});
function segDist(x: number, y: number, ax: number, ay: number, bx: number, by: number) {
  const dx = bx - ax, dy = by - ay, L = dx * dx + dy * dy || 1;
  const t = clamp01(((x - ax) * dx + (y - ay) * dy) / L);
  return Math.hypot(x - (ax + dx * t), y - (ay + dy * t));
}
const capsule = (ax: number, ay: number, bx: number, by: number, r: number) => ({
  bbox: [Math.min(ax, bx) - r - 2, Math.min(ay, by) - r - 2, Math.max(ax, bx) + r + 2, Math.max(ay, by) + r + 2] as [number, number, number, number],
  sdf: (x: number, y: number) => segDist(x, y, ax, ay, bx, by) - r,
});
type Pt = [number, number];
const poly = (pts: Pt[]) => {
  const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
  return {
    bbox: [Math.min(...xs) - 2, Math.min(...ys) - 2, Math.max(...xs) + 2, Math.max(...ys) + 2] as [number, number, number, number],
    sdf: (x: number, y: number) => {
      let inside = false, d = 1e9;
      for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
        const [xi, yi] = pts[i], [xj, yj] = pts[j];
        if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
        d = Math.min(d, segDist(x, y, xi, yi, xj, yj));
      }
      return inside ? -d : d;
    },
  };
};
function blob(pts: Pt[], seg = 14): Pt[] {
  const out: Pt[] = [], n = pts.length;
  for (let i = 0; i < n; i++) {
    const p0 = pts[(i - 1 + n) % n], p1 = pts[i], p2 = pts[(i + 1) % n], p3 = pts[(i + 2) % n];
    for (let s = 0; s < seg; s++) {
      const t = s / seg, t2 = t * t, t3 = t2 * t;
      out.push([0, 1].map(k => 0.5 * (2 * p1[k] + (-p0[k] + p2[k]) * t + (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * t2 + (-p0[k] + 3 * p1[k] - 3 * p2[k] + p3[k]) * t3)) as Pt);
    }
  }
  return out;
}
function draw(s: { bbox: [number, number, number, number]; sdf: (x: number, y: number) => number }, fill: Fill, o: Opt = {}) {
  paint(s.bbox, s.sdf, fill, o);
}
function line(pts: Pt[], r: number, fill: Fill, o: Opt = {}) {
  for (let i = 0; i + 1 < pts.length; i++) draw(capsule(pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1], r), fill, o);
}
function arc(cx: number, cy: number, rx: number, ry: number, a0: number, a1: number, r: number, fill: Fill, o: Opt = {}) {
  const pts: Pt[] = [];
  for (let i = 0; i <= 28; i++) { const a = a0 + (a1 - a0) * i / 28; pts.push([cx + rx * Math.cos(a), cy + ry * Math.sin(a)]); }
  line(pts, r, fill, o);
}
let seed = 20261217;
const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;

const FONT: Record<string, string[]> = {
  I: ["11111", "00100", "00100", "00100", "00100", "00100", "11111"],
  T: ["11111", "00100", "00100", "00100", "00100", "00100", "00100"],
  L: ["10000", "10000", "10000", "10000", "10000", "10000", "11111"],
  E: ["11111", "10000", "10000", "11110", "10000", "10000", "11111"],
  A: ["01110", "10001", "10001", "11111", "10001", "10001", "10001"],
  N: ["10001", "11001", "10101", "10011", "10001", "10001", "10001"],
  S: ["01111", "10000", "10000", "01110", "00001", "00001", "11110"],
  F: ["11111", "10000", "10000", "11110", "10000", "10000", "10000"],
  O: ["01110", "10001", "10001", "10001", "10001", "10001", "01110"],
  U: ["10001", "10001", "10001", "10001", "10001", "10001", "01110"],
  R: ["11110", "10001", "10001", "11110", "10100", "10010", "10001"],
  "!": ["00100", "00100", "00100", "00100", "00100", "00000", "00100"],
  " ": ["00000", "00000", "00000", "00000", "00000", "00000", "00000"],
};
function text(s: string, cx: number, y: number, scale: number, col: RGB, a = 1) {
  const w = s.length * 6 * scale - scale;
  let x = cx - w / 2;
  for (const ch of s) {
    const g = FONT[ch] ?? FONT[" "];
    for (let r = 0; r < 7; r++) for (let c = 0; c < 5; c++)
      if (g[r][c] === "1") draw(rrect(x + c * scale, y + r * scale, scale + 0.6, scale + 0.6, scale * 0.32), col, { a });
    x += 6 * scale;
  }
}
function sparkle(cx: number, cy: number, r: number, col: RGB, a = 0.95) {
  draw(poly([[cx, cy - r], [cx + r * 0.22, cy - r * 0.22], [cx + r, cy], [cx + r * 0.22, cy + r * 0.22], [cx, cy + r], [cx - r * 0.22, cy + r * 0.22], [cx - r, cy], [cx - r * 0.22, cy - r * 0.22]]), col, { a });
}
function heart(cx: number, cy: number, s: number, col: RGB, a = 1) {
  draw(poly(blob([[cx, cy + s * 0.95], [cx - s * 1.05, cy - s * 0.05], [cx - s * 0.62, cy - s * 0.72], [cx, cy - s * 0.25], [cx + s * 0.62, cy - s * 0.72], [cx + s * 1.05, cy - s * 0.05]], 10)), col, { a });
}

// ---------- evening kitchen: deep teal wall, warm spotlight ----------
draw(rrect(-4, -4, W + 8, H + 8, 0), [C("#1d5f66"), C("#123a42")], { gradY: [0, H] });
draw(ell(560, 470, 580, 520), C("#ffe9b8"), { a: 0.2 });
draw(ell(560, 470, 400, 380), C("#ffedb8"), { a: 0.14 });
for (let y = 150; y < 820; y += 92) line([[0, y], [W, y]], 2, C("#0d2c33"), { a: 0.25 });
for (let x = 70; x < W; x += 140) line([[x, 60], [x, 820]], 2, C("#0d2c33"), { a: 0.16 });

// string lights across the top
for (const [x0, x1, sag] of [[-20, 380, 74], [380, 760, 88], [760, 1050, 70]] as const) {
  const pts: Pt[] = [];
  for (let i = 0; i <= 32; i++) { const t = i / 32; pts.push([x0 + (x1 - x0) * t, 26 + Math.sin(t * Math.PI) * sag]); }
  line(pts, 3, C("#0d2c33"), { a: 0.8 });
  for (let i = 1; i < 8; i++) {
    const t = i / 8, bx = x0 + (x1 - x0) * t, by = 26 + Math.sin(t * Math.PI) * sag;
    draw(ell(bx, by + 18, 26, 26), C("#ffd76e"), { a: 0.2 });
    draw(ell(bx, by + 18, 11, 14), C("#ffe29a"));
    draw(ell(bx - 3, by + 12, 4, 5), C("#ffffff"), { a: 0.9 });
  }
}

// hanging sign, top-left: the punchline
line([[120, 118], [104, 168]], 4, C("#0d2c33")); line([[330, 118], [346, 168]], 4, C("#0d2c33"));
draw(rrect(66, 166, 318, 104, 18), [C("#a96a3c"), C("#86522c")], { gradY: [166, 270], stroke: C("#5e3a22"), sw: 5 });
draw(rrect(82, 182, 286, 72, 12), C("#8a5636"), { a: 0.55 });
text("IT LEANS!", 225, 200, 5.0, C("#fff3d6"));
heart(102, 238, 6, C("#ff9d9d")); heart(348, 238, 6, C("#ff9d9d"), 0.9);

// round window with moon, top-right (quiet)
draw(ell(918, 150, 74, 74), C("#0d2c33"));
draw(ell(918, 150, 62, 62), [C("#2a4a6b"), C("#1a3350")], { gradY: [88, 212] });
draw(ell(940, 128, 24, 24), C("#fff3d6")); draw(ell(928, 120, 21, 21), C("#23405e"));
for (const [sx, sy] of [[886, 118], [902, 172], [952, 182], [880, 148]] as const) sparkle(sx, sy, 7, C("#fff6df"), 0.9);
line([[918, 88], [918, 212]], 6, C("#0d2c33")); line([[856, 150], [980, 150]], 6, C("#0d2c33"));

// counter / floor
draw(rrect(-4, 822, W + 8, 206, 0), [C("#9c653c"), C("#6f4426")], { gradY: [822, 1024] });
draw(rrect(-4, 822, W + 8, 24, 0), C("#c98d52"));
for (let y = 886; y < 1024; y += 48) line([[0, y], [W, y]], 3, C("#4e2e18"), { a: 0.5 });
for (let i = 0; i < 22; i++) { const y = 852 + rnd() * 160; line([[rnd() * W, y], [rnd() * W, y + (rnd() - 0.5) * 8]], 2, C("#4e2e18"), { a: 0.2 }); }

// ---------- tipped-over flour sack (bottom-left) ----------
draw(ell(168, 928, 150, 26), C("#3a2412"), { a: 0.35 });
draw(poly(blob([[66, 918], [58, 818], [96, 766], [168, 752], [232, 780], [244, 862], [228, 920]], 10)),
  [C("#e6c491"), C("#c99f66")], { gradY: [752, 920], stroke: C("#9a743f"), sw: 4 });
draw(poly(blob([[92, 782], [168, 748], [230, 784], [206, 812], [150, 800], [110, 812]], 8)), C("#fffaf0"));
draw(ell(152, 856, 58, 38), C("#fff6df"), { a: 0.92 });
text("FLOUR", 152, 842, 3.2, C("#9a5b33"));
draw(ell(316, 928, 104, 22), C("#fffaf0"), { a: 0.95 });   // spill the robot is standing in
draw(ell(268, 910, 56, 18), C("#ffffff"));
for (let i = 0; i < 5; i++) draw(ell(300 + i * 44, 956 + (i % 2) * 18, 16, 8, 0.4), C("#fffaf0"), { a: 0.7 });

// stool the tiny robot stands on to reach the tray
draw(ell(392, 934, 132, 22), C("#3a2412"), { a: 0.35 });
line([[330, 852], [312, 930]], 15, C("#7a4a2a")); line([[456, 852], [474, 930]], 15, C("#7a4a2a"));
line([[322, 898], [464, 898]], 10, C("#7a4a2a"));
draw(rrect(282, 820, 222, 36, 16), [C("#2a7f86"), C("#1d5f66")], { gradY: [820, 856], stroke: C("#123a42"), sw: 4 });

// ---------- robot: coral enamel, leaning back against the weight ----------
draw(ell(392, 848, 150, 20), C("#3a2412"), { a: 0.3 });
// legs braced on the stool, feet planted wide
line([[362, 748], [336, 812]], 20, C("#8f3527")); line([[424, 748], [452, 812]], 20, C("#8f3527"));
draw(ell(322, 824, 46, 19, -0.05), C("#33475e"), { stroke: C("#1e2c3e"), sw: 4 });
draw(ell(468, 824, 46, 19, 0.05), C("#33475e"), { stroke: C("#1e2c3e"), sw: 4 });
draw(ell(308, 814, 26, 9, -0.1), C("#ffffff"), { a: 0.55 });  // flour on shoe
// arms reaching right, both hands under the tray (drawn before tray/loaf)
line([[442, 612], [528, 648]], 27, C("#c6503f")); line([[528, 648], [612, 618]], 24, C("#d95f4a"));
line([[430, 652], [560, 712]], 27, C("#b54734")); line([[560, 712], [762, 666]], 24, C("#c6503f"));
draw(ell(528, 648, 20, 20), C("#e8b04b"), { stroke: C("#b97f2a"), sw: 4 });
draw(ell(560, 712, 20, 20), C("#e8b04b"), { stroke: C("#b97f2a"), sw: 4 });
// body, tilted a touch by the lean
draw(rrect(288, 540, 208, 232, 72), [C("#e2705a"), C("#c6503f")], { gradY: [540, 772], stroke: C("#8f3527"), sw: 5 });
draw(ell(392, 584, 76, 34), C("#ffffff"), { a: 0.16 });
// apron with heart, pocket and a flour handprint
draw(poly(blob([[330, 576], [454, 576], [476, 752], [442, 770], [342, 770], [308, 752]], 8)),
  [C("#fffaf0"), C("#f1dfc2")], { gradY: [576, 770], stroke: C("#d9c39a"), sw: 4 });
line([[330, 576], [356, 534]], 9, C("#f1dfc2")); line([[454, 576], [428, 534]], 9, C("#f1dfc2"));
heart(392, 636, 19, C("#e2604f"));
draw(rrect(360, 696, 64, 48, 12), C("#f7ead0"), { stroke: C("#d9c39a"), sw: 3 });
draw(ell(342, 690, 15, 18, 0.3), C("#ffffff"), { a: 0.95 });
for (let i = 0; i < 4; i++) line([[332 + i * 8, 680], [328 + i * 9, 660 - (i === 1 || i === 2 ? 5 : 0)]], 5, C("#ffffff"), { a: 0.95 });
for (let i = 0; i < 40; i++) draw(ell(318 + rnd() * 150, 584 + rnd() * 176, 2 + rnd() * 7, 2 + rnd() * 5), C("#ffffff"), { a: 0.5 + rnd() * 0.5 });

// head
draw(ell(262, 452, 26, 40), C("#e8b04b"), { stroke: C("#b97f2a"), sw: 4 });
draw(ell(522, 452, 26, 40), C("#e8b04b"), { stroke: C("#b97f2a"), sw: 4 });
draw(rrect(272, 336, 240, 212, 80), [C("#fff3da"), C("#ecd3ac")], { gradY: [336, 548], stroke: C("#c9a86f"), sw: 5 });
draw(ell(392, 356, 92, 26), C("#ffffff"), { a: 0.35 });
// chef hat, tilted with pride, flour-dusted
draw(poly(blob([[300, 352], [282, 282], [322, 240], [392, 232], [456, 252], [478, 308], [466, 354]], 8)),
  [C("#ffffff"), C("#f1dfc2")], { gradY: [232, 354], stroke: C("#d9c39a"), sw: 4 });
draw(ell(330, 272, 42, 36, -0.4), C("#ffffff")); draw(ell(424, 264, 38, 32, 0.3), C("#fffaf0"));
draw(poly([[292, 340], [478, 322], [484, 360], [298, 378]]), C("#f7ead0"), { stroke: C("#d9c39a"), sw: 3 });
for (let i = 0; i < 12; i++) draw(ell(306 + rnd() * 156, 246 + rnd() * 84, 2 + rnd() * 6, 2 + rnd() * 4), C("#ffffff"), { a: 0.9 });
// face screen; eyes looking up at the loaf, huge with hope
draw(rrect(300, 376, 184, 142, 60), [C("#33475e"), C("#1e2c3e")], { gradY: [376, 518], stroke: C("#16222f"), sw: 4 });
draw(ell(356, 438, 24, 31), C("#ffd76e")); draw(ell(428, 438, 24, 31), C("#ffd76e"));
draw(ell(364, 424, 9, 12), C("#ffffff")); draw(ell(436, 424, 9, 12), C("#ffffff"));
arc(356, 410, 26, 10, Math.PI * 1.15, Math.PI * 1.85, 7, C("#ffd76e"));  // proud, level brows
arc(428, 410, 26, 10, Math.PI * 1.15, Math.PI * 1.85, 7, C("#ffd76e"));
// open delighted grin, wide
draw(poly(blob([[350, 476], [434, 476], [422, 510], [392, 520], [362, 510]], 8)), C("#fff6df"));
draw(ell(392, 506, 18, 10), C("#ff9d9d"));
draw(ell(326, 482, 21, 12), C("#ff9d9d"), { a: 0.9 }); draw(ell(458, 482, 21, 12), C("#ff9d9d"), { a: 0.9 });
for (let i = 0; i < 12; i++) draw(ell(288 + rnd() * 208, 350 + rnd() * 184, 2 + rnd() * 8, 2 + rnd() * 5), C("#ffffff"), { a: 0.35 + rnd() * 0.6 });
draw(ell(322, 392, 30, 15, -0.4), C("#ffffff"), { a: 0.85 });
draw(ell(470, 528, 34, 15, 0.3), C("#ffffff"), { a: 0.8 });

// ---------- tray + the leaning loaf (the joke, right of frame) ----------
draw(poly([[404, 598], [924, 642], [916, 676], [412, 632]]), [C("#c98d52"), C("#9c653c")], { gradY: [598, 676], stroke: C("#6f4426"), sw: 4 });
for (let i = 0; i < 4; i++) line([[440, 610 + i * 8], [888, 650 + i * 8]], 2, C("#6f4426"), { a: 0.3 });
// loaf: a tower that leans hard right, crown drooping over its own side
const loaf = blob([
  [528, 606], [506, 512], [532, 428], [612, 330], [714, 252], [812, 238],
  [884, 300], [906, 402], [886, 500], [836, 574], [792, 612], [660, 622],
 ], 6);
draw(poly(loaf), [C("#f2b95e"), C("#c97a33")], { gradY: [238, 622], stroke: C("#9a5b24"), sw: 6 });
draw(ell(716, 326, 118, 48, 0.22), C("#ffd98c"), { a: 0.55 });          // golden crown light
draw(ell(688, 578, 190, 44, 0.03), C("#a86428"), { a: 0.4 });          // toasted base
draw(ell(876, 448, 40, 104, 0.22), C("#e8a34c"), { a: 0.95 });          // sagging cheek
draw(ell(884, 566, 20, 38), C("#e8a34c"));                              // droop tip, joined to the cheek
arc(862, 518, 28, 15, Math.PI * 0.1, Math.PI * 0.9, 5, C("#9a5b24"), { a: 0.55 });
draw(ell(878, 554, 8, 13), C("#ffd98c"), { a: 0.8 });
// scored slashes, all sliding downhill with the lean
for (const [sx, sy, sr] of [[626, 380, 46], [722, 336, 54], [812, 362, 42]] as const) {
  arc(sx, sy + 6, sr, 18, Math.PI * 1.14, Math.PI * 1.8, 11, C("#9a5b24"), { a: 0.5 });
  arc(sx, sy, sr, 18, Math.PI * 1.14, Math.PI * 1.8, 9, C("#ffe9bf"));
}
for (let i = 0; i < 38; i++) draw(ell(536 + rnd() * 330, 240 + rnd() * 150, 3 + rnd() * 12, 2 + rnd() * 6, rnd() - 0.5), C("#fffaf0"), { a: 0.35 + rnd() * 0.55 });
line([[566, 452], [606, 466], [640, 458]], 3, C("#9a5b24"), { a: 0.35 });
line([[724, 452], [760, 468], [792, 460]], 3, C("#9a5b24"), { a: 0.35 });
// a tiny flag planted in the crown, because of course
line([[742, 238], [758, 150]], 5, C("#8a5636"));
draw(poly([[758, 150], [820, 166], [760, 190]]), C("#e2604f"), { stroke: C("#b54734"), sw: 3 });
heart(782, 168, 8, C("#fff6df"));
// hands gripping the tray front edge
for (const [hx, hy] of [[612, 640], [772, 678]] as const) {
  draw(ell(hx, hy, 38, 28), C("#fff3da"), { stroke: C("#c9a86f"), sw: 4 });
  for (let f = 0; f < 3; f++) line([[hx - 18 + f * 18, hy - 14], [hx - 18 + f * 18, hy - 34]], 9, C("#fff3da"));
  draw(ell(hx - 10, hy - 8, 13, 8, -0.4), C("#ffffff"), { a: 0.85 });
}
// steam curls + one heart of steam
for (const [sx, ph] of [[620, 0], [706, 1.6]] as const) {
  const pts: Pt[] = [];
  for (let i = 0; i <= 24; i++) { const t = i / 24; pts.push([sx + Math.sin(ph + t * 5.2) * 18 * (0.4 + t), 196 - t * 84]); }
  line(pts, 8, C("#ffffff"), { a: 0.5 });
  line(pts, 4, C("#ffffff"), { a: 0.65 });
}
heart(806, 150, 17, C("#ffffff"), 0.75);
sparkle(500, 250, 22, C("#ffd76e")); sparkle(930, 330, 18, C("#ffd76e")); sparkle(540, 140, 14, C("#fff0bb"));
sparkle(952, 560, 15, C("#ffd76e"), 0.8); sparkle(150, 420, 15, C("#fff0bb"), 0.8);

// flour clouds + dust in the spotlight
for (const [cx, cy, r] of [[240, 640, 42], [880, 730, 48], [560, 760, 40], [180, 520, 32]] as const) {
  draw(ell(cx, cy, r, r * 0.62), C("#ffffff"), { a: 0.16 });
  draw(ell(cx - r * 0.4, cy + 8, r * 0.62, r * 0.42), C("#ffffff"), { a: 0.13 });
  draw(ell(cx + r * 0.42, cy + 6, r * 0.58, r * 0.4), C("#fffaf0"), { a: 0.13 });
}
for (let i = 0; i < 70; i++) draw(ell(140 + rnd() * 760, 140 + rnd() * 700, 1.5 + rnd() * 4, 1.5 + rnd() * 3), C("#ffffff"), { a: 0.2 + rnd() * 0.45 });

// tiny cat, head tilted at exactly the loaf's angle (bottom-right)
draw(ell(858, 936, 86, 18), C("#3a2412"), { a: 0.35 });
arc(924, 922, 44, 20, Math.PI * 1.05, Math.PI * 1.85, 10, C("#33475e")); // tail
draw(poly(blob([[800, 930], [798, 856], [836, 822], [884, 830], [912, 876], [908, 930]], 8)),
  [C("#46617e"), C("#33475e")], { gradY: [822, 930], stroke: C("#1e2c3e"), sw: 3 });
draw(ell(856, 888, 34, 42), C("#fff3da"), { a: 0.9 });                    // cream bib
draw(poly([[812, 838], [806, 792], [842, 816]]), C("#33475e"), { stroke: C("#1e2c3e"), sw: 3 });
draw(poly([[884, 824], [902, 782], [908, 832]]), C("#33475e"), { stroke: C("#1e2c3e"), sw: 3 });
draw(poly([[818, 828], [814, 802], [836, 818]]), C("#ff9d9d"));
draw(poly([[888, 818], [898, 794], [902, 824]]), C("#ff9d9d"));
draw(ell(838, 852, 8, 11), C("#ffd76e")); draw(ell(876, 846, 8, 11), C("#ffd76e"));
draw(ell(856, 868, 6, 5), C("#ff9d9d"));
arc(856, 866, 15, 11, Math.PI * 0.15, Math.PI * 0.85, 4, C("#1e2c3e"));
draw(ell(856, 806, 22, 11, 0.25), C("#ffffff"), { a: 0.95 });             // flour on the cat, too
line([[822, 916], [806, 934]], 11, C("#33475e")); line([[892, 916], [908, 934]], 11, C("#33475e"));

// warm vignette + gentle grain, posterised to keep the PNG small
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
  const dx = (x - 540) / 660, dy = (y - 490) / 660;
  const v = clamp01((dx * dx + dy * dy - 0.55) * 0.5);
  const i = (y * W + x) * 4, g = (rnd() - 0.5) * 3;
  px[i] = Math.round((px[i] * (1 - v * 0.32) + g) / 3) * 3;
  px[i + 1] = Math.round((px[i + 1] * (1 - v * 0.34) + g) / 3) * 3;
  px[i + 2] = Math.round((px[i + 2] * (1 - v * 0.3) + g) / 3) * 3;
}

// ---------- PNG encode + gate self-check ----------
const CRC_TABLE = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}
const raw = Buffer.alloc(H * (1 + W * 4));
const paeth = (a: number, b: number, c: number) => {
  const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
};
for (let y = 0; y < H; y++) {
  const row = y * W * 4, up = row - W * 4, out = y * (1 + W * 4);
  let bestType = 0, bestScore = Infinity;
  const cand = [Buffer.alloc(W * 4), Buffer.alloc(W * 4), Buffer.alloc(W * 4)];
  for (let i = 0; i < W * 4; i++) {
    const v = px[row + i], a = i >= 4 ? px[row + i - 4] : 0, b = y ? px[up + i] : 0, c = y && i >= 4 ? px[up + i - 4] : 0;
    cand[0][i] = (v - a) & 255; cand[1][i] = (v - b) & 255; cand[2][i] = (v - paeth(a, b, c)) & 255;
  }
  [1, 2, 4].forEach((type, k) => {
    let score = 0;
    for (const byte of cand[k]) score += byte < 128 ? byte : 256 - byte;
    if (score < bestScore) { bestScore = score; bestType = type; cand[k].copy(raw, out + 1); }
  });
  raw[out] = bestType;
}
const ihdr = Buffer.alloc(13);
ihdr.writeUInt32BE(W, 0); ihdr.writeUInt32BE(H, 4);
ihdr[8] = 8; ihdr[9] = 6; // 8-bit RGBA
const png = Buffer.concat([
  Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
  chunk("IHDR", ihdr),
  chunk("IDAT", deflateSync(raw, { level: 9 })),
  chunk("IEND", Buffer.alloc(0)),
]);
if (png.readUInt32BE(16) !== 1024 || png.readUInt32BE(20) !== 1024) throw new Error("gate: dimensions");
if (png.length > 1048576) throw new Error(`gate: ${png.length} bytes > 1 MiB`);
const outDir = process.env.MAKEFUN_OUTPUT_DIR || "/output";
mkdirSync(outDir, { recursive: true });
writeFileSync(join(outDir, "entry.png"), png);
console.log(`entry.png ${W}x${H} ${png.length} bytes -> ${join(outDir, "entry.png")}`);
