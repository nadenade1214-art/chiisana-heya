// 本とノートの形。表紙2枚と背があり、あいだに紙の束が少し引っこんで入っている。机の上・棚の上・キャラの手もとで、同じものを使う。
import * as THREE from 'three';
import { at, rbox, solidPart } from './lowpoly.js';
import { dressSurface } from './surface.js';

const COVER = 0.006; // 表紙の厚み
let paper = null;
/** 紙の束。横から見ると、重なった紙の線が見える */
function pages(w, thick, d) {
  if (!paper) paper = dressSurface(new THREE.MeshStandardMaterial({ color: '#fbf5e4', roughness: 0.95 }), 'paper');
  const geometry = new THREE.BoxGeometry(w, thick, d);
  geometry.attributes.uv.array.fill(0.5); // 紙が重なる向き = y（surface.js の paper）
  const one = new THREE.Mesh(geometry, paper);
  one.castShadow = one.receiveShadow = true;
  return one;
}

/** 閉じて寝かせた本。原点は底のまんなか、背は左（-x）。w = 幅、thick = 厚み、d = 高さ（奥行き）。表紙には、細い枠と題の札 */
export function closedBook(w, thick, d, color, { title = true } = {}) {
  const g = new THREE.Group();
  const deep = `#${new THREE.Color(color).multiplyScalar(0.8).getHexString()}`;
  const paint = { roughness: 0.72 };
  g.add(at(rbox(w, COVER, d, color, 0.0028, paint), 0, COVER / 2, 0));
  g.add(at(rbox(w, COVER, d, color, 0.0028, paint), 0, thick - COVER / 2, 0));
  g.add(at(rbox(0.011, thick, d, color, 0.005, paint), -w / 2 + 0.003, thick / 2, 0)); // 丸い背
  g.add(at(rbox(0.004, 0.0016, d * 0.998, deep, 0.0006, { ...paint, cast: false }), -w / 2 + 0.017, thick, 0)); // 背ぎわのみぞ
  g.add(at(pages(w - 0.016, thick - COVER * 2, d - 0.014), -0.001, thick / 2, 0));
  for (const z of [-0.3, 0.3]) g.add(at(rbox(0.0125, thick * 0.94, 0.006, deep, 0.002, { ...paint, cast: false }), -w / 2 + 0.0022, thick / 2, z * d)); // 背の帯
  if (title) {
    g.add(at(rbox(w * 0.46, 0.0016, d * 0.16, '#fbf1da', 0.0007, { roughness: 0.9, cast: false }), w * 0.03, thick, -d * 0.17));
    g.add(at(rbox(w * 0.3, 0.0012, 0.004, deep, 0.0005, { roughness: 0.9, cast: false }), w * 0.03, thick + 0.0008, -d * 0.17));
  }
  return g;
}

