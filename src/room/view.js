// 窓の外の景色の絵（山・丘・木・小さな家・雲・太陽の光）。どれも、このアプリの中で描く（画像ファイルは使わない）。
// 昼の色で描いておき、sky.js が時刻に合わせて暗く染める。夜は、家の窓に明かりがともる。
import * as THREE from 'three';

/** 空の板の大きさ（窓より少し大きい） */
export const VIEW = { w: 2.3, h: 1.7 };

/** pixels = 1 の長さを何ドットで描くか */
function picture(w, h, draw, pixels = 560) {
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(w * pixels);
  canvas.height = Math.round(h * pixels);
  const c = canvas.getContext('2d');
  c.translate(canvas.width / 2, canvas.height / 2);
  c.scale(pixels, -pixels); // まんなかが原点、上がプラス
  c.lineCap = c.lineJoin = 'round';
  draw(c);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  return map;
}

/** いつも同じ並びになる乱数（開くたびに景色が変わらないように） */
const dice = (seed) => () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
const fade = (c, top, bottom, y0, y1) => {
  const g = c.createLinearGradient(0, y0, 0, y1);
  g.addColorStop(0, top);
  g.addColorStop(1, bottom);
  return g;
};
const shape = (c, fill, ...points) => {
  c.fillStyle = fill;
  c.beginPath();
  points.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
  c.closePath();
  c.fill();
};
const dab = (c, x, y, rx, ry, turn, fill) => { c.fillStyle = fill; c.beginPath(); c.ellipse(x, y, rx, ry, turn, 0, Math.PI * 2); c.fill(); };
const pick = (tones, light) => tones[Math.max(0, Math.min(tones.length - 1, Math.floor(light * tones.length)))];

/** 丘の線。points = [x, y]… をなめらかに結ぶ。返り値は「x での高さ」 */
const ridgeLine = (points, rough = 0) => (x) => {
  let i = 0;
  while (i < points.length - 2 && x > points[i + 1][0]) i++;
  const [[ax, ay], [bx, by]] = [points[i], points[i + 1]];
  const t = Math.max(0, Math.min(1, (x - ax) / (bx - ax)));
  const wobble = Math.sin(x * 31) * 0.5 + Math.sin(x * 67 + 1.3) * 0.3 + Math.sin(x * 143 + 4) * 0.2;
  return ay + (by - ay) * t * t * (3 - 2 * t) + wobble * rough;
};
const STEPS = 260;
function hill(c, line, fill) {
  c.fillStyle = fill;
  c.beginPath();
  c.moveTo(-1.2, -1);
  for (let i = 0; i <= STEPS; i++) { const x = -1.2 + (i / STEPS) * 2.4; c.lineTo(x, line(x)); }
  c.lineTo(1.2, -1);
  c.closePath();
  c.fill();
}
/** 草の色むら。手前ほど大きく、まばらに */
function grass(c, rnd, line, depth, count, tones, size) {
  for (let i = 0; i < count; i++) {
    const x = -1.15 + rnd() * 2.3;
    const down = rnd() ** 1.3;
    c.globalAlpha = 0.16 + rnd() * 0.2;
    dab(c, x, line(x) - 0.004 - down * depth, size * (1.6 + down * 4), size * (0.35 + down * 0.6), -0.1 + rnd() * 0.2, pick(tones, rnd()));
  }
  c.globalAlpha = 1;
}

// 葉の色（暗い → 明るい）。光は右上から
const LEAVES = ['#33573f', '#446f4a', '#588653', '#719d5c', '#93b76b', '#b3cd80'];
const OLIVE = ['#42572f', '#5a713a', '#748a47', '#90a457', '#adbb6c', '#c8cf87'];
const NEEDLES = ['#25463d', '#30574a', '#3f6b56', '#548066', '#6e967a'];

/** 地面に落ちる、ぼんやりした影 */
function shadowOn(c, x, y, w) {
  c.save();
  c.translate(x, y);
  c.scale(1, 0.22);
  const g = c.createRadialGradient(0, 0, 0, 0, 0, w);
  g.addColorStop(0, 'rgba(32,56,44,0.5)');
  g.addColorStop(1, 'rgba(32,56,44,0)');
  c.fillStyle = g;
  c.fillRect(-w, -w, w * 2, w * 2);
  c.restore();
}

