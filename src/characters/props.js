// 歩き回っているときに、キャラが手に持つもの（じょうろ・ほうき・本）。使うときだけ見せる。
import * as THREE from 'three';
import { closedBook } from '../core/book.js';
import { rbox, round, solidPart, at } from '../core/lowpoly.js';

/** じょうろ。右手の先につける。注ぎ口は +z。 */
function buildCan() {
  const g = new THREE.Group();
  g.add(at(round(0.052, 0.06, 0.09, '#8fb3a6', { roughness: 0.45 }), 0, -0.05, 0));
  const spout = round(0.011, 0.016, 0.12, '#8fb3a6', { roughness: 0.45 });
  spout.rotation.x = 0.95;
  g.add(at(spout, 0, -0.03, 0.095));
  const rose = round(0.022, 0.013, 0.016, '#7aa093', { roughness: 0.45 });
  rose.rotation.x = 0.95;
  rose.name = 'can-rose'; // 注ぎ口の先（水やりの腕の高さを決めるときに見る）
  g.add(at(rose, 0, 0.007, 0.147));
  const handle = solidPart(new THREE.TorusGeometry(0.042, 0.008, 8, 18, Math.PI), '#7aa093', { roughness: 0.45 });
  handle.rotation.y = Math.PI / 2;
  g.add(at(handle, 0, -0.008, 0));
  return g;
}

const STICK_FROM = 0.12; // 柄の下のはし（穂先から）
const STICK_OVER = 0.07; // 両手のまんなかから、柄が上へ出る長さ

/** ほうき。原点は穂先（床につくところ）、柄は +y。柄の長さは持つ手に合わせて変える（userData.stick）。 */
function buildBroom() {
  const g = new THREE.Group();
  const stick = round(0.012, 0.012, 1, '#b9824f', { roughness: 0.6, surface: null });
  g.userData.stick = stick;
  g.add(stick);
  g.add(at(round(0.03, 0.05, 0.06, '#c8684f', { roughness: 0.9 }), 0, 0.13, 0));
  const straw = round(0.045, 0.085, 0.11, '#e3c27c', { roughness: 1 });
  straw.scale.z = 0.55;
  g.add(at(straw, 0, 0.055, 0));
  return g;
}

/** 閉じた本。左手でかかえる（立てて持つので、寝かせた形を起こす。表紙は外、背は手のほう）。 */
function buildBook(color) {
  const g = new THREE.Group();
  const book = closedBook(0.135, 0.036, 0.18, color);
  book.rotation.set(Math.PI / 2, 0, -Math.PI / 2, 'YXZ');
  book.position.x = 0.018;
  g.add(book);
  return g;
}

/** @returns {{ hold(name|null), aimBroom(x, y, z), can, broom }} name: 'can' | 'broom' | 'book' */
export function createProps(character) {
  const { root, look, parts: { hands, lean } } = character;
  const grip = new THREE.Vector3();
  const other = new THREE.Vector3();
  const UP = new THREE.Vector3(0, 1, 0);
  const can = buildCan();
  can.name = 'watering-can';
  can.position.set(0.015, -0.035, 0.045);
  can.rotation.x = Math.PI / 2;
  hands.right.add(can);
  const broom = buildBroom();
  root.add(broom);
  const book = buildBook(look.outfit);
  // おなかの前にあてて、左手で押さえる。
  book.position.set(0.02, 0.195, Math.max(0.242, character.front(0.195) + 0.03));
  book.rotation.set(-0.12, Math.PI / 2 + 0.06, 0, 'YXZ');
  lean.add(book);
  const all = { can, broom, book };
  function hold(name) {
    for (const key of Object.keys(all)) all[key].visible = key === name;
  }
  /**
   * ほうきの穂先を（キャラから見た）x, y, z に置き、柄が両手のまんなかを通るように向ける。
   * 手が前にそろっていないあいだ（腕を動かしている途中）は見せない（柄が体に入りこむので）。
   */
  function aimBroom(x, y, z) {
    hands.right.getWorldPosition(grip);
    hands.left.getWorldPosition(other);
    const apart = grip.distanceTo(other);
    grip.add(other).multiplyScalar(0.5);
    root.worldToLocal(grip);
    broom.position.set(x, y, z);
    grip.sub(broom.position);
    const reach = grip.length();
    broom.quaternion.setFromUnitVectors(UP, grip.normalize());
    const length = reach + STICK_OVER - STICK_FROM;
    broom.userData.stick.scale.y = length;
    broom.userData.stick.position.y = STICK_FROM + length / 2;
    broom.visible = apart < 0.11 && grip.z < -0.05 && grip.y > 0.5;
  }
  hold(null);
  return { hold, aimBroom, can, broom };
}
