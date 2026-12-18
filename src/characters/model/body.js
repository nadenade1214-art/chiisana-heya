// 体と服。腕・足・しっぽ・服は体と溶け合わせず、それぞれ別に作って重ねる。
// 寸法は、体つき f（bodies.js）から取る。
// 服は「布の厚みがあり、すそと袖口が開いた筒」。腕は袖口から、足としっぽはすその下から出す。
import * as THREE from 'three';
import { blob } from './kit.js';
import { HIP } from './bodies.js';

/** 断面 [半径, 高さ]（下から上）をなめらかに結んで、ぐるりと回した形。open = 下を開けて、布の厚みのふちをつける。tuck = 内側の布を奥へ寄せる（上が細い形で、はみ出さないように） */
function turned(points, { open = 0, tuck = 0, openTop = 0, depth = 1, forward = 0 } = {}) {
  const line = new THREE.CatmullRomCurve3(points.map(([r, y]) => new THREE.Vector3(r, y, 0)), false, 'centripetal').getPoints(36).map((p) => new THREE.Vector2(Math.max(p.x, 0), p.y));
  const rim = (at, size, up) => [...Array(9).keys()].map((i) => {
    const a = (i / 8) * Math.PI;
    return new THREE.Vector2(at.x - size / 2 - Math.cos(a) * (size / 2), at.y - Math.sin(a) * (size / 2) * up);
  });
  let all = line;
  if (open) {
    const low = line[0];
    all = [new THREE.Vector2(low.x - open - tuck, low.y + 0.06), ...rim(low, open, 1), ...line.slice(1)];
  }
  if (openTop) {
    const high = line[line.length - 1];
    all = [...all.slice(0, -1), ...rim(high, openTop, -1).reverse(), new THREE.Vector2(high.x - openTop, high.y - 0.05)];
  }
  const geometry = new THREE.LatheGeometry(all, 72);
  // 模様や縫い目を描くための、布の上の位置：u = 正面から回った割合、v = もとの高さ（袖は、つけ根が 0 で袖口がマイナス）
  for (let i = 0; i < geometry.attributes.uv.count; i++) geometry.attributes.uv.setY(i, geometry.attributes.position.getY(i));
  geometry.scale(1, 1, depth);
  geometry.translate(0, 0, forward);
  return geometry;
}

const { smoothstep, lerp } = THREE.MathUtils;

/** 腕のつけ根と向き。f.arms = { 1: 左腕の向き, -1: 右腕の向き } でポーズを変える（見比べるページだけ） */
const shoulder = (f, s) => ({ pos: [s * f.arm.x, f.arm.y, 0.002], rot: f.arms?.[s] ?? [-0.08, 0, s * f.arm.open] });
export const shoulderMatrix = (f, s) => {
  const { pos, rot } = shoulder(f, s);
  return new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...rot)).setPosition(...pos);
};
const onShoulder = (f, s, geometry) => geometry.applyMatrix4(shoulderMatrix(f, s));
/** えりの場所 { r = 半径, y = 高さ } */
export const neckOf = (f) => ({ r: f.cloth[5][0], y: f.cloth[5][1] });
/** その高さでの、服の胴の半分の幅 */
function widthAt(f, y) {
  const i = f.cloth.findIndex(([, high]) => high > y);
  if (i === 0) return f.cloth[0][0];
  if (i < 0) return f.cloth[f.cloth.length - 1][0];
  const [[w1, y1], [w2, y2]] = [f.cloth[i - 1], f.cloth[i]];
  return lerp(w1, w2, (y - y1) / (y2 - y1));
}
/** その高さでの、服の前の面 */
export const frontAt = (f, y) => widthAt(f, y) * f.depth + f.belly;

/** 服の中の胴。ズボンの子では隠すので、ワンピースの中を埋めるだけの形 */
export const torso = (f) => {
  const [w, hem] = f.cloth[0];
  const { wide = 1, deep = 1, low = 0, tall = 1 } = f.tummy ?? {}; // 胴の下の形（むぎは、横へ広く、低く。tall で上下にのばして、出っぱらずなだらかに）
  return blob([
    { pos: [0, neckOf(f).y - 0.13, 0], rod: [0.12, f.cloth[3][0] * 0.7, w * 0.66], squash: [1, 1, f.depth] },
    { pos: [0, hem + 0.1 - low, 0], ball: [w * 0.74 * wide, (0.07 + low) * tall, w * 0.74 * f.depth * deep] },
  ]);
};

