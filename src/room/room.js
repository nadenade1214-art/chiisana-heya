// 部屋の箱：床と、4面の壁（奥の壁には窓）。大きさはセーブデータから受け取る。
// 壁は面ごとにまとめてあり（group.userData.walls）、カメラの手前にくる面は main.js が隠す。
import * as THREE from 'three';
import { box, part, at, rbox, round, solidPart } from '../core/lowpoly.js';
import { floorShades, wallCorners } from './corners.js';

export const WALL_HEIGHT = 2.7;
export const WALL_THICKNESS = 0.15;
const FLOOR_THICKNESS = 0.25;

// 窓は奥の壁にある。左の壁から 2.35 の場所（部屋を広げても、家具との位置関係が変わらないように）。
const WINDOW_FROM_LEFT = 2.35;
/** その部屋の窓の位置と大きさ。x は部屋の中心からの位置。 */
export function windowOf(room) {
  return { x: -room.w / 2 + WINDOW_FROM_LEFT, y: 1.65, w: 1.6, h: 1.1 };
}

export function buildRoom(room, palette) {
  const { w, d } = room;
  const group = new THREE.Group();
  group.name = 'room';

  // 床：板を1枚ずつ張る。列ごとに2色を交互にし、板の継ぎ目は列ごとにずらす。
  // 板の角を少し丸めてあるので、板と板のあいだに細いみぞが見える。
  const rowCount = Math.round(d / 0.5);
  const rowDepth = d / rowCount;
  const BOARD = 1.7; // 板1枚の長さのめやす
  for (let i = 0; i < rowCount; i++) {
    const base = new THREE.Color(i % 2 ? palette.floorA : palette.floorB);
    const cuts = [-w / 2];
    for (let x = -w / 2 + BOARD * (0.35 + ((i * 0.618) % 1) * 0.65); x < w / 2 - 0.45; x += BOARD) cuts.push(x);
    cuts.push(w / 2);
    for (let k = 0; k < cuts.length - 1; k++) {
      // 板ごとに、ほんの少しだけ明るさを変える（3段階）。
      const tone = ((i * 7 + k * 5) % 3 - 1) * 0.012;
      const color = `#${base.clone().offsetHSL(0, 0, tone).getHexString()}`;
      const length = cuts[k + 1] - cuts[k];
      const board = rbox(length, FLOOR_THICKNESS, rowDepth, color, 0.012, { cast: false, roughness: 0.62, surface: 'board' });
      group.add(at(board, (cuts[k] + cuts[k + 1]) / 2, -FLOOR_THICKNESS / 2, -d / 2 + rowDepth * (i + 0.5)));
    }
  }

  // 奥の壁：窓の穴をあけた板を押し出して作る。
  const shape = new THREE.Shape();
  shape.moveTo(-w / 2 - WALL_THICKNESS, -FLOOR_THICKNESS);
  shape.lineTo(w / 2, -FLOOR_THICKNESS);
  shape.lineTo(w / 2, WALL_HEIGHT);
  shape.lineTo(-w / 2 - WALL_THICKNESS, WALL_HEIGHT);
  shape.closePath();
  const hole = new THREE.Path();
  const win = windowOf(room);
  const x0 = win.x - win.w / 2;
  const x1 = win.x + win.w / 2;
  const y0 = win.y - win.h / 2;
  const y1 = win.y + win.h / 2;
  hole.moveTo(x0, y0);
  hole.lineTo(x0, y1);
  hole.lineTo(x1, y1);
  hole.lineTo(x1, y0);
  hole.closePath();
  shape.holes.push(hole);
  const backWall = part(
    new THREE.ExtrudeGeometry(shape, { depth: WALL_THICKNESS, bevelEnabled: false }),
    palette.wall,
    { cast: false, surface: 'plaster' },
  );
  const H = WALL_HEIGHT + FLOOR_THICKNESS;
  const midY = (WALL_HEIGHT - FLOOR_THICKNESS) / 2;
  const T = WALL_THICKNESS;

  /** 壁の下の巾木（上に細い玉ぶち）と、上の回り縁。length = 長さ、(x, z) = 壁の内側の面、side = 左右の壁、inward = 部屋の中への向き */
  function mouldings(length, x, z, side, inward) {
    const strip = (high, thick, y, radius) => {
      const one = rbox(side ? thick : length, high, side ? length : thick, palette.trim, radius, { cast: false, roughness: 0.6 });
      const off = (thick / 2 - 0.005) * inward;
      return at(one, x + (side ? off : 0), y, z + (side ? 0 : off));
    };
    return [strip(0.125, 0.034, 0.0625, 0.008), strip(0.026, 0.05, 0.016, 0.012), strip(0.02, 0.046, 0.134, 0.01),
      strip(0.05, 0.034, WALL_HEIGHT - 0.03, 0.008), strip(0.02, 0.05, WALL_HEIGHT - 0.062, 0.01)];
  }

  /** 壁1面ぶんのまとまり。normal は、部屋の外へ向かう向き。 */
  const walls = [];
  const shades = floorShades(w, d);
  function wall(name, normal, ...parts) {
    const side = new THREE.Group();
    side.name = `wall:${name}`;
    side.add(...parts, ...shades[name]);
    group.add(side);
    walls.push({ name, normal: new THREE.Vector3(...normal), group: side });
  }

  // 奥の壁（窓つき。左奥の角も受けもつ）。
  wall('back', [0, 0, -1],
    at(backWall, 0, 0, -d / 2 - T),
    ...mouldings(w, 0, -d / 2, false, 1),
    buildWindowFrame(d, win, palette));
  // 左の壁。
  wall('left', [-1, 0, 0],
    at(box(T, H, d, palette.wall, { cast: false, surface: 'plaster' }), -w / 2 - T / 2, midY, 0),
    ...mouldings(d, -w / 2, 0, true, 1));
  // 手前の壁（左右の手前の角も受けもつ）。
  wall('front', [0, 0, 1],
    at(box(w + T * 2, H, T, palette.wall, { cast: false, surface: 'plaster' }), 0, midY, d / 2 + T / 2),
    ...mouldings(w, 0, d / 2, false, -1));
  // 右の壁（右奥の角も受けもつ）。
  wall('right', [1, 0, 0],
    at(box(T, H, d + T, palette.wall, { cast: false, surface: 'plaster' }), w / 2 + T / 2, midY, -T / 2),
    ...mouldings(d, w / 2, 0, true, -1));

  group.userData.walls = walls;
  group.userData.corners = wallCorners(w, d, WALL_HEIGHT);
  for (const corner of group.userData.corners) group.add(corner.group);
  return group;
}