/** 葉のかたまり。小さな葉を、暗いものから明るいものへ重ねる */
function foliage(c, rnd, x, y, rx, ry, leaf, count, tones, lift = 0) {
  const leaves = [];
  for (let i = 0; i < count; i++) {
    const a = rnd() * Math.PI * 2;
    const r = Math.sqrt(rnd()) * (0.88 + rnd() * 0.2);
    const [nx, ny] = [Math.cos(a) * r, Math.sin(a) * r];
    leaves.push({ nx, ny, light: 0.4 + nx * 0.2 + ny * 0.36 + lift + (rnd() - 0.5) * 0.3 });
  }
  leaves.sort((a, b) => a.light - b.light);
  for (const { nx, ny, light } of leaves) {
    const s = leaf * (0.7 + rnd() * 0.6);
    dab(c, x + nx * rx, y + ny * ry, s, s * 0.62, rnd() * 3.14, pick(tones, light));
  }
}

/** 広葉樹。幹から枝が分かれ、葉のかたまりがいくつも重なる。h = 高さ */
function broadleaf(c, rnd, x, y, h, tones = LEAVES) {
  shadowOn(c, x - h * 0.1, y, h * 0.46);
  const lean = (rnd() - 0.5) * 0.06 * h;
  shape(c, '#5d4a3b', [x - 0.034 * h, y - 0.01 * h], [x - 0.016 * h, y + 0.2 * h], [x + lean - 0.01 * h, y + 0.55 * h], [x + lean + 0.01 * h, y + 0.55 * h], [x + 0.016 * h, y + 0.2 * h], [x + 0.036 * h, y - 0.01 * h]);
  shape(c, '#8d7159', [x + 0.008 * h, y], [x + 0.005 * h, y + 0.3 * h], [x + 0.014 * h, y + 0.3 * h], [x + 0.028 * h, y]);
  c.strokeStyle = '#5d4a3b';
  for (const [bx, by, w] of [[-0.2, 0.5, 0.02], [0.21, 0.52, 0.02], [-0.1, 0.68, 0.014], [0.1, 0.7, 0.014]]) {
    c.lineWidth = w * h;
    c.beginPath();
    c.moveTo(x, y + 0.24 * h);
    c.quadraticCurveTo(x + bx * 0.3 * h, y + 0.36 * h, x + bx * h, y + by * h);
    c.stroke();
  }
  const clumps = [[0, 0.82, 0.17], [-0.15, 0.72, 0.16], [0.16, 0.73, 0.16], [0.01, 0.65, 0.18], [-0.25, 0.54, 0.14], [0.26, 0.55, 0.14], [-0.1, 0.48, 0.15], [0.13, 0.47, 0.15]];
  for (const [px, py, r] of clumps) {
    const [jx, jy, k] = [(rnd() - 0.5) * 0.06, (rnd() - 0.5) * 0.05, 0.9 + rnd() * 0.25];
    foliage(c, rnd, x + (px + jx) * h + lean, y + (py + jy) * h, r * k * h, r * 0.82 * k * h, h * 0.02, 130, tones, (py - 0.62) * 0.3 + px * 0.2);
  }
}

/** 針葉樹。垂れた枝が段になって重なる */
function conifer(c, rnd, x, y, h) {
  shadowOn(c, x - h * 0.06, y, h * 0.26);
  shape(c, '#57483c', [x - 0.016 * h, y - 0.01 * h], [x, y + 0.9 * h], [x + 0.016 * h, y - 0.01 * h]);
  const rows = 13;
  for (let i = 0; i < rows; i++) {
    const t = i / (rows - 1);
    const reach = h * (0.205 * (1 - t) ** 0.85 + 0.008) * (0.86 + rnd() * 0.24);
    const top = y + h * (0.13 + 0.85 * t);
    for (const pass of [0, 1]) {
      for (let k = 0; k < 13; k++) {
        const side = -1 + (k / 12) * 2 + (rnd() - 0.5) * 0.12;
        const far = reach * (pass ? 0.82 : 1) * (0.8 + rnd() * 0.25);
        const light = (pass ? 0.5 : 0.12) + side * 0.22 + t * 0.12 + (rnd() - 0.5) * 0.25;
        c.strokeStyle = pick(NEEDLES, light);
        c.lineWidth = h * 0.017 * (1 - t * 0.55) * (pass ? 0.75 : 1);
        c.beginPath();
        c.moveTo(x + side * far * 0.1, top + h * (pass ? 0.018 : 0.008));
        c.quadraticCurveTo(x + side * far * 0.6, top - h * 0.004, x + side * far, top - h * (0.034 + 0.026 * Math.abs(side)) * (1 - t * 0.5));
        c.stroke();
      }
    }
  }
}