/** 足。まっすぐな細い筒で、足先だけ少し前へ出る。つけ根は服の中に隠れる（動かせるように、胴とは別の部品） */
export const hipJoint = (f, s) => [s * f.leg.x, HIP, 0.002];
export const leg = (f, s) => blob([
  { pos: hipJoint(f, s), rod: [HIP - 0.055, f.leg.r * 1.04, f.leg.r] },
  { pos: [s * f.leg.x, 0.038, 0.002 + (f.leg.foot[1] - f.leg.r) * 0.75], ball: [f.leg.foot[0], 0.044, f.leg.foot[1]], sole: 0.038 }, // 足先は丸いまま（ユーザー 2026-12-18：平らな足先より、前の形の安定感がいい）
], { body: { inner: 0.016 } });

export const arm = (f, s) => blob([{ ...shoulder(f, s), rod: [f.arm.long, ...f.arm.r], tip: f.arm.r[1] * 0.6 }]); // 手の先は平らっぽく（丸みは残す）

export const tail = (specs) => blob(specs, { body: { inner: 0.02 } });

const topped = (f, geometry) => { geometry.userData.top = neckOf(f).y + 0.018; return geometry; };

/** 服の胴 */
export const shirt = (f) => topped(f, turned(f.cloth, { open: 0.012, depth: f.depth, forward: f.belly }));

/** 丈の短い服の胴：すそを hem の高さで切る（へそより上の丈など） */
export function cropShirt(f, hem) {
  const at = f.cloth.findIndex(([, y]) => y > hem);
  const [[r0, y0], [r1, y1]] = [f.cloth[at - 1], f.cloth[at]];
  const r = r0 + ((r1 - r0) * (hem - y0)) / (y1 - y0);
  const rest = f.cloth.slice(at).filter(([, y]) => y > hem + 0.02);
  return topped(f, turned([[r, hem], ...rest], { open: 0.012, depth: f.depth, forward: f.belly }));
}

/** えり：首まわりの、少し厚い輪 */
export function collar(f) {
  const { r, y } = neckOf(f);
  return topped(f, turned([[r * 0.8, y - 0.014], [r, y - 0.01], [r * 1.02, y + 0.01], [r * 0.95, y + 0.03], [r * 0.8, y + 0.036]], { depth: 0.95, forward: 0.005 }));
}

/** 立ちえり（スタンドカラー）：首に沿って立つ、低い帯。前は少し開く */
export function standCollar(f) {
  const { r, y } = neckOf(f);
  const low = y - 0.018;
  const geometry = turned([[r * 0.86, low], [r * 1.07, low], [r * 1.09, y + 0.006], [r * 1.06, y + 0.032], [r * 0.99, y + 0.037], [r * 0.9, y + 0.03], [r * 0.86, y + 0.004]], { depth: 0.95, forward: Math.max(0.005, f.belly) });
  const p = geometry.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const open = p.getZ(i) > 0 ? Math.max(0, 1 - Math.abs(p.getX(i)) / 0.026) : 0;
    p.setY(i, p.getY(i) - Math.max(0, p.getY(i) - low) * 0.8 * open);
  }
  geometry.computeVertexNormals();
  return topped(f, geometry);
}

/** 袖：肩の丸みから、開いた袖口まで */
export function sleeve(f, s, length = f.arm.sleeve) {
  const r1 = f.arm.r[0] + 0.016;
  const r2 = f.arm.r[0] + 0.024;
  const cap = Math.max(1, (f.arm.r[0] * 1.15) / 0.048); // 太い腕（むぎ）は、肩の丸みも高くして、腕の付け根が布から出ないように
  return topped(f, onShoulder(f, s, turned([
    [r2, -length], [r2 - 0.001, -length * 0.6], [r1, -0.02], [r1 * 0.84, 0.024 * cap], [r1 * 0.46, 0.042 * cap], [0, 0.048 * cap],
  ], { open: 0.011 })));
}

// ---------------------------------------------------------------- ズボン
/** 座ったときの、ももの厚み（足のつけ根から、上の面まで） */
const thigh = (f) => f.leg.r + 0.024;
/**
 * ズボン：腰から両足の筒までが、ひとつながりの布。腰の布は fork の高さで終わり、その下で左右の筒に分かれる。
 * 前は平ら（ユーザーの希望）。すそは、まっすぐ切る。
 * 歩く・座る：布の点を、腰・右足・左足に結びつけておく（skinIndex の 0・1・2）。build.js が、関節といっしょに曲げる。
 */
