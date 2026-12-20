// 模様替えをしていないときに、家具やキャラに触れる（動かさずに、ちょんとタップ）と、少しだけ反応する。
//   ランプ … 明かりをつける・消す　植物・サボテン … 葉がゆれる　布のもの … ふわっとしずむ　ほか … わずかにはずむ
//   キャラ … こちらを見る
import * as THREE from 'three';

const SLOP = 5; // これより動いたら、カメラを回す操作とみなす（ピクセル）
const HOLD = 450; // これより長く押していたら、タップとみなさない（ミリ秒）

/** 見えているか（カメラの手前の壁に掛けたものは、壁といっしょに隠れている）。 */
export function isShown(object) {
  for (let node = object; node; node = node.parent) if (!node.visible) return false;
  return true;
}

const FEEL = {
  none: { seconds: 0.1, move: () => {} }, // ラグ：反応しない
  sway: { seconds: 1.5, move: (o, k, s) => { o.rotation.z = 0.07 * k * Math.sin(s * 11); o.rotation.x = 0.03 * k * Math.sin(s * 8); } },
  soft: { seconds: 0.7, move: (o, k, s) => { const d = 0.055 * k * Math.cos(s * 13); o.scale.set(1 + d * 0.4, 1 - d, 1 + d * 0.4); } },
  still: { seconds: 0.01, move: () => {} }, // 動かないもの（窓：壁の穴とずれないように）
  hung: { seconds: 1.4, move: (o, k, s) => { o.rotation.z = 0.05 * k * Math.sin(s * 8); } }, // 壁に掛けたもの：左右にゆれる
  firm: { seconds: 0.4, move: (o, k, s) => { const d = 0.012 * k * Math.cos(s * 22); o.scale.set(1 + d * 0.4, 1 - d, 1 + d * 0.4); } },
};

/**
 * @param isFree      いま触れて反応してよいか（模様替え中は false）
 * @param onFurniture (家具のデータ) 家具に触れた
 * @param onCharacter (キャラ) キャラに触れた
 */
export function createTouch({ stage, getWorld, isFree, onFurniture, onCharacter }) {
  const canvas = stage.renderer.domElement;
  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  const point = new THREE.Vector3();
  const moving = new Map(); // 家具の id → 反応を始めてからの秒数
  let press = null;
  let fingers = 0;

  /** キャラの頭か体に当たっていれば、カメラからの距離を返す。 */
  function hitCharacter(character) {
    let best = null;
    for (const [part, up, radius] of [[character.parts.head, 0, 0.34], [character.parts.lean, 0.23, 0.24]]) {
      part.getWorldPosition(point);
      point.y += up;
      if (raycaster.ray.distanceToPoint(point) > radius) continue;
      const distance = point.clone().sub(raycaster.ray.origin).dot(raycaster.ray.direction) - radius;
      if (best === null || distance < best) best = distance;
    }
    return best;
  }

  function tap(event) {
    const rect = canvas.getBoundingClientRect();
    pointer.set(((event.clientX - rect.left) / rect.width) * 2 - 1, -((event.clientY - rect.top) / rect.height) * 2 + 1);
    raycaster.setFromCamera(pointer, stage.camera);
    const world = getWorld();

    let furniture = null;
    const hit = raycaster.intersectObject(world.furniture.group, true).find(({ object }) => isShown(object));
    for (let node = hit?.object; node; node = node.parent) {
      if (node.name.startsWith('furniture:')) furniture = node.name.slice('furniture:'.length);
    }
    for (const character of world.characters) {
      const distance = hitCharacter(character);
      if (distance !== null && (!hit || distance < hit.distance)) {
        onCharacter(character);
        return;
      }
    }
    const entry = world.furniture.byId.get(furniture);
    if (!entry) return;
    moving.set(furniture, 0);
    onFurniture(entry.item);
  }

  canvas.addEventListener('pointerdown', (event) => {
    fingers += 1;
    press = fingers === 1 && event.button === 0 && isFree() ? { x: event.clientX, y: event.clientY, at: performance.now() } : null;
  });
  canvas.addEventListener('pointermove', (event) => {
    if (press && Math.hypot(event.clientX - press.x, event.clientY - press.y) > SLOP) press = null;
  });
  canvas.addEventListener('pointerup', (event) => {
    fingers = Math.max(0, fingers - 1);
    if (press && performance.now() - press.at < HOLD && isFree()) tap(event);
    press = null;
  });
  canvas.addEventListener('pointercancel', () => {
    fingers = Math.max(0, fingers - 1);
    press = null;
  });

  stage.onFrame((dt) => {
    for (const [id, time] of moving) {
      const entry = getWorld().furniture.byId.get(id);
      const feel = FEEL[entry?.def.feel] ?? FEEL.firm;
      const next = time + dt;
      if (!entry || next >= feel.seconds) {
        if (entry) {
          entry.object.rotation.x = entry.object.rotation.z = 0;
          entry.object.scale.set(1, 1, 1);
        }
        moving.delete(id);
        continue;
      }
      feel.move(entry.object, (1 - next / feel.seconds) ** 2, next);
      moving.set(id, next);
    }
  });
}
