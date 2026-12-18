// 表面の模様：木目・布の織り目・編んだラグ・塗り壁。画像は使わず、物の中の位置から計算して色にうっすら重ねる。
//   dressSurface(material, 'wood' | 'board' | 'fabric' | 'braid' | 'plaster')
//     wood   … 家具の木。部品ごとの「木目の向き」と「ずらし」は、モデルの uv に入っている
//              （uv.x = 0 / 0.5 / 1 → x / y / z 向き、uv.y = ずらし。tools/blender/make_furniture.py の mark_grain）
//     board  … 床板。木目は x 向き。ずらしは、板を置いた場所で決まる
//     fabric … 布。たて糸とよこ糸の織り目と、糸の太さのむら
//     cotton … ベッドのシーツ。fabric をうすくした、なめらかな木綿（織り目が濃いと、マットレスのがら＝むき出しに見える）
//     sheet  … 布。形が動く布（掛け布団）用。模様の場所を、頂点の rest（広げたときの場所）から決めるので、動いても模様がすべらない
//     quilt  … 掛け布団の表。sheet と同じ無地（縫い目なし）
//     curtain … カーテン。布に、すその縫い目を足す
//     braid  … 丸いラグ。まんなかから輪に編んだひも
//     woven  … 四角いラグ。太い糸の、うねのある織り
//     paper  … 本の小口。重なった紙の細い線（線の重なる向きは uv.x。wood と同じ決まり）
//     plaster … 塗り壁。ゆるい凹凸と、細かなざらつき
//     gravel  … 金魚鉢の底の砂利。色のちがう小石が、すきまをあけて並ぶ（遠くでは、ならした色になる）
//     clay    … 焼き締めの器。土のむらと、白い小さな粒（遠くでは消える）
// 色だけでなく、表面の高さ（relief）も変えるので、光の当たり方でも凹凸が見える（raised）。
// 遠くから見て模様が1ドットより細かくなるところは、自動で薄くする（ちらつき防止）。

// 模様の濃さ。0 にすると、無地に戻る。
const STRENGTH = { cotton: 0.3, wood: 1, board: 0.6, fabric: 0.75, sheet: 0.75, quilt: 0.75, futon: 0.75, tatami: 1, curtain: 0.4, braid: 0.85, woven: 0.9, plaster: 1, paper: 1, clay: 1, gravel: 1 };

export const NOISE = /* glsl */ `
float sHash(vec3 p) {
  p = fract(p * vec3(0.1031, 0.1030, 0.0973));
  p += dot(p, p.yxz + 33.33);
  return fract((p.x + p.y) * p.z);
}
float sNoise(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(sHash(i), sHash(i + vec3(1, 0, 0)), f.x), mix(sHash(i + vec3(0, 1, 0)), sHash(i + vec3(1, 1, 0)), f.x), f.y),
    mix(mix(sHash(i + vec3(0, 0, 1)), sHash(i + vec3(1, 0, 1)), f.x), mix(sHash(i + vec3(0, 1, 1)), sHash(i + vec3(1, 1, 1)), f.x), f.y),
    f.z);
}
// 模様の1周期が何ドットに写っているかで、濃さを決める（3ドットより細かければ消す）。
float sFade(float cyclesPerPixel) { return 1.0 - smoothstep(0.12, 0.36, cyclesPerPixel); }
`;

/** 表面の高さ h の傾きぶんだけ、面の向きを傾ける（at = カメラから見た場所、n = もとの向き）。 */
export const RAISED = /* glsl */ `
float relief = 0.0;
vec3 raised(vec3 at, vec3 n, float h) {
  vec3 sx = dFdx(at), sy = dFdy(at);
  vec3 a = cross(sy, n), b = cross(n, sx);
  float det = dot(sx, a);
  vec3 slope = sign(det) * (dFdx(h) * a + dFdy(h) * b) / max(abs(det), 1e-9);
  return normalize(n - slope * min(1.0, 0.55 / max(length(slope), 1e-5))); // かたむきに上限をつける（境目が黒い点になるのを防ぐ）
}
`;
export const RAISE = 'if (relief != 0.0) normal = raised(-vViewPosition, normal, relief);';

