// 服と着せ替え。服は体とは別のまとまり（clothes）にして着せるので、体を作り直さずに取り替えられる。
// 服は4種類だけ（Tシャツ／えり付きシャツにカーディガン／立ちえりのシャツにベスト／パジャマ。ユーザーの決めたこと、2026-12-16）。
// 「種類（KINDS）」と「色」に分かれる。色は部品ごとに、CLOTH_COLORS から選ぶ（top = 上、low = 下、line = 縁どり）。
// 下に何をはくかは、キャラで決まる（cast.js の bottom。'skirt' = みかん・はな・きなこ、'pants' = ほかの5体。ユーザーの決めたこと）。
//   同じ種類でも、skirt の子は一枚着やスカート、pants の子はズボンになる。
// 服を増やすとき：KINDS に、名前・色を変えられる部品・はじめの色・作り方を1つ足す。どの服も frame（体つき。bodies.js）に合わせて作る。
//
// セーブでの形（characters の outfits[子の名前]）：{ kind: 'cardigan', colors: { cardigan: { top: '#4d6585', low: … }, … } }
//   色は種類ごとに覚えておくので、別の服に着がえて戻っても、前に選んだ色のまま。
//   前の版の 'navy' のような名前（PRESETS）も、そのまま読める。
import * as THREE from 'three';
import { buttons, collar, cuff, jacket, neckOf, roundCollar, shirt, shorts, skirt, sleeve, standCollar, cropShirt } from './body.js';
import { cloth, mesh, painted } from './kit.js';

const SIDES = [-1, 1];
const armOf = (s) => (s < 0 ? 'armR' : 'armL');
const HEX = /^#[0-9a-f]{6}$/i;
const channels = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
/** 同じ色の、濃いところ（ふち・すそ・袖口） */
const deep = (hex, k = 0.86) => `#${channels(hex).map((v) => Math.round(v * k).toString(16).padStart(2, '0')).join('')}`;
const isPale = (hex) => channels(hex).reduce((sum, v) => sum + v, 0) > 590;

/** 部屋の光が黄色いので、少し青みの白にして白く見せる */
const WHITE = '#f4f7fd';
/** まっ黒だと形が見えないので、少し明るい黒 */
const BLACK = '#303236';
/** 上着の下に着るシャツの色。えり付きも立ちえりも同じ（ユーザーの決めたこと） */
const SHIRT = '#fbf3e4';
/** むぎのニットのはじめの色 */
const BLUE = '#4f78b4';
/** 基本の服。だれでも、はじめはこれ（白。ユーザーの希望）を着ている */
export const BASIC = 'plain';

/** 選べる色（この中からだけ選ぶ。前に自由に選んだ色は、そのまま着られる） */
// '#e8453c' = 明るい赤（ユーザー、2026-12-17）
export const CLOTH_COLORS = [WHITE, '#e6d8bd', '#c3ad87', '#d9a441', '#c9765c', '#cf5f4b', '#e8453c', '#b86a72', '#8c4a50', '#9a8fb5', '#4d6585', '#7ba3cc', '#5f8f86', '#7f9c72', '#80624a', '#4e5a66', BLACK];

/** 前の版の、色と形が決まった服。前に選んだ服と、見比べるページのために残してある */
const preset = (name, kind, top, low) => ({ name, kind, top, low });
export const PRESETS = {
  white: preset('白', 'plain', WHITE, '#c3ad87'),
  green: preset('若草色', 'plain', '#7f9c72', '#80624a'),
  navy: preset('紺', 'plain', '#4d6585', '#c9b68f'),
  mustard: preset('黄土色', 'plain', '#d9a441', '#4f6079'),
  red: preset('赤', 'plain', '#cf5f4b', '#4e5a66'),
  wine: preset('えんじ色', 'plain', '#8c4a50', '#9a9287'),
  teal: preset('青緑', 'plain', '#5f8f86', '#d6c7a6'),
  rose: preset('ばら色', 'plain', '#b86a72', '#77747f'),
  'set-teal': preset('青緑の上着', 'cardigan', '#4f7d82', '#8c5a47'),
  'set-violet': preset('藤色の上着', 'cardigan', '#9a8fb5', '#57506b'),
  'set-cream': preset('生成りの上着', 'cardigan', '#e6d8bd', '#a8574c'),
  'set-green': preset('若草色の上着', 'cardigan', '#7fa08c', '#7a5a48'),
  'set-navy': preset('紺の上着', 'cardigan', '#4d6385', '#8b94a3'),
  'set-orange': preset('柿色の上着', 'cardigan', '#c9765c', '#4e5a66'),
};