/** 低い茂み・生け垣 */
const bush = (c, rnd, x, y, r, tones = LEAVES) => foliage(c, rnd, x, y + r * 0.5, r, r * 0.66, Math.max(0.0028, r * 0.12), 70, tones);

// 家。ななめ前から見た形：左に長い壁、右に三角の妻壁（日の当たる側）。場所・大きさ・屋根の色・壁の色
const HOMES = [
  { x: 0.3, y: -0.345, s: 1.35, roof: ['#8f4a3a', '#a85c48', '#bd7159'], wall: ['#d8c8ab', '#f3e7cf'] },
  { x: -0.47, y: -0.318, s: 1.0, roof: ['#56616f', '#67747f', '#7d8a94'], wall: ['#c9c3b4', '#ebe5d6'] },
  { x: 0.56, y: -0.318, s: 0.92, roof: ['#76543e', '#8c674c', '#a27b5d'], wall: ['#cdb894', '#ead9b8'] },
];
/** 家の窓。[四すみ] を返す（長い壁に2つ、妻壁に1つ） */
const panesOf = () => [
  ...[-0.066, -0.006].map((x) => [[x, 0.02], [x + 0.017, 0.02], [x + 0.017, 0.041], [x, 0.041]]),
  [[0.0385, 0.026], [0.0535, 0.0305], [0.0535, 0.0515], [0.0385, 0.048]],
];
const onHome = (c, one, draw) => { c.save(); c.translate(one.x, one.y); c.scale(one.s, one.s); draw(); c.restore(); };