// vSurfaceP の x が木目の流れる向き。年輪は、材の外にある芯を中心にした輪。それを長い向きにゆがませる。
const WOOD = /* glsl */ `
{
  vec3 p = vSurfaceP;
  float wander = sNoise(p * vec3(1.6, 5.0, 5.0));
  float rings = length(p.yz - vec2(0.31, 0.57)) * 15.0 + wander * 2.2;
  float ring = fract(rings);
  float late = smoothstep(0.1, 0.82, ring) * (1.0 - smoothstep(0.86, 1.0, ring)); // 年輪の濃いところ
  float lateFade = sFade(fwidth(rings));
  vec3 q = p * vec3(5.0, 85.0, 85.0);
  float fibre = (sNoise(q) - 0.5) * sFade(max(length(dFdx(q.yz)), length(dFdy(q.yz))) * 0.6);
  float tone = (0.36 - late) * 0.17 * lateFade + fibre * 0.11 + (wander - 0.5) * 0.07;
  diffuseColor.rgb *= 1.0 + tone * SURFACE_STRENGTH * vec3(0.8, 1.0, 1.2); // 濃いところは、少し赤みを残す
  relief += fibre * 0.0012 * SURFACE_STRENGTH;
}
`;

const FABRIC = /* glsl */ `
{
  vec3 n = abs(normalize(vSurfaceN));
  vec3 w = pow(n, vec3(6.0));
  w /= w.x + w.y + w.z;
  vec3 a = vSurfaceP * 185.0; // 糸1本の幅は、およそ 0.017
  vec3 s = sin(a);
  // 糸の交わるところが市松に盛り上がる、平織り。
  float weave = s.y * s.z * w.x + s.x * s.z * w.y + s.x * s.y * w.z;
  float weaveFade = sFade(max(length(fwidth(a)), 0.0001) / 6.2832);
  float slub = sNoise(vSurfaceP * 26.0) * 0.6 + sNoise(vSurfaceP * 9.0) * 0.4 - 0.5;
  diffuseColor.rgb *= 1.0 + (weave * 0.06 * weaveFade + slub * 0.07) * SURFACE_STRENGTH;
  #ifndef SURFACE_SMOOTH
  relief += weave * weaveFade * 0.0006; // 織り目の凹凸（なめらかな木綿＝cotton には付けない）
  #endif
}
`;

const BRAID = /* glsl */ `
{
  float r = length(vSurfaceP.xz) / 0.05; // ひも1本の幅
  float row = floor(r);
  float across = fract(r) - 0.5;
  float turn = atan(vSurfaceP.z, vSurfaceP.x) / 6.2832;
  float knots = max(6.0, floor((row + 0.5) * 3.6)); // 1周の編み目の数。外の輪ほど多い
  float along = turn * knots + abs(across) * 0.9 + row * 0.37; // 山形（編んだひもの形）
  float fade = sFade(fwidth(r));
  float groove = smoothstep(0.3, 0.5, abs(across));
  float knot = smoothstep(0.62, 0.95, abs(fract(along) - 0.5) * 2.0);
  float slub = sNoise(vSurfaceP * 24.0) - 0.5;
  diffuseColor.rgb *= 1.0 - (groove * 0.16 + knot * 0.1 - 0.07) * fade * SURFACE_STRENGTH + slub * 0.06;
  relief -= groove * 0.0012 * fade * fade; // 編み目のほう（knot）は高さを変えない。夜のランプの光で、黒い点々に見えるため
}
`;

// 掛け布団（ベッド）は、縫い目もがらもない無地（2026-12-17 ユーザーが候補 A〜J から J を選んだ。前は、ひし形のキルト）。織り目は FABRIC のまま。