export function shorts(f, seat) {
  const { w, d, hem, fork } = f.pants;
  const { x } = f.leg;
  const r = w - x;
  const deep = d / r;
  const high = 0.25;
  const side = (s) => ({ pos: [s * x, high, 0.002], rod: [high - hem + 0.04, r * 0.97, r], squash: [1, 1, deep], sole: high - hem });
  // 腰の布は、前も後ろも、足の筒と同じ面でそろえる（へこむと、股だけ暗く見える）
  const low = 0.45; // 腰の布の下のふちの、丸みの平たさ
  const hips = { pos: [0, high, 0.002], rod: [(high - fork - r * low) / low, r * 0.985, r * 0.985], squash: [(w - r * 0.42) / r, low, deep] };
  const geometry = blob([side(1), side(-1), hips], { body: { inner: 0.014 } });

  const { normal, position, skinIndex, skinWeight } = geometry.attributes;
  const v = new THREE.Vector3();
  const wall = new THREE.Vector3();
  const sitting = new Float32Array(position.count * 3);
  const facing = new Float32Array(position.count * 3);
  for (let i = 0; i < position.count; i++) {
    const [px, py, pz] = [position.getX(i), position.getY(i), position.getZ(i)];
    // 光：股のまわりの下向きの面が暗くなると、下着の線や、しみのように見える。
    // 外から見える面は「腰をぐるりと囲む、まっすぐな布」として光を当てる。すその丸みと、股の内側だけは、そのまま
    v.fromBufferAttribute(normal, i);
    wall.set(px / w ** 2, 0, pz / d ** 2).normalize();
    const out = Math.max(Math.abs(pz) / d, Math.abs(px) / w); // 1 = いちばん外、0 = 股の内側
    v.lerp(wall, smoothstep(py, hem + 0.006, hem + 0.034) * smoothstep(out, 0.45, 0.7)).normalize();
    normal.setXYZ(i, v.x, v.y, v.z);
    v.lerp(wall.set(0, 0, 1), smoothstep(pz, -0.02, 0.03) * smoothstep(py, fork - 0.02, fork) * (1 - smoothstep(Math.abs(px), x * 0.4, x * 0.8))).normalize(); // 座ると股が上を向くので、ももと同じ明るさにそろえる
    facing.set([v.x, v.y, v.z], i * 3);

    // 結びつけ：すそは足に、腰は体に。後ろは低い所まで体に残す（足を前へ出しても、おしりの丸みがくずれない）
    const limb = smoothstep(HIP + 0.04 + Math.min(pz, 0) * 0.55 - py, 0, 0.075);
    const left = smoothstep(px, -0.022, 0.022);
    skinIndex.setXYZW(i, 0, 1, 2, 0);
    skinWeight.setXYZW(i, 1 - limb, limb * (1 - left), limb * left, 0);

    // 座った形：ももを薄くする（立っているときの厚みのまま前へ倒すと、ももが高く盛り上がる）。おしりの下は、座面にそろえる
    const thin = pz > 0 ? thigh(f) / d : (HIP - seat + 0.006) / d;
    sitting[i * 3] = px;
    sitting[i * 3 + 1] = lerp(Math.max(py, seat), py, limb);
    sitting[i * 3 + 2] = pz * lerp(1, Math.min(1, thin), limb);
  }
  geometry.morphAttributes.position = [new THREE.BufferAttribute(sitting, 3)];
  geometry.morphAttributes.normal = [new THREE.BufferAttribute(facing, 3)];
  geometry.userData.jointed = true;
  return geometry;
}

// ---------------------------------------------------------------- きちんとした服（上着・スカート）
/** 上着の胴。シャツより短く、すそが少し広がる */
export const jacket = (f, hem) => topped(f, turned([
  [widthAt(f, hem) + 0.008, hem], [widthAt(f, hem + 0.04) + 0.005, hem + 0.04], [widthAt(f, hem + 0.09) + 0.002, hem + 0.09], ...f.cloth.filter(([, y]) => y > hem + 0.12),
], { open: 0.013, depth: f.depth, forward: f.belly }));

/** スカート。over = 上に重なる上着のすその高さ */
export function skirt(f, hem, over) {
  const w = f.cloth[0][0];
  return turned([
    [(w + 0.012) * 1.02, hem], [(w + 0.004) * 1.014, hem + 0.04], [widthAt(f, over) - 0.014, over], [widthAt(f, over + 0.05) - 0.022, over + 0.05],
  ], { open: 0.011, tuck: 0.03, depth: f.depth, forward: f.belly });
}

/** 袖口の折り返し */
export function cuff(f, s, length) {
  const r = f.arm.r[0] + 0.024;
  return onShoulder(f, s, turned([[r + 0.003, -length - 0.004], [r + 0.006, -length + 0.008], [r + 0.005, -length + 0.026], [r - 0.004, -length + 0.032]], { open: 0.014 }));
}