/** 部屋のキャラの、おしりの高さ（build.js の SEAT と同じ）。座った形の布を、ここにそろえる */
export const SEAT = 0.18 / 1.12;
// ---------------------------------------------------------------- 縫い目・ゴム編み・ポケット（painted の code に入れる GLSL）
const n3 = (v) => v.toFixed(4);
/** 布に色をつける。code = 縫い目など */
const dyed = (color, colors, code, weave) => painted(color, colors, code, null, { finish: cloth(weave) });
/** 糸の色：布より少し濃い（白い服でも見える） */
const THREAD = 'col = mix(col, col * vec3(0.74, 0.72, 0.7),';
/** ふちに沿った縫い目。edge = ふちの高さ、up = 縫い目までの距離 */
const hemStitch = (edge, up, count) => `${THREAD} stitch(high - ${n3(edge + up)}, around, ${count}.0));`;
/** ゴム編みのふち（えり・すそ・袖口）。c1 = その色。下の布との境目は、少しへこむ */
const ribbed = (inside, count) => `{ float r_ = ${inside}; if (r_ > 0.5) { weaveOn = 0.0; col = c1 * (1.0 + rib(around, ${count}.0) * 0.05); } }`;
/**
 * 縫いつけたポケット。tone = まわりの布より明るくする量（濃い色の服で、形が見えるように）。at = まんなか [横, 上のふちの高さ]、size = [幅の半分, 深さ]。下の角は丸い。
 * 布が1枚重なっているので、面が少し高く、ふちに影が落ち、内側に縫い目が走る。
 */
const pocket = ([x, y], [w, h], { both = false, side = 'p.z', tone = 0 } = {}) => `{
  vec2 q_ = vec2(${both ? 'abs(p.x)' : 'p.x'} - ${n3(x)}, p.y - ${n3(y - h / 2)});
  float r_ = q_.y < 0.0 ? 0.018 : 0.004;
  vec2 d_ = abs(q_) - vec2(${n3(w)}, ${n3(h / 2)}) + r_;
  float out_ = length(max(d_, 0.0)) + min(max(d_.x, d_.y), 0.0) - r_;
  float on_ = step(0.02, ${side});
  float in_ = smoothstep(0.0015, -0.0015, out_) * on_;
  relief += in_ * 0.0032;
  col *= 1.0 + in_ * ${n3(tone)};
  col *= 1.0 - 0.17 * on_ * (1.0 - in_) * smoothstep(0.0075, 0.0, out_) * smoothstep(0.02, -0.02, q_.y);
  float lip_ = q_.y - ${n3(h / 2)};
  col *= 1.0 - 0.1 * on_ * step(abs(q_.x), ${n3(w)}) * smoothstep(0.006, 0.0, abs(lip_ - 0.001)) * step(0.0, lip_);
  ${THREAD} max(stitch(out_ + 0.0052, abs(d_.x) > abs(d_.y) ? q_.y : q_.x, 95.0, in_ * step(lip_, -0.006)), stitch(lip_ + 0.0125, q_.x, 95.0, in_ * step(out_, -0.004))));
}`;

/** ズボンをはかせる。すそは折り返して縫い、わきに縫い目と、手を入れる口がある（前は平らなまま。ユーザーの希望） */
function trousers(put, f, color) {
  const { w, d, hem } = f.pants;
  put('body', shorts(f, SEAT), dyed(color, [deep(color)], `
    float turn_ = ${n3(hem + 0.026)} - p.y;
    float fold_ = soft(turn_);
    relief += fold_ * 0.0034;
    col = mix(col, mix(col, c1, 0.42), fold_);
    col *= 1.0 - 0.2 * smoothstep(-0.007, 0.0, turn_) * (1.0 - fold_);
    float turnAt_ = atan(p.z / ${n3(d)}, (abs(p.x) - ${n3(f.leg.x)}) / ${n3(w - f.leg.x)}) / 6.2832;
    ${THREAD} stitch(turn_ - 0.006, turnAt_, 44.0));
    // わきの縫い目と、ポケットの口
    float wall_ = smoothstep(0.35, 0.6, abs(n.x)) * (1.0 - fold_);
    float seam_ = abs(p.z + 0.006);
    relief -= wall_ * 0.0016 * smoothstep(0.004, 0.0, seam_);
    col *= 1.0 - 0.13 * wall_ * smoothstep(0.0028, 0.0008, seam_);
  `, 'weave'), { still: true });
}

