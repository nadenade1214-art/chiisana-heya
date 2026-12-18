// ローポリの部品を作る小さな道具箱。家具もキャラもここから形を借りる。
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { dressSurface } from './surface.js';

const shared = new Map();

/** 色ごとに使い回すマテリアル。extra を渡したときだけ専用のものを作る。surface は模様（surface.js）。 */
export function mat(color, extra, surface = null) {
  if (extra) {
    const own = new THREE.MeshLambertMaterial({ color, flatShading: true, ...extra });
    own.userData.own = true;
    return own;
  }
  const key = `${color}|${surface}`;
  let m = shared.get(key);
  if (!m) {
    m = dressSurface(new THREE.MeshLambertMaterial({ color, flatShading: true }), surface);
    shared.set(key, m);
  }
  return m;
}

export function part(geometry, color, { cast = true, receive = true, surface, extra } = {}) {
  const mesh = new THREE.Mesh(geometry, mat(color, extra, surface));
  mesh.castShadow = cast;
  mesh.receiveShadow = receive;
  return mesh;
}

export const box = (w, h, d, color, o) => part(new THREE.BoxGeometry(w, h, d), color, o);
export const cyl = (rTop, rBottom, h, color, seg = 8, o) =>
  part(new THREE.CylinderGeometry(rTop, rBottom, h, seg), color, o);
export const ball = (r, color, detail = 1, o) => part(new THREE.IcosahedronGeometry(r, detail), color, o);
export const capsule = (r, len, color, o) => part(new THREE.CapsuleGeometry(r, len, 2, 6), color, o);
export const cone = (r, h, color, seg = 4, o) => part(new THREE.ConeGeometry(r, h, seg), color, o);

// ---------- 角の丸い、かたい部品（部屋や小物用）。roughness は つや（0 = つるつる、1 = つや消し）、surface は模様（surface.js）。 ----------
const solidShared = new Map();

export function solidPart(geometry, color, { cast = true, receive = true, roughness = 0.8, surface = null, extra } = {}) {
  let material;
  if (extra) {
    material = dressSurface(new THREE.MeshStandardMaterial({ color, roughness, metalness: 0, ...extra }), surface);
    material.userData.own = true;
  } else {
    const key = `${color}|${roughness}|${surface}`;
    material = solidShared.get(key);
    if (!material) {
      material = dressSurface(new THREE.MeshStandardMaterial({ color, roughness, metalness: 0 }), surface);
      solidShared.set(key, material);
    }
  }
  const mesh = new THREE.Mesh(geometry, material);
  mesh.castShadow = cast;
  mesh.receiveShadow = receive;
  return mesh;
}

/** 角を丸めた箱。 */
export const rbox = (w, h, d, color, radius = 0.02, o) =>
  solidPart(new RoundedBoxGeometry(w, h, d, 3, Math.min(radius, w / 2, h / 2, d / 2)), color, o);
/** なめらかな円柱。 */
export const round = (rTop, rBottom, h, color, o) => solidPart(new THREE.CylinderGeometry(rTop, rBottom, h, 28), color, o);
/** なめらかな球。 */
export const sphere = (r, color, o) => solidPart(new THREE.SphereGeometry(r, 24, 16), color, o);

// ---------- なめらかな部品（キャラ用）。面の角を見せず、丸く見せる。 ----------
const softShared = new Map();

/** つや消しで、ふちがほんのり明るい（毛羽立って見える）材料。 */
function fuzzy(color, extra) {
  const base = new THREE.Color(color);
  return new THREE.MeshPhysicalMaterial({
    color: base, roughness: 0.95, metalness: 0,
    sheen: 0.45, sheenRoughness: 0.6, sheenColor: base.clone().lerp(new THREE.Color('#ffffff'), 0.55),
    ...extra,
  });
}

export function softMat(color, extra) {
  if (extra) {
    const own = fuzzy(color, extra);
    own.userData.own = true;
    return own;
  }
  let m = softShared.get(color);
  if (!m) {
    m = fuzzy(color);
    softShared.set(color, m);
  }
  return m;
}

export function softPart(geometry, color, { cast = true, receive = true, extra } = {}) {
  const mesh = new THREE.Mesh(geometry, softMat(color, extra));
  mesh.castShadow = cast;
  mesh.receiveShadow = receive;
  return mesh;
}

// 引数の並びは、角ばった部品（ball / capsule / cyl / cone）と同じ。面の数の指定は使わない。
export const orb = (r, color, _detail, o) => softPart(new THREE.SphereGeometry(r, 32, 22), color, o);
export const pill = (r, len, color, o) => softPart(new THREE.CapsuleGeometry(r, len, 10, 22), color, o);
export const tube = (rTop, rBottom, h, color, _seg, o) => softPart(new THREE.CylinderGeometry(rTop, rBottom, h, 24), color, o);
export const softCone = (r, h, color, _seg, o) => softPart(new THREE.ConeGeometry(r, h, 24), color, o);

export function at(obj, x, y, z) {
  obj.position.set(x, y, z);
  return obj;
}

/** 作り直すときに形（と専用マテリアル）を捨てる。使い回しのマテリアルと、keep の印がある形は残す。 */
export function disposeTree(root) {
  root.traverse((o) => {
    if (o.geometry && !o.geometry.userData.keep) o.geometry.dispose();
    if (o.material && o.material.userData.own) o.material.dispose();
    if (o.isSkinnedMesh) o.skeleton.dispose(); // ズボン（characters/build.js）
  });
}

/** 毎回同じ並びになる乱数（本棚の本など、開くたびに変わってほしくないもの用）。 */
export function seededRandom(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
