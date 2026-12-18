// 部屋の隅の、やわらかい陰。床と壁・壁と壁が出会うところは光が届きにくいので、うっすら暗くする。
// 床ぎわの陰は壁ごとにまとめ、壁と壁の角の陰は、両方の壁が見えているときだけ出す（main.js）。
import * as THREE from 'three';

const REACH = 0.6; // 陰が届く幅
const GAP = 0.004; // 面から浮かせる距離（ちらつき防止）

let material = null;
/** 下のふち（v = 0）が濃く、上へ向かって消えていく材料。部屋のどの陰も、これを使い回す。 */
function shadeMaterial() {
  if (material) return material;
  const canvas = document.createElement('canvas');
  canvas.width = 1;
  canvas.height = 128;
  const context = canvas.getContext('2d');
  const image = context.createImageData(1, 128);
  for (let y = 0; y < 128; y++) {
    const near = (y + 0.5) / 128; // 1 = 隅
    image.data.set([84, 52, 30, 255 * near ** 2.4], y * 4);
  }
  context.putImageData(image, 0, 0);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  material = new THREE.MeshBasicMaterial({ map, transparent: true, opacity: 0.3, depthWrite: false, side: THREE.DoubleSide });
  return material;
}

/** origin から along 方向へのびる隅に、away 方向へ消えていく帯を1枚張る。 */
function strip(origin, along, away, reach = REACH) {
  const [o, a, b] = [origin, along, away].map((v) => new THREE.Vector3(...v));
  const far = b.setLength(reach);
  const corners = [o, o.clone().add(a), o.clone().add(far), o.clone().add(a).add(far)];
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(corners.flatMap((c) => c.toArray()), 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 1, 1], 2));
  geometry.setIndex([0, 1, 2, 2, 1, 3]);
  const mesh = new THREE.Mesh(geometry, shadeMaterial());
  mesh.name = 'cornerShade';
  mesh.raycast = () => {};
  return mesh;
}

/** 壁の名前ごとの、床ぎわの陰（床側と壁側の2枚）。 */
export function floorShades(w, d) {
  const x = w / 2 - GAP;
  const z = d / 2 - GAP;
  const pair = (origin, along, inward) => [strip(origin, along, inward), strip(origin, along, [0, 1, 0])];
  return {
    back: pair([-w / 2, GAP, -z], [w, 0, 0], [0, 0, 1]),
    front: pair([-w / 2, GAP, z], [w, 0, 0], [0, 0, -1]),
    left: pair([-x, GAP, -d / 2], [0, 0, d], [1, 0, 0]),
    right: pair([x, GAP, -d / 2], [0, 0, d], [-1, 0, 0]),
  };
}

/** 壁と壁の角の陰。1つ = { walls: [壁の名前2つ], group } */
export function wallCorners(w, d, height) {
  const list = [];
  for (const [side, sx] of [['left', -1], ['right', 1]]) {
    for (const [end, sz] of [['back', -1], ['front', 1]]) {
      const group = new THREE.Group();
      const x = sx * (w / 2 - GAP);
      const z = sz * (d / 2 - GAP);
      group.add(strip([x, 0, z], [0, height, 0], [-sx, 0, 0]), strip([x, 0, z], [0, height, 0], [0, 0, -sz]));
      list.push({ walls: [side, end], group });
    }
  }
  return list;
}
