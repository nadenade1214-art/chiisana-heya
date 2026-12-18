// 部屋で暮らすキャラ8体（CAST）と、その組み立て方。
// 決まり：同じ動物は、体と頭の形をそろえる。描き分けるのは 耳・しっぽ・目・毛の色と柄。服は wardrobe.js。
// ここで作るのは「動かない部品の集まり」。それぞれの部品に、どの関節につくか（joint）の印をつけておき、build.js が関節に取りつける。
//   joint = 'head' | 'body' | 'armR' | 'armL' | 'legR' | 'legL' | 'earR' | 'earL' | 'tail'（R = キャラの右、x がマイナス）
// キャラを増やすとき：CAST に1つ足す（見比べるページは tools/concepts/）。
import * as THREE from 'three';
import { EAR } from './ears.js';
import { arm, leg, tail, torso } from './body.js';
import { hair, puff, ring } from './hair.js';
import { wear } from './wardrobe.js';
import { nose, patch } from './snout.js';
import { BODIES } from './bodies.js';
import { curve, sweep, blob, painted, facePicture, mesh, PLUSH, plushHalo } from './kit.js';

export const INK = '#2b2422';
// 頭は大きくなめらかに溶かす。耳は溶かさず、別に作って差し込む（ears.js）。鼻先はゆるくふくらませるだけ（snout.js）
const HEAD = { body: { inner: 0.1 } };
const SIDES = [[-1, 'R'], [1, 'L']];

