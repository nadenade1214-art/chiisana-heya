// 髪。頭の形に沿った「厚みのある帽子」を作り、毛束ごとに、すそを丸く・境目をみぞにする（粘土で作った髪のように見せる）。
import * as THREE from 'three';

const AROUND = 288;
const DOWN = 56;

/** 頭のまんなかから dir の向きへ出て、頭の表面に当たるまでの長さ（だ円の玉の、いちばん外。玉と玉の境目はなめらかにつなぐ） */
function reach(balls, dir) {
  let far = 0;
  for (const { pos = [0, 0, 0], ball } of balls) {
    const d = dir.map((v, i) => v / ball[i]);
    const o = pos.map((v, i) => -v / ball[i]);
    const a = d[0] ** 2 + d[1] ** 2 + d[2] ** 2;
    const b = o[0] * d[0] + o[1] * d[1] + o[2] * d[2];
    const c = o[0] ** 2 + o[1] ** 2 + o[2] ** 2 - 1;
    const inside = b * b - a * c;
    if (inside <= 0) continue;
    const here = (-b + Math.sqrt(inside)) / a;
    const near = Math.max(0, 0.05 - Math.abs(far - here));
    far = Math.max(far, here) + (near * near) / 0.2;
  }
  return far;
}

const turnTo = (a) => Math.atan2(Math.sin(a), Math.cos(a));

/**
 * @param balls 頭の形（だ円の玉）
 * locks = 毛束 [向き, 幅の半分, すその深さ, 角の丸み]。向き 0 = 正面、プラス = 画面の右。深さ = 頭のてっぺんからの角度
 * swirl = みぞの流れ（てっぺんで、どれだけ横へずれるか）
 * back = 後ろ髪のふくらみ。後ろの下のほうほど厚くする（薄い帽子に見えないように）
 * puff = 後ろの毛束1つずつの、丸いふくらみ。すその近くだけにつける（上まで筋を通すと、ヘルメットやモップに見える）
 */
export function hair(balls, { locks, thick = 0.03, swirl = 0, groove = 0.5, back = 0, puff = 0 }) {
  const look = (az) => {
    let depth = 0;
    let full = 0;
    for (const [at, half, tip, round = 0.3] of locks) {
      const q = Math.abs(turnTo(az - at)) / half;
      if (q >= 1) continue;
      const arch = Math.sqrt(1 - q * q);
      depth = Math.max(depth, tip - round * (1 - arch));
      full = Math.max(full, arch);
    }
    return { depth, full };
  };
  const position = [];
  const index = [];
  const put = (az, φ, lift) => {
    const dir = [Math.sin(az) * Math.sin(φ), Math.cos(φ), Math.cos(az) * Math.sin(φ)];
    const r = reach(balls, dir) + lift;
    position.push(dir[0] * r, dir[1] * r, dir[2] * r);
  };
  put(0, 0, thick);
  for (let i = 1; i <= DOWN; i++) {
    const t = i / DOWN;
    for (let j = 0; j < AROUND; j++) {
      const az = (j / AROUND) * Math.PI * 2;
      const { depth } = look(az);
      const { full } = look(az + swirl * (1 - t) ** 1.5);
      const behind = THREE.MathUtils.smoothstep(-Math.cos(az), -0.25, 0.65);
      const soft = puff ? behind : 0; // ふんわりさせる強さ（後ろだけ）
      const from = 0.8 - 0.22 * soft; // ここから先を、すそへ向けて丸める
      const round = Math.sqrt(Math.max(0, 1 - Math.max(0, (t - from) / (1 - from)) ** 2));
      const ridge = 1 - groove * (1 - Math.min(1, full * 1.25)) * THREE.MathUtils.smoothstep(t, 0.15 + 0.35 * soft, 0.6 + 0.3 * soft);
      const swell = puff * behind * full * full * THREE.MathUtils.smoothstep(t, 0.3, 0.7);
      put(az, depth * (0.55 * t + 0.45 * Math.sin((t * Math.PI) / 2)), (thick + 0.012 + swell + back * behind * THREE.MathUtils.smoothstep(t, 0.05, 0.72)) * round * ridge - 0.012);
    }
  }
  const at = (i, j) => 1 + (i - 1) * AROUND + (j % AROUND);
  for (let j = 0; j < AROUND; j++) {
    index.push(0, at(1, j), at(1, j + 1));
    for (let i = 1; i < DOWN; i++) index.push(at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j), at(i + 1, j + 1), at(i, j + 1));
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((position.length / 3) * 2), 2));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return geometry;
}

/** 玉（おだんご・三つ編みのひと節）。turn = かたむき */
export function puff(at, size, turn = 0) {
  const geometry = new THREE.SphereGeometry(1, 40, 28);
  geometry.scale(...size);
  geometry.rotateZ(turn);
  geometry.translate(...at);
  return geometry;
}

/** 輪（髪どめ・めがね）。way = 輪の穴が向く方向 */
export function ring(at, r, thick, way = [0, 0, 1], squash = 1) {
  const geometry = new THREE.TorusGeometry(r, thick, 14, 56);
  geometry.scale(1, squash, 1);
  geometry.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), new THREE.Vector3(...way).normalize()));
  geometry.translate(...at);
  return geometry;
}
