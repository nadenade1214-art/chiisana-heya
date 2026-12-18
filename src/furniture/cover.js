// 掛け布団。ベッドに敷いてある布団も、キャラがかぶる布団も、この1枚（別の布団が出てくると「にょきっと」生えて見える）。
// 長さの変わらない1枚の布として、毎回 形を計算する：足もとから敷き、めくった分は折り返して上に重なる（裏地が見える）。
// ベッドの座標（頭が -z、足が +z）で作る。ふちを動かすのは、キャラの手だけ（life.js）。
import * as THREE from 'three';
import { solidPart } from '../core/lowpoly.js';

const BED = 0.4; // マットレスの上の面
const FOOT = 0.905; // 足もとのはし（z）
const HEAD = -0.22; // 胸もとのふち（z）。敷いてあるときも、かけているときも同じ
const LENGTH = FOOT - HEAD;
const HALF = 0.485; // 幅の半分
const THICK = 0.042; // 厚みの半分
const CORNER = 0.08; // 角の丸み
const CURL = 0.048; // 折り返しの丸みの半径
const ACROSS = 30;
const ALONG = 60;
const LINING = '#fff3e0';

const { clamp, smoothstep } = THREE.MathUtils;
const dense = (t) => { const a = t * 2 - 1; return (Math.sin(a * Math.PI / 2) * 0.6 + a * 0.4 + 1) / 2; }; // はしのほうほど細かく

/** ふちを、足もとから r の所に置くには、どれだけ折り返せばよいか。 */
function turned(r) {
  let low = 0;
  let high = LENGTH;
  for (let i = 0; i < 24; i++) {
    const q = (low + high) / 2;
    const at = q < Math.PI * CURL ? LENGTH - q + CURL * Math.sin(q / CURL) : LENGTH - q - (q - Math.PI * CURL);
    if (at > r) low = q; else high = q;
  }
  return (low + high) / 2;
}

/**
 * 布団の下の体の高さ（マットレスの面から）。body = { hip: おしりの z, tilt: 上半身の倒れ方（0 = 起きている、π/2 = あおむけ）, amount: 布団の下にいる量 }
 */
const LEG = { length: 0.36, height: 0.165 };
const BELLY = { axis: 0.1, radius: 0.105 };
function bodyAt(z, body) {
  if (!body || body.amount <= 0) return 0;
  const toe = body.hip + LEG.length;
  const legs = LEG.height * (1 - smoothstep(z, toe - 0.03, toe + 0.2));
  const c = Math.cos(body.tilt);
  const s = Math.max(Math.sin(body.tilt), 0.25);
  const front = body.hip + BELLY.radius * c;
  const belly = clamp(BELLY.axis + BELLY.radius * s + Math.max(0, front - z) * (c / s), 0, 0.36)
    * (1 - smoothstep(z, front, front + 0.2)) * smoothstep(body.tilt, 0.25, 0.8);
  return Math.max(legs, belly) * body.amount;
}

