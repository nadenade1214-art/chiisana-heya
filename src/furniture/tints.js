// 家具の色違い。家具ごとに選べて、セーブデータの家具に colors（と tint）として残る（なければ、部屋の色に合わせる）。
// 種類をむやみに増やすかわりに、同じ家具の色で好みに合わせる。
// 2つの選び方がある。
//   colors … 部品ごとの好きな色 { 部品の名前: '#rrggbb' }。いまの画面で選ぶのは、こちら（下の PARTS）
//   tint   … 前の版の、決まった色の組（TINTS）。前に選んだ家具のために残してある。colors は、この上に重ねる
// 選んだ色は、部屋の色（palettes.js）の同じ名前の項目を上書きする。
import { CATALOG } from './catalog.js';

const cloth = (label, main, inner, accent) => ({ label, rug: main, rugInner: inner, curtain: accent });

export const TINTS = {
  wood: {
    oak: { label: '楢', wood: '#d2a873', woodDark: '#b98d5a' },
    walnut: { label: '胡桃', wood: '#7d583d', woodDark: '#62432e' },
    cherry: { label: '桜材', wood: '#b4694a', woodDark: '#93523a' },
    white: { label: '白塗り', wood: '#eee6d8', woodDark: '#dacfbd' },
  },
  // 2つめの色は、ラグの輪など。3つめは、ソファ・クッションなど（部屋の色の curtain にあたる）。
  cloth: {
    akane: cloth('茜', '#d9705f', '#f6ddc6', '#d9806a'),
    sora: cloth('空', '#7ba3cc', '#e6eef4', '#8db2d6'),
    wakaba: cloth('若葉', '#84b28c', '#e8f0da', '#94bd98'),
    sumire: cloth('すみれ', '#a68bb8', '#ece2ef', '#b39ac4'),
    kinari: cloth('生成り', '#e2d3b8', '#fbf5e8', '#e6d8bf'),
    sumi: cloth('墨', '#6b6a70', '#d9d6d2', '#7b7a80'),
  },
};