const n4 = (v) => v.toFixed(4);
/** 足先：指を分ける2本の線と、足の裏の肉球（pad = 色。noPads = 肉球なし） */
const toes = (f, s, pads = true) => {
  const z = 0.002 + (f.leg.foot[1] - f.leg.r) * 0.75;
  const [w, d] = f.leg.foot;
  return `{
    vec2 q_ = vec2(vP.x - ${n4(s * f.leg.x)}, vP.z - ${n4(z)});
    float line_ = abs(abs(q_.x) - ${n4(w * 0.36)});
    float on_ = smoothstep(${n4(d * 0.5)}, ${n4(d * 0.72)}, q_.y) * smoothstep(0.053, 0.044, vP.y) * smoothstep(0.004, 0.012, vP.y);
    relief -= 0.0028 * on_ * smoothstep(0.0048, 0.0, line_);
    col *= 1.0 - 0.42 * on_ * smoothstep(0.0032, 0.0012, line_);
    // 肉球：大きいのが1つと、指の下に3つ
    vec2 r_ = q_ / ${n4(w)};
    float big_ = 1.0 - length((r_ - vec2(0.0, -0.1)) / vec2(0.5, 0.4));
    float a_ = 1.0 - length((vec2(abs(r_.x), r_.y) - vec2(0.45, 0.58)) / vec2(0.17, 0.23));
    float b_ = 1.0 - length((r_ - vec2(0.0, 0.76)) / vec2(0.18, 0.23));
    float pad_ = ${pads ? 'max(big_, max(a_, b_))' : '-1.0'};
    float sole_ = smoothstep(-0.8, -0.93, n.y);
    col = mix(col, c4, smoothstep(0.0, 0.1, pad_) * sole_);
    relief += 0.003 * smoothstep(0.0, 0.35, pad_) * sole_;
  }`;
};
export function assemble(o) {
  const group = new THREE.Group();
  const arms = o.arms ?? o.frame?.arms; // 決まったポーズ（見比べるページだけ）
  const f = { ...(o.frame?.cloth ? o.frame : BODIES.dog), bottom: o.bottom ?? 'skirt', ...(arms ? { arms } : {}) }; // cloth がないのは、前の体つきで作った案（tools/concepts/）
  const add = (joint, geometry, material, y = 0) => {
    const one = mesh(geometry, material, y);
    one.userData.joint = joint;
    group.add(one);
    return one;
  };
  const colors = o.colors ?? [];
  const face = facePicture(o.face);
  // 口元：snout = ふくらみ、patch = 塗る範囲、snoutFur = その色（省くと塗らない）、nose = 鼻の形
  // snoutJoin：鼻先を別の枝にして、頭とのつなぎ目をこの幅だけでなめらかにする（小さいほど、ぷっくり盛り上がって見える）
  // snout は1つでも、いくつかの並びでもよい（むぎは、下をすぼめるために2つ）
  const snouts = [o.snout].flat();
  // snoutApart：鼻先のふくらみを頭に溶かさず、別の部品として頭にのせる（ぬいぐるみの、縫いつけた鼻のように境目がはっきりする）
  const head = o.snoutApart ? blob(o.head, HEAD)
    : o.snoutJoin
      ? blob([...o.head, ...snouts.map((one) => ({ ...one, branch: 'snout' }))], { ...HEAD, snout: { inner: 0.05, join: o.snoutJoin } })
      : blob([...o.head, ...snouts], HEAD);
  const tint = [0, 1, 2].map((i) => colors[i]).concat(o.snoutFur);
  const soft = o.plush ? { finish: PLUSH } : {}; // plush = もふもふの毛（むぎ）
  const skin = painted(o.headFur ?? o.fur, tint, `${o.headPaint ?? ''}${o.snoutFur ? patch(o.patch) : ''}`, face, soft);
  add('head', head, skin, o.headY).name = 'head';
  const muzzle = o.snoutApart ? blob(snouts, { body: { inner: 0.05 } }) : head;
  if (o.snoutApart) add('head', muzzle, skin, o.headY).name = 'snout';
  add('head', nose(muzzle, { ...o.nose, lift: o.plush ? 0.008 : 0 }), painted(o.noseColor ?? INK, [], '', null, { gloss: 0.46 }), o.headY); // 鼻は、しっとりしたつや
  const limbs = (code = '') => painted(o.fur, [0, 1, 2].map((i) => colors[i]).concat(o.pad ?? '#b98078'), `${o.furPaint ?? ''}${code}`, null, soft);
  const fur = limbs();
  add('body', torso(f), fur).name = 'torso';
  for (const [s, side] of SIDES) {
    add(`leg${side}`, leg(f, s), limbs(toes(f, s, !o.noPads)));
    add(`arm${side}`, arm(f, s), fur);
  }
  // しっぽ：tailFur = しっぽだけ別の色。{ line, size } なら、服の背中の穴から出す（どの服でも同じ高さ）。
  // 部品の並びなら、すその下から出す（くまの丸いしっぽ）。
  const swept = !Array.isArray(o.tail);
  const tailRoot = swept ? o.tail.line[0] : o.tail[0].pos;
  const back = add('tail', swept ? sweep(o.tail.line, o.tail.size) : tail(o.tail), painted(o.tailFur ?? o.fur, colors, o.tailPaint ?? (o.tailFur || swept ? '' : o.furPaint ?? ''), null, soft));
  back.name = 'tail';
  back.userData.root = swept ? null : tailRoot[1];
  // 耳：shape = 形、inner = 内側の色、fur = [画面の左, 右] の毛の色（省くと体と同じ）
  for (const [s, side] of SIDES) {
    const own = o.ears.fur?.[s < 0 ? 0 : 1] ?? o.fur;
    add(`ear${side}`, o.ears.shape(s), painted(own, [o.ears.inner ?? own], o.ears.inner ? 'col = mix(col, c1, soft(0.7 - earRim));' : '', null, soft), o.headY);
  }
  // もふもふの子は、毛の部品ごとに、毛先の層を重ねる（同じ関節・同じ名前で、いっしょに動き、いっしょに隠れる）
  if (o.plush) {
    for (const one of [...group.children]) {
      if (!one.material.userData.plush) continue;
      for (const [lift, sparse] of [[0.003, 0.12], [0.006, 0.32], [0.009, 0.46], [0.012, 0.58], [0.015, 0.7]] /* いちばん内側はほぼ埋めて、すきまから暗い地がのぞかないように（汚れの点々に見える。ユーザー） */) { // 毛の長さ 0.015（ユーザー：もう少し長く）
        const halo = add(one.userData.joint, one.geometry, plushHalo(one.material.color, lift, sparse, one.material.userData.face, one.userData.joint.startsWith('leg') && !o.noPads), one.position.y);
        halo.name = one.name;
        halo.userData.root = one.userData.root;
        halo.userData.halo = true;
      }
    }
  }
    // 髪など、その子だけの頭の部品。1つ = { geometry, material, name }
  for (const one of o.hair?.() ?? []) add('head', one.geometry, one.material, o.headY).name = one.name ?? '';
  group.userData.frame = f;
  group.userData.headY = o.headY;
  group.userData.face = face;
  group.userData.earRoot = o.ears.shape.root;
  group.userData.tailRoot = tailRoot;
  group.userData.tailHole = swept;
  wear(group, o.wear); // 服。省くと基本の服（wardrobe.js）
  o.extra?.(group, f); // 持ち物など（見比べるページだけ）
  return group;
}
// ---------------------------------------------------------------- 共通の形
/** くま：横に広い頭、離れた丸い耳、短い鼻先。 */
export const BEAR = {
  bottom: 'pants', // ズボン。CAST の bottom と合わせる
  frame: () => BODIES.bear,
  headY: 0.818,
  snout: { pos: [0, -0.09, 0.17], ball: [0.13, 0.09, 0.1] },
  patch: { at: [0, -0.094], size: [0.118, 0.077] },
  nose: { y: -0.046, size: [0.034, 0.022, 0.016] },
  head: () => [
    { ball: [0.305, 0.258, 0.26] },
    { pos: [0, -0.085, 0.03], ball: [0.272, 0.15, 0.2] },
  ],
  tail: [{ pos: [0, 0.188, -0.172], ball: [0.047, 0.045, 0.045] }],
};
/** 犬：少し縦に長い頭、前へ出た鼻先。耳は犬種で変える。 */
export const DOG = {
  bottom: 'pants',
  frame: () => BODIES.dog,
  headY: 0.79,
  snout: { pos: [0, -0.085, 0.165], ball: [0.115, 0.082, 0.11] },
  patch: { at: [0, -0.094], size: [0.1, 0.07] },
  nose: { y: -0.05, size: [0.032, 0.021, 0.016] },
  head: () => [
    { ball: [0.262, 0.24, 0.24] },
    { pos: [0, -0.075, 0.03], ball: [0.242, 0.145, 0.195] },
  ],
};
/** 猫：横に広く平たい頭、とがった大きな耳、鼻先はほとんど出ない。 */
export const CAT = {
  frame: () => BODIES.cat,
  headY: 0.775,
  snout: { pos: [0, -0.09, 0.15], ball: [0.12, 0.075, 0.085] },
  patch: { at: [0, -0.1], size: [0.086, 0.05] },
  nose: { y: -0.064, size: [0.02, 0.013, 0.01], taper: 0.5 },
  head: ({ w = 1 } = {}) => [
    { ball: [0.282 * w, 0.228, 0.235] },
    { pos: [0, -0.058, 0.035], ball: [0.292 * w, 0.158, 0.2] },
  ],
// すらりと長く、ゆるいSの字。先へ行くほど細い
  tail: { line: [[0, 0.27, -0.07], [0.01, 0.268, -0.165], [0.036, 0.302, -0.25], [0.07, 0.378, -0.297], [0.098, 0.465, -0.302], [0.122, 0.538, -0.318], [0.146, 0.578, -0.352]], size: [0.034, 0.033, 0.0315, 0.03, 0.0275, 0.0235, 0.0175] },
};
/** 前の案のしっぽ（tools/concepts/ だけで使う） */
export const upTail = (r = 0.032) => curve([[0, 0.185, -0.08], [0, 0.19, -0.19], [0, 0.265, -0.27], [0, 0.375, -0.295]], r * 1.15, r * 0.9);