function home(c, rnd, one) {
  shadowOn(c, one.x - 0.035 * one.s, one.y + 0.002, 0.125 * one.s);
  onHome(c, one, () => {
    const [shade, sunny] = one.wall;
    // 煙突（屋根の向こう側から立つ）
    shape(c, '#86644f', [-0.044, 0.08], [-0.028, 0.08], [-0.028, 0.124], [-0.044, 0.124]);
    shape(c, '#a98468', [-0.028, 0.08], [-0.021, 0.083], [-0.021, 0.126], [-0.028, 0.124]);
    shape(c, '#6c5140', [-0.047, 0.122], [-0.019, 0.125], [-0.019, 0.13], [-0.047, 0.128]);
    // 壁と土台
    shape(c, shade, [-0.085, 0], [0.025, 0], [0.025, 0.055], [-0.085, 0.055]);
    shape(c, sunny, [0.025, 0], [0.07, 0.013], [0.07, 0.064], [0.0475, 0.103], [0.025, 0.055]);
    shape(c, '#9b9184', [-0.086, -0.004], [0.025, -0.004], [0.025, 0.006], [-0.086, 0.006]);
    shape(c, '#b7ad9d', [0.025, -0.004], [0.0705, 0.009], [0.0705, 0.018], [0.025, 0.006]);
    // 軒の下の影
    c.fillStyle = fade(c, 'rgba(70,55,50,0.55)', 'rgba(70,55,50,0)', 0.054, 0.038);
    c.fillRect(-0.085, 0.036, 0.11, 0.019);
    // 戸
    shape(c, '#6d4b36', [-0.037, 0], [-0.018, 0], [-0.018, 0.036], [-0.037, 0.036]);
    shape(c, '#8a6247', [-0.0345, 0.003], [-0.0205, 0.003], [-0.0205, 0.0335], [-0.0345, 0.0335]);
    dab(c, -0.0225, 0.017, 0.0012, 0.0012, 0, '#d8b56a');
    // 窓：枠・ガラス・十字の桟
    for (const [a, b, d, e] of panesOf()) {
      const grow = 0.003;
      shape(c, '#fbf6ea', [a[0] - grow, a[1] - grow], [b[0] + grow, b[1] - grow], [d[0] + grow, d[1] + grow], [e[0] - grow, e[1] + grow]);
      shape(c, '#54697a', a, b, d, e);
      shape(c, '#8fa9b8', [a[0], a[1] + 0.008], [d[0], d[1] - 0.004], d, e);
      c.strokeStyle = '#fbf6ea';
      c.lineWidth = 0.0016;
      c.beginPath();
      c.moveTo((a[0] + b[0]) / 2, (a[1] + b[1]) / 2); c.lineTo((d[0] + e[0]) / 2, (d[1] + e[1]) / 2);
      c.moveTo(a[0], (a[1] + e[1]) / 2); c.lineTo(b[0], (b[1] + d[1]) / 2);
      c.stroke();
    }
    // 屋根：瓦を1段ずつ、色を少しずつ変えて
    const ROWS = 8;
    for (let r = 0; r < ROWS; r++) {
      const at = (v) => ({ y: 0.047 + v * 0.06, l: -0.096 + v * 0.016, r: 0.0235 + v * 0.026 });
      const [p, q] = [at(r / ROWS), at((r + 1.15) / ROWS)];
      const tiles = 17;
      for (let k = 0; k < tiles; k++) {
        const [u, v] = [(k + (r % 2) * 0.5) / tiles, (k + 1 + (r % 2) * 0.5) / tiles].map((z) => Math.min(1, z));
        const X = (row, z) => row.l + (row.r - row.l) * z;
        shape(c, pick(one.roof, 0.25 + (r / ROWS) * 0.35 + rnd() * 0.4), [X(p, u), p.y], [X(p, v), p.y], [X(q, v), q.y], [X(q, u), q.y]);
      }
      c.strokeStyle = 'rgba(40,24,20,0.28)';
      c.lineWidth = 0.0011;
      c.beginPath(); c.moveTo(p.l, p.y); c.lineTo(p.r, p.y); c.stroke();
    }
    // 破風板と棟
    c.strokeStyle = '#f7efdf';
    c.lineWidth = 0.0045;
    c.beginPath(); c.moveTo(0.0225, 0.046); c.lineTo(0.0485, 0.1065); c.lineTo(0.076, 0.056); c.stroke();
    c.strokeStyle = one.roof[0];
    c.lineWidth = 0.004;
    c.beginPath(); c.moveTo(-0.08, 0.1085); c.lineTo(0.0485, 0.1095); c.stroke();
  });
  for (const [dx, r] of [[-0.092, 0.017], [-0.052, 0.01], [0.012, 0.011], [0.079, 0.016]]) bush(c, rnd, one.x + dx * one.s, one.y - 0.006 * one.s, r * one.s);
}

/** 遠くの山と森。空にとけるように、下を淡くする */
export const farView = () => picture(VIEW.w, VIEW.h, (c) => {
  const rnd = dice(11);
  const peaks = ridgeLine([[-1.2, -0.16], [-0.86, -0.02], [-0.6, -0.12], [-0.3, 0.02], [0.02, -0.13], [0.3, -0.07], [0.5, -0.03], [0.86, -0.17], [1.2, -0.1]], 0.011);
  hill(c, peaks, fade(c, '#8ea9c2', '#cbdbe0', 0.02, -0.36));
  // 山ひだ：尾根から下りる、ゆるい面。右からの光で、右の斜面が明るい
  for (let i = 0; i < 46; i++) {
    const x = -1.15 + rnd() * 2.3;
    const top = peaks(x);
    const tall = 0.06 + rnd() * 0.1;
    const wide = 0.07 + rnd() * 0.09;
    const way = rnd() < 0.5 ? -1 : 1;
    const g = c.createLinearGradient(0, top, 0, top - tall);
    const tone = way > 0 ? '226,234,236' : '92,122,156';
    g.addColorStop(0, `rgba(${tone},0.17)`);
    g.addColorStop(1, `rgba(${tone},0)`);
    shape(c, g, [x, top - 0.002], [x + way * wide, peaks(x + way * wide) - 0.004], [x + way * wide * 1.9, top - tall], [x + way * wide * 0.5, top - tall]);
  }
  // 森の山
  const woods = ridgeLine([[-1.2, -0.27], [-0.75, -0.17], [-0.3, -0.26], [0.1, -0.2], [0.62, -0.25], [1.2, -0.17]], 0.004);
  hill(c, woods, fade(c, '#789d94', '#b4cfba', -0.17, -0.42));
  for (let i = 0; i < 2600; i++) {
    const x = -1.15 + rnd() * 2.3;
    const down = rnd() ** 1.5 * 0.2;
    c.globalAlpha = 0.5 * (1 - down / 0.21);
    dab(c, x, woods(x) - down + 0.003, 0.0065, 0.0085, 0, pick(['#5f877f', '#6d958a', '#7fa595', '#97b8a2'], rnd()));
  }
  c.globalAlpha = 1;
}, 600);

