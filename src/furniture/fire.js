// 暖炉の中身：薪（まき）と炭と炎。画像は使わず、形と色を計算で作る。
//   薪 … 少しいびつな丸太と、割った半割りの丸太。外は樹皮のすじ、切り口は年輪。
//          火に近いところほど黒く焦げて、焦げのひび割れが赤くゆっくり光る。
//   炭 … 薪の下の小さなかたまり。焦げと同じひびが光る。
//   炎 … すけて重なる、やわらかい炎。ゆらぎ（雑音）が下から上へ流れて、形がたえず変わる。
// 火の強さ（glow 0〜1）と時刻は、update(glow, dt) で伝える。
import * as THREE from 'three';
import { NOISE, RAISED, RAISE } from '../core/surface.js';

const own = (material) => { material.userData.own = true; return material; };

// 火のまんなか（暖炉の中の座標）。焦げの強さは、ここからの近さで決める
const HEART = new THREE.Vector3(0, 0.12, -0.065);

/**
 * 薪1本の形。r = 太さ、len = 長さ、split = 半割り（切り口の平らな面がある）
 * 属性 kind: 0 = 樹皮、1 = 割った面の木、2 = 切り口。edge: 切り口のまんなか 0 → ふち 1
 */
function logGeometry(r, len, seed, split) {
  const N = 30;
  const L = 14;
  const rnd = (k) => Math.sin(seed * 12.9898 + k * 78.233) * 0.5 + 0.5;
  // 輪切りの形（左右に少しつぶれた、いびつな円。半割りは、半円と平らな面）
  const ring = [];
  for (let i = 0; i < N; i++) {
    if (split) {
      const arc = Math.round(N * 0.68);
      if (i < arc) {
        const a = (Math.PI * i) / (arc - 1);
        const w = 1 + 0.04 * Math.sin(a * 5 + seed) + 0.025 * Math.sin(a * 11 + seed * 2);
        ring.push({ x: Math.cos(a) * r * w, y: Math.sin(a) * r * w * 0.92, flat: false });
      } else {
        const t = (i - arc + 1) / (N - arc + 1);
        ring.push({ x: -r + 2 * r * t, y: 0.004 * Math.sin(t * 9 + seed), flat: true });
      }
    } else {
      const a = (Math.PI * 2 * i) / N;
      const w = 1 + 0.05 * Math.sin(a * 3 + seed) + 0.03 * Math.sin(a * 7 + seed * 2.3) + 0.012 * Math.sin(a * 17 + seed);
      ring.push({ x: Math.cos(a) * r * w, y: Math.sin(a) * r * w * 0.94, flat: false });
    }
  }
  const pos = [];
  const kind = [];
  const edge = [];
  const index = [];
  const bend = (z) => 0.012 * Math.sin((z / len + 0.5) * Math.PI) * (rnd(1) - 0.5) * 2;
  const swell = (z, i) => 1 + 0.03 * Math.sin(z * 31 + seed) + 0.018 * Math.sin(z * 67 + i * 0.9 + seed * 3);
  // 横の面（輪をつないだ筒）。継ぎ目は頂点を重ねる
  for (let j = 0; j <= L; j++) {
    const z = -len / 2 + (len * j) / L;
    const end = Math.min(j, L - j) === 0 ? 0.985 : 1; // 切り口のきわは、わずかに細く（角がとがりすぎないように）
    for (let i = 0; i <= N; i++) {
      const p = ring[i % N];
      const s = swell(z, i % N) * end;
      pos.push(p.x * s + bend(z), p.y * s, z);
      kind.push(p.flat ? 1 : 0);
      edge.push(1);
    }
  }
  for (let j = 0; j < L; j++) {
    for (let i = 0; i < N; i++) {
      const a = j * (N + 1) + i;
      const b = a + N + 1;
      index.push(a, a + 1, b, a + 1, b + 1, b);
    }
  }
  // 両はしの切り口（まんなかの点から扇形に）
  for (const [j, side] of [[0, -1], [L, 1]]) {
    const z = -len / 2 + (len * j) / L;
    const center = pos.length / 3;
    pos.push(bend(z) + (split ? 0 : 0), split ? r * 0.35 : 0, z);
    kind.push(2);
    edge.push(0);
    for (let i = 0; i < N; i++) {
      const p = ring[i];
      const s = swell(z, i) * 0.985;
      pos.push(p.x * s + bend(z), p.y * s, z);
      kind.push(2);
      edge.push(1);
    }
    for (let i = 0; i < N; i++) {
      const a = center + 1 + i;
      const b = center + 1 + ((i + 1) % N);
      if (side > 0) index.push(center, a, b);
      else index.push(center, b, a);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('kind', new THREE.Float32BufferAttribute(kind, 1));
  g.setAttribute('edge', new THREE.Float32BufferAttribute(edge, 1));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

/** 炭のかたまり。角の取れた、いびつな粒 */
function coalGeometry(r, seed) {
  const g = new THREE.IcosahedronGeometry(r, 1);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const v = new THREE.Vector3().fromBufferAttribute(p, i);
    const k = 1 + 0.22 * Math.sin(v.x * 140 + seed) * Math.sin(v.z * 120 + seed * 2) + 0.12 * Math.sin(v.y * 200 + seed);
    v.multiplyScalar(k);
    v.y *= 0.6;
    p.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  const n = p.count;
  g.setAttribute('kind', new THREE.Float32BufferAttribute(new Array(n).fill(0), 1));
  g.setAttribute('edge', new THREE.Float32BufferAttribute(new Array(n).fill(1), 1));
  return g;
}

/** 置いた場所から、焦げの強さ（頂点ごと）を決める。火のまんなかに近く、火の方を向いている面ほど黒い */
function scorch(mesh, extra = 0) {
  mesh.updateMatrix();
  const g = mesh.geometry;
  const p = g.attributes.position;
  const n = g.attributes.normal;
  const normalMatrix = new THREE.Matrix3().getNormalMatrix(mesh.matrix);
  const char = [];
  const v = new THREE.Vector3();
  const w = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i).applyMatrix4(mesh.matrix);
    w.fromBufferAttribute(n, i).applyMatrix3(normalMatrix).normalize();
    const toward = HEART.clone().sub(v);
    const d = toward.length();
    const facing = w.dot(toward.normalize());
    const near = 1 - THREE.MathUtils.smoothstep(d, 0.06, 0.2);
    char.push(Math.min(1, extra + near * (0.8 + 0.3 * Math.max(0, facing)) + Math.max(0, w.y) * near * 0.3));
  }
  g.setAttribute('char', new THREE.Float32BufferAttribute(char, 1));
}

/** 薪と炭の材料。glow / time は、炎といっしょに動かす */
function woodMaterial(shared) {
  const material = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.92, metalness: 0 });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uGlow = shared.glow;
    shader.uniforms.uTime = shared.time;
    shader.vertexShader = 'attribute float kind;\nattribute float edge;\nattribute float char;\nvarying float vKind;\nvarying float vEdge;\nvarying float vChar;\nvarying vec3 vLocal;\n'
      + shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvKind = kind; vEdge = edge; vChar = char; vLocal = position;');
    shader.fragmentShader = `uniform float uGlow;\nuniform float uTime;\nvarying float vKind;\nvarying float vEdge;\nvarying float vChar;\nvarying vec3 vLocal;\n${NOISE}${RAISED}`
      + shader.fragmentShader
        .replace('#include <color_fragment>', /* glsl */ `#include <color_fragment>
  vec3 P = vLocal;
  // 樹皮：長い向きにのびた、深いすじ。ところどころ灰色がかる
  float ridge = sNoise(vec3(P.x * 320.0, P.y * 320.0, P.z * 22.0)) * 0.7 + sNoise(vec3(P.x * 700.0, P.y * 700.0, P.z * 60.0)) * 0.3;
  float fissure = smoothstep(0.28, 0.62, ridge);
  vec3 bark = mix(vec3(0.045, 0.032, 0.024), vec3(0.13, 0.09, 0.062), fissure) * (0.85 + 0.3 * sNoise(P * 90.0));
  bark = mix(bark, vec3(0.3, 0.28, 0.25), smoothstep(0.6, 0.9, sNoise(P * 28.0 + 4.0)) * 0.35 * fissure);
  relief += fissure * 0.0006;
  // 木の中：明るい黄土色に、年輪（切り口）と、たての木目（割った面）
  float rr = length(P.xy);
  float rings = fract(rr * 260.0 + sNoise(P * 70.0) * 0.8);
  vec3 wood = vec3(0.74, 0.56, 0.37) * (0.9 + 0.1 * sNoise(P * 40.0));
  vec3 cut = wood * (0.84 + 0.16 * smoothstep(0.15, 0.6, rings)) * mix(0.82, 1.0, smoothstep(0.0, 0.25, vEdge));
  cut = mix(cut, bark * 0.9, smoothstep(0.86, 0.93, vEdge)); // 切り口のふちは、樹皮
  vec3 flat_ = wood * (0.86 + 0.2 * sNoise(vec3(P.x * 260.0, P.y * 40.0, P.z * 14.0)));
  vec3 base = vKind < 0.5 ? bark : vKind < 1.5 ? flat_ : cut;
  // 焦げ：黒く、細かなひびの網。ひびは赤く光る
  float ch = smoothstep(0.15, 0.6, vChar + (sNoise(P * 60.0) - 0.5) * 0.5);
  float cell = sNoise(P * 150.0 + 2.0);
  float crack = (1.0 - smoothstep(0.0, 0.035, abs(cell - 0.5))) * smoothstep(0.55, 0.85, sNoise(P * 45.0 + 9.0) + ch * 0.15) * sFade(fwidth(cell) * 3.0);
  vec3 coal = vec3(0.03, 0.025, 0.022) * (0.8 + 0.5 * sNoise(P * 220.0));
  diffuseColor.rgb = mix(base, coal, ch) * mix(1.0, 0.4, crack * ch) * mix(1.0, 0.45, uGlow); // すぐそばの火の明かりで白っぽくならないよう、火がついているあいだは光を返しにくく
  float beat = 0.7 + 0.3 * sin(uTime * 1.7 + P.x * 37.0 + P.z * 23.0) * sin(uTime * 0.9 + P.y * 51.0);
  vec3 ember = vec3(1.0, 0.28, 0.04) * crack * ch * ch * uGlow * beat * 1.4
    + diffuseColor.rgb * vec3(1.0, 0.6, 0.35) * 0.3 * uGlow; // 炎の照り返し（火から見えない面も、真っ暗にならない）`)
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${RAISE}`)
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += ember;');
  };
  material.customProgramCacheKey = () => 'firewood';
  return own(material);
}

// 炎の形と色。uv.y = 根もと 0 → 先 1。ゆらぎが下から上へ流れて、先がちぎれるように細くなる
const FLAME_VERTEX = /* glsl */ `
uniform vec2 uSize;
varying vec2 vUv;
void main() {
  vUv = uv;
  // まっすぐ立ったまま、横だけカメラの方を向く板（上から見ても、炎が奥へ倒れて壁にめりこまない）
  vec3 center = (modelMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
  vec3 right = normalize(vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]));
  float scale = length(modelMatrix[1].xyz);
  vec3 world = center + right * position.x * uSize.x * 1.8 * scale + vec3(0.0, 1.0, 0.0) * position.y * uSize.y * 1.6 * scale; // 板は炎より広く・高く（ゆれて板のふちで切れないように）
  gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
}`;
const FLAME_FRAGMENT = /* glsl */ `
uniform float uTime;
uniform float uSeed;
uniform float uGlow;
varying vec2 vUv;
float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float vn(vec2 p) { vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h21(i), h21(i + vec2(1.0, 0.0)), f.x), mix(h21(i + vec2(0.0, 1.0)), h21(i + vec2(1.0, 1.0)), f.x), f.y); }
float fbm(vec2 p) { float s = 0.0; float a = 0.5; for (int i = 0; i < 4; i++) { s += a * vn(p); p = p * 2.03 + 1.7; a *= 0.5; } return s; }
void main() {
  float y = vUv.y * 1.6;
  float t = uTime;
  float n = fbm(vec2(vUv.x * 5.8 + uSeed, y * 2.4 - t * 1.5));
  float m = fbm(vec2(vUv.x * 12.6 - uSeed * 1.3, y * 5.0 - t * 2.7));
  float x = (vUv.x - 0.5) * 3.6;
  x += (n - 0.5) * 1.1 * y + (m - 0.5) * 0.35 * y; // 上ほど、大きくゆれる
  float width = 0.95 * pow(max(1.0 - y, 0.0), 0.75) * smoothstep(-0.25, 0.3, y);
  float body = 1.0 - smoothstep(width * 0.35, width, abs(x));
  float top = 1.0 - smoothstep(0.35, 0.95, y + (n - 0.5) * 0.7 + (m - 0.5) * 0.25);
  float root = smoothstep(0.0, 0.1, y);
  float heat = clamp(body * top * root * 1.35, 0.0, 1.0);
  // 赤 → だいだい → 黄 → 根もとの白っぽい黄
  vec3 color = mix(vec3(0.62, 0.1, 0.02), vec3(1.0, 0.4, 0.07), smoothstep(0.05, 0.4, heat));
  color = mix(color, vec3(1.0, 0.72, 0.28), smoothstep(0.4, 0.75, heat));
  color = mix(color, vec3(1.0, 0.86, 0.52), smoothstep(0.8, 1.0, heat) * (1.0 - y));
  float alpha = smoothstep(0.03, 0.35, heat) * uGlow * 0.55;
  if (alpha < 0.004) discard;
  gl_FragColor = vec4(color, alpha);
  #include <colorspace_fragment>
}`;

/**
 * 暖炉（root）の中に、薪・炭・炎を足す。返り値の update(glow, dt) で、火の強さと時間を伝える。
 */
export function buildFire(root) {
  const shared = { glow: { value: 1 }, time: { value: Math.random() * 20 } };
  const wood = woodMaterial(shared);
  const pile = new THREE.Group();
  pile.name = 'firewood';
  // [x, y, z, 太さ, 長さ, 向き（y まわり）, 半割りか, 割った面の回り]
  const LOGS = [
    [0.0, 0.1, -0.12, 0.043, 0.42, 0.12, false, 0],
    [-0.01, 0.098, 0.0, 0.04, 0.39, -0.16, false, 0],
    [0.015, 0.168, -0.058, 0.04, 0.36, 0.08, true, 2.5],
  ];
  LOGS.forEach(([x, y, z, r, len, turn, split, roll], i) => {
    const log = new THREE.Mesh(logGeometry(r, len, 3.1 + i * 1.7, split), wood);
    log.position.set(x, y, z);
    log.rotation.set(0, Math.PI / 2 + turn, roll, 'YXZ');
    scorch(log);
    log.castShadow = false;
    log.receiveShadow = true;
    log.raycast = () => {};
    pile.add(log);
  });
  // 炭：薪の下と、まわり
  const random = (k) => { const s = Math.sin(k * 91.7 + 13.1) * 43758.5453; return s - Math.floor(s); };
  for (let i = 0; i < 16; i++) {
    const r = 0.014 + random(i) * 0.016;
    const coal = new THREE.Mesh(coalGeometry(r, i * 2.3), wood);
    coal.position.set((random(i + 20) - 0.5) * 0.38, 0.062 + r * 0.3, -0.06 + (random(i + 40) - 0.5) * 0.2);
    coal.rotation.y = random(i + 60) * 6.3;
    scorch(coal, 0.75);
    coal.raycast = () => {};
    pile.add(coal);
  }
  root.add(pile);

  // 炎。[x, 根もとの高さ, z, 幅, 高さ, 速さ]。奥の大きな炎と、手前の小さな炎
  const plane = new THREE.PlaneGeometry(1, 1, 1, 1).translate(0, 0.5, 0);
  const FLAMES = [
    [-0.07, 0.11, -0.1, 0.15, 0.24, 1.0], [0.07, 0.11, -0.1, 0.15, 0.27, 0.9], [0.0, 0.13, -0.09, 0.17, 0.31, 0.8],
    [-0.14, 0.1, -0.06, 0.1, 0.15, 1.2], [0.14, 0.1, -0.06, 0.1, 0.16, 1.1],
    [-0.04, 0.17, -0.04, 0.1, 0.14, 1.3], [0.05, 0.18, -0.045, 0.09, 0.13, 1.4],
  ];
  const flames = FLAMES.map(([x, y, z, w, h, speed], i) => {
    const material = own(new THREE.ShaderMaterial({
      uniforms: { uSize: { value: new THREE.Vector2(w, h) }, uTime: { value: 0 }, uSeed: { value: i * 3.7 }, uGlow: shared.glow },
      vertexShader: FLAME_VERTEX,
      fragmentShader: FLAME_FRAGMENT,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }));
    const one = new THREE.Mesh(plane, material);
    one.position.set(x, y, z);
    one.frustumCulled = false;
    one.renderOrder = 2;
    one.raycast = () => {};
    root.add(one);
    return { one, w, h, speed, base: material.uniforms.uSize.value.clone() };
  });

  let time = shared.time.value;
  return (glow, dt) => {
    time += dt;
    shared.time.value = time;
    shared.glow.value = glow;
    const size = 0.3 + 0.7 * glow;
    for (const { one, speed, base } of flames) {
      one.visible = glow > 0.02;
      one.material.uniforms.uTime.value = time * speed;
      one.material.uniforms.uSize.value.set(base.x * size, base.y * size * (0.92 + 0.08 * Math.sin(time * speed * 2.1)));
    }
  };
}