/** Tシャツ。スカートの子は、そのまま丈を長くした一枚着（ワンピース）。返すのは、すその高さ */
function tunic(put, f, { top, low }) {
  const [, hem] = f.cloth[0];
  const neck = neckOf(f).y;
  const rib = deep(top, 0.91);
  const pants = f.bottom === 'pants';
  if (pants) trousers(put, f, low);
  // ズボンの子は胸にポケット1つ、ワンピースは左右に1つずつ
  const pockets = pants ? pocket([f.cloth[3][0] * 0.44, neck - 0.098], [0.027, 0.056]) : pocket([f.cloth[1][0] * 0.5, hem + 0.15], [0.034, 0.064], { both: true });
  put('body', shirt(f), dyed(top, [rib], `
    ${hemStitch(hem, 0.022, 84)}
    ${pockets}`, 'jersey'));
  put('body', collar(f), dyed(rib, [rib], ribbed('1.0', 46), 'jersey'));
  for (const s of SIDES) put(armOf(s), sleeve(f, s), dyed(top, [rib], hemStitch(-f.arm.sleeve, 0.017, 26), 'jersey'));
  return hem;
}

/** えり付きシャツにカーディガン。下はスカートかズボン */
function cardigan(put, f, { top, low }) {
  const neck = neckOf(f).y;
  const HEM = f.bottom === 'pants' ? f.cloth[0][1] + 0.016 : neck - 0.24;
  const CUFF = f.arm.long * 0.72;
  const SKIRT = f.cloth[0][1] - 0.02;
  const OPEN = neck - 0.1; // 胸もとの開きの、下の高さ
  const FRONT = 0.017; // ボタンの列の幅の半分
  const trim = deep(top, 0.8);
  const body = jacket(f, HEM);
  put('body', body, dyed(top, [trim, SHIRT], `
    float front = soft(p.z - 0.03); float x = abs(p.x);
    float open_ = (p.y - ${OPEN.toFixed(3)}) * 0.75;
    float placket = max(soft(${FRONT.toFixed(3)} - x), soft(open_ + ${FRONT.toFixed(3)} - x)) * front;
    float inner = soft(open_ - x) * front;
    float low_ = soft(${(HEM + 0.024).toFixed(3)} - p.y) * (1.0 - placket);
    ${pocket([f.cloth[1][0] * 0.56, HEM + 0.094], [0.03, 0.05], { both: true })}
    // 前立てとすそは、ゴム編み。前立ては身ごろの上に重なる
    if (low_ > 0.5) weaveOn = 0.0;
    float hemRib = rib(around, 84.0, low_); float frontRib = rib(p.y, 115.0, placket * (1.0 - inner));
    relief = mix(relief, 0.0026 + frontRib * 0.0009, placket * (1.0 - inner)) * (1.0 - inner);
    relief -= 0.0015 * low_;
    col = mix(col, c1 * (1.0 + frontRib * 0.05), placket);
    col = mix(col, c1 * (1.0 + hemRib * 0.06), low_);
    weaveOn *= 1.0 - max(placket, inner);
    col = mix(col, c2, inner);
    ${THREAD} stitch(p.x, p.y, 70.0, inner));`, 'knit'));
  if (f.bottom === 'pants') trousers(put, f, low);
  else put('body', skirt(f, SKIRT, HEM), dyed(low, [], hemStitch(SKIRT, 0.016, 110), 'weave'));
  for (const s of SIDES) {
    put(armOf(s), sleeve(f, s, CUFF), dyed(top, [], '', 'knit'));
    put(armOf(s), cuff(f, s, CUFF), dyed(trim, [trim], ribbed('1.0', 26), 'knit'));
  }
  // 丸えり：外まわりに、ステッチ（around = 首から外への割合）
  put('body', roundCollar(f), dyed(SHIRT, [], `${THREAD} stitch((0.87 - around) * 0.05, atan(p.x, p.z) / 6.2832, 78.0));`, 'weave'));
  for (const one of buttons(body, [neck - 0.127, neck - 0.177])) put('body', one, buttonPaint(one, isPale(top) ? deep(low) : '#f0dfba')); // 淡い上着では、下の色のボタン
  return f.bottom === 'pants' ? HEM : SKIRT;
}

