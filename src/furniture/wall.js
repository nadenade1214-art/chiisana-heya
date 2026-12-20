// 壁に掛ける家具（カタログの wall）。壁にもマス目（1マス 0.25。床の半分）があり、家具はマスに合わせて掛ける。
//   1つ = { x, z, rot, y }。rot でどの壁か決まり、x か z が壁にそった場所、y がまんなかの高さ。
//   ほかの壁のもの（窓とカーテンも、その1つ。furniture/window.js）、壁ぎわの家具（カタログの tall の高さまで）とは重ならない。
//   床の近くに掛けた、奥行きのあるもの（カタログの deep）の前は、キャラが歩かない（characters/life.js の readGrid）。
//   ただし、窓と床の家具は、重なってよい（前の版から、本棚やランプの上に窓が見える部屋があるので。窓を動かすときも、家具のうしろへ行ける）。
import { CATALOG } from './catalog.js';

export const WALL_CELL = 0.25;
const STEP = WALL_CELL;
const LOW = 0; // マス目のいちばん下の高さ（床から。前の版は 0.75 から上だけだった）
const HIGH = 2.5; // マス目のいちばん上の高さ
const NEAR = 0.25; // 壁とのすき間がこれより狭い家具は、壁ぎわとみなす
const EPSILON = 0.001;
const tidy = (n) => Math.round(n * 1000) / 1000;
const TURN = Math.PI * 2;

/** 壁。rot = 掛けたものの向き（部屋の内側を向く）、along = 壁にそった軸、out = 部屋のまんなかから見た向き */
export const WALLS = {
  back: { rot: 0, along: 'x', across: 'z', out: -1 },
  left: { rot: Math.PI / 2, along: 'z', across: 'x', out: -1 },
  front: { rot: Math.PI, along: 'x', across: 'z', out: 1 },
  right: { rot: Math.PI * 1.5, along: 'z', across: 'x', out: 1 },
};
export const isWall = (item) => Boolean(CATALOG[item.type]?.wall);
const PASS = 0.75; // 壁から出ている所がこれより低いと、その前は歩けない（体に当たる）
/** 壁に掛けたもの item が、前の床をふさぐか（奥行きがあって、低い所にあるもの）。 */
export const blocksFloor = (item) => {
  const deep = CATALOG[item.type]?.deep;
  return deep !== undefined && (item.y ?? PASS + deep) - deep < PASS - EPSILON;
};
/** 壁に掛けたものの、壁にそった範囲 [から, まで] */
export const wallSpan = (item) => {
  const u = item[WALLS[wallOf(item)].along];
  const half = CATALOG[item.type].wall[0] / 2;
  return [u - half, u + half];
};
export const wallOf = (item) => {
  const turn = (((item.rot ?? 0) % TURN) + TURN) % TURN;
  return Object.keys(WALLS).find((name) => Math.abs(WALLS[name].rot - turn) < 0.1) ?? 'back';
};
const lengthOf = (name, room) => (WALLS[name].along === 'x' ? room.w : room.d);
const depthOf = (name, room) => (WALLS[name].along === 'x' ? room.d : room.w);

/** 使うマスの数 [横, 縦] */
export const wallCells = (item) => CATALOG[item.type].wall.map((size) => Math.ceil((size - 0.001) / STEP));

