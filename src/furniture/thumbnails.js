// 家具の見本の絵。お店や持ち物の一覧で、実物の形を小さく映して見せる。
// 画面には出さない小さな描画先を1つだけ持ち、1種類につき1回だけ描いて、絵として使い回す。
import * as THREE from 'three';
import { buildFurniture } from './models.js';
import { getPalette } from '../room/palettes.js';
import { tintedPalette } from './tints.js';
import { CATALOG } from './catalog.js';
import { disposeTree } from '../core/lowpoly.js';

const SIZE = 224;
const VIEW = new THREE.Vector3(0.72, 0.62, 1).normalize();
const SUN = [4, 7, 3];
const WALL_SUN = [2, 4, 8]; // 壁に掛けるものは、正面に光が当たるように
const WALL_VIEW = new THREE.Vector3(0.42, 0.22, 1).normalize(); // 壁に掛けるものは、正面の近くから
const cache = new Map();
let rig = null;

function getRig() {
  if (rig) return rig;
  const canvas = document.createElement('canvas');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true });
  renderer.setSize(SIZE, SIZE, false);
  const scene = new THREE.Scene();
  const soft = new THREE.HemisphereLight('#ffffff', '#d9c8b0', 1.5);
  scene.add(soft);
  const sun = new THREE.DirectionalLight('#fff4e0', 1.5);
  scene.add(sun);
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 100);
  rig = { canvas, renderer, scene, camera, soft, sun };
  return rig;
}

/**
 * 物を1つ、背景のない絵にする（画像のアドレス）。
 * @param light  まわりの明るさ
 * @param center, half  写す範囲（まんなかと、半分の大きさ）。省くと物の大きさに合わせる
 */
export function snapshot(object, { view = VIEW, center, half, light = 1.5, sunAt = SUN } = {}) {
  const { canvas, renderer, scene, camera, soft, sun } = getRig();
  sun.position.set(...sunAt);
  soft.intensity = light;
  scene.add(object);
  const sphere = new THREE.Box3().setFromObject(object).getBoundingSphere(new THREE.Sphere());
  const at = center ?? sphere.center;
  const size = half ?? Math.max(sphere.radius, 0.2) * 1.04;
  Object.assign(camera, { left: -size, right: size, top: size, bottom: -size });
  camera.position.copy(at).addScaledVector(view, 30);
  camera.lookAt(at);
  camera.updateProjectionMatrix();
  renderer.render(scene, camera);
  scene.remove(object);
  return canvas.toDataURL('image/png');
}

/** その家具の見本の絵（画像のアドレス）。描けない環境では空文字。 */
export function thumbnail(type, paletteId, { tint, colors } = {}) {
  const key = `${type}|${paletteId}|${tint ?? ''}|${JSON.stringify(colors ?? {})}`;
  if (cache.has(key)) return cache.get(key);
  let url = '';
  try {
    const object = buildFurniture(type, tintedPalette(getPalette(paletteId), { type, tint, colors }));
    url = snapshot(object, CATALOG[type].wall ? { view: WALL_VIEW, sunAt: WALL_SUN, light: 2.3 } : {});
    disposeTree(object);
  } catch (error) {
    console.warn('家具の見本を描けませんでした。', error);
  }
  cache.set(key, url);
  return url;
}
