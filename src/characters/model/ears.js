// 耳。頭とは溶け合わせず、ぬいぐるみのように「ふちに厚みがあり、内側がくぼんだ1枚」を作って、根もとを頭に差し込む。
// （溶け合わせると、つけ根に膜やくぼみができ、内側の色も頭へ流れてしまう）
// 点の uv.x に「ふちからの位置」を入れる：0 = 表のまんなか、1 = ふち、2 = 裏のまんなか。塗り分けに使う。
import * as THREE from 'three';

const AROUND = 72;
const RINGS = 20;

/**
 * 左の耳（画面の右、x がプラス）を作る。side = -1 なら左右を返す。
 * @param points 外まわりの点 [x, y]（下から反時計まわり）
 * soft = 断面の丸さ。2.8 = ふちまで厚い板、2 = まるい枕のようにふっくら
 * root = 根もとの裏のふくらみ（横から見て薄い板に見えないように、下ほど厚くする）
 * @param place  (x, y, z) => [x, y, z]。平らな耳の点を、頭の上の場所へ移す
 */
function leaf({ points, center, thick, dent = 0, back = 1, root = 0, soft = 2.8 }, place, side) {
  const line = new THREE.CatmullRomCurve3(points.map(([x, y]) => new THREE.Vector3(x, y, 0)), true, 'centripetal').getSpacedPoints(AROUND).slice(0, AROUND);
  const position = [];
  const uv = [];
  const index = [];
  const put = (ρ, z, rim, j) => {
    const x = center[0] + (line[j].x - center[0]) * ρ;
    const y = center[1] + (line[j].y - center[1]) * ρ;
    const p = place(x, y, z < 0 ? z * (1 + root * THREE.MathUtils.smoothstep(-y, -0.17, 0.02)) : z);
    position.push(p[0] * side, p[1], p[2]);
    uv.push(rim, 0);
  };
  const rows = [];
  for (let i = 1; i <= RINGS; i++) rows.push([Math.sin((i / RINGS) * Math.PI / 2), 1]);
  for (let i = RINGS - 1; i >= 1; i--) rows.push([Math.sin((i / RINGS) * Math.PI / 2), -1]);
  put(0, thick - dent, 0, 0);
  for (const [ρ, face] of rows) {
    // ふちの近くまで厚く、最後だけ丸める（だ円の断面だと、ふちがとがって紙のように見える）
    const bulge = Math.max(0, 1 - ρ ** soft) ** 0.5;
    const z = face > 0 ? thick * bulge - dent * (1 - THREE.MathUtils.smoothstep(ρ, 0.2, 0.86)) : -thick * back * bulge;
    for (let j = 0; j < AROUND; j++) put(ρ, z, face > 0 ? ρ : 2 - ρ, j);
  }
  put(0, -thick * back, 2, 0);
  const tri = (a, b, c) => (side > 0 ? index.push(a, b, c) : index.push(a, c, b));
  const at = (row, j) => 1 + row * AROUND + (j % AROUND);
  const last = 1 + rows.length * AROUND;
  for (let j = 0; j < AROUND; j++) {
    tri(0, at(0, j), at(0, j + 1));
    for (let row = 0; row < rows.length - 1; row++) {
      tri(at(row, j), at(row + 1, j), at(row + 1, j + 1));
      tri(at(row, j), at(row + 1, j + 1), at(row, j + 1));
    }
    tri(last, at(rows.length - 1, j + 1), at(rows.length - 1, j));
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return geometry;
}

/** まっすぐな耳を置く。lean = 外へのかたむき、yaw = 外への向き、tip = 前後のかたむき */
function stand(at, lean, yaw, tip = 0) {
  const m = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(tip, yaw, -lean, 'YXZ')).setPosition(...at);
  const v = new THREE.Vector3();
  return (x, y, z) => v.set(x, y, z).applyMatrix4(m).toArray();
}

/** 曲がった耳を置く。spine = 根もとから先への道すじ（頭の上の場所）。wide = 耳の幅の向き */
function along(spine, length, wide) {
  const line = new THREE.CatmullRomCurve3(spine.map((one) => new THREE.Vector3(...one)));
  const across = new THREE.Vector3(...wide).normalize();
  return (x, y, z) => {
    const t = THREE.MathUtils.clamp(y / length, 0, 1);
    const p = line.getPointAt(t);
    const way = line.getTangentAt(t);
    if (y < 0 || y > length) p.addScaledVector(way, y < 0 ? y : y - length);
    const out = new THREE.Vector3().crossVectors(across, way).normalize();
    return p.addScaledVector(across, x).addScaledVector(out, z).toArray();
  };
}