// カーテン：布に、すその折り返しの縫い目を足す（物のまんなかが原点。高さの半分は room.js の窓で決まる）
const CURTAIN_HEM = /* glsl */ `
{
  float d = abs(vSurfaceP.y + 0.588);
  float w = max(fwidth(vSurfaceP.y), 0.0006);
  float dash = step(0.3, fract(vSurfaceP.x * 46.0)) * sFade(fwidth(vSurfaceP.x * 46.0));
  diffuseColor.rgb *= 1.0 - 0.2 * dash * smoothstep(0.0026 + w, 0.0026 - w, d);
  relief -= 0.004 * smoothstep(0.008, 0.0, d);
}
`;

// こたつ布団：まんなかから広げた場所（rest）で、台のふちに平行な縫い目と、ななめの縫い目。すそから少し入った所にも、ぐるりと1本。
const FUTON = /* glsl */ `
{
  vec2 q = vSurfaceP.xz;
  vec2 diamond = vec2(q.x + q.y, q.x - q.y) / 0.27;
  vec2 near = abs(fract(diamond) - 0.5) * 0.19;
  vec2 a = abs(q);
  float rim = 0.695 - max(a.x, a.y);
  vec2 bend = max(a - 0.525, 0.0);
  rim = min(rim, 0.17 - length(bend) + step(min(bend.x, bend.y), 0.0) * 9.0);
  float inside = smoothstep(0.05, 0.058, rim);
  float seam = min(mix(1.0, min(near.x, near.y), inside), abs(rim - 0.054));
  float sink = smoothstep(0.034, 0.0, seam);
  relief -= sink * sink * 0.011;
  float along = abs(rim - 0.054) <= seam + 0.0001 ? (a.x > a.y ? q.y : q.x) : near.x < near.y ? diamond.y * 0.19 : diamond.x * 0.19;
  float w = max(fwidth(seam), 0.0006);
  float dash = step(0.3, fract(along * 46.0)) * sFade(fwidth(along * 46.0));
  diffuseColor.rgb *= 1.0 - 0.1 * sink * sink - 0.16 * dash * smoothstep(0.0024 + w, 0.0024 - w, seam);
}
`;

// 畳：たての細かい目。ところどころ、い草の色がちがう
const TATAMI = /* glsl */ `
{
  vec2 g = vSurfaceP.xz * vec2(26.0, 150.0);
  float fade = sFade(max(fwidth(g.x), fwidth(g.y) * 0.6));
  float col_ = floor(g.x);
  float f = fract(g.y + mod(col_, 2.0) * 0.5) - 0.5;
  float ridge = 1.0 - 4.0 * f * f;
  float groove = smoothstep(0.36, 0.5, abs(fract(g.x) - 0.5));
  float straw = sNoise(vec3(col_ * 3.1, vSurfaceP.z * 40.0, 2.0)) - 0.5;
  diffuseColor.rgb *= 1.0 + ((ridge - 0.66) * 0.1 - groove * 0.1) * fade + straw * 0.07 + (sNoise(vSurfaceP * 5.0) - 0.5) * 0.05;
  relief += (ridge * 0.0009 - groove * 0.0012) * fade * fade;
}
`;

const WOVEN = /* glsl */ `
{
  vec2 g = vSurfaceP.xz * vec2(34.0, 15.0);
  float row = floor(g.x);
  float fade = sFade(max(fwidth(g.x), fwidth(g.y)));
  vec2 f = vec2(fract(g.x), fract(g.y + mod(row, 2.0) * 0.5)) - 0.5;
  float bump = (1.0 - 4.0 * f.x * f.x) * (1.0 - 2.6 * f.y * f.y);
  float slub = sNoise(vSurfaceP * 24.0) - 0.5;
  diffuseColor.rgb *= 1.0 + ((bump - 0.62) * 0.2 * fade + slub * 0.07) * SURFACE_STRENGTH;
  relief += bump * 0.003 * fade * fade;
}
`;

