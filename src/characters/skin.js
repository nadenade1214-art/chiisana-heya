// キャラの毛皮（体）を、継ぎ目のないひとつながりの形として作る。
//
// しくみ：
//   1. 体を「丸い部品（だ円の玉・先の丸い棒）の集まり」として、式で表す。
//   2. 部品どうしをなめらかに溶け合わせた表面を、細かい網目で写し取る。
//   3. 網目の点を、近くの関節（ボーン）に結びつける。関節を回すと、表面がいっしょに曲がる。
//
// 部品は「枝」に分けてある。胴（'body'）と各枝（頭・腕・足・しっぽ）のあいだだけを溶け合わせ、
// 枝どうし（左右の足、腕と頭など）は溶け合わせない。くっついて水かきのようになるのを防ぐため。
import * as THREE from 'three';
import { edgeTable, triTable } from 'three/addons/objects/MarchingCubes.js';

const FINENESS = 0.0125; // 網目の細かさ（ふだん）
const WEIGHT_SOFTNESS = 0.03; // 関節の境目で、結びつきが入れかわる幅
const BODY = 'body';

const smin = (a, b, k) => {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - h * h * k * 0.25;
};

/**
 * 部品を、計算しやすい形に直す。
 * @param root  キャラの根（いまの姿勢のまま測る）
 * @param specs [{ bone, branch, pos, rot, offset, ball: [rx, ry, rz] | rod: [長さ, 根もとの太さ, 先の太さ], squash }]
 *              rod は、置いた場所から -y 向きに伸びる。ball に sole をつけると、中心から sole だけ下で平らに切る（足の裏）
 *              tip = rod の先の丸みを、先から tip だけ平らに切る（手の先）。toe = ball の前（+z）を、前のはしから toe だけ平らに切る（足の先）
 *              どちらも角は丸く残す（ユーザー 2026-12-18：手足は丸みのままで、先は平らっぽく）
 */
function prepare(root, specs, bones) {
  root.updateMatrixWorld(true);
  const toRoot = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const local = new THREE.Matrix4();
  const step = new THREE.Matrix4();
  const center = new THREE.Vector3();
  return specs.map((spec) => {
    local.copy(toRoot).multiply(spec.bone.matrixWorld);
    step.compose(
      new THREE.Vector3(...(spec.pos ?? [0, 0, 0])),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(...(spec.rot ?? [0, 0, 0]))),
      new THREE.Vector3(1, 1, 1),
    );
    local.multiply(step);
    if (spec.offset) local.multiply(step.makeTranslation(...spec.offset));
    const rod = Boolean(spec.rod);
    center.set(0, rod ? -spec.rod[0] / 2 : 0, 0).applyMatrix4(local);
    const reach = rod ? spec.rod[0] / 2 + Math.max(spec.rod[1], spec.rod[2]) : Math.max(...spec.ball);
    const e = local.clone().invert().elements;
    const squash = spec.squash ?? [1, 1, 1];
    return {
      bone: bones.indexOf(spec.bone),
      branch: spec.branch,
      rod,
      size: rod ? spec.rod : spec.ball,
      sole: spec.sole ?? null,
      tip: spec.tip ?? null,
      toe: spec.toe ?? null,
      squash,
      squashMin: Math.min(...squash),
      // 根の座標 → 部品の座標（回転と移動だけ）
      m: [e[0], e[4], e[8], e[12], e[1], e[5], e[9], e[13], e[2], e[6], e[10], e[14]],
      cx: center.x, cy: center.y, cz: center.z, reach,
    };
  });
}