// ---------------------------------------------------------------- 顔の部品
/** 黒目だけの、点の目 */
export const dot = (g, x, y, rx, ry, side, color = INK) => g.blink(x, y, rx * 1.15, color, () => g.oval(x, y, rx, ry, color), side);
/** 鼻の下の線 */
export const lip = (g, from, to, color = INK) => g.line([[0, from], [0, to]], color, 0.0075);
/** 口。ふだんは小さな線、うれしいときは少し大きな弧、あくびのときは開いた口 */
export function mouth(g, y, w = 0.028, color = INK, bend = 0.004) {
  const { mouth: mood, yawn } = g.state;
  if (yawn > 0.05) {
    g.oval(0, y - 0.004 - 0.021 * yawn, 0.017 + 0.007 * yawn, 0.004 + 0.023 * yawn, '#7a3f3b');
    g.oval(0, y - 0.008 - 0.033 * yawn, 0.013 * yawn, 0.009 * yawn, '#d98a80');
  } else if (mood === 'smile') {
    g.line([[-w * 1.2, y + 0.005], [0, y - bend * 2 - 0.016], [w * 1.2, y + 0.005]], color, 0.0085);
  } else g.line([[-w, y], [0, y - bend * 2], [w, y]], color, 0.0085);
}

/** 黒目がちの縦長の瞳に、太い上まぶた。上まぶたは目尻へ下げて、タレ目にする。まゆは少しハの字 */
const droopy = (g, color, brow) => g.both((side) => {
  const { c } = g;
  c.save();
  c.translate(0.115, -0.004);
  g.blink(0, 0, 0.033, color, () => {
    g.oval(0, -0.001, 0.0285, 0.038, color);
    // 上まぶた：瞳の上のふちに重ね、目尻だけ少し外へ下がる
    c.beginPath();
    c.moveTo(-0.022, 0.02);
    c.bezierCurveTo(-0.014, 0.0375, 0.005, 0.0445, 0.0205, 0.034);
    c.bezierCurveTo(0.0295, 0.0275, 0.0355, 0.018, 0.0395, 0.0075);
    c.bezierCurveTo(0.0405, 0.0035, 0.0365, 0.0025, 0.034, 0.005);
    c.bezierCurveTo(0.031, 0.009, 0.029, 0.011, 0.025, 0.013);
    c.bezierCurveTo(0.01, 0.02, -0.01, 0.02, -0.022, 0.02);
    c.closePath();
    c.fillStyle = color;
    c.fill();
    g.oval(-0.0085, 0.0125, 0.0074, 0.01, '#fff8ee');
  }, side);
  g.line([[-0.022, 0.0805], [0.007, 0.0785], [0.029, 0.0615]], brow, 0.0115);
  c.restore();
});

