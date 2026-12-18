// 部屋の広さの段階。お店でベルを払うと、次の広さになる。
// 広げるときは、奥と左の壁の位置を変えず、手前と右に広がる（壁ぎわの家具が、壁から離れないように）。
import { CELL } from '../furniture/grid.js';
import { isWall, rehang } from '../furniture/wall.js';

export const ROOM_STEPS = [
  { size: 4, price: 0 },
  { size: 5, price: 300 },
  { size: 6, price: 600 },
];

/** いまより1つ広い段階。もう広げられないなら null。 */
export function nextRoomStep(room) {
  return ROOM_STEPS.find((step) => step.size > Math.max(room.w, room.d)) ?? null;
}

/** 床のマスの数を「8×8」の形で。 */
export const cellsText = (size) => `${Math.round(size / CELL)}×${Math.round(size / CELL)}マス`;

/** 部屋を広げる。家具は、奥と左の壁からの距離が変わらないように、いっしょにずらす。 */
export function expandRoom(state, step) {
  const growW = step.size - state.room.w;
  const growD = step.size - state.room.d;
  state.room.w = step.size;
  state.room.d = step.size;
  for (const item of state.furniture) {
    item.x -= growW / 2;
    item.z -= growD / 2;
    if (isWall(item) && !item.stored) rehang(item, state.room); // 手前と右の壁に掛けたものは、壁といっしょに動かす
  }
}