/** 丸えり：首から肩へ、左右に分かれて寝かせた布 */
export function roundCollar(f, { wide = 0.058, thick = 0.011 } = {}) {
  const AROUND = 160;
  const ACROSS = 14;
  const position = [];
  const uv = []; // u = 首から外のふちへの割合（縫い目を描くため）
  const index = [];
  const neck = neckOf(f);
  const r0 = neck.r * 0.92;
  const y0 = neck.y + 0.018;
  for (let j = 0; j < AROUND; j++) {
    const a = (j / AROUND) * Math.PI * 2;
    const gap = Math.min(Math.abs(Math.atan2(Math.sin(a), Math.cos(a))), Math.PI); // 正面から
    const width = wide * (gap < 0.75 ? Math.sqrt(Math.max(0, 1 - ((0.75 - gap) / 0.75) ** 2)) : 1);
    for (let i = 0; i <= ACROSS * 2; i++) {
      const under = i > ACROSS;
      const t = under ? 2 - i / ACROSS : i / ACROSS;
      const lift = Math.sqrt(Math.max(0, 1 - t ** 6)) * thick * (under ? -0.6 : 1);
      const out = t * width;
      const y = y0 - out * 0.62;
      const r = Math.max(r0 + out * 0.72, widthAt(f, y) + 0.004) + lift * 0.6; // 肩の傾きに沿わせる
      position.push(Math.sin(a) * r, y + lift * 0.8, Math.cos(a) * r * 0.95 + 0.006);
      uv.push(t, 0);
    }
  }
  const n = ACROSS * 2 + 1;
  for (let j = 0; j < AROUND; j++) for (let i = 0; i < n - 1; i++) {
    const a = j * n + i;
    const b = ((j + 1) % AROUND) * n + i;
    index.push(a, a + 1, b + 1, a, b + 1, b);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return topped(f, geometry);
}

/** 服の正面にのせる、丸いボタン。ys = 高さ */
export function buttons(cloth, ys, { x = 0, r = 0.0125 } = {}) {
  const board = new THREE.Mesh(cloth);
  return ys.map((y) => {
    const hit = new THREE.Raycaster(new THREE.Vector3(x, y, 2), new THREE.Vector3(0, 0, -1)).intersectObject(board)[0];
    const geometry = new THREE.SphereGeometry(r, 24, 16);
    geometry.scale(1, 1, 0.5);
    geometry.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), hit.face.normal));
    return geometry.translate(...hit.point.toArray());
  });
}

/**
 * 座ったときの布の形（geometry に「変形先」として足す）。前のすそは、前へ出した足の上にのり、後ろは座面に広がる。
 * seat = おしりの下（座面）の高さ、over = 下に重なる布（スカート）より、これだけ外へ出す、hem = 座面まで下ろす、すその高さ（なければ下ろさない）
 */
export function drape(f, geometry, seat, { over = 0, hem = 0 } = {}) {
  const from = geometry.attributes.position;
  const to = new Float32Array(from.count * 3);
  const high = (f.pants ? thigh(f) : f.leg.r) + 0.013 + over; // 足の上の面の高さ
  const wide = (f.pants ? f.pants.w - f.leg.x : f.leg.r) + 0.013 + over; // 足の幅の半分
  const flat = seat + 0.004;
  const fall = Math.max(0, hem - flat);
  for (let i = 0; i < from.count; i++) {
    const [x, y, z] = [from.getX(i), from.getY(i), from.getZ(i)];
    const front = smoothstep(z, 0.0, 0.1);
    const off = Math.max(0, Math.abs(x) - f.leg.x);
    const dome = off < wide ? HIP + high * Math.sqrt(1 - (off / wide) ** 2) : HIP; // 足の上の面
    const top = lerp(flat, off < wide * 0.8 ? dome : lerp(Math.max(dome, HIP), flat, smoothstep(off, wide * 0.8, wide + 0.05)), front);
    const low = y - fall * smoothstep(hem + 0.12 - y, 0, 0.12); // 丈の短い布も、座面までとどかせる
    const gap = top - low;
    const soft = Math.max(0.03 - Math.abs(gap), 0) / 0.03;
    const lifted = Math.max(0, gap) + soft * soft * 0.0075;
    const spread = 1 + 0.05 * smoothstep(0.3 - y, 0, 0.1) * (1 - front);
    to[i * 3] = x * spread;
    to[i * 3 + 1] = low + lifted;
    to[i * 3 + 2] = z * spread + front * (over * smoothstep(0.34 - y, 0, 0.05) + 0.022 * smoothstep(0.38 - y, 0, 0.1) + Math.min(lifted * 0.6, 0.04));
  }
  const sitting = new THREE.BufferGeometry();
  sitting.setAttribute('position', new THREE.BufferAttribute(to, 3));
  sitting.setIndex(geometry.index);
  sitting.computeVertexNormals();
  geometry.morphAttributes.position = [sitting.attributes.position];
  geometry.morphAttributes.normal = [sitting.attributes.normal];
  return geometry;
}
