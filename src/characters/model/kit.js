// キャラの部品を作る道具。体は「溶け合う形」（skin.js）で作り、
// 顔は、立体の部品ではなく「描いた絵」を頭に貼る。模様と服の柄は、体の場所から計算して塗る。
// 案を並べるページ（tools/concepts/）も、部屋のキャラ（build.js）も、ここを使う。
import * as THREE from 'three';
import { buildSkin } from '../skin.js';
import { softMat } from '../../core/lowpoly.js';
import { NOISE, RAISED, RAISE } from '../../core/surface.js';

const FACE = 0.6; // 顔の絵が覆う幅（頭のまんなかから ±0.3）
const PIXELS = 768;

/** 部品の集まりから、ひとつながりの形を作る。branches を省くと、全部を溶け合わせる。 */
export function blob(specs, branches = { body: { inner: 0.05 } }) {
  const root = new THREE.Group();
  const bone = new THREE.Bone();
  root.add(bone);
  return buildSkin(root, [bone], specs.map((one) => ({ bone, branch: 'body', ...one })), branches, 0.0095);
}

/** 点をなめらかに結ぶ、継ぎ目のない棒（しっぽなど）。r1 = 根もと、r2 = 先の太さ */
export function curve(points, r1, r2, steps = 12) {
  const line = new THREE.CatmullRomCurve3(points.map((one) => new THREE.Vector3(...one)));
  const down = new THREE.Vector3(0, -1, 0);
  return [...Array(steps).keys()].map((i) => {
    const from = line.getPoint(i / steps);
    const way = line.getPoint((i + 1) / steps).sub(from);
    const length = way.length();
    const turn = new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromUnitVectors(down, way.normalize()));
    const r = (t) => r1 + (r2 - r1) * t;
    return { pos: from.toArray(), rot: [turn.x, turn.y, turn.z], rod: [length, r(i / steps), r((i + 1) / steps)] };
  });
}

/**
 * しっぽ：点をなめらかに結び、太さを変えながらのばした形。先は丸く閉じる。
 * radii = つけ根から先までの太さ（いくつでもよい。等間隔に割りふる）、points の1つめがつけ根（服の中に隠す）。
 * 塗りでは along = つけ根からの割合（0〜1）が使える（縞や、先だけの色に）。
 */
export function sweep(points, radii, { rings = 56, sides = 20 } = {}) {
  const line = new THREE.CatmullRomCurve3(points.map((one) => new THREE.Vector3(...one)), false, 'centripetal');
  line.arcLengthDivisions = 400;
  const size = new THREE.CatmullRomCurve3(radii.map((r, i) => new THREE.Vector3(i / (radii.length - 1), r, 0)));
  const long = line.getLength();
  const tip = radii[radii.length - 1];
  const from = 1 - tip / long; // ここから先は、半球で閉じる
  const radius = (t) => size.getPoint(t).y * (t > from ? Math.sqrt(Math.max(0, 1 - ((t - from) / (1 - from)) ** 2)) : 1);
  const steps = [...Array(rings).keys()].map((i) => (i / rings) * from).concat([...Array(9).keys()].map((i) => from + (1 - from) * Math.sin((i / 8) * Math.PI / 2)));
  const position = [];
  const normal = [];
  const uv = [];
  const index = [];
  const side = new THREE.Vector3(1, 0, 0);
  const up = new THREE.Vector3();
  const out = new THREE.Vector3();
  steps.forEach((t, k) => {
    const at = line.getPointAt(Math.min(t, 1));
    const way = line.getTangentAt(Math.min(t, 1));
    side.addScaledVector(way, -side.dot(way)).normalize(); // 前の輪の向きを受けつぐ（ねじれない）
    up.crossVectors(way, side);
    const r = radius(t);
    const slope = k === steps.length - 1 ? -1e3 : (radius(Math.min(1, t + 0.002)) - radius(Math.max(0, t - 0.002))) / (0.004 * long);
    for (let j = 0; j <= sides; j++) {
      const a = (j / sides) * Math.PI * 2;
      out.copy(side).multiplyScalar(Math.cos(a)).addScaledVector(up, Math.sin(a));
      position.push(at.x + out.x * r, at.y + out.y * r, at.z + out.z * r);
      out.addScaledVector(way, -slope).normalize();
      normal.push(out.x, out.y, out.z);
      uv.push(t, j / sides);
      if (k && j) {
        const b = k * (sides + 1) + j;
        const c = b - sides - 1;
        index.push(c - 1, c, b, c - 1, b, b - 1);
      }
    }
  });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.setIndex(index);
  return geometry;
}