/** 1ページの面。はしは紙の束に沿って丸く下がり、まんなか（のど）へ沈む。x = 0 がのど、side = 1 なら右ページ */
function leaf(w, d, thick, side, map) {
  const geometry = new THREE.PlaneGeometry(w, d, 20, 1);
  geometry.rotateX(-Math.PI / 2);
  const p = geometry.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const t = (p.getX(i) * side) / w + 0.5; // 0 = のど、1 = 外のはし
    p.setY(i, thick * (Math.min(1, Math.sin(Math.min(1, t / 0.3) * Math.PI / 2) * 1.06) - 0.12 * Math.max(0, t - 0.55)));
    p.setX(i, side * t * w);
  }
  geometry.computeVertexNormals();
  return solidPart(geometry, '#ffffff', { roughness: 0.95, cast: false, extra: { map } });
}
const drawn = new Map();
/** 紙に描く絵。name が同じなら、1度だけ描いて使い回す */
function sheet(name, draw) {
  if (!drawn.has(name)) {
    const canvas = document.createElement('canvas');
    canvas.width = 384;
    canvas.height = 512;
    const c = canvas.getContext('2d');
    c.fillStyle = '#fffdf6';
    c.fillRect(0, 0, 384, 512);
    draw(c);
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = 8;
    drawn.set(name, map);
  }
  return drawn.get(name);
}
const seeded = (n) => { const v = Math.sin(n * 127.1) * 43758.5453; return v - Math.floor(v); };
/** 手書きの字に見える、波うつ線 */
function scribble(c, x, y, length, seed, color) {
  c.strokeStyle = color;
  c.lineWidth = 3.4;
  c.lineCap = c.lineJoin = 'round';
  let at_ = x;
  for (let word = 0; at_ < x + length; word++) {
    const end = Math.min(x + length, at_ + 22 + seeded(seed + word) * 46);
    c.beginPath();
    c.moveTo(at_, y);
    for (let k = at_; k < end; k += 5) c.lineTo(k, y - 3 - seeded(seed + k) * 10);
    c.stroke();
    at_ = end + 11;
  }
}
/** ノートの紙：罫線と、余白の線と、書きかけの字 */
const ruled = (side) => sheet(`ruled${side}`, (c) => {
  c.fillStyle = '#bcd3e6';
  for (let y = 74; y < 500; y += 30) c.fillRect(18, y, 348, 2.4);
  c.fillStyle = '#eab2a8';
  c.fillRect(side < 0 ? 62 : 46, 0, 2.6, 512);
  const left = side < 0 ? 76 : 60;
  if (side < 0) c.fillStyle = 'rgba(246,210,122,0.75)', c.fillRect(left - 4, 49, 170, 24); // 見出しの蛍光ペン
  scribble(c, left, 68, 150, 3 + side, '#5a5560');
  for (let i = 1; i < (side < 0 ? 13 : 5); i++) if (i % 5) scribble(c, left, 68 + i * 30, 130 + seeded(i * 7 + side) * 150, i * 31 + side, '#6d6873');
});
/** 本の紙：活字の行と、小さな挿絵 */
const printed = (side) => sheet(`printed${side}`, (c) => {
  c.fillStyle = '#a9a198';
  for (let i = 0; i < 17; i++) {
    const y = 52 + i * 25;
    if (side > 0 && i > 2 && i < 10) continue;
    c.fillRect(44, y, (i % 6 === 5 ? 170 : 290) + seeded(i + side) * 8, 7);
  }
  if (side > 0) {
    c.fillStyle = '#dfe9dc';
    c.beginPath(); c.roundRect(44, 124, 296, 164, 10); c.fill();
    c.fillStyle = '#8fb58a';
    c.beginPath(); c.moveTo(44, 280); c.quadraticCurveTo(120, 190, 200, 246); c.quadraticCurveTo(270, 200, 340, 258); c.lineTo(340, 288); c.lineTo(44, 288); c.fill();
    c.fillStyle = '#eec06c';
    c.beginPath(); c.arc(276, 168, 19, 0, Math.PI * 2); c.fill();
  }
});

/** 日記帳の紙：日付、うすい罫、手書きの字。書き終えたページには、マスキングテープと小さな葉の絵 */
const journal = (side) => sheet(`journal${side}`, (c) => {
  c.fillStyle = '#ece2cf';
  for (let y = 96; y < 490; y += 34) c.fillRect(34, y, 316, 2);
  scribble(c, 40, 62, 96, 11 + side, '#b0785a'); // 日付
  for (let i = 0; i < (side < 0 ? 11 : 4); i++) if (i !== 5) scribble(c, 40, 90 + i * 34, 150 + seeded(i * 5 + side) * 150, i * 17 + side * 3, '#6d6873');
  if (side < 0) {
    c.save();
    c.translate(292, 44); c.rotate(-0.12);
    c.fillStyle = 'rgba(143,181,138,0.8)';
    c.fillRect(-52, -13, 104, 26);
    c.restore();
    // 葉の小枝
    c.strokeStyle = '#7fa37a'; c.lineWidth = 4; c.lineCap = 'round';
    c.beginPath(); c.moveTo(286, 300); c.quadraticCurveTo(300, 270, 322, 250); c.stroke();
    c.fillStyle = '#8fb58a';
    for (const [x, y, a] of [[294, 282, -0.9], [308, 264, 0.5], [322, 248, -0.6]]) { c.beginPath(); c.ellipse(x, y, 13, 6.5, a, 0, Math.PI * 2); c.fill(); }
  }
});
const SHEETS = { ruled, printed, journal };

/**
 * 開いた本・ノート。原点は底のまんなか、手前が +z。w = 片方のページの幅、d = 奥行き、thick = 紙の束の厚み
 * kind = 'ruled'（ノート）| 'printed'（本）| 'journal'（日記帳）。flip = 上下を返す（向かいに座る人から見る）
 */
export function openBook(w, d, thick, color, kind = 'ruled', { flip = false } = {}) {
  const g = new THREE.Group();
  g.add(at(rbox(w * 2 + 0.02, COVER, d + 0.018, color, 0.0028, { roughness: 0.72 }), 0, COVER / 2, 0));
  for (const side of [-1, 1]) {
    const block = pages(w - 0.004, thick * 0.86, d);
    g.add(at(block, side * (w / 2 + 0.002), COVER + thick * 0.4, 0));
    const face = leaf(w, d, thick, side, (SHEETS[kind] ?? ruled)(flip ? -side : side));
    if (flip) face.geometry.attributes.uv.array.forEach((v, i, all) => { all[i] = 1 - v; });
    g.add(at(face, 0, COVER + 0.0006, 0));
  }
  return g;
}