/** 点 (x, y, z) から、部品の表面までの距離（中は負）。 */
function distanceTo(part, x, y, z) {
  const dx = x - part.cx;
  const dy = y - part.cy;
  const dz = z - part.cz;
  const far = Math.sqrt(dx * dx + dy * dy + dz * dz) - part.reach;
  if (far > 0.12) return far; // 遠い部品は、おおまかな距離で済ませる
  const m = part.m;
  const lx = (m[0] * x + m[1] * y + m[2] * z + m[3]) / part.squash[0];
  const ly = (m[4] * x + m[5] * y + m[6] * z + m[7]) / part.squash[1];
  const lz = (m[8] * x + m[9] * y + m[10] * z + m[11]) / part.squash[2];
  const s = part.size;
  let d;
  if (part.rod) {
    // 先の丸い棒（根もとと先で太さを変えられる）。
    const [length, r1, r2] = s;
    const b = (r1 - r2) / length;
    const a = Math.sqrt(1 - b * b);
    const qx = Math.sqrt(lx * lx + lz * lz);
    const qy = -ly;
    const k = -qx * b + qy * a;
    if (k < 0) d = Math.sqrt(qx * qx + qy * qy) - r1;
    else if (k > a * length) d = Math.sqrt(qx * qx + (qy - length) * (qy - length)) - r2;
    else d = qx * a + qy * b - r1;
    if (part.tip !== null) d = -smin(-d, length + r2 - part.tip - qy, r2 * 0.7); // 先を平らに。角は大きく丸める
  } else {
    // だ円の玉。
    const ux = lx / s[0];
    const uy = ly / s[1];
    const uz = lz / s[2];
    const k0 = Math.sqrt(ux * ux + uy * uy + uz * uz);
    if (k0 < 1e-6) return -Math.min(s[0], s[1], s[2]) * part.squashMin;
    const vx = ux / s[0];
    const vy = uy / s[1];
    const vz = uz / s[2];
    d = (k0 * (k0 - 1)) / Math.sqrt(vx * vx + vy * vy + vz * vz);
  }
  if (part.sole !== null) d = -smin(-d, ly + part.sole, 0.035); // 角の丸い、平らな底
  if (part.toe !== null) d = -smin(-d, part.size[2] - part.toe - lz, part.size[0] * 0.8); // つま先を平らに。角は大きく丸める
  return d * part.squashMin;
}

/**
 * 体の表面を作る。
 * @param root     キャラの根。bones は、結びつけたときの姿勢にしておく
 * @param bones    関節の一覧（順番が、そのまま番号になる）
 * @param specs    部品の一覧
 * @param branches { 枝の名前: { inner: 枝の中の溶け具合, join: 胴との溶け具合 } }
 */