const circle = (r) => [...Array(12).keys()].map((i) => { const a = -Math.PI / 2 + (i / 12) * Math.PI * 2; return [Math.cos(a) * r, Math.sin(a) * r]; });
const mirror = (right, top, bottom) => [...bottom, ...right, ...top, ...[...right].reverse().map(([x, y]) => [-x, y])];

/** 耳のつけ根の場所（動かすときの、回るまんなか）を覚えておく */
const rooted = (root, make) => Object.assign(make, { root });

export const EAR = {
  /** 丸い耳（くま） */
  round: ({ r = 0.092, at = [0.232, 0.205, -0.012], thick = 0.042 } = {}) => rooted(at, (side) =>
    leaf({ points: circle(r), center: [0, 0], thick, dent: thick * 0.8, back: 1.4, root: 0.5 }, stand(at, 0.6, 0.22), side)),

  /** とがった耳（猫・柴）。h = 高さ、w = 根もとの半分の幅 */
  point: ({ h = 0.21, w = 0.094, at = [0.158, 0.15, -0.01], lean = 0.24, yaw = 0.24, thick = 0.042, tip = 0.02 } = {}) => rooted(at, (side) =>
    leaf({
      points: mirror([[w * 0.72, -0.062], [w * 0.98, 0.004], [w * 0.66, h * 0.48], [tip, h * 0.95]], [[0, h]], [[0, -0.09]]),
      center: [0, 0.02], thick, dent: thick * 0.8, back: 1.35, root: 0.9,
    }, stand(at, lean, yaw, -0.06), side)),

  /** 垂れ耳（ビーグル・ぶち・プードル）。頭の上の横から出て、ほおの外へ下がる */
  drop: ({ length = 0.23, w = 0.072, thick = 0.04, spine = [[0.135, 0.15, 0.0], [0.196, 0.165, 0.002], [0.256, 0.112, 0.01], [0.283, 0.02, 0.018], [0.288, -0.06, 0.02]], top = 0.5 } = {}) => rooted(spine[0], (side) =>
    leaf({
      points: mirror([[w * top, 0.01], [w * 0.82, length * 0.4], [w, length * 0.74], [w * 0.62, length * 0.96]], [[0, length * 1.02]], [[0, -0.01]]),
      center: [0, length * 0.55], thick, back: 1,
    }, along(spine, length, [-0.34, 0, 1]), side)),

  /** 長い毛の垂れ耳（シーズー）。すそは毛束の丸い山。tied = 先のほうを結ぶ（くびれを作る） */
  long: ({ length = 0.3, w = 0.08, thick = 0.03, tied = false, back = 0.8, soft = 2.8, wide = [-0.7, 0, 1], spine = [[0.13, 0.13, -0.02], [0.21, 0.155, -0.015], [0.28, 0.09, -0.008], [0.306, -0.02, 0.0], [0.308, -0.14, 0.008]] } = {}) => rooted(spine[0], (side) =>
    leaf({
      points: tied
        ? mirror([[w * 0.5, 0.01], [w * 0.92, length * 0.34], [w * 0.86, length * 0.56], [w * 0.36, length * 0.7], [w * 0.74, length * 0.86], [w * 0.62, length * 0.99], [w * 0.3, length * 0.985]], [[0, length * 1.05]], [[0, -0.01]])
        : mirror([[w * 0.5, 0.01], [w * 0.88, length * 0.4], [w * 1.04, length * 0.72], [w * 0.98, length * 0.93], [w * 0.66, length * 0.99], [w * 0.5, length * 0.95]], [[w * 0.28, length * 1.05], [0, length * 1.07], [-w * 0.28, length * 1.05]], [[0, -0.01]]),
      center: [0, length * 0.55], thick, back, soft,
    }, along(spine, length, wide), side)),

  /** 先が前へ折れた耳（シュナウザー） */
  fold: ({ length = 0.22, w = 0.078, thick = 0.016 } = {}) => rooted([0.14, 0.13, -0.034], (side) =>
    leaf({
      points: mirror([[w, 0], [w * 0.98, length * 0.4], [w * 0.62, length * 0.72], [0.018, length * 0.97]], [[0, length]], [[0, -0.02]]),
      center: [0, length * 0.42], thick, back: 2.5, // 厚みは外側（裏）へ。内側へ厚くすると、折れた先と重なって突き抜ける
    }, along([[0.14, 0.13, -0.03], [0.158, 0.2, -0.03], [0.17, 0.24, -0.012], [0.178, 0.245, 0.016], [0.186, 0.216, 0.037], [0.196, 0.155, 0.053]], length, [1, -0.25, -0.2]), side)),
};