const PAPER = /* glsl */ `
{
  float sheets = vSurfaceP.x * 330.0 + sNoise(vSurfaceP * vec3(180.0, 3.0, 3.0)) * 2.0;
  float line = sin(sheets * 1.9) * sFade(fwidth(sheets) * 0.3);
  diffuseColor.rgb *= 0.97 + line * 0.07 + (sNoise(vSurfaceP * vec3(90.0, 2.0, 2.0)) - 0.5) * 0.08;
}
`;

// ゆるい高さの波を考え、その傾きを明るさに直す（横から光が当たったように見える）。
// 塗る向きを場所ごとに回すと、渦ができて大理石のように見えるので、向きは変えない。
const PLASTER = /* glsl */ `
{
  vec3 n = abs(vSurfaceN);
  vec2 p = n.x > 0.5 ? vSurfaceP.zy : n.z > 0.5 ? vSurfaceP.xy : vSurfaceP.xz;
  p = mat2(0.906, 0.423, -0.423, 0.906) * p; // 格子の向きが目立たないよう、少し傾ける
  vec3 a = vec3(p * vec2(3.2, 4.6), 7.0);
  vec3 b = vec3(p * vec2(9.0, 12.0), 23.0);
  float relief_ = sNoise(a) - sNoise(a + vec3(0.22, 0.34, 0.0));
  relief_ += 0.45 * (sNoise(b) - sNoise(b + vec3(0.22, 0.34, 0.0)));
  float cloud = sNoise(vec3(p * 0.8, 11.0)) - 0.5;
  vec2 g = p * 46.0;
  float grit = (sNoise(vec3(g, 5.0)) - 0.5) * sFade(max(length(dFdx(g)), length(dFdy(g))) * 0.6);
  diffuseColor.rgb *= 1.0 + (relief_ * 0.075 + cloud * 0.05 + grit * 0.035) * SURFACE_STRENGTH;
}
`;

// 砂利：いちばん近い粒の中心を探して（ボロノイ）、粒ごとに色を変え、粒のすきまを暗くする
const GRAVEL = /* glsl */ `
{
  vec3 p = vSurfaceP * 170.0;
  vec3 i = floor(p);
  vec3 f = fract(p);
  float d1 = 8.0;
  float d2 = 8.0;
  vec3 id = vec3(0.0);
  for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) for (int z = -1; z <= 1; z++) {
    vec3 o = vec3(float(x), float(y), float(z));
    vec3 q = i + o;
    vec3 h = fract(sin(vec3(dot(q, vec3(127.1, 311.7, 74.7)), dot(q, vec3(269.5, 183.3, 246.1)), dot(q, vec3(113.5, 271.9, 124.6)))) * 43758.5453);
    vec3 r = o + h * 0.85 - f;
    float d = dot(r, r);
    if (d < d1) { d2 = d1; d1 = d; id = q; } else if (d < d2) { d2 = d; }
  }
  vec3 h = fract(sin(vec3(dot(id, vec3(12.9, 78.2, 37.7)), dot(id, vec3(39.3, 11.1, 83.4)), dot(id, vec3(73.1, 52.3, 9.7)))) * 43758.5453);
  vec3 tone = mix(vec3(1.0, 0.96, 0.9), vec3(0.84, 0.76, 0.68), h.x);
  tone = mix(tone, vec3(0.9, 0.9, 0.88), step(0.72, h.y) * 0.7);
  tone = mix(tone, vec3(0.55, 0.48, 0.42), step(0.86, h.z));
  float gap = sqrt(d2) - sqrt(d1);
  float edge = smoothstep(0.0, 0.09, gap);
  float fade = sFade(max(length(dFdx(p)), length(dFdy(p))) * 0.5);
  float dome = 1.08 - 0.5 * smoothstep(0.15, 0.75, sqrt(d1)); // 粒ごとに、まんなかが明るい（丸い小石に見える）
  diffuseColor.rgb *= mix(vec3(0.88), tone * dome * mix(0.6, 1.0, edge), fade * SURFACE_STRENGTH);
  relief += dome * 0.0016 * fade;
}
`;