export function buildSkin(root, bones, specs, branches, VOXEL = FINENESS) {
  const parts = prepare(root, specs, bones);
  const names = Object.keys(branches);
  const limbs = names.filter((name) => name !== BODY);
  const byBranch = names.map((name) => parts.filter((part) => part.branch === name));
  const bodyIndex = names.indexOf(BODY);
  const branchDistance = new Float64Array(names.length);
  const boneDistance = new Float64Array(bones.length);
  const probe = { branch: 0 };

  /** その点での、表面までの距離。detail のときは、関節ごとの距離と、いちばん近い枝も調べる。 */
  function field(x, y, z, detail) {
    if (detail) boneDistance.fill(Infinity);
    for (let b = 0; b < names.length; b++) {
      const k = branches[names[b]].inner;
      let d = Infinity;
      for (const part of byBranch[b]) {
        const one = distanceTo(part, x, y, z);
        d = d === Infinity ? one : smin(d, one, k);
        if (detail && one < boneDistance[part.bone]) boneDistance[part.bone] = one;
      }
      branchDistance[b] = d;
    }
    const body = branchDistance[bodyIndex];
    let best = Infinity;
    for (let b = 0; b < names.length; b++) {
      if (b === bodyIndex) continue;
      const joined = smin(body, branchDistance[b], branches[names[b]].join);
      if (joined < best) {
        best = joined;
        probe.branch = b;
      }
    }
    return limbs.length ? best : body;
  }

  // ---- 1. 体を囲む箱を、細かいマス目に切って、各点の距離を測る。
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  for (const part of parts) {
    const c = [part.cx, part.cy, part.cz];
    for (let i = 0; i < 3; i++) {
      min[i] = Math.min(min[i], c[i] - part.reach - VOXEL * 3);
      max[i] = Math.max(max[i], c[i] + part.reach + VOXEL * 3);
    }
  }
  const nx = Math.ceil((max[0] - min[0]) / VOXEL) + 1;
  const ny = Math.ceil((max[1] - min[1]) / VOXEL) + 1;
  const nz = Math.ceil((max[2] - min[2]) / VOXEL) + 1;
  const values = new Float32Array(nx * ny * nz);
  // 4マスごとのかたまりで先に測り、表面から離れているかたまりは、その値で埋めて細かい計算を省く。
  const BLOCK = 4;
  const clear = BLOCK * VOXEL * 1.9; // かたまりの中心から角までの、およそ2倍
  for (let bz = 0; bz < nz; bz += BLOCK) {
    for (let by = 0; by < ny; by += BLOCK) {
      for (let bx = 0; bx < nx; bx += BLOCK) {
        const half = (BLOCK - 1) / 2;
        const middle = field(min[0] + (bx + half) * VOXEL, min[1] + (by + half) * VOXEL, min[2] + (bz + half) * VOXEL, false);
        const skip = Math.abs(middle) > clear;
        for (let k = bz; k < Math.min(nz, bz + BLOCK); k++) {
          for (let j = by; j < Math.min(ny, by + BLOCK); j++) {
            for (let x = bx; x < Math.min(nx, bx + BLOCK); x++) {
              values[x + j * nx + k * nx * ny] = skip
                ? middle
                : field(min[0] + x * VOXEL, min[1] + j * VOXEL, min[2] + k * VOXEL, false);
            }
          }
        }
      }
    }
  }

  // ---- 2. 表面が通るマスごとに、三角形を張る（マーチングキューブ法）。
  const positions = [];
  const indices = [];
  const edgeVertex = new Int32Array(nx * ny * nz * 3).fill(-1);
  const dy = nx;
  const dz = nx * ny;
  // マスの角 8 つ（番号は表の決まりどおり）と、辺 12 本（始点の角・向き）。
  const CORNER = [[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0], [0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]];
  const EDGE = [[0, 0], [1, 1], [3, 0], [0, 1], [4, 0], [5, 1], [7, 0], [4, 1], [0, 2], [1, 2], [2, 2], [3, 2]];
  const AXIS = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  const cellVertex = new Int32Array(12);

  function vertexOn(x, y, z, edge) {
    const [corner, axis] = EDGE[edge];
    const ax = x + CORNER[corner][0];
    const ay = y + CORNER[corner][1];
    const az = z + CORNER[corner][2];
    const at = ax + ay * dy + az * dz;
    const key = at * 3 + axis;
    if (edgeVertex[key] >= 0) return edgeVertex[key];
    const v0 = values[at];
    const v1 = values[at + AXIS[axis][0] + AXIS[axis][1] * dy + AXIS[axis][2] * dz];
    const t = v0 / (v0 - v1);
    positions.push(
      min[0] + (ax + AXIS[axis][0] * t) * VOXEL,
      min[1] + (ay + AXIS[axis][1] * t) * VOXEL,
      min[2] + (az + AXIS[axis][2] * t) * VOXEL,
    );
    edgeVertex[key] = positions.length / 3 - 1;
    return edgeVertex[key];
  }

  for (let z = 0; z < nz - 1; z++) {
    for (let y = 0; y < ny - 1; y++) {
      for (let x = 0; x < nx - 1; x++) {
        const at = x + y * dy + z * dz;
        let cube = 0;
        for (let c = 0; c < 8; c++) {
          if (values[at + CORNER[c][0] + CORNER[c][1] * dy + CORNER[c][2] * dz] < 0) cube |= 1 << c;
        }
        const bits = edgeTable[cube];
        if (!bits) continue;
        for (let e = 0; e < 12; e++) if (bits & (1 << e)) cellVertex[e] = vertexOn(x, y, z, e);
        for (let t = cube * 16; triTable[t] !== -1; t += 3) {
          indices.push(cellVertex[triTable[t]], cellVertex[triTable[t + 1]], cellVertex[triTable[t + 2]]);
        }
      }
    }
  }

  // ---- 3. 各点の向き（なめらかな陰のため）と、関節への結びつきを決める。
  const count = positions.length / 3;
  const normals = new Float32Array(count * 3);
  const skinIndex = new Uint16Array(count * 4);
  const skinWeight = new Float32Array(count * 4);
  const bodyBones = new Set(byBranch[bodyIndex].map((part) => part.bone));
  const branchBones = byBranch.map((list) => new Set(list.map((part) => part.bone)));
  const E = 0.004;
  const picked = [];
  for (let v = 0; v < count; v++) {
    const x = positions[v * 3];
    const y = positions[v * 3 + 1];
    const z = positions[v * 3 + 2];
    // まわりの4点（正四面体の角）の差から、傾きを求める。
    const a = field(x + E, y - E, z - E, false);
    const b = field(x - E, y - E, z + E, false);
    const c = field(x - E, y + E, z - E, false);
    const d = field(x + E, y + E, z + E, false);
    const gx = a - b - c + d;
    const gy = c + d - a - b;
    const gz = b + d - a - c;
    const length = Math.hypot(gx, gy, gz) || 1;
    normals[v * 3] = gx / length;
    normals[v * 3 + 1] = gy / length;
    normals[v * 3 + 2] = gz / length;

    // 結びつける相手は、胴の関節と、その点がいる枝の関節だけ。
    field(x, y, z, true);
    const mine = branchBones[probe.branch];
    let nearest = Infinity;
    for (let b = 0; b < bones.length; b++) {
      if ((bodyBones.has(b) || mine.has(b)) && boneDistance[b] < nearest) nearest = boneDistance[b];
    }
    picked.length = 0;
    for (let b = 0; b < bones.length; b++) {
      if (!bodyBones.has(b) && !mine.has(b)) continue;
      const weight = Math.exp(-(boneDistance[b] - nearest) / WEIGHT_SOFTNESS);
      if (weight > 0.02) picked.push([b, weight]);
    }
    picked.sort((a, b) => b[1] - a[1]);
    picked.length = Math.min(picked.length, 4);
    const total = picked.reduce((sum, [, weight]) => sum + weight, 0);
    picked.forEach(([b, weight], i) => {
      skinIndex[v * 4 + i] = b;
      skinWeight[v * 4 + i] = weight / total;
    });
  }

  // 三角形の表裏を、外向きにそろえる。
  for (let t = 0; t < indices.length; t += 3) {
    const a = indices[t] * 3;
    const b = indices[t + 1] * 3;
    const c = indices[t + 2] * 3;
    const ux = positions[b] - positions[a];
    const uy = positions[b + 1] - positions[a + 1];
    const uz = positions[b + 2] - positions[a + 2];
    const vx = positions[c] - positions[a];
    const vy = positions[c + 1] - positions[a + 1];
    const vz = positions[c + 2] - positions[a + 2];
    const facing = (uy * vz - uz * vy) * normals[a] + (uz * vx - ux * vz) * normals[a + 1] + (ux * vy - uy * vx) * normals[a + 2];
    if (facing < 0) {
      const keep = indices[t + 1];
      indices[t + 1] = indices[t + 2];
      indices[t + 2] = keep;
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geometry.setAttribute('skinIndex', new THREE.BufferAttribute(skinIndex, 4));
  geometry.setAttribute('skinWeight', new THREE.BufferAttribute(skinWeight, 4));
  geometry.setIndex(indices);
  return geometry;
}