/** 立ちえりのシャツにベスト。ベストは、たて畝のコーデュロイ。首まわりは丸く、前は浅いV字に開き、腰に貼りつけポケットが2つ */
function vest(put, f, { top, low }) {
  const neck = neckOf(f).y;
  const pants = f.bottom === 'pants';
  const HEM = pants ? f.cloth[0][1] + 0.012 : neck - 0.24;
  const CUFF = f.arm.long * 0.78;
  const SKIRT = f.cloth[0][1] - 0.02;
  const OPEN = neck - 0.072; // V字の下の高さ
  const dark = deep(top, 0.72);
  const pale = isPale(top);
  const body = jacket(f, HEM);
  put('body', body, dyed(top, [dark, SHIRT], `
    float front = soft(p.z - 0.03); float x = abs(p.x);
    // 首の開きまでの距離（プラス = シャツが見えている所）
    float out_ = max(p.y - ${n3(neck - 0.012)}, p.z > 0.0 ? (p.y - ${n3(OPEN)}) * 0.72 - x * 0.72 : -1.0);
    float inner = soft(out_);
    // たて畝
    weaveOn *= 0.25;
    float cord_ = rib(around, 96.0, 1.0);
    relief += cord_ * 0.0007 * (1.0 - inner);
    col *= 1.0 + cord_ * 0.07;
    ${pocket([f.cloth[1][0] * 0.54, HEM + 0.092], [0.041, 0.068], { both: true, tone: pale ? 0 : 0.2 })}
    // 前の合わせ（左が上に重なる）と、ふちの縫い目
    float lap_ = p.x + 0.019;
    relief += 0.0024 * soft(lap_) * front * (1.0 - inner);
    col *= 1.0 - 0.26 * front * smoothstep(-0.006, 0.0, lap_) * (1.0 - soft(lap_));
    col = mix(col, c1, smoothstep(-0.0085, -0.006, out_) * (1.0 - inner) * 0.55);
    relief += smoothstep(-0.01, -0.005, out_) * (1.0 - inner) * 0.0016;
    col *= 1.0 - 0.22 * soft(0.0022 - abs(high - ${n3(HEM + 0.018)}));
    // 中のシャツ：ベストのふちの影が落ち、まんなかに合わせがある
    vec3 shirt_ = c2 * (1.0 - 0.2 * smoothstep(0.008, 0.0, out_));
    shirt_ *= 1.0 - 0.12 * soft(0.0016 - abs(p.x)) * front;
    relief *= 1.0 - inner;
    col = mix(col, shirt_, inner);`, 'weave'));
  if (pants) trousers(put, f, low);
  else put('body', skirt(f, SKIRT, HEM), dyed(low, [], hemStitch(SKIRT, 0.016, 110), 'weave'));
  for (const s of SIDES) {
    put(armOf(s), sleeve(f, s, CUFF), dyed(SHIRT, [], '', 'weave'));
    put(armOf(s), cuff(f, s, CUFF), dyed(SHIRT, [], `${THREAD} stitch(high + ${n3(CUFF - 0.021)}, around, 26.0));`, 'weave'));
  }
  put('body', standCollar(f), dyed(SHIRT, [], `${THREAD} stitch(p.y - ${n3(neck + 0.024)}, atan(p.x, p.z) / 6.2832, 60.0) * soft(abs(p.x) - 0.026));`, 'weave'));
  const last = HEM + 0.03;
  const first = OPEN - 0.016;
  const count = pants ? 5 : 4;
  for (const one of buttons(body, Array.from({ length: count }, (_, i) => first + ((last - first) * i) / (count - 1)), { r: 0.0092 })) put('body', one, buttonPaint(one, deep(top, 0.6)));
  return pants ? HEM : SKIRT;
}