// ---------------------------------------------------------------- シーズー（下ぶくれの顔、まんなか分けの毛、長い垂れ耳）
/** 下ぶくれ：おでこは小さめ、ほおは低い所でいちばん広い */
export const SHIHTZU_HEAD = () => [
  { pos: [0, 0.022, 0], ball: [0.232, 0.222, 0.224] },
  { pos: [0, -0.104, 0.026], ball: [0.292, 0.168, 0.212] },
];
export const SHIHTZU_Y = 0.808;
export const WHITE = '#fbf5e9';
/** 耳の道すじ：頭の横から出て、すぐ下へ垂れ、ほおに沿う（上へ持ち上げたり、ほおから離したりすると、浮いて見える） */
export const LONG_EARS = [[0.146, 0.112, -0.026], [0.21, 0.094, -0.026], [0.262, 0.022, -0.022], [0.293, -0.08, -0.014], [0.292, -0.2, -0.004]];
/** 前髪：まんなかで分けて、左右へ流す。後ろは、前髪と同じ大きな丸い毛束を、厚くふくらませて首もとまで */
const PARTED = [[-0.52, 0.6, 1.27, 0.62], [0.52, 0.6, 1.27, 0.62], [-1.2, 0.5, 1.5, 0.4], [1.2, 0.5, 1.5, 0.4], [1.85, 0.5, 2.0], [-1.85, 0.5, 2.0], [2.46, 0.46, 2.3, 0.4], [-2.46, 0.46, 2.3, 0.4], [Math.PI, 0.5, 2.42, 0.4]];
/** 髪の白い鼻すじ（前から後ろへ細くなる） */
const BLAZE = 'col = mix(col, c1, soft(0.05 - smoothstep(0.24, -0.06, p.z) * 0.045 - abs(p.x)) * soft(p.z + 0.05));';
/** 顔：地は毛の淡い色。鼻すじから口のまわりは白く、ふちは毛束の丸い山にする（線のひげは描かない：ユーザーの希望） */
const MASK = `
  vec2 q = vec2(abs(p.x), p.y);
  float white_ = soft(0.029 + smoothstep(0.02, -0.07, p.y) * 0.03 - q.x) * soft(p.y + 0.12);
  white_ = max(white_, oval(q - vec2(0.052, -0.11), vec2(0.074, 0.05)));
  white_ = max(white_, oval(q - vec2(0.104, -0.146), vec2(0.05, 0.045)));
  white_ = max(white_, oval(q - vec2(0.066, -0.188), vec2(0.056, 0.046)));
  white_ = max(white_, oval(q - vec2(0.0, -0.172), vec2(0.06, 0.074)));
  // 下を向いた所は陰でくすむので、そのぶん白を明るくする
  vec3 clean_ = c1 * mix(vec3(1.0), vec3(1.2, 1.19, 1.13), smoothstep(-0.07, -0.19, p.y));
  col = mix(col, clean_, white_ * soft(p.z - 0.05));`;
/** ふさふさのしっぽ：巻かずに上を向き、先へ行くほどふわっと太い（きなこ。「クルンとしないで、以前のようなふわっとしたの」ユーザー 2026-12-16） */
const PLUME = { line: [[0, 0.275, -0.085], [0, 0.272, -0.165], [0, 0.31, -0.24], [0, 0.38, -0.272], [0, 0.462, -0.252]], size: [0.034, 0.038, 0.046, 0.056, 0.064, 0.064, 0.054] };

export function shihtzu({ coat, shade, skin, locks = PARTED, swirl = 0, blaze = true, face, ears, more, ...rest }) {
  return assemble({
    ...DOG, bottom: 'skirt', headY: SHIHTZU_Y, head: SHIHTZU_HEAD(), fur: WHITE, headFur: skin, colors: [WHITE], headPaint: MASK, noseColor: '#3a2f2e',
    snout: { pos: [0, -0.1, 0.152], ball: [0.125, 0.075, 0.098] },
    nose: { y: -0.064, size: [0.034, 0.021, 0.015] },
    ears: { shape: ears, fur: [shade, shade] },
    tail: PLUME, tailFur: shade,
    face(g) { g.c.translate(0, -0.022); face(g); }, // 目も口も低めに置く
    hair: () => [
      { geometry: hair(SHIHTZU_HEAD(), { locks, swirl, thick: 0.034, groove: 0.55, back: 0.05, puff: 0.034 }), material: blaze ? painted(coat, [WHITE], BLAZE) : painted(coat), name: 'hair' },
      ...(more?.() ?? []),
    ],
    ...rest,
  });
}