/** 手前の丘・木・家 */
export const nearView = () => picture(VIEW.w, VIEW.h, (c) => {
  const rnd = dice(29);
  // まんなかの丘：畑と牧草地、生け垣
  const middle = ridgeLine([[-1.2, -0.27], [-0.6, -0.295], [-0.1, -0.36], [0.35, -0.325], [0.8, -0.285], [1.2, -0.32]]);
  hill(c, middle, fade(c, '#a9c189', '#82a866', -0.27, -0.6));
  for (const [x, w, color] of [[-0.95, 0.24, '#c9c583'], [-0.22, 0.2, '#b9c57f'], [0.03, 0.17, '#94b06a'], [0.8, 0.22, '#cfc78a']]) { // 畑のうね
    c.globalAlpha = 0.6;
    for (let k = 0; k < 9; k++) {
      c.strokeStyle = k % 2 ? color : '#9aa867';
      c.lineWidth = 0.004;
      c.beginPath();
      for (let i = 0; i <= 12; i++) { const px = x + (i / 12) * w + k * 0.006; c.lineTo(px, middle(px) - 0.016 - k * 0.006); }
      c.stroke();
    }
    c.globalAlpha = 1;
  }
  grass(c, rnd, middle, 0.2, 900, ['#7a9d5e', '#8fb06e', '#a6c07f', '#bccd90'], 0.005);
  for (const [from, to, drop] of [[-1.15, -0.64, 0.012], [-0.2, 0.14, 0.01], [0.7, 1.15, 0.012]]) for (let x = from; x < to; x += 0.017) bush(c, rnd, x, middle(x) - drop, 0.011 + rnd() * 0.005);

  const ground = (x, drop = 0.012) => [x, middle(x) - drop];
  for (const [x, h] of [[-0.69, 0.15], [-0.635, 0.19], [0.1, 0.15], [0.155, 0.2], [0.66, 0.2], [0.715, 0.16]]) conifer(c, rnd, ...ground(x), h);
  for (const [x, h, tones] of [[-0.9, 0.17], [-0.79, 0.14, OLIVE], [-0.33, 0.15], [-0.25, 0.12, OLIVE], [0.44, 0.17], [0.85, 0.19, OLIVE], [0.98, 0.17]]) broadleaf(c, rnd, ...ground(x), h, tones);
  for (const one of HOMES) home(c, rnd, one);

  // 手前の丘と、家へ続く小道
  const front = ridgeLine([[-1.2, -0.45], [-0.55, -0.4], [0, -0.48], [0.5, -0.53], [1.2, -0.43]]);
  hill(c, front, fade(c, '#8fb067', '#5f8a4c', -0.4, -0.85));
  grass(c, rnd, front, 0.36, 2600, ['#567f45', '#6b9552', '#82a860', '#9dbb70'], 0.0055);
  for (const [width, color] of [[0.034, '#8f9a62'], [0.026, '#cdb88b'], [0.012, '#dfcda2']]) {
    c.strokeStyle = color;
    c.lineWidth = width;
    c.beginPath();
    c.moveTo(-0.34, -0.86);
    c.bezierCurveTo(-0.12, -0.7, 0.3, -0.66, 0.17, -0.505);
    c.stroke();
  }
  for (let i = 0; i < 420; i++) { // 草の葉
    const x = -1.12 + rnd() * 2.24;
    const down = rnd();
    const y = front(x) - down * 0.32;
    const tall = 0.008 + down * 0.016;
    c.strokeStyle = pick(['#50793f', '#6c9650', '#8db064', '#a9c578'], rnd());
    c.lineWidth = 0.0014 + down * 0.0012;
    c.beginPath(); c.moveTo(x, y); c.quadraticCurveTo(x, y + tall * 0.6, x + (rnd() - 0.4) * tall, y + tall); c.stroke();
  }
  // 木の柵
  for (let i = 0; i < 9; i++) {
    const x = -0.5 + i * 0.062;
    const y = front(x) - 0.004;
    if (i < 8) for (const up of [0.012, 0.024]) {
      c.strokeStyle = '#a58a6b';
      c.lineWidth = 0.0034;
      c.beginPath(); c.moveTo(x, y + up); c.lineTo(x + 0.062, front(x + 0.062) - 0.004 + up); c.stroke();
    }
    shape(c, '#7f6850', [x - 0.0032, y - 0.008], [x + 0.0032, y - 0.008], [x + 0.0032, y + 0.033], [x - 0.0032, y + 0.033]);
    shape(c, '#b79c7c', [x + 0.0006, y - 0.008], [x + 0.0032, y - 0.008], [x + 0.0032, y + 0.033], [x + 0.0006, y + 0.033]);
  }
  for (const [x, h, tones] of [[-0.82, 0.36], [-0.6, 0.27, OLIVE], [0.66, 0.3], [0.86, 0.38, OLIVE]]) broadleaf(c, rnd, x, front(x) - 0.02, h, tones);
  for (let i = 0; i < 70; i++) { // 草むらの小さな花
    const x = -1.1 + rnd() * 2.2;
    const y = front(x) - 0.04 - rnd() * 0.26;
    dab(c, x, y, 0.0036, 0.0028, 0, ['#f5efdc', '#e9c765', '#dba59a', '#c3b4dc'][i % 4]);
  }
}, 900);

