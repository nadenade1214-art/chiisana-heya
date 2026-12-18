// 金魚鉢の中身：金魚と水草。画像は使わず、形と色を計算で作る。
//   金魚 … 横から見ると丸く、上から見ると細い体。うろこの並び、背は濃く腹は淡い色。
//          すける尾びれ（左右2枚の、先が二股のひれ）・背びれ・胸びれ・腹びれには、細いすじ（ひれの骨）。
//   水草 … 細長い葉が根もとから何本も出て、先ほど大きく、ゆっくり水にゆれる。
import * as THREE from 'three';
import { NOISE } from '../core/surface.js';

const own = (material) => { material.userData.own = true; return material; };

// ------------------------------------------------------------------ 金魚
// 体の太さ（頭が +z）。[z, 半径]
const BODY = [[0.042, 0], [0.0405, 0.004], [0.037, 0.0085], [0.031, 0.0135], [0.022, 0.019], [0.01, 0.0228], [-0.002, 0.0235], [-0.013, 0.0205], [-0.023, 0.0145], [-0.031, 0.0085], [-0.037, 0.0058], [-0.0405, 0.0052], [-0.042, 0]];

function bodyMaterial(color, gold) {
  const material = new THREE.MeshStandardMaterial({ color, roughness: gold ? 0.3 : 0.42, metalness: gold ? 0.35 : 0.05 });
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = 'varying vec3 vFish;\n' + shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvFish = position;');
    shader.fragmentShader = `varying vec3 vFish;\n${NOISE}` + shader.fragmentShader.replace('#include <color_fragment>', /* glsl */ `#include <color_fragment>
  {
    vec3 P = vFish;
    // 背は濃く、腹は白っぽく
    diffuseColor.rgb *= mix(1.0, 0.78, smoothstep(0.004, 0.026, P.y));
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.0, 0.93, 0.82), smoothstep(-0.004, -0.024, P.y) * 0.55);
    // うろこ：体にそって、ずらしながら並ぶ小さな半円。ふちが少し濃く、まんなかが少し明るい（頭にはない）
    vec2 g = vec2(P.z * 520.0, atan(P.y, P.x * 1.6) * 7.5);
    g.y += 0.5 * floor(g.x);
    vec2 f = fract(g) - vec2(0.15, 0.5);
    float d = length(f * vec2(1.0, 1.15));
    float fade = sFade(max(length(dFdx(g)), length(dFdy(g))) * 0.6) * (1.0 - smoothstep(0.016, 0.026, P.z)) * smoothstep(-0.036, -0.028, P.z);
    diffuseColor.rgb *= 1.0 + (smoothstep(0.32, 0.5, d) * -0.16 + (1.0 - smoothstep(0.0, 0.35, d)) * 0.08) * fade;
    // 頭のあたりは、つるんと少し明るい
    diffuseColor.rgb *= 1.0 + 0.06 * smoothstep(0.02, 0.032, P.z);
  }`);
  };
  material.customProgramCacheKey = () => `goldfish:${gold}`;
  return own(material);
}

/** ひれの絵：根もとは体の色、先へ行くほどすけて淡くなり、細いすじが放射状に入る */
function finTexture(color) {
  const S = 128;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = S;
  const c = canvas.getContext('2d');
  const base = new THREE.Color(color);
  const pale = base.clone().lerp(new THREE.Color('#fff4e6'), 0.55);
  const grad = c.createRadialGradient(0, S / 2, 0, 0, S / 2, S);
  grad.addColorStop(0, `rgba(${base.r * 255 | 0},${base.g * 255 | 0},${base.b * 255 | 0},0.95)`);
  grad.addColorStop(0.55, `rgba(${pale.r * 255 | 0},${pale.g * 255 | 0},${pale.b * 255 | 0},0.6)`);
  grad.addColorStop(1, `rgba(${pale.r * 255 | 0},${pale.g * 255 | 0},${pale.b * 255 | 0},0.28)`);
  c.fillStyle = grad;
  c.fillRect(0, 0, S, S);
  const ray = base.clone().multiplyScalar(0.8);
  c.strokeStyle = `rgba(${ray.r * 255 | 0},${ray.g * 255 | 0},${ray.b * 255 | 0},0.55)`;
  c.lineWidth = 1.3;
  for (let i = 0; i <= 18; i++) {
    const a = -1.2 + (2.4 * i) / 18;
    c.beginPath();
    c.moveTo(0, S / 2);
    c.lineTo(Math.cos(a) * S * 1.2, S / 2 + Math.sin(a) * S * 1.2);
    c.stroke();
  }
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  return map;
}

/**
 * ひれ1枚（平らな板）。根もとが原点、+u の向きへ広がる扇。outline = [角度, 長さ] の並び（角度は、まっすぐ後ろ 0）
 * 板は yz 面（横から見える面）に置く。u は後ろ（-z）、v は上（+y）。
 */