/** パジャマ：ゆったりした長袖。えり・前立て・袖口に、細い縁どり（line）。スカートの子は、すとんとした寝間着、ズボンの子は上下そろい */
function pajama(put, f, { top, line }) {
  const neck = neckOf(f).y;
  const [, hem] = f.cloth[0];
  const CUFF = f.arm.long * 0.78;
  const pants = f.bottom === 'pants';
  const body = shirt(f);
  if (pants) trousers(put, f, top);
  put('body', body, dyed(top, [line], `
    float front = soft(p.z - 0.03);
    float edge_ = abs(abs(p.x) - 0.019);
    float pipe_ = soft(0.0026 - edge_) * front;
    float strip_ = soft(0.019 - abs(p.x)) * front;
    relief += strip_ * 0.0022 + pipe_ * 0.0016;
    ${pocket([f.cloth[3][0] * 0.5, neck - 0.104], [0.026, 0.05])}
    { vec2 q_ = vec2(p.x - ${n3(f.cloth[3][0] * 0.5)}, p.y - ${n3(neck - 0.104)});
      pipe_ = max(pipe_, soft(0.0026 - abs(q_.y + 0.009)) * step(abs(q_.x), 0.025) * front); }
    pipe_ = max(pipe_, soft(0.003 - abs(high - ${n3(hem + 0.026)})));
    col = mix(col, c1, pipe_);`, 'weave'));
  for (const s of SIDES) {
    put(armOf(s), sleeve(f, s, CUFF), dyed(top, [line], '', 'weave'));
    put(armOf(s), cuff(f, s, CUFF), dyed(top, [line], 'col = mix(col, c1, soft(0.0032 - abs(high + ' + n3(CUFF - 0.024) + ')));', 'weave'));
  }
  put('body', roundCollar(f, { wide: 0.062 }), dyed(top, [line], 'col = mix(col, c1, soft(around - 0.9));', 'weave'));
  const gap = pants ? 0.056 : 0.066;
  for (const one of buttons(body, [0, 1, 2].map((i) => neck - 0.1 - gap * i))) put('body', one, buttonPaint(one, line));
  return hem;
}

/** むぎの服：へそより上の丈の、毛糸で編んだ半袖。えり・すそ・袖口はゴム編み。ズボンははかない（ユーザーの希望） */
function knit(put, f, { top }) {
  const hem = f.cloth[2][1] + (f.cloth[3][1] - f.cloth[2][1]) * 0.45; // へそより上の短い丈
  const rib = deep(top, 0.9);
  put('body', cropShirt(f, hem), dyed(top, [rib], ribbed(`step(high, ${n3(hem + 0.026)})`, 72), 'knit'));
  put('body', collar(f), dyed(rib, [rib], ribbed('1.0', 46), 'knit'));
  for (const s of SIDES) put(armOf(s), sleeve(f, s), dyed(top, [rib], ribbed(`step(high, ${n3(-f.arm.sleeve + 0.018)})`, 26), 'knit'));
  return hem;
}

/** ボタン：ふちが少し高く、まんなかに4つの穴 */
function buttonPaint(geometry, color) {
  geometry.computeBoundingBox();
  const at = geometry.boundingBox.getCenter(new THREE.Vector3());
  return painted(color, [deep(color, 0.45)], `
    vec2 q_ = p.xy - vec2(${n3(at.x)}, ${n3(at.y)});
    float r_ = length(q_);
    relief += 0.0022 * smoothstep(0.0072, 0.0092, r_);
    vec2 h_ = abs(q_) - 0.0027;
    col = mix(col, c1, smoothstep(0.0021, 0.0012, length(h_)));`, null, { gloss: 0.42 });
}

/**
 * 服の種類。name・parts は { skirt: スカートの子, pants: ズボンの子 }。片方しかなければ、その子たちだけの服。
 *   parts = 色を変えられる部品の名前、colors = はじめの色
 *   make(put, f, 色) … put(関節, 形, 素材, { still = 座っても形を変えない }) で1つずつ着せて、いちばん下のすその高さを返す
 */