export function buildCover(palette) {
  const group = new THREE.Group();
  group.name = 'cover';
  const row = ACROSS + 1;
  const count = row * (ALONG + 1);
  const rest = new Float32Array(count * 3);
  const puff = new Float32Array(count); // その場所の厚み。はしで丸くとじる
  const us = [];
  const ss = [];
  for (let i = 0; i <= ALONG; i++) ss.push(dense(i / ALONG) * LENGTH);
  for (let j = 0; j <= ACROSS; j++) us.push(dense(j / ACROSS) * 2 - 1);
  for (let i = 0; i <= ALONG; i++) {
    const end = Math.min(ss[i], LENGTH - ss[i]);
    const cut = end < CORNER ? CORNER - Math.sqrt(CORNER ** 2 - (CORNER - end) ** 2) : 0;
    for (let j = 0; j <= ACROSS; j++) {
      const n = i * row + j;
      rest.set([us[j] * (HALF - cut), 0, ss[i]], n * 3);
      const edge = Math.min(end, (1 - Math.abs(us[j])) * HALF, 0.06) / 0.06;
      puff[n] = THICK * Math.sqrt(Math.max(0, 1 - (1 - edge) ** 2));
    }
  }
  const sheet = (color, flip, surface) => {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
    geometry.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
    geometry.setAttribute('rest', new THREE.BufferAttribute(rest, 3));
    const index = [];
    for (let i = 0; i < ALONG; i++) {
      for (let j = 0; j < ACROSS; j++) {
        const a = i * row + j;
        const quad = [a, a + 1, a + row, a + 1, a + row + 1, a + row];
        index.push(...(flip ? quad.reverse() : quad));
      }
    }
    geometry.setIndex(index);
    const one = solidPart(geometry, color, { roughness: 1, surface, extra: {} });
    one.raycast = () => {}; // 模様替えのときは、ベッド本体をつかむ
    one.frustumCulled = false;
    group.add(one);
    return geometry;
  };
  const top = sheet(palette.rug, false, 'quilt'); // 無地（surface.js）
  const under = sheet(palette[LINING] ?? LINING, true, 'sheet');

  const mid = new Float32Array(count * 3);
  let made = '';
  /**
   * rim = ふちの場所（z）。lift = 手で持っているふちの高さ（ベッドの座標の y。null = 持っていない）
   * body = 布団の下の体（bodyAt）。breath = 寝息（-1〜1）
   */
  function pose({ rim = HEAD, lift = null, body = null, breath = 0 } = {}) {
    const key = JSON.stringify([rim, lift, body, breath]);
    if (key === made) return;
    made = key;
    const q = turned(clamp(FOOT - rim, 0.2, LENGTH));
    const flat = LENGTH - q; // ここから先が折り返し
    const path = (s) => {
      if (s <= flat) return [s, 0];
      const a = (s - flat) / CURL;
      if (a < Math.PI) return [flat + CURL * Math.sin(a), CURL * (1 - Math.cos(a))];
      return [flat - (s - flat - Math.PI * CURL), CURL * 2];
    };
    const surface = (z, x) => {
      const side = 1 - smoothstep(Math.abs(x), 0.12, HALF - 0.035);
      const folds = 0.004 * Math.sin(z * 15 + x * 8) + 0.003 * Math.sin(x * 23 - z * 6);
      return BED + THICK + folds + bodyAt(z, body) * (1 + 0.035 * breath) * side;
    };
    const [rimAt, rimUp] = path(LENGTH);
    const up = lift === null ? 0 : Math.max(0, lift - surface(FOOT - rimAt, 0) - rimUp);
    const reach = clamp(q * 0.8, 0.26, 0.4); // 持ち上げたとき、ふちからこれだけの長さがいっしょに上がる
    for (let i = 0; i <= ALONG; i++) {
      const [d, h] = path(ss[i]);
      const z = FOOT - d;
      const held = up * smoothstep(ss[i], LENGTH - reach, LENGTH);
      for (let j = 0; j <= ACROSS; j++) {
        const n = (i * row + j) * 3;
        const x = rest[n];
        mid[n] = x;
        mid[n + 1] = surface(z, x) + h + held * (1 - smoothstep(Math.abs(x), 0.16, HALF));
        mid[n + 2] = z;
      }
    }
    // 面の向きを求めて、表と裏へ厚みを付ける
    const a = top.attributes.position.array;
    const b = under.attributes.position.array;
    for (let i = 0; i <= ALONG; i++) {
      for (let j = 0; j <= ACROSS; j++) {
        const n = i * row + j;
        const e = (j < ACROSS ? n + 1 : n) * 3;
        const w = (j > 0 ? n - 1 : n) * 3;
        const f = (i < ALONG ? n + row : n) * 3;
        const k = (i > 0 ? n - row : n) * 3;
        const ux = mid[e] - mid[w], uy = mid[e + 1] - mid[w + 1], uz = mid[e + 2] - mid[w + 2];
        const vx = mid[f] - mid[k], vy = mid[f + 1] - mid[k + 1], vz = mid[f + 2] - mid[k + 2];
        const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
        const size = puff[n] / (Math.hypot(nx, ny, nz) || 1);
        const m = n * 3;
        a[m] = mid[m] + nx * size; a[m + 1] = mid[m + 1] + ny * size; a[m + 2] = mid[m + 2] + nz * size;
        b[m] = mid[m] - nx * size; b[m + 1] = mid[m + 1] - ny * size; b[m + 2] = mid[m + 2] - nz * size;
      }
    }
    for (const one of [top, under]) {
      one.attributes.position.needsUpdate = true;
      one.computeVertexNormals();
    }
  }

  const spot = new THREE.Vector3();
  /** 部屋の座標の場所を、ベッドの座標に直す。 */
  const local = (point) => group.parent.worldToLocal(spot.copy(point));
  pose();
  return { group, pose, local, head: HEAD };
}