/** 壁の上に、はみ出さずに掛けられる範囲 [左, 右, 下, 上]（まんなかの場所） */
export function wallRange(item, name, room) {
  const [w, h] = wallCells(item).map((n) => (n * STEP) / 2);
  const half = lengthOf(name, room) / 2;
  return [-half + w, half - w, LOW + h, HIGH - h];
}
/** 壁 name の、まんなかが u（壁にそった場所）・y（高さ）になるあたりのマスに掛ける。壁からはみ出さないようにする。 */
export function hang(item, name, u, y, room) {
  const [cw, ch] = wallCells(item);
  const { along, across, out, rot } = WALLS[name];
  const [left, right, low, high] = wallRange(item, name, room);
  const start = -lengthOf(name, room) / 2; // マス目は、壁のはしから始まる
  const snap = (n, cells, origin, min, max) => Math.min(max, Math.max(min, origin + (Math.round((n - origin) / STEP - cells / 2) + cells / 2) * STEP));
  item.rot = rot;
  item[along] = tidy(snap(u, cw, start, left, right));
  item[across] = tidy((out * depthOf(name, room)) / 2);
  item.y = tidy(snap(y, ch, LOW, low, high));
}
/** 壁 name のマス目の線。[u0, y0, u1, y1] の列。 */
export function wallGrid(name, room) {
  const half = lengthOf(name, room) / 2;
  const lines = new Map();
  for (let u = -half; u < half - EPSILON; u += STEP) {
    for (let y = LOW; y < HIGH - EPSILON; y += STEP) {
      for (const line of [[u, y, u + STEP, y], [u, y + STEP, u + STEP, y + STEP], [u, y, u, y + STEP], [u + STEP, y, u + STEP, y + STEP]]) lines.set(line.map(tidy).join(), line);
    }
  }
  return [...lines.values()];
}
/** いまの場所のまま、壁にくっつけ直す（部屋の広さが変わったとき）。 */
export function rehang(item, room) {
  const name = wallOf(item);
  hang(item, name, item[WALLS[name].along] ?? 0, item.y ?? 1.6, room);
}

function wallRect(item) {
  const [w, h] = CATALOG[item.type].wall;
  const u = item[WALLS[wallOf(item)].along];
  return [u - w / 2, u + w / 2, item.y - h / 2, item.y + h / 2];
}
const overlap = (a, b) => a[0] < b[1] - EPSILON && b[0] < a[1] - EPSILON && a[2] < b[3] - EPSILON && b[2] < a[3] - EPSILON;

/** 壁ぎわにある床の家具 floor が、壁 name のどこを隠すか。隠さなければ null。rect = 占める床 { x0, x1, z0, z1 } */
function hides(floor, name, room, rect) {
  const tall = CATALOG[floor.type]?.tall;
  if (!tall) return null;
  const { along, across, out } = WALLS[name];
  const wall = (out * depthOf(name, room)) / 2;
  const gap = out < 0 ? rect[`${across}0`] - wall : wall - rect[`${across}1`];
  return gap < NEAR ? [rect[`${along}0`], rect[`${along}1`], 0, tall] : null;
}

/**
 * 壁のもの item が、ほかと重なるか。
 * @param rectOf 床の家具の占める場所を返す関数（grid.js）
 */
export function wallCollides(item, items, room, rectOf) {
  const name = wallOf(item);
  const mine = wallRect(item);
  return items.some((other) => {
    if (other === item || other.stored || !CATALOG[other.type]) return false;
    if (isWall(other)) return wallOf(other) === name && overlap(mine, wallRect(other));
    if (CATALOG[item.type].fixed) return false; // 窓は、家具のうしろになってもよい
    const hidden = hides(other, name, room, rectOf(other));
    return Boolean(hidden) && overlap(mine, hidden);
  });
}
/** 床の家具 item が、壁に掛けたものを隠してしまうか。 */
export function coversWall(item, items, room, rect) {
  if (!CATALOG[item.type]?.tall) return false;
  return items.some((other) => {
    if (other.stored || !isWall(other) || CATALOG[other.type].fixed) return false;
    const hidden = hides(item, wallOf(other), room, rect);
    return Boolean(hidden) && overlap(hidden, wallRect(other));
  });
}

/** あいている場所に掛ける。walls = 試す壁の名前の順（見えている壁を先に）、near = { u, y } いちばん近い所を探す。掛けられたら true。 */
export function findWallSpot(item, items, room, rectOf, walls = Object.keys(WALLS), near = null) {
  const before = { x: item.x, z: item.z, rot: item.rot, y: item.y };
  const height = near?.y ?? CATALOG[item.type].hang ?? 1.6;
  for (const name of walls) {
    const size = lengthOf(name, room);
    const spots = [];
    for (let u = -size / 2; u <= size / 2 + EPSILON; u += STEP / 2) {
      for (let y = LOW; y <= HIGH + EPSILON; y += STEP / 2) spots.push([u, y, Math.abs(u - (near?.u ?? 0)) + Math.abs(y - height) * 1.4]);
    }
    spots.sort((a, b) => a[2] - b[2]);
    for (const [u, y] of spots) {
      hang(item, name, u, y, room);
      if (!wallCollides(item, items, room, rectOf)) return true;
    }
  }
  Object.assign(item, before);
  return false;
}