const KINDS = {
  plain: {
    name: { skirt: 'ワンピース', pants: 'Tシャツ' },
    parts: { skirt: { top: '服' }, pants: { top: 'Tシャツ', low: 'ズボン' } },
    colors: { top: WHITE, low: '#c3ad87' },
    make: tunic,
  },
  cardigan: {
    name: { skirt: 'カーディガン', pants: 'カーディガン' },
    parts: { skirt: { top: 'カーディガン', low: 'スカート' }, pants: { top: 'カーディガン', low: 'ズボン' } },
    colors: { top: '#5f8f86', low: '#80624a' },
    make: cardigan,
  },
  vest: {
    name: { skirt: 'ベスト', pants: 'ベスト' },
    parts: { skirt: { top: 'ベスト', low: 'スカート' }, pants: { top: 'ベスト', low: 'ズボン' } },
    colors: { top: BLACK, low: '#c3ad87' },
    make: vest,
  },
  knit: {
    // むぎ（黄色いくま）だけの服（2026-12-16 ユーザーの希望）。赤は選べない：黄色いくまに赤いへそ上の服は、既存の有名なキャラクターの姿そのものになるため
    only: 'mugi',
    samples: CLOTH_COLORS.filter((c) => c !== '#e8453c').map((c) => (c === '#cf5f4b' ? BLUE : c)), // 赤（明るい赤も）は、むぎのニットには出さない
    name: { pants: 'ニット' },
    parts: { pants: { top: 'ニット' } },
    colors: { top: BLUE },
    make: knit,
  },
  pajama: {
    name: { skirt: 'パジャマ', pants: 'パジャマ' },
    parts: { skirt: { top: 'パジャマ', line: '縁どり' }, pants: { top: 'パジャマ', line: '縁どり' } },
    colors: { top: '#a9c0dc', line: '#fbf6ea' },
    make: pajama,
  },
};
/** やめた種類 → かわりに着る種類（色は引きつぐ） */
const MOVED = { stripe: 'plain', overall: 'plain', sweater: 'plain', pleats: 'cardigan' };
/** その子が着られる服の種類。bottom = 'skirt' | 'pants' */
export const kindsFor = (bottom, who) => Object.keys(KINDS).filter((kind) => KINDS[kind].name[bottom] && (!KINDS[kind].only || KINDS[kind].only === who));
/** その服の部品に出す色の見本 */
export const colorSamples = (kind) => KINDS[kind].samples ?? CLOTH_COLORS;
export const kindName = (kind, bottom) => KINDS[kind].name[bottom];
/** 色を変えられる部品 { 部品: 画面の名前 } */
export const clothParts = (kind, bottom) => KINDS[kind].parts[bottom];

/** セーブの値を、いまの形 { kind, colors } に読みかえる。やめた服は近いものに、知らない服や色は基本に戻す。 */
export function readOutfit(saved, bottom) {
  const old = typeof saved === 'string' ? PRESETS[saved] : null;
  const { kind: wanted, colors } = old ? { kind: old.kind, colors: { [old.kind]: { top: old.top, low: old.low } } } : saved ?? {};
  const moved = MOVED[wanted];
  const own = moved && colors?.[wanted] && !colors[moved] ? { [moved]: colors[wanted] } : {};
  const kind = moved ?? wanted;
  return { kind: KINDS[kind]?.name[bottom] ? kind : BASIC, colors: { ...(colors ?? {}), ...own } };
}
/** その種類の服の、いまの色 { top, low, line } */
export function outfitColors(saved, kind, bottom) {
  const mine = Object.entries(readOutfit(saved, bottom).colors[kind] ?? {}).filter(([part, color]) => KINDS[kind].colors[part] && HEX.test(color));
  return { ...KINDS[kind].colors, ...Object.fromEntries(mine) };
}
/** 1つの部品の色だけ変えた、新しいセーブの値。 */
export function paintOutfit(saved, bottom, part, color) {
  const { kind, colors } = readOutfit(saved, bottom);
  return { kind, colors: { ...colors, [kind]: { ...colors[kind], [part]: color } } };
}
/** 小物や本の色。服に合わせる（淡い服なら、赤） */
export function accentOf(saved, bottom) {
  const { top } = outfitColors(saved, readOutfit(saved, bottom).kind, bottom);
  return isPale(top) ? '#c0564d' : deep(top, 0.8);
}

