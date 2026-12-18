// こたつの布団と、台の上の小物。布団は1枚の布として、毎回 形を計算する（座った人のひざにかかり、入るときは すそが上がる）。
// 形はこたつの座標（まんなかが原点）で作る。辺の番号は 0 = 奥（-z）、1 = 左（-x）、2 = 手前（+z）、3 = 右（+x）。カタログの anchors.seats と同じ並び。
// だれが座っているかは、キャラ（life.js）が毎コマ guest() で伝える。伝えなくなると、すそは自分で下りる。
import * as THREE from 'three';
import { at, round, solidPart, sphere } from '../core/lowpoly.js';

export const KOTATSU_TOP = 0.29; // 台の上の面
export const KOTATSU_SEAT = { y: 0.03, off: 0.67 }; // 座る高さと、まんなかからの距離。台の面との差は、机と椅子（0.66 と 0.4）と同じにしてある
const EDGE = 0.395; // 台のふちの下から、布が出てくる所
const OUT = 0.665; // 床に広がった、すその端
const TUCK = 0.3; // 台の下に入っている所
const HIGH = 0.222;
const FLOOR = 0.056;
const BELLY = 0.545; // 座った人のおなか（まんなかからの距離）
const LAP = 0.205; // ひざの上の布の高さ
const THICK = 0.027; // 厚みの半分
const AROUND = 168;
const ALONG = 26;
const LINING = '#fff3e0';

const { smoothstep, lerp, clamp } = THREE.MathUtils;

/** 角の丸い四角の、まわりの点と向き。half = まんなかから辺まで */
function edgeAt(k, half, corner) {
  const straight = (half - corner) * 2;
  const arc = (Math.PI / 2) * corner;
  const side = straight + arc;
  let d = k * side * 4;
  const i = Math.min(3, Math.floor(d / side));
  d -= i * side;
  const turn = Math.PI + i * (Math.PI / 2); // 辺の向き（0 = +z）。奥から始めて、左・手前・右へ回る
  let angle = 0;
  let along = d - straight / 2;
  let out = half;
  if (d > straight) {
    angle = (d - straight) / corner;
    along = straight / 2 + Math.sin(angle) * corner;
    out = half - corner + Math.cos(angle) * corner;
  }
  const [s, c] = [Math.sin(turn), Math.cos(turn)];
  // 辺に沿って進む向きは、外向きを左へ90度回したもの
  return { x: s * out + c * along, z: c * out - s * along, side: i, across: along, corner: angle / (Math.PI / 2) };
}