function buildWindowFrame(d, win, palette) {
  const frame = new THREE.Group();
  frame.name = 'window';
  const zWall = -d / 2;
  const zMid = zWall - WALL_THICKNESS / 2;
  const { x, y, w, h } = win;

  // 枠と十字の桟（角を丸める）。
  const paint = { roughness: 0.55 };
  const deep = WALL_THICKNESS + 0.06;
  frame.add(at(rbox(w + 0.14, 0.08, deep, palette.trim, 0.02, paint), x, y + h / 2, zMid));
  frame.add(at(rbox(w + 0.14, 0.08, deep, palette.trim, 0.02, paint), x, y - h / 2, zMid));
  frame.add(at(rbox(0.08, h + 0.06, deep, palette.trim, 0.02, paint), x - w / 2, y, zMid));
  frame.add(at(rbox(0.08, h + 0.06, deep, palette.trim, 0.02, paint), x + w / 2, y, zMid));
  frame.add(at(rbox(0.045, h, 0.045, palette.trim, 0.012, paint), x, y, zMid));
  frame.add(at(rbox(w, 0.045, 0.045, palette.trim, 0.012, paint), x, y, zMid));

  // ガラスのすぐ内側の、細い枠（桟の根もとに段をつける）と、まんなかの留め金。
  const bead = 0.018;
  for (const sx of [-1, 1]) {
    for (const sy of [-1, 1]) {
      const [cx, cy] = [x + sx * (w / 4 + 0.001), y + sy * (h / 4 + 0.001)];
      const [pw, ph] = [w / 2 - 0.06, h / 2 - 0.06];
      for (const s of [-1, 1]) {
        frame.add(at(rbox(pw, bead, 0.026, palette.trim, 0.006, paint), cx, cy + s * (ph / 2 - bead / 2), zMid));
        frame.add(at(rbox(bead, ph, 0.026, palette.trim, 0.006, paint), cx + s * (pw / 2 - bead / 2), cy, zMid));
      }
    }
  }
  const brass = { roughness: 0.3 };
  const base = round(0.016, 0.016, 0.012, '#d2a957', brass);
  base.rotation.x = Math.PI / 2;
  const lever = rbox(0.014, 0.05, 0.012, '#d2a957', 0.005, brass);
  lever.rotation.z = 0.5;
  frame.add(at(base, x, y + 0.012, zMid + 0.028), at(lever, x - 0.01, y + 0.03, zMid + 0.036));
  frame.add(at(buildGlass(w, h), x, y, zMid - 0.004));

  // 窓台と、その下の受け。
  frame.add(at(rbox(w + 0.34, 0.05, 0.28, palette.trim, 0.022, paint), x, y - h / 2 - 0.05, zWall + 0.1));
  frame.add(at(rbox(w + 0.22, 0.03, 0.09, palette.trim, 0.012, paint), x, y - h / 2 - 0.085, zWall + 0.04));
  frame.add(at(rbox(w + 0.18, 0.09, 0.034, palette.trim, 0.01, paint), x, y - h / 2 - 0.14, zWall + 0.012));

  // カーテン（ひだのある布）とレール。布は、輪でレールに下げる。
  const rodY = y + h / 2 + 0.2;
  const rodZ = zWall + 0.085;
  for (const side of [-1, 1]) {
    const cx = x + side * (w / 2 + 0.13);
    const height = h + 0.32;
    frame.add(at(buildCurtain(CURTAIN, height, palette.curtain), cx, rodY - 0.034 - height / 2, rodZ));
    for (let i = 0; i < PLEATS; i++) {
      const ring = solidPart(new THREE.TorusGeometry(0.032, 0.0055, 8, 22), palette.woodDark, { roughness: 0.45 });
      ring.rotation.y = Math.PI / 2;
      frame.add(at(ring, cx + pleatAt(i) * CURTAIN * 0.9, rodY - 0.008, rodZ));
    }
    frame.add(at(rbox(0.026, 0.07, 0.02, palette.woodDark, 0.006, { roughness: 0.5 }), x + side * (w / 2 + 0.36), rodY, zWall + 0.008));
    const arm = round(0.011, 0.011, 0.08, palette.woodDark, { roughness: 0.5 });
    arm.rotation.x = Math.PI / 2;
    frame.add(at(arm, x + side * (w / 2 + 0.36), rodY, zWall + 0.045));
  }
  const rod = round(0.022, 0.022, w + 0.86, palette.woodDark, { roughness: 0.5 });
  rod.rotation.z = Math.PI / 2;
  frame.add(at(rod, x, rodY, rodZ));
  // レールのはしの飾り（首のくびれた玉）。
  const knob = [[0, -0.03], [0.024, -0.03], [0.027, -0.022], [0.018, -0.012], [0.018, -0.006], [0.036, 0.008], [0.043, 0.03], [0.036, 0.052], [0.016, 0.066], [0, 0.068]];
  for (const side of [-1, 1]) {
    const end = solidPart(new THREE.LatheGeometry(new THREE.SplineCurve(knob.map(([r, v]) => new THREE.Vector2(r, v))).getPoints(40).map((q) => new THREE.Vector2(Math.max(q.x, 0), q.y)), 32), palette.woodDark, { roughness: 0.5 });
    end.rotation.z = -side * Math.PI / 2;
    frame.add(at(end, x + side * (w / 2 + 0.43), rodY, rodZ));
  }
  return frame;
}

