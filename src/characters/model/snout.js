// 口元。鼻先は頭の形をゆるくふくらませるだけにして、色と口は絵で描き、鼻だけを小さな立体でのせる。
import * as THREE from 'three';

/** 口元の色の塗り（c4 で塗る）。at = まんなか [横, 縦]、size = 半径。角の丸い、少し四角い形 */
export const patch = ({ at: [x, y], size: [w, h] }) => `
  vec2 pq = abs(p.xy - vec2(${x.toFixed(3)}, ${y.toFixed(3)})) / vec2(${w.toFixed(3)}, ${h.toFixed(3)});
  col = mix(col, c4, soft((1.0 - pow(pow(pq.x, 2.3) + pow(pq.y, 2.3), 1.0 / 2.3)) * ${Math.min(w, h).toFixed(3)}) * soft(p.z - 0.08));`;

/** 鼻：上が広く下がすぼまった、角の丸い形。頭の表面を探して、そこにのせる */
export function nose(head, { y, size: [w, h, d], taper = 0.3, lift = 0 }) {
  const hit = new THREE.Raycaster(new THREE.Vector3(0, y, 2), new THREE.Vector3(0, 0, -1)).intersectObject(new THREE.Mesh(head))[0];
  const slope = Math.atan2(hit.face.normal.y, hit.face.normal.z);
  const geometry = new THREE.SphereGeometry(1, 40, 28);
  const p = geometry.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const v = p.getY(i);
    p.setXYZ(i, p.getX(i) * w * (1 + taper * v), v * h, p.getZ(i) * d);
  }
  geometry.rotateX(-slope * 0.7);
  geometry.translate(0, y, hit.point.z - d * 0.1 + lift); // lift = 毛の上に出す（もふもふの子）
  geometry.computeVertexNormals();
  return geometry;
}
