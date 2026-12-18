// 床のマス目。家具はマス目に合わせて置き、同じマスに2つは置けない。
//   1マス = 0.5（部屋 4×4 なら 8×8 マス）
//   家具が占めるマスは、カタログの cells [幅, 奥行き]（向きを変えると入れかわる）
//   ラグのような敷きもの（layer: 'floor'）は、家具の下に敷ける。敷きものどうしは重ねられない。
//   壁に掛けるものは、マス目ではなく壁の面の上に置く（wall.js）。下の関数は、どちらにも使える。
// 家具の位置（x, z）は、いままでどおり「占める場所のまんなか」。
import { CATALOG } from './catalog.js';
import { WALLS, coversWall, findWallSpot, isWall, rehang, wallCollides, wallOf } from './wall.js';

export const CELL = 0.5;
const QUARTER = Math.PI / 2;
const EPSILON = 0.001;
const tidy = (n) => Math.round(n * 1000) / 1000;

const known = (item) => Boolean(CATALOG[item.type]);
const layerOf = (item) => CATALOG[item.type]?.layer ?? 'furniture';

/** 向きを考えた、占めるマスの数 [x方向, z方向]。 */
export function footprint(item) {
  const [w, d] = CATALOG[item.type]?.cells ?? [1, 1];
  const sideways = Math.abs(Math.round((item.rot ?? 0) / QUARTER)) % 2 === 1;
  return sideways ? [d, w] : [w, d];
}

function snapAxis(center, cells, roomSize) {
  const size = cells * CELL;
  const min = -roomSize / 2;
  const max = Math.max(min, roomSize / 2 - size);
  const start = Math.min(max, Math.max(min, Math.round((center - size / 2) / CELL) * CELL));
  return tidy(start + size / 2);
}

/** いちばん近いマス目に合わせる。部屋からはみ出さないようにもする。 */
export function snapToGrid(item, room) {
  if (isWall(item)) {
    rehang(item, room);
    return;
  }
  const [w, d] = footprint(item);
  item.x = snapAxis(item.x, w, room.w);
  item.z = snapAxis(item.z, d, room.d);
}

function rect(item) {
  const [w, d] = footprint(item);
  return { x0: item.x - (w * CELL) / 2, x1: item.x + (w * CELL) / 2, z0: item.z - (d * CELL) / 2, z1: item.z + (d * CELL) / 2 };
}

/** ほかの家具と同じマスを使っているか。背の高い家具は、壁に掛けたものを隠す場所にも置けない。 */
export function collides(item, items, room) {
  if (isWall(item)) return wallCollides(item, items, room, rect);
  const a = rect(item);
  if (room && coversWall(item, items, room, a)) return true;
  const layer = layerOf(item);
  return items.some((other) => {
    if (other === item || other.stored || !known(other) || isWall(other) || layerOf(other) !== layer) return false;
    const b = rect(other);
    return a.x0 < b.x1 - EPSILON && b.x0 < a.x1 - EPSILON && a.z0 < b.z1 - EPSILON && b.z0 < a.z1 - EPSILON;
  });
}

/**
 * あいている場所のうち、near にいちばん近いところへ置く。
 * 壁に掛けるものは、near.walls の順に、壁のあいている所を探す（near.u・near.y があれば、そこに近い順）。
 *   near を省くと、いまの壁の、いまの場所に近い順。
 * @returns 置けたら true。あいている場所がなければ false（位置は変えない）。
 */
export function findFreeSpot(item, items, room, near = null) {
  if (isWall(item)) {
    const name = wallOf(item);
    const here = near ?? { walls: [name, ...Object.keys(WALLS).filter((one) => one !== name)], u: item[WALLS[name].along], y: item.y };
    return findWallSpot(item, items, room, rect, here.walls, here.u === undefined ? null : here);
  }
  near ??= { x: item.x, z: item.z };
  const [w, d] = footprint(item);
  const before = { x: item.x, z: item.z };
  let best = null;
  for (let x0 = -room.w / 2; x0 + w * CELL <= room.w / 2 + EPSILON; x0 += CELL) {
    for (let z0 = -room.d / 2; z0 + d * CELL <= room.d / 2 + EPSILON; z0 += CELL) {
      item.x = tidy(x0 + (w * CELL) / 2);
      item.z = tidy(z0 + (d * CELL) / 2);
      if (collides(item, items, room)) continue;
      const distance = Math.hypot(item.x - near.x, item.z - near.z);
      if (!best || distance < best.distance) best = { x: item.x, z: item.z, distance };
    }
  }
  item.x = best ? best.x : before.x;
  item.z = best ? best.z : before.z;
  return Boolean(best);
}

/**
 * 部屋じゅうの家具をマス目に合わせ、重なりをなくす（古いセーブデータを読むときに使う）。
 * 重なった家具は近くのあいている場所へ動かし、置き場所がなければ、しまう（データは消さない）。
 */
export function tidyLayout(state) {
  const room = state.room ?? { w: 4, d: 4 };
  const placed = [];
  for (const item of state.furniture ?? []) {
    if (item.stored || !known(item)) continue;
    snapToGrid(item, room);
    if (collides(item, placed, room) && !findFreeSpot(item, placed, room)) item.stored = true;
    else placed.push(item);
  }
}
