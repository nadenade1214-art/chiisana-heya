// 家具が床に接するところの、やわらかい陰。光の向きに関係なく、物の真下をうっすら暗くする。
import * as THREE from 'three';

let texture = null;

/** まんなかが濃く、外へ向かって消えていく、角の丸い四角の絵。 */
export function shadeTexture() {
  if (texture) return texture;
  const N = 64;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = N;
  const context = canvas.getContext('2d');
  const image = context.createImageData(N, N);
  const smooth = (a, b, x) => {
    const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
  };
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const u = Math.abs(((x + 0.5) / N) * 2 - 1) - 0.42;
      const v = Math.abs(((y + 0.5) / N) * 2 - 1) - 0.42;
      const distance = Math.hypot(Math.max(u, 0), Math.max(v, 0)) + Math.min(Math.max(u, v), 0) - 0.2;
      const i = (y * N + x) * 4;
      image.data[i] = 70;
      image.data[i + 1] = 44;
      image.data[i + 2] = 26;
      image.data[i + 3] = 255 * (1 - smooth(-0.4, 0.36, distance));
    }
  }
  context.putImageData(image, 0, 0);
  texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

const material = () => new THREE.MeshBasicMaterial({
  map: shadeTexture(), transparent: true, opacity: 0.34, depthWrite: false,
});
let shared = null;

/** object（原点に置いた、回す前の家具）の真下に敷く陰を作る。 */
export function contactShade(object, height = 0.006) {
  const box = new THREE.Box3().setFromObject(object);
  const size = box.getSize(new THREE.Vector3());
  const center = box.getCenter(new THREE.Vector3());
  shared ??= material();
  const shade = new THREE.Mesh(new THREE.PlaneGeometry(size.x * 1.3 + 0.12, size.z * 1.3 + 0.12), shared);
  shade.name = 'contactShade';
  shade.rotation.x = -Math.PI / 2;
  shade.position.set(center.x, height, center.z);
  shade.renderOrder = 1;
  shade.raycast = () => {}; // つかむ判定には含めない（模様替えで、陰をつかんでしまわないように）
  return shade;
}

/** 壁に掛けたもの（幅 w・高さ h）の、すぐ後ろに敷く陰。少し下へずらす。 */
export function wallContact(w, h, y = 0) {
  shared ??= material();
  const shade = new THREE.Mesh(new THREE.PlaneGeometry(w * 1.22 + 0.06, h * 1.22 + 0.06), shared);
  shade.name = 'contactShade';
  shade.position.set(0, y - 0.025, 0.004);
  shade.renderOrder = 1;
  shade.raycast = () => {};
  return shade;
}