function finGeometry(outline, raw = false) {
  const shape = new THREE.Shape();
  const pts = raw ? outline : [[0, 0], ...outline.map(([a, r]) => [Math.cos(a) * r, Math.sin(a) * r]), [0, 0]];
  shape.moveTo(...pts[0]);
  for (const q of pts.slice(1)) shape.lineTo(...q);
  const g = new THREE.ShapeGeometry(shape, 6);
  // 絵（finTexture）は、左まんなかが根もと
  const p = g.attributes.position;
  const uv = g.attributes.uv;
  let reach = 0;
  for (const [x, y] of pts) reach = Math.max(reach, Math.hypot(x, y));
  for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / reach, 0.5 + p.getY(i) / reach / 2);
  g.rotateY(Math.PI / 2); // 形の x（後ろへの長さ）→ -z
  return g;
}

const fan = (from, to, length, n = 14, notch = 0) => Array.from({ length: n + 1 }, (_, i) => {
  const t = i / n;
  const a = from + (to - from) * t;
  const lobe = notch ? 1 - notch * Math.exp(-(((t - 0.5) / 0.12) ** 2)) : 1; // まんなかが切れこむ（二股の尾）
  return [a, length * (0.82 + 0.18 * Math.sin(t * Math.PI)) * lobe];
});

/** 金魚1匹。頭は +z。返り値の swim(時刻, 速さ) で、尾とひれを動かす */
export function buildGoldfish(color, gold = false) {
  const fish = new THREE.Group();
  const lathe = new THREE.LatheGeometry([...BODY].reverse().map(([z, r]) => new THREE.Vector2(r, z)), 32).rotateX(Math.PI / 2);
  // 横はうすく、たては高く（金魚は、ふっくらした胴）
  lathe.scale(0.62, 1.12, 1);
  // 上下を少しだけ非対称に（背がまるく、腹はゆるやか）
  const p = lathe.attributes.position;
  for (let i = 0; i < p.count; i++) if (p.getY(i) > 0) p.setY(i, p.getY(i) * 1.08);
  lathe.computeVertexNormals();
  const body = new THREE.Mesh(lathe, bodyMaterial(color, gold));
  fish.add(body);

  const finMat = own(new THREE.MeshStandardMaterial({ map: finTexture(color), transparent: true, side: THREE.DoubleSide, depthWrite: false, roughness: 0.5 }));
  const fin = (outline, x, y, z, yaw = 0, roll = 0, raw = false) => {
    const one = new THREE.Mesh(finGeometry(outline, raw), finMat);
    one.position.set(x, y, z);
    one.rotation.set(0, yaw, roll, 'YXZ');
    one.renderOrder = 2;
    return one;
  };
  // 尾：左右に開いた2枚。上下に広がる扇で、先が二股
  const tail = new THREE.Group();
  tail.position.z = -0.038;
  const tails = [-1, 1].map((s) => fin(fan(-0.95, 0.95, 0.042, 20, 0.35), s * 0.002, 0.0, 0, s * 0.38));
  tail.add(...tails);
  fish.add(tail);
  // 背びれ：背中の上に、後ろへなびく
  // 形の座標：横 = 後ろへ、たて = 上へ。根もとは背中にそった長い辺
  const dorsal = fin([[-0.018, -0.002], [-0.012, 0.008], [-0.002, 0.017], [0.012, 0.02], [0.024, 0.014], [0.026, 0.006], [0.018, -0.002]], 0, 0.026, 0.0, 0, 0, true);
  fish.add(dorsal);
  // 胸びれ・腹びれ（左右）
  const sides = [];
  for (const s of [-1, 1]) {
    const pect = fin(fan(-0.5, 0.6, 0.016, 8), s * 0.011, -0.01, 0.016, s * 0.75, s * 0.25);
    const pelvic = fin(fan(-0.4, 0.4, 0.012, 8), s * 0.007, -0.022, -0.002, s * 0.35, s * 0.5);
    fish.add(pect, pelvic);
    sides.push({ one: pect, s, rest: s * 0.75 });
  }
  // しりびれ（腹の後ろ、下）
  fish.add(fin(fan(-1.4, -0.2, 0.012, 8), 0, -0.02, -0.018));
  // 目：金色のふちに、黒いひとみ
  for (const s of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.0058, 16, 12), own(new THREE.MeshStandardMaterial({ color: gold ? '#d8b25a' : '#e0b45c', roughness: 0.3, metalness: 0.3 })));
    eye.position.set(s * 0.0085, 0.005, 0.029);
    const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.0038, 16, 12), own(new THREE.MeshStandardMaterial({ color: '#101010', roughness: 0.12 })));
    pupil.position.set(s * 0.0034, 0.0003, 0.0008);
    eye.add(pupil);
    fish.add(eye);
  }
  fish.traverse((o) => { o.castShadow = false; o.raycast = () => {}; });

  const swim = (time, speed, phase) => {
    const beat = time * (4 + speed * 6) + phase;
    tail.rotation.y = 0.32 * Math.sin(beat);
    tails.forEach((one, i) => { one.rotation.y = (i ? 1 : -1) * (0.38 + 0.12 * Math.sin(beat * 1.3 + i)); });
    for (const { one, s, rest } of sides) one.rotation.y = rest + s * 0.3 * Math.sin(beat * 0.8 + 1);
    dorsal.rotation.z = 0.12 * Math.sin(beat * 0.7);
  };
  return { fish, swim };
}

