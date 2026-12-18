// 小物（着替えで選ぶ）：眼鏡・ベレー帽（リボンは、ユーザーが「いらない」とした。形は MAKE に残すが、選べない）。小物は子ごとに選ぶ（accessoryOf）。頭の表面を探して、どの子の頭にも合う場所にのせる。
import * as THREE from 'three';
import { orb as ball, softPart as part, tube as cyl, at } from '../core/lowpoly.js';
import { CAST, INK } from './model/cast.js';

/** 選べるもの。増やすときは、ここに足して、下の MAKE に形を足す。 */
/** 眼鏡のふちの、はじめの色（ほかの小物は、服に合わせた色になる） */
export const GLASSES_COLOR = INK;
/** その子がつけている小物。セーブの accessories = { 子の名前: 小物 }。選べないもの・ないものは 'none' */
export const accessoryOf = (def, who) => (ACCESSORIES[def.accessories?.[who]] ? def.accessories[who] : 'none');
export const ACCESSORIES = {
  none: { label: 'なし' },
  glasses: { label: '眼鏡' },
  beret: { label: 'ベレー帽' },
};

const FRONT = new THREE.Vector3(0, 0, -1);
const MAKE = {
  // 鼻かけ眼鏡：つるはない（動物の耳は人と場所が違い、かける先がない）。輪は顔の面に沿わせ、鼻のすぐ上にのる橋で止まって見せる。（鼻あての粒は、ほくろに見えるので付けない）
  glasses(g, { who, touch, color }) {
    const [x, y, r] = CAST[who].glasses;
    const inner = [];
    for (const s of [-1, 1]) {
      const spot = (dx, dy) => touch(s * (x + dx), y + dy).point;
      const across = spot(r, 0).sub(spot(-r, 0)).multiplyScalar(s);
      const upward = spot(0, r * 0.7).sub(spot(0, -r * 0.7));
      const rim = part(new THREE.TorusGeometry(r, 0.0066, 12, 48), color, { cast: false });
      rim.rotation.order = 'YXZ';
      rim.rotation.y = THREE.MathUtils.clamp(-Math.atan2(across.z, across.x), -0.62, 0.62);
      rim.rotation.x = THREE.MathUtils.clamp(Math.atan2(upward.z, upward.y), -0.22, 0.12);
      // 輪のどこも顔に埋まらない、いちばん近い所まで寄せる
      let z = -1;
      const onRim = (angle) => new THREE.Vector3(Math.cos(angle) * r, Math.sin(angle) * r, 0).applyEuler(rim.rotation);
      for (let i = 0; i < 24; i++) {
        const p = onRim((i / 24) * Math.PI * 2);
        z = Math.max(z, touch(s * x + p.x, y + p.y).point.z - p.z);
      }
      g.add(at(rim, s * x, y, z + 0.007));
      const place = (angle) => onRim(s > 0 ? Math.PI - angle : angle).add(rim.position);
      inner.push(place(0.12));
    }
    // 橋：左右の輪から、鼻すじの上へ弓なりに
    const peak = touch(0, inner[0].y + 0.012).point;
    peak.z = Math.max(peak.z + 0.008, (inner[0].z + inner[1].z) / 2);
    const bow = new THREE.CatmullRomCurve3([inner[0], new THREE.Vector3(inner[0].x * 0.5, peak.y - 0.003, (inner[0].z + peak.z) / 2 + 0.004), peak, new THREE.Vector3(inner[1].x * 0.5, peak.y - 0.003, (inner[1].z + peak.z) / 2 + 0.004), inner[1]]);
    g.add(part(new THREE.TubeGeometry(bow, 24, 0.0062, 10), color, { cast: false }));
  },
  ribbon(g, { touch, color }) {
    const { point, normal } = touch(0.145, 0.135);
    const bow = new THREE.Group();
    for (const s of [-1, 1]) {
      const wing = at(ball(0.05, color), s * 0.05, 0, 0);
      wing.scale.set(1.15, 0.82, 0.46);
      wing.rotation.z = s * 0.32;
      bow.add(wing);
    }
    const knot = ball(0.023, color);
    knot.position.z = 0.012;
    bow.add(knot);
    bow.position.copy(point).addScaledVector(normal, 0.012);
    bow.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), normal);
    bow.rotateZ(-0.45);
    bow.scale.setScalar(0.88);
    g.add(bow);
  },
  beret(g, { brim, color, bun }) {
    for (const one of bun ?? []) one.visible = false; // 頭の上のおだんごは、帽子の中にしまう
    const hat = new THREE.Group();
    const cloth = ball(0.17, color);
    cloth.scale.set(1.04, 0.5, 1); // 薄い板に見えないよう、ふっくら
    const band = part(new THREE.TorusGeometry(0.122, 0.016, 12, 48), color);
    band.rotation.x = Math.PI / 2;
    hat.add(at(cloth, 0.012, 0.034, 0), at(band, 0, -0.02, 0), at(cyl(0.009, 0.011, 0.03, color), 0.012, 0.122, 0));
    hat.position.set(0.02, brim + 0.012, 0.02);
    hat.rotation.set(0.1, 0, -0.15);
    g.add(hat);
  },
};

/** @param heads 頭と髪の形　bun = 頭の上のおだんご（あれば） */
export function buildAccessory(kind, { who, size, color, heads, bun }) {
  if (!MAKE[kind]) return null;
  const meshes = heads.map((geometry) => new THREE.Mesh(geometry, new THREE.MeshBasicMaterial()));
  const ray = new THREE.Raycaster();
  /** 正面から見た (x, y) の、頭の表面 */
  const fur = CAST[who]?.furDepth ?? 0; // もふもふの子は、毛の上にのせる
  const touch = (x, y) => {
    ray.set(new THREE.Vector3(x, y, 2), FRONT);
    const [hit] = ray.intersectObjects(meshes);
    return hit ? { point: hit.point.addScaledVector(hit.face.normal, fur), normal: hit.face.normal } : { point: new THREE.Vector3(x, y, 0.15), normal: new THREE.Vector3(0, 0, 1) };
  };
  // 帽子のふちが頭に触れる高さ。頭のてっぺんのとがり方が違っても、浮かないように、ふちの輪の場所で測る
  let brim = 0;
  for (let i = 0; i < 12; i++) {
    const angle = (i / 12) * Math.PI * 2;
    ray.set(new THREE.Vector3(0.02 + Math.cos(angle) * 0.115, 2, 0.02 + Math.sin(angle) * 0.115), new THREE.Vector3(0, -1, 0));
    brim += ((ray.intersectObjects(meshes)[0]?.point.y ?? 0.2) + fur) / 12;
  }
  const g = new THREE.Group();
  g.name = 'accessory';
  g.userData.kind = kind;
  g.scale.setScalar(size);
  MAKE[kind](g, { who, touch, brim, color, bun });
  return g;
}
