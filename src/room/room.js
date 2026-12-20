// 部屋の箱：床と、4面の壁。大きさはセーブデータから受け取る。
// 壁は面ごとにまとめてあり（group.userData.walls）、カメラの手前にくる面は main.js が隠す。
// 窓は家具の1つ（furniture/window.js）。窓のある壁には、group.userData.cut(opening) で穴をあける（窓を動かすたびに、あけ直す）。
import * as THREE from 'three';
import { part, at, rbox } from '../core/lowpoly.js';
import { floorShades, wallCorners } from './corners.js';

export const WALL_HEIGHT = 2.7;
export const WALL_THICKNESS = 0.15;
const FLOOR_THICKNESS = 0.25;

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

  // 壁の板：(s, 高さ) の板を押し出して、面ごとに回して置く。s は壁にそった場所。窓のある壁には穴をあける。
  const T = WALL_THICKNESS;
  const SLABS = {
    back: { from: -w / 2 - T, to: w / 2, rot: 0, at: [0, -d / 2 - T], s: (o) => o.x }, // 左奥の角も受けもつ
    left: { from: -d / 2, to: d / 2, rot: Math.PI / 2, at: [-w / 2 - T, 0], s: (o) => -o.z },
    front: { from: -w / 2 - T, to: w / 2 + T, rot: Math.PI, at: [0, d / 2 + T], s: (o) => -o.x }, // 左右の手前の角も受けもつ
    right: { from: -d / 2 - T, to: d / 2, rot: Math.PI * 1.5, at: [w / 2 + T, 0], s: (o) => o.z }, // 右奥の角も受けもつ
  };
  /** 壁 name の板の形。opening = 窓 { wall, x, z, y, w, h }（ガラスのまんなかと大きさ）。この壁になければ穴なし */
  function slabGeometry(name, opening) {
    const { from, to, s } = SLABS[name];
    const shape = new THREE.Shape();
    shape.moveTo(from, -FLOOR_THICKNESS);
    shape.lineTo(to, -FLOOR_THICKNESS);
    shape.lineTo(to, WALL_HEIGHT);
    shape.lineTo(from, WALL_HEIGHT);
    shape.closePath();
    if (opening?.wall === name) {
      const c = s(opening);
      // 穴は、壁の形の内側におさめる（はしや床にかかると、面がくずれる）。おさまらないほど外なら、あけない。
      const EDGE = 0.04;
      const [x0, x1] = [Math.max(c - opening.w / 2, Math.min(from, to) + EDGE), Math.min(c + opening.w / 2, Math.max(from, to) - EDGE)];
      const [y0, y1] = [Math.max(opening.y - opening.h / 2, EDGE), Math.min(opening.y + opening.h / 2, WALL_HEIGHT - EDGE)];
      if (x1 - x0 < 0.1 || y1 - y0 < 0.1) return new THREE.ExtrudeGeometry(shape, { depth: T, bevelEnabled: false });
      const hole = new THREE.Path();
      hole.moveTo(x0, y0);
      hole.lineTo(x0, y1);
      hole.lineTo(x1, y1);
      hole.lineTo(x1, y0);
      hole.closePath();
      shape.holes.push(hole);
    }
    return new THREE.ExtrudeGeometry(shape, { depth: T, bevelEnabled: false });
  }
  const slabs = {};
  for (const [name, one] of Object.entries(SLABS)) {
    const slab = part(slabGeometry(name, null), palette.wall, { cast: false, surface: 'plaster' });
    slab.name = `wall-slab:${name}`;
    slab.position.set(one.at[0], 0, one.at[1]);
    slab.rotation.y = one.rot;
    slabs[name] = slab;
  }
  /** 窓の穴を、opening の場所にあけ直す（null なら、どの壁もふさぐ）。前と同じ壁は作り直さない。 */
  let holed = null;
  function cut(opening) {
    for (const name of new Set([holed?.wall, opening?.wall])) {
      if (!name) continue;
      slabs[name].geometry.dispose();
      slabs[name].geometry = slabGeometry(name, opening);
    }
    holed = opening ? { ...opening } : null;
  }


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

  wall('back', [0, 0, -1], slabs.back, ...mouldings(w, 0, -d / 2, false, 1));
  wall('left', [-1, 0, 0], slabs.left, ...mouldings(d, -w / 2, 0, true, 1));
  wall('front', [0, 0, 1], slabs.front, ...mouldings(w, 0, d / 2, false, -1));
  wall('right', [1, 0, 0], slabs.right, ...mouldings(d, w / 2, 0, true, -1));

  group.userData.walls = walls;
  group.userData.cut = cut;
  group.userData.corners = wallCorners(w, d, WALL_HEIGHT);
  for (const corner of group.userData.corners) group.add(corner.group);
  return group;
}