// ------------------------------------------------------------------ 水草
/**
 * 水草のしげみ。clumps = [x, 底の高さ, z, 本数, 高さ, 色]。返り値の sway(秒) で、葉をゆらす
 */
export function buildWeeds(clumps) {
  const pos = [];
  const tAttr = [];
  const side = [];
  const phase = [];
  const index = [];
  const color = [];
  const rnd = (k) => { const s = Math.sin(k * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };
  const M = 12;
  let k = 0;
  for (const [cx, cy, cz, count, height, tint] of clumps) {
    const base = new THREE.Color(tint);
    for (let b = 0; b < count; b++, k++) {
      const h = height * (0.6 + 0.4 * rnd(k));
      const w = 0.0075 + 0.003 * rnd(k + 9);
      const turn = rnd(k + 3) * Math.PI * 2; // 葉の向き
      const lean = (rnd(k + 5) - 0.3) * 0.5; // 外へ傾く
      const twist = (rnd(k + 7) - 0.5) * 2.4;
      const ox = cx + (rnd(k + 11) - 0.5) * 0.02;
      const oz = cz + (rnd(k + 13) - 0.5) * 0.02;
      const shade = 0.85 + 0.3 * rnd(k + 17);
      const start = pos.length / 3;
      for (let j = 0; j <= M; j++) {
        const t = j / M;
        const width = w * Math.sin(Math.min(1, t * 1.15 + 0.12) * Math.PI * 0.92) * (1 - 0.35 * t); // 根もと細く、なかほど広く、先はとがる
        const a = turn + twist * t;
        const bend = lean * t * t * h;
        const cxT = ox + Math.cos(turn) * bend;
        const czT = oz + Math.sin(turn) * bend;
        const y = cy + h * t;
        for (const s of [-1, 1]) {
          pos.push(cxT + Math.cos(a + Math.PI / 2) * width * s, y, czT + Math.sin(a + Math.PI / 2) * width * s);
          tAttr.push(t);
          side.push(s);
          phase.push(rnd(k + 19) * 6.28);
          const c = base.clone().multiplyScalar(shade * (0.7 + 0.45 * t));
          color.push(c.r, c.g, c.b);
        }
      }
      for (let j = 0; j < M; j++) {
        const a = start + j * 2;
        index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(color, 3));
  g.setAttribute('high', new THREE.Float32BufferAttribute(tAttr, 1));
  g.setAttribute('side', new THREE.Float32BufferAttribute(side, 1));
  g.setAttribute('phase', new THREE.Float32BufferAttribute(phase, 1));
  g.setIndex(index);
  g.computeVertexNormals();
  const time = { value: 0 };
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, side: THREE.DoubleSide });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = time;
    shader.vertexShader = 'uniform float uTime;\nattribute float high;\nattribute float side;\nattribute float phase;\nvarying float vHigh;\nvarying float vSide;\n'
      + shader.vertexShader.replace('#include <begin_vertex>', /* glsl */ `#include <begin_vertex>
  vHigh = high; vSide = side;
  float sway = high * high;
  transformed.x += sway * (0.009 * sin(uTime * 0.8 + phase + high * 2.5) + 0.004 * sin(uTime * 1.9 + phase * 1.7));
  transformed.z += sway * 0.007 * sin(uTime * 0.62 + phase * 1.3 + high * 2.0);`);
    shader.fragmentShader = 'varying float vHigh;\nvarying float vSide;\n' + shader.fragmentShader.replace('#include <color_fragment>', /* glsl */ `#include <color_fragment>
  // 葉のまんなかの、明るい1本のすじ。ふちは少し濃い
  diffuseColor.rgb *= 1.0 + 0.22 * (1.0 - smoothstep(0.0, 0.25, abs(vSide))) - 0.12 * smoothstep(0.7, 1.0, abs(vSide));`)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * 0.12; // 光がすけて、葉が少し明るく見える');
  };
  material.customProgramCacheKey = () => 'waterweed';
  const mesh = new THREE.Mesh(g, own(material));
  mesh.castShadow = false;
  mesh.raycast = () => {};
  return { mesh, sway: (seconds) => { time.value = seconds; } };
}