export function buildKotatsuQuilt(palette) {
  const group = new THREE.Group();
  group.name = 'quilt';
  const row = AROUND + 1;
  const count = row * (ALONG + 1);
  const rest = new Float32Array(count * 3);
  const puff = new Float32Array(count);
  const spots = []; // 布の上の点：t = 台のふち（0）からすそ（1）へ。マイナスは台の下
  for (let i = 0; i <= ALONG; i++) {
    const t = i < 3 ? -1 + i / 3 : ((i - 3) / (ALONG - 3)) ** 0.9;
    for (let j = 0; j <= AROUND; j++) {
      const k = (j % AROUND) / AROUND;
      const a = edgeAt(k, EDGE, 0.07);
      const b = edgeAt(k, OUT, 0.17);
      const n = i * row + j;
      spots.push({ t, k, a, b });
      // 縫い目を描くための、広げた布の上の場所
      const q = edgeAt(k, EDGE + 0.3 * t, 0.07 + 0.1 * Math.max(0, t));
      rest.set([q.x, 0, q.z], n * 3);
      const end = (1 - t) * 0.34;
      puff[n] = THICK * Math.sqrt(Math.max(0, 1 - (1 - Math.min(1, end / 0.044)) ** 2)) * (t < 0 ? 0.6 : 1);
    }
  }
  const sheet = (color, flip, surface) => {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
    geometry.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
    geometry.setAttribute('rest', new THREE.BufferAttribute(rest, 3));
    const index = [];
    for (let i = 0; i < ALONG; i++) {
      for (let j = 0; j < AROUND; j++) {
        const a = i * row + j;
        const quad = [a, a + row, a + 1, a + 1, a + row, a + row + 1];
        index.push(...(flip ? quad.reverse() : quad));
      }
    }
    geometry.setIndex(index);
    const one = solidPart(geometry, color, { roughness: 1, surface, extra: {} });
    one.frustumCulled = false;
    if (!flip) one.castShadow = false; // 影は、すぐ内側の裏の布が落とす（表の布が落とすと、光の裏側の斜面に、自分の影のすじが出る）
    group.add(one);
    return geometry;
  };
  const top = sheet(palette.rug, false, 'futon');
  const under = sheet(palette[LINING] ?? LINING, true, 'sheet');

  const mid = new Float32Array(count * 3);
  /** laps・lifts = 辺ごとの、ひざにかかっている量と、すそを持ち上げている量（0〜1） */
  function pose(laps = [0, 0, 0, 0], lifts = [0, 0, 0, 0]) {
    for (let n = 0; n < count; n++) {
      const { t, k, a, b } = spots[n];
      let x;
      let y;
      let z;
      if (t < 0) {
        const s = lerp(1, TUCK / EDGE, -t);
        [x, y, z] = [a.x * s, HIGH, a.z * s];
      } else {
        const bend = a.corner * (1 - a.corner) * 4; // 角 = 1
        const fold = Math.sin(k * Math.PI * 2 * 20) * (0.35 + 0.65 * bend) + 0.5 * Math.sin(k * Math.PI * 2 * 11 + 1);
        const spread = t ** 1.15 + 0.02 * fold * smoothstep(t, 0.25, 1);
        x = lerp(a.x, b.x, spread);
        z = lerp(a.z, b.z, spread);
        const fall = 0.5 + 0.5 * Math.cos(Math.PI * clamp(t * 1.04, 0, 1));
        const full = Math.sqrt(Math.max(0, 1 - t ** 2.4)); // 綿の入った布団は、ふちの下でいったんふくらんでから落ちる
        y = FLOOR + (HIGH - FLOOR) * lerp(fall, full, 0.5) + 0.005 * fold * smoothstep(t, 0.2, 0.7) * (1 - smoothstep(t, 0.8, 1));
        for (let side = 0; side < 4; side++) {
          const lap = laps[side];
          const lift = lifts[side];
          if (lap < 0.001 && lift < 0.001) continue;
          const turn = Math.PI + side * (Math.PI / 2);
          const [s, c] = [Math.sin(turn), Math.cos(turn)];
          const out = x * s + z * c;
          const across = x * c - z * s;
          if (out < EDGE - 0.05) continue;
          const here = (1 - smoothstep(Math.abs(across), 0.125, 0.235)) * (a.side === side || a.corner > 0 ? 1 : 0);
          if (here <= 0) continue;
          const lapOut = lerp(EDGE, BELLY, t ** 0.9);
          const lapY = lerp(HIGH, LAP, smoothstep(t, 0, 0.9)) + 0.012 * Math.sin(t * Math.PI);
          const w = here * lap;
          const nextOut = lerp(out, lapOut, w);
          y = lerp(y, lapY, w);
          y += here * lift * 0.17 * t ** 1.3;
          x += s * (nextOut - out + here * lift * 0.03 * t);
          z += c * (nextOut - out + here * lift * 0.03 * t);
        }
      }
      mid[n * 3] = x;
      mid[n * 3 + 1] = y;
      mid[n * 3 + 2] = z;
    }
    const p = top.attributes.position.array;
    const q = under.attributes.position.array;
    for (let i = 0; i <= ALONG; i++) {
      for (let j = 0; j <= AROUND; j++) {
        const n = i * row + j;
        const e = (i * row + ((j + 1) % AROUND)) * 3;
        const w = (i * row + ((j + AROUND - 1) % AROUND)) * 3;
        const f = (i < ALONG ? n + row : n) * 3;
        const g = (i > 0 ? n - row : n) * 3;
        const ux = mid[f] - mid[g], uy = mid[f + 1] - mid[g + 1], uz = mid[f + 2] - mid[g + 2];
        const vx = mid[e] - mid[w], vy = mid[e + 1] - mid[w + 1], vz = mid[e + 2] - mid[w + 2];
        const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
        const size = puff[n] / (Math.hypot(nx, ny, nz) || 1);
        const m = n * 3;
        p[m] = mid[m] + nx * size; p[m + 1] = mid[m + 1] + ny * size; p[m + 2] = mid[m + 2] + nz * size;
        q[m] = mid[m] - nx * size; q[m + 1] = mid[m + 1] - ny * size; q[m + 2] = mid[m + 2] - nz * size;
      }
    }
    for (const one of [top, under]) {
      one.attributes.position.needsUpdate = true;
      one.computeVertexNormals();
      // つなぎ目（まわりの始めと終わり）の向きをそろえる
      const normal = one.attributes.normal;
      for (let i = 0; i <= ALONG; i++) {
        const [a, b] = [i * row, i * row + AROUND];
        const v = new THREE.Vector3(normal.getX(a) + normal.getX(b), normal.getY(a) + normal.getY(b), normal.getZ(a) + normal.getZ(b)).normalize();
        normal.setXYZ(a, v.x, v.y, v.z);
        normal.setXYZ(b, v.x, v.y, v.z);
      }
    }
  }
  pose();
  return { group, pose };
}