// ---------------------------------------------------------------- 部品ごとの好きな色
const shade = (hex, k) => {
  const n = [1, 3, 5].map((i) => Math.max(0, Math.min(255, Math.round(parseInt(hex.slice(i, i + 2), 16) * k))));
  return `#${n.map((v) => v.toString(16).padStart(2, '0')).join('')}`;
};
/** 1つの部品：label = 画面の名前、kind = 並べる見本、own = いまの色を読む材料の名前、paint(色) = 塗りかえる材料の名前と色 */
const wood = (label = '木') => ({ label, kind: 'wood', own: 'wood', paint: (c) => ({ wood: c, woodDark: shade(c, 0.82) }) });
const one = (label, own, kind = 'cloth') => ({ label, kind, own, paint: (c) => ({ [own]: c }) });
const pot = (own, ...rest) => ({ label: '鉢', kind: 'cloth', own, paint: (c) => ({ [own]: c, ...Object.fromEntries(rest.map(([name, k]) => [name, shade(c, k)])) }) });
/** 家具ごとの、色を変えられる部品。材料の名前は、モデル（make_furniture.py）と同じ */
export const PARTS = {
  window: { curtain: one('カーテン', 'curtain') }, // 窓のカーテン（ユーザー 2026-12-20「カーテンの色も変えられるようにしたい」）
  desk: { wood: wood(), knob: one('取っ手', 'trim') },
  stool: { cloth: one('座面', 'rug'), wood: wood() },
  chair: { cloth: one('座面', 'rug'), wood: wood() },
  bookshelf: { wood: wood() },
  sidetable: { wood: wood() },
  lamp: { shade: one('かさ', '#ffe9b8'), wood: one('柱', 'woodDark', 'wood') },
  plant: { pot: pot('#e9d2b0', ['#f1dfc2', 1.06], ['#d9c1a0', 0.92]) },
  cactus: { pot: pot('#d9705f', ['#e08a78', 1.08]) },
  rug: { cloth: one('外側', 'rug'), inner: one('輪', 'rugInner') },
  cushion: { cloth: one('布', 'curtain'), button: one('飾り', 'trim') },
  sofa: { cloth: one('布', 'curtain'), seat: one('座面', 'trim'), wood: one('脚', 'woodDark', 'wood') },
  armchair: { cloth: one('布', 'rug'), seat: one('座面', 'trim'), wood: one('脚', 'woodDark', 'wood') },
  lowtable: { wood: wood() },
  dresser: { wood: wood(), knob: one('取っ手', 'trim'), cloth: one('布', 'rug') },
  lowshelf: { wood: wood(), basket: one('かご', 'curtain') },
  flowers: { flower: one('花', '#e08a8f'), pot: pot('#7ba3cc', ['#93b6d8', 1.1]) },
  fishbowl: { wood: wood(), mat: one('敷き布', 'rug'), fish: one('金魚', '#e8743b') },
  stove: { body: one('本体', '#5f8f86'), kettle: { label: 'やかん', kind: 'cloth', own: '#d9b25f', paint: (c) => ({ '#d9b25f': c, '#c99f4b': shade(c, 0.9) }) } },
  globelamp: { globe: one('玉', '#fff0cf'), wood: wood() },
  squarerug: { cloth: one('地', 'rug'), inner: one('線', 'rugInner') },
  clock: { wood: wood('枠'), face: one('文字盤', '#fffaf0') },
  picture: { wood: wood('枠'), art: one('絵', '#7fa08c') },
  pictures: { wood: wood('枠'), art: one('絵の差し色', '#d9705f') },
  mirror: { wood: wood('枠') },
  wallshelf: { wood: wood(), pot: one('鉢', '#d9705f') },
  garland: { first: one('旗1', 'rug'), second: one('旗2', 'rugInner'), third: one('旗3', 'curtain') },
  kotatsu: { cloth: one('布団', 'rug'), mat: one('敷き布団', 'rugInner'), wood: wood() }, // 布団の裏は、わかりにくいので選べない（ユーザー）
  roundtable: { wood: wood(), cloth: one('布', 'rugInner'), line: one('差し色', 'rug') },
  rockingchair: { cloth: one('座面', 'rug'), wood: wood() },
  beanbag: { cloth: one('布', 'curtain') },
  fireplace: { stone: one('石', '#efe4d2'), wood: wood('棚板'), pot: one('鉢', '#5f8f86') },
  andon: { paper: one('紙', '#fff0d2'), wood: one('枠', 'woodDark', 'wood') },
  recordplayer: { wood: wood(), deck: one('本体', 'trim'), label: one('盤の紙', 'rug') },
  closet: { wood: wood(), knob: one('取っ手', 'trim') },
  piano: { wood: wood(), vase: one('花びん', '#7ba3cc') },
  screen: { cloth: one('布', 'rugInner'), sun: one('大きい丸', 'curtain'), dot: one('小さい丸', 'rug'), wood: wood('枠') },
  coatrack: { coat: one('上着', 'curtain'), hat: one('帽子', 'rug'), scarf: one('えりまき', 'rugInner'), wood: wood() },
  globe: { sea: one('海', '#8fbcd6'), land: one('陸', '#a9bd84'), wood: wood() },
  tatami: { mat: one('畳', '#c3c48f'), edge: one('へり', '#6f8a6b') },
  calendar: { band: one('帯', '#d9705f'), wood: wood() },
  // シーツ：マットレスと縁どりをまとめて塗る（シーツをかけた姿。枕の縁どりも同じ色の組）。布団の裏は選べない（ユーザー）
  bed: { cloth: one('布団', 'rug'), sheet: { label: 'シーツ', kind: 'cloth', own: '#fffaf0', paint: (c) => ({ '#fffaf0': c, '#e9dcc4': shade(c, 0.92) }) }, pillow: one('枕', '#ffffff'), wood: wood() },
};
/** すぐ選べる色の見本 */
export const SAMPLES = {
  wood: ['#d2a873', '#a9743f', '#7d583d', '#4f382b', '#b4694a', '#eee6d8', '#b9b0a4', '#5b6470', '#7f9c72'],
  cloth: ['#d9705f', '#e59a4c', '#e6bd55', '#84b28c', '#5f8f86', '#7ba3cc', '#4d6585', '#a68bb8', '#e2a3ab', '#e2d3b8', '#f7f3ea', '#6b6a70'],
};

const choicesOf = (type) => TINTS[CATALOG[type]?.tint] ?? null;
const HEX = /^#[0-9a-f]{6}$/i;

/** その家具で、色を選べるか。 */
export const canTint = (type) => Boolean(PARTS[type]);
/** 自分で色を選んであるか（false = 部屋に合わせている）。 */
export const isTinted = (item) => Boolean(item.tint || (item.colors && Object.keys(item.colors).length));

/** その家具を塗るための色。item = { type, tint, colors } */
export function tintedPalette(palette, { type, tint, colors }) {
  const out = { ...palette, ...choicesOf(type)?.[tint] };
  for (const [name, color] of Object.entries(colors ?? {})) {
    const part = PARTS[type]?.[name];
    if (part && HEX.test(color)) Object.assign(out, part.paint(color)); // 知らない部品やおかしな色は、とばす
  }
  return out;
}
/** その部品の、いまの色（#rrggbb）。 */
export function colorOfPart(palette, item, name) {
  const { own } = PARTS[item.type][name];
  return tintedPalette(palette, item)[own] ?? own;
}
