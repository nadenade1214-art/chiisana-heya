// 窓の外で動くもの：星のまたたき、降る雨、ガラスをつたう雨粒。
// どれも板1枚を GPU で描くので、数を増やしても軽い。
import * as THREE from 'three';

const PLAIN = { transparent: true, depthWrite: false };
const HASH = /* glsl */ `
float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }`;
const FLAT = /* glsl */ `
varying vec2 vP;
void main() { vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;

/** 星空。明るい星は少なく、暗い星ほど多い。地平線に近い星ほど、空気のゆらぎで大きくまたたく。 */
export function createStars(w, count = 130) {
  const quad = new THREE.PlaneGeometry(2, 2);
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.index = quad.index;
  geometry.setAttribute('position', quad.attributes.position);
  const place = new Float32Array(count * 4); // x, y, 明るさ, 位相
  const tone = new Float32Array(count * 3);
  const tones = ['#cdd9ff', '#e6ecff', '#ffffff', '#ffffff', '#fff3dc', '#ffdcb4'].map((hex) => new THREE.Color(hex));
  let seed = 7;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  for (let i = 0; i < count; i++) {
    place.set([(rnd() - 0.5) * w, -0.2 + rnd() * 1.02, 0.12 + 0.88 * rnd() ** 5, rnd() * 100], i * 4);
    tones[Math.floor(rnd() * tones.length)].toArray(tone, i * 3);
  }
  geometry.setAttribute('place', new THREE.InstancedBufferAttribute(place, 4));
  geometry.setAttribute('tone', new THREE.InstancedBufferAttribute(tone, 3));
  const uniforms = { uTime: { value: 0 }, uOpacity: { value: 0 } };
  const mesh = new THREE.Mesh(geometry, new THREE.ShaderMaterial({
    ...PLAIN,
    uniforms,
    vertexShader: /* glsl */ `
attribute vec4 place; attribute vec3 tone;
uniform float uTime;
varying vec2 vQ; varying vec3 vTone; varying float vLight;
void main() {
  float low = 1.0 - smoothstep(-0.15, 0.7, place.y);
  float shake = mix(0.16, 0.42, low);
  float t = uTime, p = place.w;
  float flicker = sin(t * (2.1 + fract(p) * 1.7) + p) * 0.5 + sin(t * (4.3 + fract(p * 3.1) * 2.3) + p * 2.0) * 0.32 + sin(t * 0.61 + p * 5.0) * 0.4;
  vLight = (0.3 + 0.7 * place.z) * (1.0 + flicker * shake) * mix(1.0, 0.55, low);
  vTone = tone; vQ = position.xy;
  float size = 0.0095 + 0.02 * place.z;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(place.xy + position.xy * size, 0.0, 1.0);
}`,
    fragmentShader: /* glsl */ `
uniform float uOpacity;
varying vec2 vQ; varying vec3 vTone; varying float vLight;
void main() {
  float r = length(vQ);
  float light = exp(-r * r * 22.0) * 1.35 + exp(-r * 5.0) * 0.28 * smoothstep(1.0, 0.6, r);
  gl_FragColor = vec4(mix(vTone, vec3(1.0), exp(-r * r * 40.0) * 0.6), clamp(light * vLight, 0.0, 1.0) * uOpacity);
  #include <colorspace_fragment>
}`,
  }));
  mesh.frustumCulled = false;
  return { mesh, uniforms };
}

/** 降る雨。遠く・なか・手前の3層で、手前ほど太く長く速い。 */
export function createRain(w, h) {
  const uniforms = { uTime: { value: 0 }, uWet: { value: 0 }, uColor: { value: new THREE.Color('#ffffff') } };
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.ShaderMaterial({
    ...PLAIN,
    uniforms,
    vertexShader: FLAT,
    fragmentShader: /* glsl */ `
uniform float uTime, uWet; uniform vec3 uColor;
varying vec2 vP;
${HASH}
float px;
float fall(float cols, float speed, float len, float width, float gap, float seed) {
  float gust = 0.09 + 0.03 * sin(uTime * 0.35 + seed);
  float x = (vP.x - vP.y * gust) * cols;
  float col = floor(x);
  float r = hash(vec2(col, seed));
  float y = (vP.y + uTime * speed * (0.85 + 0.3 * r)) / gap + r * 19.0;
  vec2 cell = vec2(col, floor(y) + seed * 17.0);
  float along = fract(y) * gap / (len * (0.7 + 0.6 * hash(cell + 3.7)));
  float off = (hash(cell + 9.1) - 0.5) * 0.7;
  float wide = max(width, px * 0.7);
  float line = smoothstep(wide, wide * 0.15, abs(fract(x) - 0.5 - off) / cols) * width / wide;
  return line * smoothstep(0.0, 0.1, along) * smoothstep(1.0, 0.25, along) * step(hash(cell), 0.62);
}
void main() {
  px = fwidth(vP.x);
  float a = fall(58.0, 1.7, 0.085, 0.0014, 0.15, 1.0) * 0.42 + fall(31.0, 2.5, 0.15, 0.0021, 0.27, 2.0) * 0.5 + fall(13.0, 3.5, 0.26, 0.0032, 0.5, 3.0) * 0.5;
  gl_FragColor = vec4(uColor, min(a, 0.75) * uWet);
  #include <colorspace_fragment>
}`,
  }));
  return { mesh, uniforms };
}

/** ガラスの雨粒。小さな粒がついては消え、ときどき大きな粒が、つかえながら流れ落ちて、あとに小さな粒を残す。 */
export function createDrops(w, h) {
  const uniforms = { uTime: { value: 0 }, uWet: { value: 0 }, uSky: { value: new THREE.Color() }, uGround: { value: new THREE.Color() }, uShine: { value: new THREE.Color('#ffffff') } };
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.ShaderMaterial({
    ...PLAIN,
    uniforms: { ...uniforms, uTop: { value: h / 2 } },
    vertexShader: FLAT,
    fragmentShader: /* glsl */ `