/** 窓ガラス。ななめの光のすじだけを、うっすら描く。 */
function buildGlass(w, h) {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 352;
  const c = canvas.getContext('2d');
  c.fillStyle = 'rgba(255,255,255,0.05)';
  c.fillRect(0, 0, 512, 352);
  for (const [at, width, alpha] of [[70, 62, 0.2], [148, 16, 0.16], [330, 84, 0.15], [432, 20, 0.12]]) {
    c.fillStyle = `rgba(255,255,255,${alpha})`;
    c.beginPath();
    c.moveTo(at + 90, 0); c.lineTo(at + 90 + width, 0); c.lineTo(at - 90 + width, 352); c.lineTo(at - 90, 352);
    c.fill();
  }
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  const material = new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, opacity: 0.75 });
  material.userData.own = true;
  material.addEventListener('dispose', () => map.dispose());
  const glass = new THREE.Mesh(new THREE.PlaneGeometry(w, h), material);
  glass.renderOrder = 30; // 外の景色と雨（sky.js）の手前
  glass.raycast = () => {};
  return glass;
}

const CURTAIN = 0.34; // カーテン1枚の幅
const PLEATS = 6;
/** i 番目のひだの山の場所（-0.5〜0.5） */
const pleatAt = (i) => (i + 0.5) / PLEATS - 0.5;

/** ひだのあるカーテン1枚（厚みのある布）。上は輪のところでつまんで寄せ、下へいくほど広がる。すそは折り返して縫ってある。 */
function buildCurtain(width, height, color) {
  const geometry = new THREE.BoxGeometry(width, height, 1, 96, 40, 1);
  const position = geometry.attributes.position;
  for (let i = 0; i < position.count; i++) {
    const u = position.getX(i) / width; // -0.5〜0.5
    const down = 0.5 - position.getY(i) / height; // 0 = 上　1 = 下
    const face = Math.sign(position.getZ(i));
    const wave = Math.cos((u * PLEATS + 0.5 + PLEATS / 2) * Math.PI * 2 + Math.PI); // 山 = 1
    const pinch = 1 - 0.45 * Math.exp(-(((down - 0.035) / 0.03) ** 2)); // 上のつまみ
    const sway = Math.sin(u * 5 + down * 3) * 0.006 * down;
    const hem = THREE.MathUtils.smoothstep(down, 0.918, 0.922);
    position.setZ(i, (wave > 0 ? wave ** 0.8 : -((-wave) ** 1.1)) * (0.017 + 0.015 * down) * pinch + sway + face * (0.0055 + 0.0035 * hem));
    position.setX(i, u * width * (0.9 + 0.17 * down + 0.012 * Math.sin(down * 9)));
  }
  geometry.computeVertexNormals();
  return solidPart(geometry, color, { roughness: 1, surface: 'curtain' });
}