/** 夜にともる、家の窓。まわりの壁と地面も、ほんのり照らす */
export const homeLights = () => picture(VIEW.w, VIEW.h, (c) => {
  for (const one of HOMES) onHome(c, one, () => {
    panesOf().forEach(([a, b, d, e], i) => {
      const [mx, my] = [(a[0] + d[0]) / 2, (a[1] + d[1]) / 2];
      const glow = c.createRadialGradient(mx, my, 0, mx, my, 0.05);
      glow.addColorStop(0, 'rgba(255,190,104,0.5)');
      glow.addColorStop(0.4, 'rgba(255,180,96,0.16)');
      glow.addColorStop(1, 'rgba(255,180,96,0)');
      c.fillStyle = glow;
      c.fillRect(mx - 0.05, my - 0.05, 0.1, 0.1);
      shape(c, i === 1 ? '#f0b469' : '#ffd48a', a, b, d, e);
      shape(c, 'rgba(255,241,200,0.7)', [a[0] + 0.003, a[1] + 0.003], [b[0] - 0.003, b[1] + 0.003], [d[0] - 0.003, (b[1] + d[1]) / 2], [e[0] + 0.003, (a[1] + e[1]) / 2]);
      c.strokeStyle = 'rgba(110,74,48,0.85)'; // 桟は影になる
      c.lineWidth = 0.0016;
      c.beginPath();
      c.moveTo((a[0] + b[0]) / 2, (a[1] + b[1]) / 2); c.lineTo((d[0] + e[0]) / 2, (d[1] + e[1]) / 2);
      c.moveTo(a[0], (a[1] + e[1]) / 2); c.lineTo(b[0], (b[1] + d[1]) / 2);
      c.stroke();
    });
  });
}, 900);