// 焼き締めの土：ゆるい濃淡と、まばらな白い粒。粒は小さいので、1ドットより細かくなると消す（ポツポツに見えないように）
const CLAY = /* glsl */ `
{
  vec3 p = vSurfaceP;
  float cloud = sNoise(p * 38.0) - 0.5 + (sNoise(p * 110.0) - 0.5) * 0.5;
  vec3 g = p * 900.0;
  float speck = smoothstep(0.87, 0.96, sNoise(g)) * sFade(max(length(dFdx(g)), length(dFdy(g))) * 0.5);
  diffuseColor.rgb *= 1.0 + cloud * 0.16 * SURFACE_STRENGTH;
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.78, 0.75, 0.7), speck * 0.6 * SURFACE_STRENGTH);
  relief += (sNoise(p * 260.0) - 0.5) * 0.00025;
}
`;

// こたつ布団の斜面は、ほとんど真横から見える。そこでは凹凸の計算があらくなって、すじが出るので、ならす
const GRAZING = 'normal = normalize(mix(normal, raised(-vViewPosition, normal, relief), smoothstep(0.2, 0.55, abs(normal.z))));';
const PATTERN = { cotton: FABRIC, wood: WOOD, board: WOOD, fabric: FABRIC, sheet: FABRIC, quilt: FABRIC, futon: FABRIC + FUTON, tatami: TATAMI, curtain: FABRIC + CURTAIN_HEM, braid: BRAID, woven: WOVEN, plaster: PLASTER, paper: PAPER, clay: CLAY, gravel: GRAVEL };
const PLACE = {
  wood: /* glsl */ `
    vSurfaceP = uv.x < 0.25 ? position.xyz : uv.x < 0.75 ? position.yxz : position.zxy;
    vSurfaceP += vec3(7.0, 1.3, 1.7) * uv.y;`,
  board: /* glsl */ `
    vec2 spot = modelMatrix[3].xz;
    vSurfaceP = position + vec3(spot.x * 3.1 + spot.y * 1.7, fract(spot.x * 0.77 + spot.y * 1.31) * 1.3, fract(spot.y * 2.63 + spot.x) * 1.1);`,
  fabric: 'vSurfaceP = position;',
  cotton: 'vSurfaceP = position;',
  sheet: 'vSurfaceP = rest;',
  quilt: 'vSurfaceP = rest;',
  futon: 'vSurfaceP = rest;',
  tatami: 'vSurfaceP = position;',
  curtain: 'vSurfaceP = position;',
  woven: 'vSurfaceP = position;',
  paper: 'vSurfaceP = uv.x < 0.25 ? position.xyz : uv.x < 0.75 ? position.yxz : position.zxy;',
  braid: 'vSurfaceP = position;',
  plaster: 'vSurfaceP = (modelMatrix * vec4(position, 1.0)).xyz;',
  clay: 'vSurfaceP = position;',
  gravel: 'vSurfaceP = position;',
};

/** 材料に模様を重ねる。返り値は同じ材料。 */
export function dressSurface(material, kind) {
  if (!PATTERN[kind]) return material;
  const cloth = kind === 'sheet' || kind === 'quilt' || kind === 'futon';
  material.onBeforeCompile = (shader) => {
    const shared = 'varying vec3 vSurfaceP;\nvarying vec3 vSurfaceN;\n';
    shader.vertexShader = (cloth ? 'attribute vec3 rest;\n' : '') + shared + shader.vertexShader.replace(
      '#include <begin_vertex>', `#include <begin_vertex>\n${PLACE[kind]}\nvSurfaceN = ${cloth ? 'vec3(0.0, 1.0, 0.0)' : 'normal'};`);
    shader.fragmentShader = `${shared}#define SURFACE_STRENGTH ${STRENGTH[kind].toFixed(2)}\n${kind === 'cotton' ? '#define SURFACE_SMOOTH\n' : ''}${NOISE}${RAISED}`
      + shader.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>\n${PATTERN[kind]}`)
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${kind === 'futon' ? GRAZING : RAISE}`);
  };
  material.customProgramCacheKey = () => `surface:${kind}`;
  return material;
}