/** 頭の下の、うっすらした陰り。影を落とすと波形の線が出て、でこぼこに見えるので、塗りで表す。 */
const neck = (material) => (material.userData.top ? `col *= 1.0 - 0.3 * smoothstep(-0.1, 0.0, p.y - ${material.userData.top.toFixed(3)});` : '');

// ---------------------------------------------------------------- 仕上げ（布目）
// キャラは「記号寄り」に保つ。毛並みは描かない（2026-12-16 に描いてみたが、丸い体に写実的な毛は合わず「違和感」。ユーザー）。
// 細かさは、意味のある所だけに足す：足の指と肉球、服の縫い目・ポケット・ゴム編み。布目は、近づくとうっすら見える濃さ。
//   cloth(織り) … 'weave' = 平織り、'jersey' = Tシャツの細かい編み地、'knit' = 毛糸の編み地（jersey と knit は、body.js の turned で作った、ぐるりと回した布だけ）
const WEAVE = {
  jersey: `float c_ = fract(around * 150.0) - 0.5; float r_ = high / 0.0066 - abs(c_) * 1.1;
    thread = cos(r_ * 6.2832) * smoothstep(0.5, 0.3, abs(c_)) * sFade(px_ * 150.0) * 0.35;`,
  weave: `vec3 w_ = pow(abs(n), vec3(6.0)); w_ /= w_.x + w_.y + w_.z; vec3 s_ = sin(vP * 520.0);
    thread = (s_.y * s_.z * w_.x + s_.x * s_.z * w_.y + s_.x * s_.y * w_.z) * sFade(px_ * 83.0) * 0.3;`,
  knit: `float c_ = fract(around * 92.0) - 0.5; float r_ = high / 0.0105 - abs(c_) * 1.15;
    thread = (cos(r_ * 6.2832) * smoothstep(0.5, 0.3, abs(c_)) - smoothstep(0.36, 0.5, abs(c_)) * 1.2) * sFade(px_ * 95.0) * 0.85;`,
};
export const cloth = (kind = 'weave') => ({ key: `cloth:${kind}`, after: /* glsl */ `
  float px_ = max(length(dFdx(vP)), length(dFdy(vP)));
  float thread = 0.0;
  ${WEAVE[kind]}
  thread *= weaveOn;
  col *= 1.0 + thread * 0.032;
  relief += thread * 0.00055;` });

/**
 * もふもふ（むぎだけ。2026-12-16 ユーザーの希望）。毛を1本ずつは描かない（上の「毛並みは描かない」を守る）。
 * ぬいぐるみの起毛した布のように：やわらかな光沢（sheen）を強くし、ゆるい毛のかたまりで、うっすら明暗と凹凸をつける。
 * ふちは、毛先が光を受けて、ほんのり明るくぼやける。遠くで1ドットより細かくなる所は消す（ポツポツさせない）。
 */
export const PLUSH = { key: 'plush', material: { roughness: 1, sheen: 1, sheenRoughness: 0.42 }, after: /* glsl */ `
  float px_ = max(length(dFdx(vP)), length(dFdy(vP)));
  float tuft_ = (sNoise(vP * 46.0) * 0.55 + sNoise(vP * 105.0) * 0.45 - 0.5) * sFade(px_ * 105.0);
  col *= 1.03 + tuft_ * 0.025; // 毛のすきまからのぞく所。暗くすると、汚れの点々に見える（ユーザー）
  relief += tuft_ * 0.0004;
  float edge_ = 1.0 - abs(dot(normalize(vNormal), normalize(vViewPosition)));
  col = mix(col, min(col * 1.14 + 0.035, vec3(1.0)), smoothstep(0.35, 1.0, edge_) * 0.55);` };

/**
 * もふもふの毛先の層：体の形を少しふくらませた、うすい殻。体じゅうに毛のかたまりが立つ（ふちだけだと縁どりに見えて変。ユーザー）。
 * 影は落とさない。lift = 体からの距離。
 */