/** みかんを盛った、浅いかご。 */
function mikan() {
  const g = new THREE.Group();
  const wall = [[0, 0.004], [0.05, 0.002], [0.062, 0.006], [0.098, 0.05], [0.101, 0.054], [0.094, 0.052], [0.058, 0.012], [0, 0.01]];
  g.add(solidPart(new THREE.LatheGeometry(new THREE.SplineCurve(wall.map(([r, y]) => new THREE.Vector2(r, y))).getPoints(40).map((q) => new THREE.Vector2(Math.max(q.x, 0), q.y)), 36), '#b98d5a', { roughness: 0.7, extra: { side: THREE.DoubleSide } }));
  for (const [x, z, y, r] of [[-0.042, 0.008, 0.05, 0.041], [0.04, 0.026, 0.05, 0.042], [0.008, -0.044, 0.051, 0.04], [0.002, 0.0, 0.096, 0.041]]) {
    const one = sphere(r, '#e9973f', { roughness: 0.5 });
    one.scale.y = 0.86;
    g.add(at(one, x, y, z), at(round(0.006, 0.006, 0.004, '#6f9c62', { cast: false }), x, y + r * 0.86, z));
  }
  return g;
}

/**
 * 布団と、台の上の小物（ノート・湯呑み・みかん）を足す。things = { notebook, mug（飲み物の器） }
 * root.userData.kotatsu = { face(辺, すぐに), guest(辺, ひざ, すそ) }
 */
export function addKotatsu(root, palette, { notebook, mug }) {
  const quilt = buildKotatsuQuilt(palette);
  root.add(quilt.group);

  const table = new THREE.Group(); // 辺 0（奥の席）の人から見た並び。台の上のものは動かさない（勉強する子が、辺 0 に座る。ユーザー：回るのは無し）
  table.position.y = KOTATSU_TOP;
  table.add(at(notebook, 0, 0, -0.23), at(mug, 0.325, 0, -0.265), at(mikan(), -0.14, 0, 0.21));
  root.add(table);

  const laps = [0, 0, 0, 0];
  const lifts = [0, 0, 0, 0];
  const wanted = new Map();
  let moving = false;
  root.userData.kotatsu = {
    /** 前は、台の上のものを座った人のほうへ回していた。いまは動かさない（呼ばれても何もしない） */
    face() {},
    /** 毎コマ呼ぶ。lap = ひざにかかる量、lift = すそを持ち上げる量、now = 途中をとばす */
    guest(side, lap, lift = 0, now = false) {
      wanted.set(side, { lap, lift });
      if (now) { laps[side] = lap; lifts[side] = lift; moving = true; }
    },
  };
  root.userData.tick = (dt) => {
    for (let side = 0; side < 4; side++) {
      const { lap = 0, lift = 0 } = wanted.get(side) ?? {};
      const [a, b] = [lap - laps[side], lift - lifts[side]];
      if (Math.abs(a) < 0.001 && Math.abs(b) < 0.001) continue;
      laps[side] += a * (1 - Math.exp(-dt * 7));
      lifts[side] += b * (1 - Math.exp(-dt * 9));
      moving = true;
    }
    wanted.clear();
    if (moving) quilt.pose(laps, lifts);
    moving = false;
  };
}