// ---------------------------------------------------------------- 部屋で暮らす8体。glasses = 眼鏡のまんなか [横, 縦, 輪の半径]、loose = 耳の揺れやすさ、
//   bottom = 下にはくもの。くりからひげの5体は男の子でズボン、みかん・はな・きなこは女の子でスカート（ユーザーの決めたこと。wardrobe.js）
// むぎ（黄色いくま）の頭の大きさ。頭の部品と顔の絵を、まとめてこの倍率にする
const MUGI = 0.9; // 0.95 も試したが、ユーザーが 0.9 を選んだ
const mugiSize = ({ pos = [0, 0, 0], ball }) => ({ pos: pos.map((v) => v * MUGI), ball: ball.map((v) => v * MUGI) });
export const CAST = {
  kuri: {
    bottom: 'pants',
    name: 'くり', animal: '茶色いくま', look: '小さな点の目と、太く短いまゆ',
    glasses: [0.128, 0.008, 0.06],
    build: (o = {}) => assemble({
      ...o, ...BEAR, frame: BEAR.frame(), head: BEAR.head(), fur: '#a9683f', colors: ['#f0d3a4'],
      snoutFur: '#f0d3a4',
      ears: { shape: EAR.round(), inner: '#e0a77c' },
      face(g) {
        if (o.eyes) g.both((side) => o.eyes(g, side)); else g.both((s) => { dot(g, 0.128, 0.008, 0.018, 0.021, s); g.line([[0.104, 0.066], [0.13, 0.078], [0.156, 0.062]], '#6a3b22', 0.018); }); // 目の案 1-C（ユーザーが選んだ）
        lip(g, -0.07, -0.1); mouth(g, -0.106);
      },
    }),
  },
  sumi: {
    bottom: 'pants',
    name: 'すみ', animal: '月の輪ぐま', look: '黒い毛に、白目のある落ち着いた目',
    glasses: [0.13, 0.014, 0.064],
    build: (o = {}) => assemble({
      ...o, ...BEAR, frame: BEAR.frame(), head: BEAR.head(), fur: '#45434f',
      snoutFur: '#d9b68c',
      ears: { shape: EAR.round({ r: 0.1, at: [0.24, 0.205, -0.012] }), inner: '#8a6a62' },
      face(g) {
        g.both((s) => {
          g.eye({ x: 0.13, y: 0.018, rx: 0.037, ry: 0.039, lid: 0.8, tilt: -0.14, white: '#f7ecd2', pr: [0.02, 0.026], ink: '#1f1b20', shut: '#938b99', lidColor: '#45434f', lidWidth: 0.009, width: 0.007 }, s);
        });
        lip(g, -0.07, -0.1); mouth(g, -0.106);
      },
    }),
  },
  mugi: {
    // 2026-12-16 ユーザーの「黄色いクマを作って」。見せてもらった絵（ふっくらしたクマ）の雰囲気だけを参考にした、オリジナルの子。
    // 既存のキャラクターに寄せない：赤いへそ出しシャツや、はちみつの持ち物はつけない。
    // 呼び名（ユーザーの言い方）：顔から盛り上がった所 = 鼻、その先の黒い逆三角形 = 鼻先。
    bottom: 'pants',
    outfit: { kind: 'knit' }, // はじめは、むぎだけの青いニット
    name: 'むぎ', animal: '黄色いくま', look: '卵形の顔に、ぷくっとした鼻と、丸い目',
    glasses: [0.1 * MUGI, -0.026 * MUGI, 0.062 * MUGI],
    keepEyes: true, // 点の目は細めると小さく見えるので、夜も目の大きさを変えない（ユーザー）
    furDepth: 0.012, // もふもふの毛の長さぶん、眼鏡・帽子・リボンを外に出す（accessory.js）
    build: (o = {}) => assemble({
      ...o, ...BEAR, fur: '#f2cf6a',
      // 手足は、ほかのくまより太く。胴の下は、前へ太らせるのではなく、横へ広げて重心を低く（安定感）。胴は前後にも厚め（ユーザーの希望）
      frame: { ...BEAR.frame(), depth: 1.06, furDepth: 0.014 /* 服は毛の上に着る（wardrobe.js の overFur） */, tummy: { wide: 1.2, deep: 1.0, low: 0.035, tall: 1.5 }, arm: { ...BEAR.frame().arm, r: [0.052, 0.061] }, leg: { ...BEAR.frame().leg, x: 0.104, r: 0.058, foot: [0.057, 0.07] } }, colors: ['#f2cf6a'], // 全体をやわらかい黄色に（鼻先も塗り分けない。ユーザーの希望）
      // 頭は卵形：幅をせまく、縦は少し長く、下がほんの少し広い（丸い台形 → 幅をせまく → 卵形 と直した）。
      // 頭全体を MUGI 倍にして、くりと同じくらいの頭身に（「頭身のバランスが気持ち悪い」の直し）
      head: [
        { pos: [0, -0.012, 0], ball: [0.232, 0.216, 0.242] }, // てっぺんは平らめのなだらかな丸。少し四角みを帯びた形。幅はせまめ
        { pos: [0, -0.08, 0.028], ball: [0.232, 0.18, 0.204] },
        { pos: [0, -0.17, -0.005], ball: [0.205, 0.095, 0.18] }, // あごの下をふっくら。首が細く見えないように
      ].map(mugiSize),
      nose: { y: -0.1 * MUGI, size: [0.038 * MUGI, 0.026 * MUGI, 0.018 * MUGI], taper: 0.42 }, // 鼻先は角のやわらかい逆三角形
      snout: [
        { pos: [0, -0.138, 0.2], ball: [0.136, 0.1, 0.134] }, // 鼻は大きく、ぷくっと前へ
        { pos: [0, -0.205, 0.19], ball: [0.084, 0.056, 0.1] }, // 下（口のあるところ）はキュッとすぼめて、顔の輪郭の底に接するくらいまで
      ].map(mugiSize),
      plush: true, // この子だけ、もふもふの毛（ユーザーの希望）
      noPads: true, // 肉球はなし（ユーザー。一度、黒にした）
      snoutApart: true, // 鼻は別の部品として、顔の上にのせる（境目がくっきり。ユーザーが選んだ）
      headY: 0.8, // 小さくした頭を少し下げて、首が見えないように
      ears: { shape: EAR.round({ r: 0.08 * MUGI, thick: 0.03, at: [0.178 * MUGI, 0.176 * MUGI, -0.014] }), inner: '#e9bf57' }, // 小さめの、薄めの耳。左右は離しておく（ユーザーの希望）
      face(g) {
        const k = MUGI;
        if (o.eyes) g.both((side) => o.eyes(g, side));
        else g.both((s) => {
          dot(g, 0.1 * k, -0.026 * k, 0.0175 * k, 0.0275 * k, s); // 少し大きめの、縦長の楕円の目。鼻に近づけて低めに
          g.line([[0.072 * k, 0.118 * k], [0.093 * k, 0.116 * k], [0.114 * k, 0.096 * k]], INK, 0.009); // 黒い眉。目からはっきり離した、眉を上げたときのようなハの字。まん中を丸く持ち上げて、悲しげに見せない
        });
        if (g.state.yawn > 0.05) mouth(g, -0.2 * k, 0.03 * k, INK, 0.008); // 口は鼻の下に隠れて見えない（ユーザーの希望）。あくびのときだけ開いた口を描く
      },
    }),
  },
  okoge: {
    bottom: 'pants',
    name: 'おこげ', animal: '柴', look: '立ち耳、巻いたしっぽ、まゆの点',
    glasses: [0.108, 0.01, 0.058],
    build: (o = {}) => assemble({
      ...o, ...DOG, frame: DOG.frame(), head: DOG.head(), fur: '#cf8746', colors: ['#fbf1df'],
      headPaint: `
        float x = abs(p.x);
        // ほおの白：後ろへ行くほど下がって、あごの下へ消える（まっすぐ切ると四角く見える）
        float cheek = soft(-0.035 - p.y + x * 0.12 - pow(max(0.17 - p.z, 0.0), 2.0) * 4.6);
        col = mix(col, c1, cheek);`,
      ears: { shape: EAR.point({ h: 0.155, w: 0.08, at: [0.15, 0.17, -0.01], lean: 0.3, thick: 0.042, tip: 0.026 }), inner: '#f0cfa6' },
      face(g) {
        if (o.eyes) g.both((side) => o.eyes(g, side)); else g.both((s) => {
          dot(g, 0.108, 0.014, 0.023, 0.027, s);
          g.oval(0.1, 0.086, 0.023, 0.015, '#fbf1df', { turn: 0.25 });
        });
        lip(g, -0.07, -0.1); mouth(g, -0.106, 0.026);
      },
      // 柴の巻き尾：背中の上で、くるりと巻く。内がわ（裏）は白
      tail: { line: [[0, 0.288, -0.09], [0, 0.304, -0.19], [0.002, 0.37, -0.262], [0.008, 0.45, -0.252], [0.018, 0.472, -0.188], [0.028, 0.424, -0.158]], size: [0.038, 0.05, 0.059, 0.061, 0.058, 0.048, 0.024] },
      tailPaint: 'col = mix(col, c1, soft(0.07 - length(p.yz - vec2(0.398, -0.196))));',
      furPaint: 'col = mix(col, c1, max(soft(0.075 - p.y), 0.0));',
    }),
  },
  mame: {
    bottom: 'pants',
    name: 'まめ', animal: 'ビーグル', look: '垂れ耳と、鼻すじの白い線',
    glasses: [0.108, 0.01, 0.058], loose: 1,
    build: (o = {}) => assemble({
      ...o, ...DOG, frame: DOG.frame(), head: DOG.head(), fur: '#b8713d', headFur: '#fbf4e6', colors: ['#b8713d', '#fbf4e6', '#3f3533'], // 手足は茶色が基調、足先だけ白
      headPaint: `
        float x = abs(p.x);
        // 鼻すじの白：頭の上で細くなって終わる。あごの白：後ろへ行くほど下がって消える
        float blaze = 0.034 * smoothstep(-0.09, 0.08, p.z) - 0.012 + smoothstep(0.02, -0.06, p.y) * 0.085 * smoothstep(-0.04, 0.1, p.z);
        float mask_ = soft(x - blaze + (sNoise(p * 9.0) - 0.5) * 0.012) * soft(p.y + 0.11 + x * 0.1 + pow(max(0.17 - p.z, 0.0), 2.0) * 4.6);
        col = mix(col, c1, mask_);`,
      ears: { shape: EAR.drop(), fur: ['#6d4530', '#6d4530'] },
      face(g) {
        if (o.eyes) g.both((side) => o.eyes(g, side)); else g.both((s) => { dot(g, 0.108, 0.012, 0.024, 0.029, s); g.line([[0.084, 0.074], [0.11, 0.084], [0.134, 0.072]], '#6d4530', 0.01); });
        lip(g, -0.07, -0.1); mouth(g, -0.106, 0.03);
      },
      // ビーグル：ぴんと上げて、先だけ白い
      tail: { line: [[0, 0.286, -0.09], [0, 0.305, -0.185], [0, 0.372, -0.255], [0, 0.46, -0.283], [0, 0.535, -0.276]], size: [0.037, 0.039, 0.037, 0.031, 0.017] },
      tailPaint: 'col = mix(c1, c2, soft(along - 0.68 + (sNoise(p * 26.0) - 0.5) * 0.09));',
      furPaint: 'col = mix(col, c2, soft(0.075 - p.y));',
    }),
  },
  hige: {
    bottom: 'pants',
    name: 'ひげ', animal: 'シュナウザー', look: '太いまゆと、白いひげ',
    glasses: [0.104, 0.006, 0.056],
    build: (o = {}) => assemble({
      ...o, ...DOG, frame: DOG.frame(), head: DOG.head(),
      patch: { at: [0, -0.118], size: [0.118, 0.094] },
      fur: '#77797f', colors: ['#efe9dc', '#5b5d64'],
      snoutFur: '#efe9dc',
      ears: { shape: EAR.fold(), fur: ['#5b5d64', '#5b5d64'] },
      face(g) {
        g.both((s) => { dot(g, 0.102, 0.008, 0.021, 0.023, s); g.shape([[0.045, 0.062], [0.062, 0.094], [0.12, 0.104], [0.172, 0.078], [0.12, 0.07]], '#efe9dc'); });
        lip(g, -0.06, -0.096, '#8b8378');
        mouth(g, -0.106, 0.03, '#8b8378');
      },
      // シュナウザー：短く、上を向く
      tail: { line: [[0, 0.286, -0.09], [0, 0.315, -0.165], [0, 0.365, -0.2], [0, 0.415, -0.203]], size: [0.038, 0.037, 0.032, 0.019] },
      // 足は白っぽく（本物のシュナウザーに合わせる）。灰色も試したが、白のほうがよいとユーザーが決めた（2026-12-16）
      furPaint: 'col = mix(col, c1, soft(0.13 - p.y));',
    }),
  },
  mikan: {
    name: 'みかん', animal: '茶トラ', look: '半分ふせた緑の目と、縞のしっぽ',
    glasses: [0.123, 0.0, 0.06],
    build: (o = {}) => assemble({
      ...o, ...CAT, frame: CAT.frame(), head: CAT.head(), fur: '#e59a4c', colors: ['#fdf2dd', '#bd6a2b'],
      headPaint: `
        float x = abs(p.x); float w = (sNoise(p * 10.0) - 0.5) * 0.012;
        // 縞は、両はしへ細くする（同じ太さのまま切ると、ぶつ切りに見える）
        float browW = 0.0125 * smoothstep(-0.1, 0.06, p.z) * smoothstep(0.095, 0.15, p.y - x * 0.35) - 0.0015;
        float brow = band(p.x + w, 0.05, browW) * soft(0.07 - x) * soft(browW - 0.001);
        float sideW = 0.013 * smoothstep(0.205, 0.262, x + abs(p.y + 0.03) * -0.15) * smoothstep(0.18, 0.13, p.z) - 0.0012;
        float side = band(p.y + w + 0.012, 0.062, sideW) * soft(0.076 - p.y) * soft(sideW - 0.001);
        col = mix(col, c2, max(brow, side));`,
      snoutFur: '#fdf2dd', noseColor: '#d9776b',
      ears: { shape: EAR.point(), inner: '#f6cfa8' },
      face(g) {
        if (o.eyes) g.both((side) => o.eyes(g, side)); else g.both((s) => g.eye({ x: 0.123, y: 0.002, rx: 0.038, ry: 0.037, lid: 0.45, tilt: 0.1, white: '#b7c47a', pr: [0.017, 0.028], ink: INK, lidColor: '#e59a4c', lidWidth: 0.011, width: 0.007 }, s)); // 目の案 11-B（ユーザーが選んだ）
        lip(g, -0.07, -0.092, INK); mouth(g, -0.098, 0.026, INK, 0.006);
      },
      // しっぽの縞：輪は先へ行くほど細かく、先はこい茶
      tailPaint: 'float t_ = along * along * 0.35 + along; col = mix(col, c2, max(band(t_ + (sNoise(p * 12.0) - 0.5) * 0.02, 0.15, 0.036) * soft(t_ - 0.2), soft(along - 0.9)));',
      furPaint: 'col = mix(col, c2, soft(p.z + 0.13) * band(p.y, 0.06, 0.0125) * soft(0.3 - p.y)); col = mix(col, c1, soft(0.048 - p.y));',
    }),
  },
  hana: {
    name: 'はな', animal: '三毛', look: '白地に、左右で違う二色のぶち',
    glasses: [0.123, -0.002, 0.06],
    build: (o = {}) => assemble({
      ...o, ...CAT, frame: CAT.frame(), head: CAT.head(), fur: '#fbf5ea', colors: ['#dd9149', '#413b42'],
      headPaint: `
        float w = (sNoise(p * 8.0) - 0.5) * 0.06;
        col = mix(col, c1, soft(0.2 - length((p.xy - vec2(0.235, 0.2)) / vec2(1.0, 0.88)) + w * 0.5));
        col = mix(col, c2, soft(0.17 - length(p.xy - vec2(-0.245, 0.215)) + w * 0.5));`,
      noseColor: '#e08f86',
      ears: { shape: EAR.point(), inner: '#f0c0ae', fur: ['#413b42', '#dd9149'] },
      face(g) {
        g.both((s) => {
          g.eye({ x: 0.123, y: -0.002, rx: 0.033, ry: 0.034, lid: 0.55, white: '#a9bf7a', pr: [0.016, 0.026], ink: INK, lidColor: '#fbf5ea', tilt: -0.08, lidWidth: 0.009, width: 0.007 }, s);
        });
        lip(g, -0.07, -0.092, INK); mouth(g, -0.098, 0.022, INK, 0.005);
      },
      tailFur: '#413b42',
      furPaint: `
        float w = (sNoise(p * 7.0 + 3.0) - 0.5) * 0.05;
        col = mix(col, c1, soft(p.x + w * 0.4) * soft(p.z + 0.1) * soft(p.y - 0.1 + w) * soft(0.5 - p.y));
        col = mix(col, c2, soft(-0.07 - p.x) * soft(p.z + 0.1) * soft(p.y - 0.2));`,
    }),
  },
  // 黒猫の女の子（2026-12-17 ユーザーの希望）。真っ黒だと顔の線が消えるので、口と鼻は少し明るい色で描く。目は金色。
  nori: {
    name: 'のり', animal: '黒猫', look: '金色の目と、つやのある黒い毛',
    glasses: [0.123, -0.002, 0.06],
    build: (o = {}) => assemble({
      ...o, ...CAT, frame: CAT.frame(), head: CAT.head(), fur: '#34303a', colors: ['#34303a', '#34303a'],
      noseColor: '#9c6b74',
      ears: { shape: EAR.point(), inner: '#80606b' },
      face(g) {
        if (o.eyes) g.both((side) => o.eyes(g, side)); else g.both((s) => {
          g.eye({ x: 0.12, y: -0.002, rx: 0.039, ry: 0.043, lid: 0.86, tilt: 0, white: '#e6c35c', pr: [0.017, 0.03], pupil: '#1b181d', ink: '#1b181d', lidColor: '#34303a', lidWidth: 0.01, width: 0.007, shut: '#9a8d96' }, s);
          g.line([[0.152, 0.026], [0.168, 0.038]], '#1b181d', 0.007); // 目尻の、小さなまつ毛
        });
        lip(g, -0.07, -0.092, '#9a8d96'); mouth(g, -0.098, 0.022, '#9a8d96', 0.005);
      },
    }),
  },
  kinako: {
    name: 'きなこ', animal: '黄色いシーズー', look: '長い耳と、頭の上のおだんご',
    glasses: [0.115, -0.026, 0.062], loose: 0.8,
    build: (o = {}) => shihtzu({
      ...o, coat: '#ecc76a', shade: '#dcb050', skin: '#f7e3b0', blaze: false, fur: '#ecc76a', // 手足も黄色（ユーザーの希望）。髪に白い線は入れない（ユーザーの希望）
      frame: BODIES.shihtzu,
      ears: EAR.long({ length: 0.335, w: 0.11, thick: 0.084, back: 0.62, soft: 2.15, wide: [-0.28, 0, 1], spine: LONG_EARS }),
      face(g) {
        droopy(g, '#33292a', '#b5823a');
        lip(g, -0.06, -0.09); mouth(g, -0.089, 0.035, INK, 0.011);
      },
      more: () => [ // おだんごは頭の上（ユーザーの希望）
        { geometry: puff([0, 0.316, -0.04], [0.1, 0.074, 0.096]), material: painted('#ecc76a'), name: 'bun' },
        { geometry: ring([0, 0.266, -0.036], 0.072, 0.013, [0, 1, -0.14]), material: painted('#4f7d82'), name: 'bun' },
      ],
    }),
  },
};
export const DEFAULT_WHO = 'kinako'; // ユーザーのいちばんのお気に入り