/** 同じ見た目の服なら、同じ文字になる目印。 */
export function outfitKey(saved, bottom) {
  const { kind } = readOutfit(saved, bottom);
  return `${kind}|${Object.values(outfitColors(saved, kind, bottom)).join()}`;
}
/** 服を作る。saved = セーブの値（PRESETS の名前でもよい）。返すのは { hem, pieces: [{ joint, geometry, material, still }] } */
export function tailor(f, saved) {
  const { kind } = readOutfit(saved, f.bottom);
  const pieces = [];
  const hem = KINDS[kind].make((joint, geometry, material, { still = false } = {}) => pieces.push({ joint, geometry, material, still }), f, outfitColors(saved, kind, f.bottom));
  if (f.furDepth) for (const one of pieces) overFur(one.geometry, f.furDepth);
  return { hem, pieces, belly: !!KINDS[kind].belly };
}
/**
 * もふもふの子（むぎ）は、毛の上に服を着る：布を毛の長さだけ外へ出して、毛が布を突き抜けないようにする。
 * 布は面の向きにふくらませる。ボタンのような小さな部品は、形はそのまま、体の外向きに丸ごと動かす。
 */
function overFur(geometry, depth) {
  const p = geometry.attributes.position;
  geometry.computeBoundingBox();
  const box = geometry.boundingBox;
  const size = box.getSize(new THREE.Vector3());
  if (Math.max(size.x, size.y, size.z) < 0.05) {
    const c = box.getCenter(new THREE.Vector3());
    const out = new THREE.Vector3(c.x, 0, c.z).normalize().multiplyScalar(depth);
    geometry.translate(out.x, 0, out.z);
    return;
  }
  const n = geometry.attributes.normal ?? (geometry.computeVertexNormals(), geometry.attributes.normal);
  for (let i = 0; i < p.count; i++) p.setXYZ(i, p.getX(i) + n.getX(i) * depth, p.getY(i) + n.getY(i) * depth, p.getZ(i) + n.getZ(i) * depth);
  p.needsUpdate = true;
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
}
/** すその下から出すしっぽ（くま）は、長い服では、つけ根を下げて布を突き抜けないようにする。root = null は、服の背中の穴から出すしっぽ（動かさない） */
export const tailDrop = (hem, root) => (root === null ? 0 : Math.min(0, hem - 0.028 - root));
/** くまの丸いしっぽは、ズボンの上につく高さ・深さにしてある。ズボンをはかない服（むぎのニット）では、体に寄せる */
export const tailTuck = (pieces, root) => (root === null || pieces.some(({ still }) => still) ? 0 : 0.048);

/** 着せ替え（動かないキャラ用）。character = assemble() で作った子。前の服は脱がせて片づける。部屋のキャラは build.js が着せる */
export function wear(character, id = 'white') {
  const before = character.getObjectByName('clothes');
  if (before) {
    character.remove(before);
    before.traverse((one) => { one.geometry?.dispose(); one.material?.dispose(); });
  }
  const { frame: f } = character.userData;
  const { hem, pieces, belly } = tailor(f, id);
  const clothes = new THREE.Group();
  clothes.name = 'clothes';
  for (const { joint, geometry, material } of pieces) {
    const one = mesh(geometry, material);
    if (f.arms && joint.startsWith('arm') && f.arms[joint === 'armR' ? -1 : 1]) material.userData.top = undefined; // 上げた腕には、頭の下の陰りをつけない
    clothes.add(one);
  }
  character.add(clothes);
  for (const body of character.children.filter((one) => one.name === 'torso')) body.visible = belly || !pieces.some(({ still }) => still); // ズボンのときは、服の中の胴を隠す（おなかが見える服は別）。もふもふの毛先の層も
  for (const tail of character.children.filter((one) => one.name === 'tail')) tail.position.set(0, tailDrop(hem, tail.userData.root), tailTuck(pieces, tail.userData.root));
  character.userData.outfit = id;
  return character;
}