export function plushHalo(color, lift = 0.007, sparse = 0.5, face = null, sole = false) {
  const material = new THREE.MeshStandardMaterial({ color: new THREE.Color(color).multiplyScalar(1.01 + sparse * 0.08).lerp(new THREE.Color('#fff0b0'), 0.1) /* 毛を重ねても、くすまない明るさに（ユーザー） */, roughness: 1, transparent: true, depthWrite: false });
  material.userData.own = false;
  material.onBeforeCompile = (shader) => {
    if (face) shader.uniforms.faceMap = { value: face };
    // 目・眉のそばでは、殻を体の表面に寝かせる（浮いた殻に描いた目が、殻ごとにずれて重なり、透けた輪郭に見えるのを防ぐ。ユーザー）
    const flat = face ? `float s_ = ${(face.userData.size ?? FACE).toFixed(2)}; float near_ = 0.0;
for (int i = 0; i < 9; i++) { float a_ = float(i) * 0.785398; vec2 o_ = i == 8 ? vec2(0.0) : vec2(cos(a_), sin(a_)) * 0.016; near_ = max(near_, texture2D(faceMap, (position.xy + o_) / s_ + 0.5).a); }
float flat_ = smoothstep(0.0, 0.35, near_) * smoothstep(0.02, 0.16, normalize(objectNormal).z);` : 'float flat_ = 0.0;';
    shader.vertexShader = `varying vec3 vP;\nvarying vec3 vN;\n${face ? 'uniform sampler2D faceMap;\n' : ''}` + shader.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>\nvP = position; vN = objectNormal;\n${flat}\ntransformed += objectNormal * ${lift.toFixed(4)} * (1.0 - 0.96 * flat_);`);
    shader.fragmentShader = `varying vec3 vP;\nvarying vec3 vN;\n${face ? 'uniform sampler2D faceMap;\n' : ''}${NOISE}${shader.fragmentShader.replace('#include <alphatest_fragment>', `#include <alphatest_fragment>
{
  float edge_ = 1.0 - abs(dot(normalize(vNormal), normalize(vViewPosition)));
  float tuft_ = sNoise(vP * 120.0) * 0.65 + sNoise(vP * 300.0) * 0.35; // 毛のかたまり。外の殻ほど、まばら（ならすと、なめらかな殻になって毛が消えるので、ならさない）
  float cover_ = smoothstep(${(sparse - 0.2).toFixed(3)}, ${(sparse + 0.2).toFixed(3)}, tuft_); // 毛のかたまりの境目は、やわらかく
  diffuseColor.a = cover_ * mix(0.75, 1.0, smoothstep(0.2, 0.8, edge_)); // 正面も、ふちも、同じように毛が立つ
  ${sole ? 'diffuseColor.a *= smoothstep(-0.8, -0.55, normalize(vN).y); // 足の裏（肉球）は、毛でかくさない' : ''}
  ${face ? `float s_ = ${(face.userData.size ?? FACE).toFixed(2)};
  vec4 ink_ = texture2D(faceMap, vP.xy / s_ + 0.5);
  float inked_ = ink_.a * smoothstep(0.02, 0.16, normalize(vN).z);
  diffuseColor.rgb = mix(diffuseColor.rgb, ink_.rgb / max(ink_.a, 0.001), inked_); // 目・眉は、毛の上にも同じ絵を描く（毛を抜くと、まわりに透けた輪ができて変。ユーザー）
  diffuseColor.a = mix(diffuseColor.a, 1.0, inked_);` : ''}
}`)}`;
  };
  material.customProgramCacheKey = () => `plushHalo:${lift}:${sparse}:${sole}:${face ? face.userData.size ?? FACE : 0}`;
  return material;
}

/**
 * 塗り。code は col（色）を書きかえる GLSL。
 * 使えるもの：p = 場所、n = 面の向き、c1〜c4 = 色、around・high = 布をぐるりと回った位置（0〜1）と高さ（turned で作った形だけ）、along = つけ根からの割合（sweep で作った形だけ）、
 *   relief = 表面の高さ（足すと、そこが盛り上がって見える）、weaveOn = 布目の濃さ、
 *   stitch(ふちからの距離, 縫い目に沿った位置, 目の数, 描く所) = 縫い目、rib(位置, 本数, 描く所) = ゴム編みのうね（描く所 = 1 か 0。省くと全部）
 * finish = 仕上げ（cloth()）。gloss = つや（省くと、つや消し）
 */
export function painted(base, colors = [], code = '', face = null, { finish = null, gloss = null } = {}) {
  const material = softMat(base, gloss === null ? { ...finish?.material } : { roughness: gloss, sheen: 0 });
  material.userData.own = false; // 使い回すので、部屋を作り直すときに捨てない（lowpoly.js の disposeTree）
  const list = [0, 1, 2, 3].map((i) => new THREE.Color(colors[i] ?? base));
  material.onBeforeCompile = (shader) => {
    list.forEach((color, i) => { shader.uniforms[`c${i + 1}`] = { value: color }; });
    shader.uniforms.faceMap = { value: face };
    const shared = 'varying vec3 vP;\nvarying vec3 vN;\nvarying vec2 vRim;\n';
    shader.vertexShader = shared + shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvP = position; vN = normal; vRim = uv;');
    shader.fragmentShader = `${shared}uniform vec3 c1, c2, c3, c4;\nuniform sampler2D faceMap;\n${NOISE}${RAISED}
float soft(float d) { float w = max(fwidth(d), 0.002); return smoothstep(-w, w, d); }
float band(float x, float gap, float half_) { return soft(half_ - abs(fract(x / gap + 0.5) - 0.5) * gap); }
float oval(vec2 q, vec2 r) { return soft((1.0 - length(q / r)) * min(r.x, r.y)); }
// 縫い目：糸が1目ずつ布を押さえるので、線のまわりが少しへこみ、糸はその上に出る
float stitch(float d, float along, float count, float where) {
  float w = max(fwidth(d), 0.0005);
  float dash = smoothstep(0.5, 0.38, abs(fract(along * count) - 0.5) + 0.12);
  float thread = smoothstep(0.0016 + w, 0.0016 - w * 0.3, abs(d)) * dash;
  relief += where * (thread * 0.0008 - 0.0012 * smoothstep(0.006, 0.0, abs(d)));
  return where * thread * clamp(0.0032 / w, 0.25, 1.0);
}
float stitch(float d, float along, float count) { return stitch(d, along, count, 1.0); }
float rib(float along, float count, float where) {
  float x = along * count;
  float fade = sFade(fwidth(x));
  float r = cos(x * 6.2832) * fade;
  relief += where * r * 0.0011;
  return where * r;
}
float rib(float along, float count) { return rib(along, count, 1.0); }
${shader.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
{
  vec3 p = vP; vec3 n = normalize(vN); vec3 col = diffuseColor.rgb; float earRim = vRim.x; float around = vRim.x, along = vRim.x, high = vRim.y, weaveOn = 1.0;
  ${code}
  ${finish?.after ?? ''}
  ${face ? `vec4 ink = texture2D(faceMap, vP.xy / ${(face.userData.size ?? FACE).toFixed(2)} + 0.5);
  float inked_ = ink.a * smoothstep(0.02, 0.16, n.z);
  relief *= 1.0 - inked_;
  col = mix(col, ink.rgb / max(ink.a, 0.001), inked_);` : ''}
  ${neck(material).replace('p.y', 'vP.y')}
  diffuseColor.rgb = col;
}`).replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${RAISE}`)}`;
  };
  material.customProgramCacheKey = () => `concept:${code}:${finish?.key}:${face ? face.userData.size : 0}:${neck(material)}`;
  material.userData.plush = finish === PLUSH;
  material.userData.face = face;
  return material;
}

/** 顔のようす。open = 目の開き具合、gaze = 目線 [左右, 上下]（プラス = キャラの左・上）、mouth = 'plain' | 'smile'、yawn = あくびの口の開き具合 */
export const CALM = { open: 1, gaze: [0, 0], mouth: 'plain', yawn: 0 };

/**
 * 顔の絵。draw(g) の中は、頭のまんなかが原点、上がプラス。
 * 返した絵の userData.redraw(ようす) で、まばたき・目線・口を描き直せる。
 */
export function facePicture(draw, { size = FACE, pixels = PIXELS } = {}) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = pixels;
  const c = canvas.getContext('2d');
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  texture.premultiplyAlpha = true;
  texture.userData.size = size;
  texture.userData.redraw = (state = CALM) => {
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, pixels, pixels);
    c.translate(pixels / 2, pixels / 2);
    c.scale(pixels / size, -pixels / size);
    c.lineCap = c.lineJoin = 'round';
    draw(pen(c, state));
    texture.needsUpdate = true;
  };
  texture.userData.redraw();
  return texture;
}

const GAZE = [0.011, 0.008]; // 黒目が動く範囲
const SHUT = 0.2; // これより閉じたら、閉じた目（線）にする

function pen(c, state = CALM) {
  const g = {
    c,
    state,
    /** 閉じた目：下へゆるくふくらんだ線 */
    shut(x, y, half, color, width = 0.0105) {
      g.line([[x - half, y + 0.003], [x, y - half * 0.42], [x + half, y + 0.003]], color, width);
    },
    /** 黒目だけの目につける動き。(x, y) = 目のまんなか、half = 幅の半分。draw はそのまま描く */
    blink(x, y, half, color, draw, side = 1) {
      if (state.open < SHUT) { g.shut(x, y - 0.006, half, color); return; }
      c.save();
      c.translate(state.gaze[0] * GAZE[0] * side, state.gaze[1] * GAZE[1] + y);
      c.scale(1, 0.15 + 0.85 * state.open);
      c.translate(0, -y);
      draw();
      c.restore();
    },
    oval(x, y, rx, ry, fill, { line, width = 0.008, turn = 0 } = {}) {
      c.beginPath();
      c.ellipse(x, y, rx, ry, turn, 0, Math.PI * 2);
      if (fill) { c.fillStyle = fill; c.fill(); }
      if (line) { c.strokeStyle = line; c.lineWidth = width; c.stroke(); }
    },
    /** なめらかな線。points = [[x, y], …] */
    line(points, color, width = 0.009) {
      c.beginPath();
      c.moveTo(...points[0]);
      if (points.length === 3) c.quadraticCurveTo(...points[1], ...points[2]);
      else points.slice(1).forEach((q) => c.lineTo(...q));
      c.strokeStyle = color;
      c.lineWidth = width;
      c.stroke();
    },
    shape(points, fill) {
      c.beginPath();
      points.forEach((q, i) => {
        const next = points[(i + 1) % points.length];
        const mid = [(q[0] + next[0]) / 2, (q[1] + next[1]) / 2];
        if (i === 0) {
          const prev = points[points.length - 1];
          c.moveTo((prev[0] + q[0]) / 2, (prev[1] + q[1]) / 2);
        }
        c.quadraticCurveTo(...q, ...mid);
      });
      c.closePath();
      c.fillStyle = fill;
      c.fill();
    },
    both(fn) {
      for (const side of [1, -1]) {
        c.save();
        c.scale(side, 1);
        fn(side);
        c.restore();
      }
    },
    /** 白目のある目。lid = 上まぶたの高さ（1 = 全開、0 = まんなか）、tilt = かたむき、look = 黒目のずれ（画面の右がプラス） */
    eye({ x, y, rx, ry, lid: most = 1, tilt = 0, white = '#fffaf0', iris = null, ir = 0, pupil = '#2b2422', pr = [0.018, 0.02], look = [0, 0], ink = '#2b2422', width = 0.009, lidWidth = 0.014, lidColor = null, shut = ink }, side = 1) {
      if (state.open < SHUT) { g.shut(x, y - ry * 0.3, rx * 0.95, shut); return; }
      const lid = most - (1 - state.open) * (most + 0.7); // まばたき・眠気：まぶたが下りてくる
      c.save();
      c.translate(x, y);
      c.rotate(tilt);
      c.save();
      c.beginPath();
      c.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
      c.clip();
      c.fillStyle = white;
      c.fillRect(-rx, -ry, rx * 2, ry * 2);
      const px = (look[0] + state.gaze[0] * GAZE[0]) * side;
      const py = look[1] + state.gaze[1] * GAZE[1];
      if (iris) g.oval(px, py, ir, ir, iris);
      g.oval(px, py, ...pr, pupil);
      if (lid < 1 && (lidColor || most === 1)) { c.fillStyle = lidColor ?? ink; c.fillRect(-rx, ry * lid, rx * 2, ry * 2); }
      c.restore();
      // まぶたより上の輪郭は描かない（帽子のように見えるため）
      c.save();
      if (lid < 1) { c.beginPath(); c.rect(-rx * 2, -ry * 2, rx * 4, ry * (2 + lid)); c.clip(); }
      g.oval(0, 0, rx, ry, null, { line: ink, width });
      c.restore();
      if (lid < 1) {
        const half = rx * Math.sqrt(1 - lid * lid);
        g.line([[-half - 0.004, ry * lid], [half + 0.006, ry * lid]], ink, lidWidth);
      }
      c.restore();
    },
  };
  return g;
}

// ---------------------------------------------------------------- 体つき（足の裏が y = 0、正面は +z）
/** 最初のころの案（tools/concepts/designs.js など）の体つき。部屋のキャラの体つきは bodies.js */
export function frame({ w = 1, tall = 1, arm = 1, leg = 1, spread = 0.52, belly = 1, reach = 1 } = {}) {
  const hip = 0.2 * tall;
  const top = 0.49 * tall;
  return { w, tall, arm, leg, spread, belly, reach, hip, top, low: 0.275 * tall };
}

export function mesh(geometry, material, y = 0) {
  const one = new THREE.Mesh(geometry, material);
  one.position.y = y;
  material.userData.top = geometry.userData.top;
  return one;
}