uniform float uTime, uWet, uTop; uniform vec3 uSky, uGround, uShine;
varying vec2 vP;
${HASH}
vec4 best; // xy = 粒の面の傾き、z = 粒の濃さ
void bead(vec2 d, float r) {
  if (r < 0.0007) return;
  vec2 n = d / r;
  float edge = max(fwidth(vP.x) / r, 0.06);
  float m = smoothstep(1.0 + edge * 0.5, 1.0 - edge, length(n));
  if (m > best.z) best = vec4(n, m, 0.0);
}
void still(float cell, float seed, float keep) {
  vec2 id = floor(vP / cell);
  float r = hash(id + seed);
  float life = uTime / (16.0 + 14.0 * r) + r * 9.0;
  vec2 one = id + seed + floor(life) * 7.3;
  float u = fract(life);
  float amount = smoothstep(0.0, 0.04, u) * (1.0 - smoothstep(0.6, 1.0, u)) * step(hash(one + 1.7), keep);
  vec2 c = 0.5 + (vec2(hash(one + 4.1), hash(one + 6.3)) - 0.5) * 0.6;
  vec2 d = (fract(vP / cell) - c) * cell;
  d.y *= 0.9;
  bead(d, cell * (0.09 + 0.16 * hash(one + 2.9)) * sqrt(amount));
}
float trail;
void run(float wide, float seed) {
  float col = floor(vP.x / wide + seed * 0.37);
  float r = hash(vec2(col, seed));
  float life = uTime / (9.0 + 9.0 * r) + r * 11.0;
  vec2 one = vec2(col + seed, floor(life));
  if (hash(one + 0.7) > 0.72) return;
  float u = fract(life);
  float slip = u + 0.034 * sin(u * 28.0 + r * 6.0); // つかえては、すべる
  float head = uTop + 0.04 - slip * (uTop * 2.0 + 0.14);
  float mid = (col + 0.5 - seed * 0.37) * wide + (hash(one + 3.0) - 0.5) * wide * 0.4;
  float path = mid + sin(vP.y * 11.0 + r * 20.0) * 0.007 + sin(vP.y * 27.0 + r * 9.0) * 0.003;
  float size = 0.0085 + 0.0045 * hash(one + 5.0);
  float at = mid + sin(head * 11.0 + r * 20.0) * 0.007 + sin(head * 27.0 + r * 9.0) * 0.003;
  vec2 d = vec2(vP.x - at, vP.y - head);
  d.y *= d.y > 0.0 ? 0.62 : 0.95;
  bead(d, size);
  float above = vP.y - head;
  if (above > 0.0) {
    float fresh = exp(-above * 3.2);
    trail = max(trail, smoothstep(size * 0.75, size * 0.35, abs(vP.x - path)) * fresh);
    float step_ = 0.024;
    float k = floor(vP.y / step_);
    float q = hash(vec2(k, one.x + one.y * 3.1));
    vec2 e = vec2(vP.x - path - (q - 0.5) * size, (fract(vP.y / step_) - 0.5) * step_);
    bead(e, size * (0.2 + 0.35 * q) * fresh * step(0.35, q) * smoothstep(0.0, 0.03, above));
  }
}
void main() {
  best = vec4(0.0); trail = 0.0;
  still(0.058, 3.0, 0.2);
  still(0.03, 11.0, 0.22);
  run(0.145, 1.0);
  run(0.21, 5.0);
  // 粒の中では、外の景色が上下さかさまに映る：上が地面の色、下が空の色
  vec2 n = best.xy;
  vec3 color = mix(uGround, uSky, smoothstep(-0.55, 0.65, -n.y));
  float shine = smoothstep(0.34, 0.12, length(n - vec2(0.32, 0.42)));
  color = mix(color, uShine, shine * 0.85);
  float a = best.z * max(0.3 + 0.5 * dot(n, n), shine);
  vec3 wetGlass = uSky;
  float b = trail * 0.16 * (1.0 - a);
  float all = a + b;
  if (all < 0.004) discard;
  gl_FragColor = vec4((color * a + wetGlass * b) / all, min(all, 0.95) * uWet);
  #include <colorspace_fragment>
}`,
  }));
  return { mesh, uniforms };
}