/** 雲。ふちのやわらかい湯気を重ね、上を明るく、底に陰をつける */
export const cloudPicture = (puffs, seed = 5) => picture(0.62, 0.3, (c) => {
  const rnd = dice(seed);
  const soft = (x, y, r, rgb, alpha) => {
    const g = c.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, `rgba(${rgb},${alpha})`);
    g.addColorStop(0.55, `rgba(${rgb},${alpha * 0.62})`);
    g.addColorStop(1, `rgba(${rgb},0)`);
    c.fillStyle = g;
    c.fillRect(x - r, y - r, r * 2, r * 2);
  };
  for (const [x, y, r] of puffs) for (let i = 0; i < 26; i++) {
    const a = rnd() * Math.PI * 2;
    const far = Math.sqrt(rnd()) * r * 0.8;
    const [px, py] = [x + Math.cos(a) * far, Math.max(-0.058 + rnd() * 0.012, y + Math.sin(a) * far * 0.85)];
    const up = (py + 0.06) / 0.14;
    soft(px, py, r * (0.3 + rnd() * 0.3), up > 0.35 ? '255,255,255' : '214,224,235', 0.42);
  }
  c.globalCompositeOperation = 'source-atop';
  c.fillStyle = fade(c, 'rgba(150,176,204,0)', 'rgba(150,176,204,0.6)', 0.02, -0.085);
  c.fillRect(-0.31, -0.15, 0.62, 0.3);
});
export const CLOUDS = [
  [[-0.19, -0.035, 0.05], [-0.11, 0.0, 0.07], [-0.01, 0.03, 0.085], [0.09, 0.005, 0.068], [0.17, -0.03, 0.048]],
  [[-0.15, -0.03, 0.045], [-0.06, 0.01, 0.068], [0.04, -0.005, 0.06], [0.12, -0.035, 0.042]],
];
/** 雨の日の、けむった空気（下ほど濃い） */
export const hazePicture = () => picture(0.1, VIEW.h, (c) => {
  const g = c.createLinearGradient(0, 0.3, 0, -0.75);
  g.addColorStop(0, 'rgba(255,255,255,0)');
  g.addColorStop(0.45, 'rgba(255,255,255,0.85)');
  g.addColorStop(1, 'rgba(255,255,255,0.35)');
  c.fillStyle = g;
  c.fillRect(-1, -1, 2, 2);
}, 200);
/** 太陽や月のまわりの、ぼんやりした光 */
export const haloPicture = () => picture(1, 1, (c) => {
  const g = c.createRadialGradient(0, 0, 0.1, 0, 0, 0.5);
  g.addColorStop(0, 'rgba(255,255,255,0.75)');
  g.addColorStop(0.4, 'rgba(255,255,255,0.24)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  c.fillStyle = g;
  c.fillRect(-0.5, -0.5, 1, 1);
});
/** 月。ふちがわずかに暗く、うすい海の模様がにじむ */
export const moonPicture = () => picture(0.3, 0.3, (c) => {
  const body = c.createRadialGradient(0.02, 0.02, 0.02, 0, 0, 0.147);
  body.addColorStop(0, '#fffdf2');
  body.addColorStop(0.7, '#f5f0dc');
  body.addColorStop(1, '#ddd6c2');
  dab(c, 0, 0, 0.146, 0.146, 0, body);
  c.globalCompositeOperation = 'source-atop';
  const rnd = dice(3);
  for (const [x, y, r] of [[-0.06, 0.045, 0.07], [-0.085, -0.015, 0.06], [-0.02, 0.075, 0.05], [0.03, 0.035, 0.045], [-0.045, -0.05, 0.055], [0.075, 0.03, 0.03], [0.01, -0.005, 0.05]]) for (let i = 0; i < 7; i++) {
    const [px, py, pr] = [x + (rnd() - 0.5) * r, y + (rnd() - 0.5) * r, r * (0.5 + rnd() * 0.5)];
    const g = c.createRadialGradient(px, py, 0, px, py, pr);
    g.addColorStop(0, 'rgba(146,146,158,0.1)');
    g.addColorStop(1, 'rgba(150,150,160,0)');
    c.fillStyle = g;
    c.fillRect(px - pr, py - pr, pr * 2, pr * 2);
  }
}, 900);
