// キャラのしぐさ。呼吸とまばたき（idle.js）の上に重ねる。
//   集中中（work） ：勉強 = 書く → ときどきペンを止めて考える（たまに飲む）
//                    読書 = 机に置いた本を読む → ページをめくる／顔を上げて考える（たまに飲む）
//                    パソコン = キーを打つ → ときどき手を止めて考える（たまに飲む）
//                    おえかき = 大きく手を動かして描く → 手を止めて絵をながめる（たまに飲む）
//                    ジャーナリング = 日記帳にゆっくり書く → 顔を上げて思い返す／書いたところを読み返す（たまに飲む）
//                    編み物 = 棒針を動かして編む → 毛糸を引き出す／編み地を持ち上げてながめる（飲むときは、いったん机に置く）
//   休憩中（break）：のびをする → くつろぐ → 飲み物を飲む／よそ見
//   それ以外（rest）：手を机に置いて、ときどきよそ見
//
// しぐさが急に切り替わると機械のように見えるので、飲む前は「手を止めてマグに目をやる」（eyeMug）、
// 飲んだあとや考えたあとは「ひと息おく」（settle）をはさむ。
//
// しくみ：しぐさごとに「目標の姿勢」を決め、いまの姿勢をそこへなめらかに近づける。
// しぐさを足すときは BEHAVIOURS に1つ足す。作業パターンを増やすときは、activities.js に名前を足し、
// ここで机に出すものを作って、homeBehaviour に行き先を足す。
import * as THREE from 'three';
import { openBook } from '../core/book.js';
import { at, rbox, round, solidPart, sphere } from '../core/lowpoly.js';
import { ACTIVITIES, DEFAULT_ACTIVITY } from './activities.js';

const ARM_AXIS = new THREE.Vector3(0, -1, 0); // 腕は肩から -y 向きに伸びている
const euler = (x, y) => new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, 0, 'YXZ'));
const rand = (min, max) => min + Math.random() * (max - min);
const side = () => (Math.random() < 0.5 ? -1 : 1);

// 基本の姿勢。R = 右腕（ペン）、L = 左腕、head = 頭の向き(x:うなずき, y:左右, z:かしげ)、lean = 前かがみ。
const HOME = {
  rest: { R: euler(-1.42, 0.1), L: euler(-1.42, -0.1), head: [0.02, 0, 0], lean: 0.06 },
  work: { R: euler(-1.5, 0.17), L: euler(-1.5, -0.07), head: [0.16, 0, 0], lean: 0.12 },
  break: { R: euler(-1.33, 0.06), L: euler(-1.33, -0.06), head: [-0.02, 0, 0], lean: -0.03 },
};

// 手を持っていく先（上半身から見た位置）。
const CHIN = new THREE.Vector3(-0.13, 0.56, 0.4);
// 飲むときのマグ。位置は、マグの底のまんなか（furniture/catalog.js の buildMug）から。取っ手は +x 側にある。
const MUG_TOP_OF = new THREE.Vector3(0, 0.1, 0); // 口のまんなか（マグ。器の userData.top があれば、そちら）
const HANDLE_OF = new THREE.Vector3(0.094, 0.062, 0); // 取っ手を持つ手のまんなか（取っ手の少し外）。湯呑みのように取っ手がない器は userData.grip（横に手を添えるところ）
const HANDLE_YAW = 0.45; // 持ったときの取っ手の向き：上半身から見て左（左手の側）から、少しうしろへ
const SIP_TIP = 0.75; // 飲むときに、口のほうへ傾ける角度
const SIP_LIPS = new THREE.Vector3(0, -0.004, 0.05); // マグの口のまんなかを置く所（口もとから。少し前に置くと、ふちが口に当たる）
const SIP_AWAY = new THREE.Vector3(0.01, -0.08, 0.07); // 飲んだあと、マグを口から離す所

/**
 * 口もと（頭から見た位置）。鼻先・口の出かたはキャラごとにちがうので、頭の形から測る。
 * 顔のまんなかの縦の線（左右のはしは耳や髪なので見ない）のうち、頭の下半分でいちばん前の点（鼻先）の、少し下。
 */
function mouthOf(character) {
  if (character.mouth) return character.mouth;
  const { head, accessory } = character.parts;
  head.updateWorldMatrix(true, true);
  const toHead = head.matrixWorld.clone().invert();
  const m = new THREE.Matrix4();
  const v = new THREE.Vector3();
  const points = [];
  head.traverse((one) => {
    if (!one.isMesh || !one.visible || (accessory && accessory !== head && isInside(one, accessory))) return;
    m.multiplyMatrices(toHead, one.matrixWorld);
    const position = one.geometry.attributes.position;
    for (let i = 0; i < position.count; i += 2) {
      v.fromBufferAttribute(position, i).applyMatrix4(m);
      if (Math.abs(v.x) < 0.035) points.push(v.y, v.z);
    }
  });
  let low = Infinity;
  let high = -Infinity;
  for (let i = 0; i < points.length; i += 2) { low = Math.min(low, points[i]); high = Math.max(high, points[i]); }
  const middle = (low + high) / 2;
  let tip = null;
  for (let i = 0; i < points.length; i += 2) if (points[i] < middle && (!tip || points[i + 1] > tip.z)) tip = { y: points[i], z: points[i + 1] };
  character.mouth = new THREE.Vector3(0, (tip?.y ?? middle) - 0.035, (tip?.z ?? 0.2) - 0.012);
  return character.mouth;
}
const isInside = (one, parent) => { for (let o = one; o; o = o.parent) if (o === parent) return true; return false; };
const STRETCH_R = new THREE.Vector3(-0.65, 0.62, 0.1);
const STRETCH_L = new THREE.Vector3(0.65, 0.62, 0.1);
const PENCIL_UP = new THREE.Vector3(-0.22, 0.43, 0.42); // 鉛筆を紙から離して、手を止める

// 本は、机（近くに机がなければ、ひざ）に置いたまま読む。
const FLAT_TILT = Math.PI / 2; // ページを上にして寝かせた向き

/** 開いた本。ページは -z 側（読む人の側）、表紙は +z 側。 */
function buildBook(color) {
  const g = new THREE.Group();
  g.name = 'book';
  const book = openBook(0.128, 0.175, 0.015, color, 'printed', { flip: true });
  book.rotation.x = -Math.PI / 2;
  book.position.z = 0.008;
  g.add(book);
  return g;
}

/** 描いた絵を貼った、うすい面。name が同じなら、絵は1度だけ描く */
const pictures = new Map();
function picture(name, w, h, draw, roughness = 0.9) {
  if (!pictures.has(name)) {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = Math.round((512 * h) / w);
    draw(canvas.getContext('2d'), canvas.width, canvas.height);
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = 8;
    pictures.set(name, map);
  }
  return solidPart(new THREE.PlaneGeometry(w, h), '#ffffff', { cast: false, roughness, extra: { map: pictures.get(name) } });
}
const tile = (c, x, y, w, h, r, color) => { c.fillStyle = color; c.beginPath(); c.roundRect(x, y, w, h, r); c.fill(); };

/** ひらいたノートパソコン。画面は -z 側（使う人の側）を向く。原点はキーボードのまんなか。 */
function buildLaptop() {
  const g = new THREE.Group();
  g.name = 'laptop';
  const shell = { roughness: 0.42 };
  const base = rbox(0.4, 0.016, 0.26, '#dcd6cd', 0.007, shell);
  base.position.y = 0.008;
  const keys = picture('keys', 0.35, 0.215, (c, w, h) => {
    c.fillStyle = '#dcd6cd';
    c.fillRect(0, 0, w, h);
    tile(c, 0, 0, w, h * 0.6, 12, '#bdb7ae');
    const rows = [13, 13, 12, 11];
    rows.forEach((n, row) => {
      const each = (w - 16) / n;
      for (let i = 0; i < n; i++) tile(c, 8 + i * each + 2, 8 + row * 37, each - 4, 32, 6, i === n - 1 && row === 2 ? '#e0a45c' : '#6f6c69');
    });
    [[0, 0.1], [0.1, 0.1], [0.2, 0.1], [0.3, 0.42], [0.72, 0.1], [0.82, 0.1], [0.92, 0.08]].forEach(([x, size]) => tile(c, 8 + x * (w - 16) + 2, 156, size * (w - 16) - 4, 30, 6, '#6f6c69'));
    tile(c, w * 0.34, h * 0.67, w * 0.32, h * 0.28, 10, '#cbc5bb');
  });
  keys.rotation.set(-Math.PI / 2, 0, Math.PI);
  keys.position.set(0, 0.0168, -0.008);
  const lid = new THREE.Group();
  lid.position.set(0, 0.016, 0.13);
  lid.rotation.x = 0.42; // 画面を少しうしろへ倒す
  const back = rbox(0.4, 0.25, 0.012, '#dcd6cd', 0.0055, shell);
  back.position.y = 0.125;
  const screen = picture('screen', 0.378, 0.226, (c, w, h) => {
    c.fillStyle = '#3e3d40';
    c.fillRect(0, 0, w, h);
    tile(c, 12, 12, w - 24, h - 24, 6, '#eef5f7');
    tile(c, 12, 12, w - 24, 26, 6, '#cfdfe6');
    for (const [i, color] of ['#e07a66', '#eebb5e', '#86b88a'].entries()) { c.fillStyle = color; c.beginPath(); c.arc(30 + i * 18, 25, 5.5, 0, Math.PI * 2); c.fill(); }
    tile(c, 26, 52, 104, h - 80, 6, '#dde9ec');
    for (let i = 0; i < 6; i++) tile(c, 38, 66 + i * 26, 60 + (i % 3) * 10, 9, 4, i === 1 ? '#7fa6c9' : '#b3c3c9');
    tile(c, 150, 54, 190, 15, 5, '#6c7a82');
    for (let i = 0; i < 8; i++) tile(c, 150, 86 + i * 21, [300, 320, 280, 316, 190, 306, 290, 220][i], 8, 4, '#b9c5ca');
  }, 0.5);
  screen.rotation.y = Math.PI;
  screen.position.set(0, 0.126, -0.0065);
  const mark = solidPart(new THREE.CylinderGeometry(0.017, 0.017, 0.002, 28), '#c4bdb2', { cast: false, roughness: 0.3 });
  mark.rotation.x = Math.PI / 2;
  mark.position.set(0, 0.13, 0.0064);
  lid.add(back, screen, mark);
  const hinge = round(0.007, 0.007, 0.3, '#a9a399', { roughness: 0.4 });
  hinge.rotation.z = Math.PI / 2;
  hinge.position.set(0, 0.016, 0.13);
  g.add(base, keys, lid, hinge);
  return g;
}

/** スケッチブック。描きかけの絵と、とじた輪。 */
function buildSketchbook() {
  const g = new THREE.Group();
  g.name = 'sketchbook';
  const board = rbox(0.5, 0.005, 0.36, '#8a6f58', 0.002, { roughness: 0.85 });
  board.position.y = 0.0025;
  const pad = rbox(0.492, 0.011, 0.35, '#fffdf6', 0.002, { roughness: 0.95 });
  pad.position.y = 0.0105;
  const page = picture('sketch', 0.488, 0.346, (c, w, h) => {
    c.fillStyle = '#fffdf6';
    c.fillRect(0, 0, w, h);
    c.lineCap = c.lineJoin = 'round';
    const stroke = (points, color, width) => { c.strokeStyle = color; c.lineWidth = width; c.beginPath(); c.moveTo(...points[0]); for (let i = 1; i < points.length - 1; i++) c.quadraticCurveTo(...points[i], (points[i][0] + points[i + 1][0]) / 2, (points[i][1] + points[i + 1][1]) / 2); c.lineTo(...points[points.length - 1]); c.stroke(); };
    // 色えんぴつで塗りかけた、丘と木と家
    for (let i = 0; i < 34; i++) stroke([[40 + i * 12, 300 - Math.sin(i / 6) * 22], [46 + i * 12, 316], [38 + i * 12, 338]], 'rgba(127,176,138,0.75)', 7);
    for (let i = 0; i < 15; i++) stroke([[58 + i * 15, 66 + (i % 2) * 6], [70 + i * 15, 60], [66 + i * 15, 82]], 'rgba(140,182,214,0.55)', 6);
    for (const [x, y, r] of [[120, 196, 30], [94, 214, 24], [146, 214, 25]]) for (let k = 0; k < 8; k++) stroke([[x - r + k * r * 0.25, y - r * 0.7], [x - r + k * r * 0.28, y], [x - r + k * r * 0.22, y + r * 0.7]], 'rgba(98,154,112,0.8)', 6);
    const pencil = '#6b625c';
    stroke([[30, 300], [130, 250], [250, 296], [360, 262], [482, 300]], pencil, 3);
    stroke([[112, 290], [116, 262], [114, 236]], pencil, 4);
    stroke([[280, 280], [280, 200]], pencil, 3); stroke([[376, 272], [376, 200]], pencil, 3); stroke([[280, 276], [376, 270]], pencil, 3);
    stroke([[264, 204], [328, 150], [392, 204]], pencil, 3); stroke([[264, 204], [392, 204]], pencil, 3);
    for (let i = 0; i < 9; i++) stroke([[282 + i * 11, 200], [290 + i * 10, 182], [296 + i * 8, 168]], 'rgba(224,122,102,0.8)', 6);
    c.strokeStyle = pencil; c.lineWidth = 3; c.strokeRect(312, 226, 26, 26);
    c.beginPath(); c.arc(430, 84, 24, 0, Math.PI * 2); c.strokeStyle = '#e9a94e'; c.lineWidth = 5; c.stroke();
  });
  page.rotation.set(-Math.PI / 2, 0, Math.PI);
  page.position.y = 0.0166;
  g.add(board, pad, page);
  for (let i = 0; i < 17; i++) {
    const ring = solidPart(new THREE.TorusGeometry(0.0125, 0.0022, 6, 16), '#8d8a88', { roughness: 0.35 });
    ring.rotation.y = Math.PI / 2;
    ring.position.set(-0.224 + i * 0.028, 0.01, 0.174);
    g.add(ring);
  }
  return g;
}

/** 日記帳。ノートより小さく厚い、茶色の表紙。手前に、しおりのひもが少し出ている。 */
function buildJournal() {
  const g = new THREE.Group();
  g.name = 'journal';
  g.add(openBook(0.17, 0.235, 0.02, '#a9755a', 'journal', { flip: true }));
  g.add(at(rbox(0.009, 0.002, 0.028, '#e0b05c', 0.001, { roughness: 0.9, cast: false }), -0.03, 0.001, -0.131));
  return g;
}

// 編み物。棒針は持つところが原点で、先は +y。編み地は上のはし（針にかかるところ）が原点で、しま1本ずつに分けてある
// （針から垂れて、机につかえたところから先は、机の上に寝る。poseKnit）。
const YARN = '#7fa9a0';
const YARN_DEEP = '#6b9389';
const YARN_PALE = '#f3ead8';
const NEEDLE = 0.23; // 棒針の長さ
const NEEDLE_BACK = 0.07; // 持つところから、うしろのはしまで
const CLOTH = { w: 0.12, row: 0.03, rows: 5, thick: 0.013 }; // 編み地の幅・しま1本の丈・しまの数・厚み
const BALL = 0.045; // 毛糸玉の半径
const UP = new THREE.Vector3(0, 1, 0);

function buildKnitting() {
  const g = new THREE.Group();
  g.name = 'knitting';
  const needles = {};
  for (const side of ['right', 'left']) {
    const needle = new THREE.Group();
    needle.add(at(round(0.004, 0.0075, NEEDLE, '#e3bd84', { roughness: 0.5 }), 0, NEEDLE / 2 - NEEDLE_BACK, 0));
    needle.add(at(sphere(0.014, '#b9824f', { roughness: 0.5 }), 0, -NEEDLE_BACK, 0));
    needles[side] = needle;
    g.add(needle);
  }
  const cloth = new THREE.Group();
  for (let i = 0; i < CLOTH.rows; i++) cloth.add(rbox(CLOTH.w, CLOTH.row + 0.003, CLOTH.thick, i % 2 ? YARN_PALE : YARN, 0.006, { roughness: 0.95 }));
  const strand = round(0.0042, 0.0042, 1, YARN, { roughness: 0.95, cast: false }); // 毛糸玉から針へのびる糸（長さは scale.y）
  g.add(cloth, strand);
  return { group: g, needles, cloth, strand };
}

/** 毛糸玉。原点は底。巻いた糸のすじを、向きを変えて3本。 */
function buildYarnBall() {
  const g = new THREE.Group();
  g.name = 'yarn';
  g.add(at(sphere(BALL, YARN, { roughness: 0.95 }), 0, BALL, 0));
  for (const [x, z] of [[0.5, 0.2], [-0.6, 0.9], [1.3, -0.5]]) {
    const wrap = solidPart(new THREE.TorusGeometry(BALL * 0.985, 0.0045, 8, 40), YARN_DEEP, { roughness: 0.95, cast: false });
    wrap.rotation.set(x, 0, z);
    g.add(at(wrap, 0, BALL, 0));
  }
  return g;
}

/**
 * @param character buildCharacter の返り値
 * @param mug       机の上のマグカップ（なければ、飲むしぐさはしない）
 * @param notebook  机の上のノート（なければ「近くに机がない」として、手をひざに置く）
 * @param activity  作業パターン（activities.js の id）。知らないものは勉強として扱う
 * @param pace      しぐさの間隔の倍率を返す関数（大きいほど、ゆったり）
 */
export function createActor(character, { mug = null, notebook = null, table = false, activity = 'study', pace = () => 1 } = {}) {
  const HANDLE = mug?.userData.grip ?? HANDLE_OF;
  const MUG_TOP = mug?.userData.top ?? MUG_TOP_OF;
  const { lean, head, eyes, arms, hands, pen } = character.parts;
  const LAP_SPOT = new THREE.Vector3(0, 0.2, Math.max(0.3, character.front(0.2) + 0.13)); // ひざの上の本（おなかに埋まらない所）
  const LAP = { R: euler(-character.armLap, 0.08), L: euler(-character.armLap, -0.08) }; // 近くに机がないときは、手をひざに置く
  const kind = ACTIVITIES[activity] ? activity : DEFAULT_ACTIVITY;
  const reading = kind === 'reading';
  const typing = kind === 'pc';
  const drawing = kind === 'drawing';
  const journaling = kind === 'journal';
  const knitting = kind === 'knitting';
  const hasDesk = Boolean(notebook);
  const handsUp = hasDesk || table; // 手を台の上に置くか（table = ノートのない机のわき）

  // いまの姿勢と、目標の姿勢。
  const now = {
    R: arms.right.quaternion.clone(),
    L: arms.left.quaternion.clone(),
    head: new THREE.Vector3(head.rotation.x, head.rotation.y, head.rotation.z),
    lean: lean.rotation.x,
    eye: 0,
  };
  const goal = { R: new THREE.Quaternion(), L: new THREE.Quaternion(), head: new THREE.Vector3(), lean: 0, eye: 0 };

  // 手に持つ用のマグ。ふだんは隠しておき、飲むときに机のマグと入れ替える。
  // 入れ替える瞬間は、机のマグとまったく同じ場所・向きに出し、そこから持ちやすい向きへ、ゆっくり持ちかえる（跳ばないように）。
  let held = null;
  const mugSpot = new THREE.Vector3();
  const mouth = mug ? mouthOf(character) : null;
  if (mug) {
    held = mug.clone();
    held.visible = false;
    hands.left.add(held);
    turnHandle();
  }
  /** 机のマグの取っ手を、左手のほうへ向けておく（取っ手を持てるように）。マグは丸いので、回しても見た目は取っ手だけが変わる。 */
  function turnHandle() {
    lean.updateWorldMatrix(true, true);
    mug.updateWorldMatrix(true, false);
    const toHand = arms.left.getWorldPosition(new THREE.Vector3()).sub(mug.getWorldPosition(new THREE.Vector3()));
    const parent = mug.parent.getWorldQuaternion(new THREE.Quaternion()).invert();
    toHand.applyQuaternion(parent);
    mug.rotation.y = Math.atan2(-toHand.z, toHand.x);
    mug.updateWorldMatrix(false, false);
  }
  function holdMug(holding) {
    if (!held) return;
    held.visible = holding;
    mug.visible = !holding;
  }
  /** 机のマグを、いまの手から見た置き方で（位置・向き・大きさ）。 */
  const onDesk = { position: new THREE.Vector3(), quaternion: new THREE.Quaternion(), scale: new THREE.Vector3(), upright: new THREE.Quaternion() };
  const inHand = { position: new THREE.Vector3(), quaternion: new THREE.Quaternion(), scale: new THREE.Vector3(1, 1, 1) };
  const placing = new THREE.Matrix4();
  function measureDesk() {
    mug.updateWorldMatrix(true, false);
    hands.left.updateWorldMatrix(true, false);
    placing.copy(hands.left.matrixWorld).invert().multiply(mug.matrixWorld);
    placing.decompose(onDesk.position, onDesk.quaternion, onDesk.scale);
    // 上半身から見た、机の上のマグの向き（持ち上げるあいだは、この向きから持ちやすい向きへ移す）
    lean.getWorldQuaternion(qa);
    mug.getWorldQuaternion(onDesk.upright);
    onDesk.upright.premultiply(qa.invert());
  }
  /**
   * 取っ手を持った置き方（手から見て）。マグは上半身に対して立てたまま、取っ手を左うしろへ向け、tip だけ口のほうへ傾ける。
   * 手のまんなかが、取っ手（HANDLE）に来るようにする。
   */
  const tilt = new THREE.Quaternion();
  const qa = new THREE.Quaternion();
  const qb = new THREE.Quaternion();
  function measureHand(tip) {
    tilt.setFromEuler(tmpEuler.set(-tip, HANDLE_YAW, 0, 'XYZ')); // 上半身から見た向き
    lean.getWorldQuaternion(qa);
    hands.left.getWorldQuaternion(qb);
    inHand.quaternion.copy(qb).invert().multiply(qa).multiply(tilt);
    inHand.scale.copy(onDesk.scale);
    inHand.position.copy(HANDLE).multiply(inHand.scale).applyQuaternion(inHand.quaternion).negate();
  }
  /** 取っ手を持った手を、どこへ持っていけば、マグの口が target（上半身から見た位置）に来るか。 */
  const reachTo = new THREE.Vector3();
  function handFor(target) {
    const k = mugScale();
    return reachTo.copy(MUG_TOP).sub(HANDLE).multiplyScalar(k).applyQuaternion(tilt).negate().add(target);
  }
  /** マグの大きさ（上半身から見て） */
  const s1 = new THREE.Vector3();
  const s2 = new THREE.Vector3();
  const mugScale = () => mug.getWorldScale(s1).x / lean.getWorldScale(s2).x;
  /**
   * 手のマグを、机の置き方（k = 0）と持ちやすい置き方（k = 1）のあいだにする。
   * 向きは、上半身から見て移す（手から見て移すと、持ち上げるあいだ、腕の振りといっしょにマグが横へ大きく傾いた。ユーザー 2026-12-20「マグが変な角度になるときがある」）。
   */
  const blended = new THREE.Quaternion();
  function blendMug(k) {
    held.position.lerpVectors(onDesk.position, inHand.position, k);
    blended.slerpQuaternions(onDesk.upright, tilt, k); // 上半身から見た向き
    lean.getWorldQuaternion(qa);
    hands.left.getWorldQuaternion(qb);
    held.quaternion.copy(qb).invert().multiply(qa).multiply(blended);
    held.scale.lerpVectors(onDesk.scale, inHand.scale, k);
  }
  /** マグの口が target（上半身から見た位置）に来るような、左腕の向き。腕は曲がらないので、手を handFor の所へ向ける。 */
  function aimCup(target, out) {
    aim(arms.left, handFor(target), out);
  }
  /** 口もと（上半身から見た位置）。頭を傾けると、いっしょに動く。 */
  const lips = new THREE.Vector3();
  function mouthSpot() {
    lean.updateWorldMatrix(true, true);
    lips.copy(mouth).add(SIP_LIPS);
    head.localToWorld(lips);
    return lean.worldToLocal(lips);
  }

  // 読書のときは、ペンとノートをしまって、ひらいた本を置く。
  let book = null;
  const pageSpot = new THREE.Vector3();
  pen.visible = kind === 'study' || drawing || journaling;
  if (notebook) {
    notebook.visible = kind === 'study';
    notebook.userData.open?.(kind === 'study'); // ノートは、勉強するあいだだけ開く
  }
  if (reading) {
    book = buildBook(character.look.outfit);
    book.rotation.x = FLAT_TILT;
    if (hasDesk) {
      book.position.copy(notebook.position);
      book.position.y += 0.014;
      notebook.parent.add(book);
    } else {
      book.position.copy(LAP_SPOT);
      lean.add(book);
    }
  }

  // パソコン・おえかきのときは、ノートの場所にパソコン／スケッチブックを出す。
  let laptop = null;
  const keySpot = new THREE.Vector3();
  if (typing && hasDesk) {
    laptop = buildLaptop();
    laptop.position.copy(notebook.position);
    laptop.position.z += 0.03;
    notebook.parent.add(laptop);
  }
  let sketchbook = null;
  if (drawing && hasDesk) {
    sketchbook = buildSketchbook();
    sketchbook.position.copy(notebook.position);
    notebook.parent.add(sketchbook);
  }

  // ジャーナリングのときは、ノートの場所に日記帳を出す。
  let journal = null;
  if (journaling && hasDesk) {
    journal = buildJournal();
    journal.position.copy(notebook.position);
    notebook.parent.add(journal);
  }

  const tmp = new THREE.Vector3();
  const tmp2 = new THREE.Vector3();
  const tmpEuler = new THREE.Euler();
  function aim(arm, target, out) {
    tmp.copy(target).sub(arm.position).normalize();
    out.setFromUnitVectors(ARM_AXIS, tmp);
  }
  /** 手が（上半身から見て）左右 x・高さ y の所に来るような、腕の向き。前後は、腕の長さで決まる。 */
  function reach(side, x, y, out) {
    const arm = arms[side];
    const length = -hands[side].position.y * arm.scale.y;
    const dx = x - arm.position.x;
    const dy = y - arm.position.y;
    tmp.set(dx, dy, Math.sqrt(Math.max(0.0004, length * length - dx * dx - dy * dy))).normalize();
    out.setFromUnitVectors(ARM_AXIS, tmp);
  }

  // 編み物のときは、棒針と編み地を両手で持ち、毛糸玉を机に置く。
  // 棒針と編み地は机の側につけておき、毎フレーム、両手の場所（持っているとき）か机の上（置いているとき）に合わせる。
  // 持つ・置くは held で切り替え、grab（0 = 机の上、1 = 手の中）をなめらかに動かす。
  let knit = null;
  if (knitting && hasDesk) {
    knit = {
      ...buildKnitting(),
      ball: buildYarnBall(),
      frame: notebook.parent,
      held: false,
      grab: 0,
      spin: 0,
      ready: false,
      rest: { right: new THREE.Vector3(), left: new THREE.Vector3() }, // 置いたときの、針を持つところ
      hand: { right: new THREE.Vector3(), left: new THREE.Vector3() },
      forward: new THREE.Vector3(), // 座っている人から見た前・左（机の側の向きで）
      leftward: new THREE.Vector3(),
      toFrame: new THREE.Matrix4(),
      cross: new THREE.Vector3(),
      basis: new THREE.Matrix4(),
    };
    knit.group.visible = knit.ball.visible = false; // 場所を測るまで見せない
    knit.frame.add(knit.group, knit.ball);
  }
  const KNIT_HANDS = 0.055; // 編むときの、手の左右の開き（まんなかから）
  const KNIT_LIFT = 0.035; // 編むときの、手の高さ（肩から）
  function knitPose(lift = 0, pull = 0) {
    reach('right', -KNIT_HANDS - pull, arms.right.position.y + KNIT_LIFT + lift + pull * 0.3, goal.R);
    reach('left', KNIT_HANDS, arms.left.position.y + KNIT_LIFT + lift, goal.L);
  }
  /** 上半身から見た場所を、机の側から見た場所に直す行列。bend = 上半身の前かがみ（省くと、いまの姿勢）。 */
  const leanAt = new THREE.Matrix4();
  const leanTurn = new THREE.Quaternion();
  function knitFrame(bend) {
    lean.parent.updateWorldMatrix(true, false);
    knit.frame.updateWorldMatrix(true, false);
    leanAt.compose(lean.position, bend === undefined ? lean.quaternion : leanTurn.setFromAxisAngle(tmp.set(1, 0, 0), bend), lean.scale);
    return knit.toFrame.copy(knit.frame.matrixWorld).invert().multiply(lean.parent.matrixWorld).multiply(leanAt);
  }
  /** 腕が向き q のときの、手のまんなか（上半身から見た場所）。 */
  const handAt = (side, q, out) => out.copy(hands[side].position).multiply(arms[side].scale).applyQuaternion(q).add(arms[side].position);
  /** 置いておく場所と、毛糸玉の場所を決める。席についてから1度だけ。 */
  function measureKnit() {
    const m = knitFrame(HOME.work.lean);
    knit.forward.set(0, 0, 1).transformDirection(m).setY(0).normalize();
    knit.leftward.set(1, 0, 0).transformDirection(m).setY(0).normalize();
    const top = notebook.position.y; // 机の上の面
    for (const [side, pose] of [['right', HOME.work.R], ['left', HOME.work.L]]) {
      handAt(side, pose, knit.rest[side]).applyMatrix4(m);
      knit.rest[side].y = top + 0.008;
    }
    knit.ball.position.copy(knit.rest.right).add(knit.rest.left).multiplyScalar(0.5).addScaledVector(knit.leftward, -0.19).addScaledVector(knit.forward, 0.1).setY(top);
    knit.group.visible = knit.ball.visible = true;
    knit.ready = true;
  }
  function poseKnit(dt) {
    if (!knit.ready) measureKnit();
    knit.grab += ((knit.held ? 1 : 0) - knit.grab) * (1 - Math.exp(-dt * 11));
    const g = knit.grab;
    const m = knitFrame();
    const top = notebook.position.y;
    for (const side of ['right', 'left']) {
      handAt(side, arms[side].quaternion, tmp).applyMatrix4(m);
      tmp.y += 0.014; // 針は、手の上にのる
      knit.hand[side].lerpVectors(knit.rest[side], tmp, g);
    }
    // 針の交わるところ：両手のまんなかの、少し前・少し上（置いたときは、ほぼ机の上）
    const cross = knit.cross.copy(knit.hand.right).add(knit.hand.left).multiplyScalar(0.5).addScaledVector(knit.forward, 0.035);
    cross.y += 0.006 + 0.034 * g;
    for (const [side, s] of [['right', 1], ['left', -1]]) {
      const needle = knit.needles[side];
      needle.position.copy(knit.hand[side]);
      tmp.copy(cross).addScaledVector(knit.forward, 0.006 * s);
      if (side === 'right') {
        // 編んでいるあいだ、右の針の先は、小さな輪をかく（腕の動きだけでは、遠くから見えないので）
        const loop = 0.011 * stroke.flow * g * (stroke.kind === 'knit' ? 1 : 0);
        tmp.addScaledVector(knit.leftward, loop * Math.cos(stroke.wobble * 6.5)).addScaledVector(UP, loop * Math.sin(stroke.wobble * 6.5));
      }
      needle.quaternion.setFromUnitVectors(UP, tmp.sub(needle.position).normalize());
    }
    // 編み地：針から垂れて、机につかえたところから先は、前へ向かって机の上に寝る（置いたときは、ぜんぶ寝る）。
    // しま1本ずつ、垂れる道すじ（下へ room、そこから前へ）の上に置く。角にかかる1本は、ななめに渡す。
    const cloth = knit.cloth;
    cloth.position.copy(cross).addScaledVector(UP, -0.016 * g);
    cloth.quaternion.setFromRotationMatrix(knit.basis.makeBasis(knit.leftward, UP, knit.forward));
    const room = Math.max(0, cloth.position.y - (top + 0.004 + CLOTH.thick / 2));
    for (let i = 0; i < CLOTH.rows; i++) {
      const from = i * CLOTH.row;
      const to = from + CLOTH.row;
      const y1 = -Math.min(from, room);
      const z1 = Math.max(0, from - room);
      const y2 = -Math.min(to, room);
      const z2 = Math.max(0, to - room);
      const band = cloth.children[i];
      band.position.set(0, (y1 + y2) / 2, (z1 + z2) / 2);
      band.rotation.x = Math.atan2(z2 - z1, y1 - y2);
    }
    // 糸：毛糸玉の上から、針の交わるところへ
    tmp.copy(knit.ball.position).addScaledVector(UP, BALL * 1.7).addScaledVector(knit.leftward, BALL * 0.45);
    tmp2.copy(cross).sub(tmp);
    const length = tmp2.length();
    knit.strand.scale.y = length;
    knit.strand.position.copy(tmp).addScaledVector(tmp2, 0.5);
    knit.strand.quaternion.setFromUnitVectors(UP, tmp2.divideScalar(length));
    knit.ball.rotation.y = knit.spin;
  }

  let mode = 'rest';
  let sipping = null; // 飲んでいる途中の段階 { stage, at }
  let name = '';
  let time = 0;
  let duration = 0;

  function goHome() {
    const pose = HOME[mode];
    goal.R.copy(handsUp ? pose.R : LAP.R);
    goal.L.copy(handsUp ? pose.L : LAP.L);
    goal.head.fromArray(pose.head);
    goal.lean = pose.lean;
    goal.eye = 0;
  }
  function homeBehaviour() {
    if (mode === 'break') return 'relax';
    if (mode === 'work') {
      if (reading) return 'read';
      if (hasDesk) return typing ? 'type' : drawing ? 'draw' : journaling ? 'journal' : knitting ? 'knit' : 'write';
    }
    return 'rest';
  }

  // 手を動かすしぐさ（書く・打つ・描く）のための小さな状態。少し動かしては、短く手を止める。
  const stroke = { kind: 'write', line: 0, burst: 0, pause: 0, flow: 0, wobble: Math.random() * 10 };
  const overlay = new THREE.Quaternion();
  const overlayL = new THREE.Quaternion();
  const overlayEuler = new THREE.Euler(0, 0, 0, 'YXZ');
  function beginStroke(strokeKind, burst) {
    stroke.kind = strokeKind;
    stroke.burst = rand(...burst);
    stroke.pause = 0;
  }
  function tickStroke(dt, burst, pause) {
    if (stroke.pause > 0) {
      stroke.pause -= dt;
      if (stroke.pause <= 0) stroke.burst = rand(...burst);
      return;
    }
    stroke.burst -= dt;
    stroke.line += dt / 3.2; // 1行ぶん書くのに3秒ほど
    if (stroke.line > 1) stroke.line = 0; // 次の行へ
    if (stroke.burst <= 0) stroke.pause = rand(...pause);
  }

  const BEHAVIOURS = {
    // 手を机に置いて、静かにしている。
    rest: {
      enter() { duration = rand(7, 13) * pace(); },
      next: () => 'glance',
    },
    // よそ見。
    glance: {
      enter() {
        duration = rand(1.8, 2.8);
        goal.head.set(-0.05, rand(0.25, 0.4) * side(), 0);
      },
      next: homeBehaviour,
    },
    // ノートに書く。少し書いては、短く手を止める。
    write: {
      enter() {
        duration = rand(9, 16) * pace();
        beginStroke('write', [1.5, 3.5]);
      },
      update(dt) {
        tickStroke(dt, [1.5, 3.5], [0.4, 1.0]);
        // 目は書いているところを追う。
        goal.head.y = (stroke.line - 0.5) * -0.08;
      },
      next: () => (held && Math.random() < 0.2 ? 'eyeMug' : 'think'),
    },
    // パソコンのキーを打つ。画面を見ながら、両手を小さく動かす。
    type: {
      enter() {
        duration = rand(9, 16) * pace();
        beginStroke('type', [2, 4.5]);
        // キーボードの場所を、上半身から見た位置に直す（家具を動かしても届くように）。
        lean.updateWorldMatrix(true, false);
        laptop.getWorldPosition(keySpot);
        keySpot.y += 0.05;
        lean.worldToLocal(keySpot);
        aim(arms.right, tmp2.copy(keySpot).setX(keySpot.x - 0.09), goal.R);
        aim(arms.left, tmp2.copy(keySpot).setX(keySpot.x + 0.09), goal.L);
        goal.lean = 0.09;
      },
      update(dt) {
        tickStroke(dt, [2, 4.5], [0.5, 1.4]);
        // 画面はノートより高いので、顔は少し上がる。
        goal.head.set(0.07, Math.sin(time * 0.5) * 0.04, 0);
      },
      next: () => (held && Math.random() < 0.2 ? 'eyeMug' : 'think'),
    },
    // 絵を描く。書くときより大きく、ゆっくり手を動かす。
    draw: {
      enter() {
        duration = rand(9, 16) * pace();
        beginStroke('draw', [2.5, 5]);
      },
      update(dt) {
        tickStroke(dt, [2.5, 5], [0.6, 1.4]);
        goal.head.set(0.17, Math.sin(stroke.wobble * 1.3 + 1) * -0.07 * stroke.flow, 0);
      },
      next: () => (held && Math.random() < 0.2 ? 'eyeMug' : 'lookOver'),
    },
    // 鉛筆を止めて、首をかしげて絵をながめる。
    lookOver: {
      enter() {
        duration = rand(3, 5);
        aim(arms.right, PENCIL_UP, goal.R);
        goal.head.set(0.1, 0, 0.15 * side());
        goal.lean = 0.0;
      },
      next: () => 'settle',
    },
    // ペンを止めて考える：ペンをあごのあたりへ上げ、斜め上を見る。
    think: {
      enter() {
        duration = rand(3.5, 6);
        aim(arms.right, CHIN, goal.R);
        goal.head.set(-0.14, 0.28 * side(), 0.08 * side());
        goal.lean = 0.03;
      },
      next: () => 'settle',
    },
    // 日記帳に書く。勉強よりゆっくり。手が止まっているあいだは、少し顔を上げて言葉を探す。
    journal: {
      enter() {
        duration = rand(10, 17) * pace();
        beginStroke('write', [2, 4.5]);
      },
      update(dt) {
        tickStroke(dt, [2, 4.5], [0.9, 2.2]);
        goal.head.set(stroke.pause > 0 ? 0.09 : 0.16, (stroke.line - 0.5) * -0.08, 0);
      },
      next() {
        const r = Math.random();
        if (held && r < 0.2) return 'eyeMug';
        return r < 0.65 ? 'muse' : 'reread';
      },
    },
    // ペンを止めて、顔を上げて思い返す。途中で、ゆっくり目を閉じる。
    muse: {
      enter() {
        duration = rand(4, 6.5);
        aim(arms.right, PENCIL_UP, goal.R);
        goal.head.set(-0.1, 0.32 * side(), 0.06 * side());
        goal.lean = 0.03;
      },
      update() {
        goal.eye = time > duration * 0.45 && time < duration * 0.45 + 0.8 ? 1 : 0;
      },
      next: () => 'settle',
    },
    // ペンを止めて、書き終えたページ（左）を読み返す。
    reread: {
      enter() {
        duration = rand(3, 4.5);
        aim(arms.right, PENCIL_UP, goal.R);
      },
      update() {
        goal.head.set(0.2, 0.1 + Math.sin(time * 1.5) * 0.035, 0);
      },
      next: () => 'settle',
    },
    // 編む。右の針を小さく回して、少し編んでは、短く手を止める。
    knit: {
      enter() {
        duration = rand(10, 18) * pace();
        beginStroke('knit', [3, 6]);
        knit.held = true;
        knitPose();
        goal.lean = 0.09;
      },
      update(dt) {
        tickStroke(dt, [3, 6], [0.5, 1.2]);
        goal.head.set(0.2, Math.sin(time * 0.6) * 0.03, 0);
      },
      next() {
        const r = Math.random();
        if (r < 0.4) return 'knitPull';
        return r < 0.8 || !held ? 'knitCheck' : 'eyeMug';
      },
    },
    // 毛糸玉から糸を引き出す：右手を外へ引いて、戻す。
    knitPull: {
      enter() {
        duration = 1.5;
        knitPose();
        goal.lean = 0.09;
      },
      update(dt) {
        const k = Math.sin(Math.min(1, time / 1.3) * Math.PI);
        knitPose(0, 0.07 * k);
        goal.head.set(0.18, -0.14 * k, 0);
        knit.spin += dt * 2.4 * k;
      },
      next: () => 'knit',
    },
    // 編み地を少し持ち上げて、首をかしげてながめる。
    knitCheck: {
      enter() {
        duration = rand(3, 4.5);
        knitPose(0.045);
        goal.head.set(0.1, 0, 0.14 * side());
        goal.lean = 0.03;
      },
      next: () => 'knit',
    },
    // 編み物を机に置く（飲む・休むなど、手をほかに使う前に）。手を机へ下ろしてから、離す。
    putDown: {
      enter() { duration = 0.85; },
      update() { if (time > 0.5) knit.held = false; },
      exit() { knit.held = false; },
      next() {
        const next = pending ?? homeBehaviour();
        pending = null;
        return next;
      },
    },
    // 本を読む。置いた本を見下ろして、目で行を追う。
    read: {
      enter() { duration = rand(9, 16) * pace(); },
      update() {
        goal.head.set(hasDesk ? 0.24 : 0.36, Math.sin(time * 0.7) * 0.06, 0);
        goal.lean = hasDesk ? 0.13 : 0.16;
      },
      next() {
        const r = Math.random();
        if (r < 0.55) return 'turnPage';
        if (r < 0.8 || !held) return 'ponder';
        return 'eyeMug';
      },
    },
    // ページをめくる：右手を右のページへのばして、左へ送り、戻す。
    turnPage: {
      enter() {
        duration = 1.6;
        // 本の場所を、上半身から見た位置に直す（家具を動かしても届くように）。
        lean.updateWorldMatrix(true, false);
        book.getWorldPosition(pageSpot);
        pageSpot.y += 0.05;
        lean.worldToLocal(pageSpot);
      },
      update() {
        goal.head.set(hasDesk ? 0.24 : 0.36, 0, 0);
        goal.lean = hasDesk ? 0.13 : 0.16;
        if (time < 0.5) aim(arms.right, tmp2.copy(pageSpot).setX(pageSpot.x - 0.11), goal.R);
        else if (time < 1.0) aim(arms.right, tmp2.copy(pageSpot).setX(pageSpot.x + 0.03), goal.R);
        else goal.R.copy(handsUp ? HOME[mode].R : LAP.R);
      },
      next: () => 'read',
    },
    // 本から顔を上げて考える。
    ponder: {
      enter() {
        duration = rand(3.5, 5.5);
        goal.head.set(-0.12, 0.3 * side(), 0.06 * side());
        goal.lean = 0.02;
      },
      next: () => 'read',
    },
    // のび：両手を広げて、目を閉じる。
    stretch: {
      enter() {
        duration = 2.8;
        aim(arms.right, STRETCH_R, goal.R);
        aim(arms.left, STRETCH_L, goal.L);
        goal.head.set(-0.26, 0, 0);
        goal.lean = -0.12;
        goal.eye = 1;
      },
      next: () => 'relax',
    },
    // くつろぐ。
    relax: {
      enter() { duration = rand(6, 11) * pace(); },
      next: () => (held && Math.random() < 0.7 ? 'eyeMug' : 'glance'),
    },
    // 飲もうかな：手を止めたまま、マグのほうへ目をやる。まだ続けようか、少し迷う。
    eyeMug: {
      enter() {
        duration = rand(1.3, 2.3);
        goal.head.set(0.1, 0.22, 0);
      },
      update() {
        if (time > duration * 0.45 && time < duration * 0.7) goal.head.set(0.14, 0, 0); // いったん手もとへ目を戻す
        else goal.head.set(0.1, 0.22, 0);
      },
      next: () => 'sip',
    },
    // ひと息おいて、手もとを見てから、もとの作業へ戻る。
    settle: {
      enter() { duration = rand(0.7, 1.5); },
      next: homeBehaviour,
    },
    // 飲む：手を伸ばす → つかんで持ち上げる → 傾けて飲む → 机に戻す → 手を離す。
    // つかむ・離すは、時間ではなく、手がマグに届いたときにする（家具の置き方で、届くまでの時間がちがう）。
    sip: {
      enter() {
        duration = Infinity; // 手を離したら、終わりの時間を決める
        sipping = { stage: 'reach', at: 0 };
        // マグの場所を、上半身から見た位置に直す（家具を動かしても届くように）。
        lean.updateWorldMatrix(true, false);
        mugSpot.copy(HANDLE);
        mug.localToWorld(mugSpot); // 取っ手のところへ手をのばす
        lean.worldToLocal(mugSpot);
      },
      update() {
        const base = HOME[mode];
        const since = time - sipping.at;
        const go = (stage) => { sipping = { stage, at: time }; };
        if (sipping.stage === 'reach' || sipping.stage === 'lower') {
          aim(arms.left, mugSpot, goal.L);
          goal.lean = base.lean + 0.1;
          goal.head.set(0.14, -0.1, 0);
          goal.eye = 0;
          measureDesk();
          const near = tmp2.copy(HANDLE).multiply(onDesk.scale).applyQuaternion(onDesk.quaternion).add(onDesk.position).length() < 0.045; // 手のまんなかから取っ手まで
          if (sipping.stage === 'reach') {
            // 届いたら（腕の長さで届ききらないときは、腕が止まったら）つかむ。少しのずれは、持ち上げながら手に寄せる
            const still = since > 0.6 && now.L.angleTo(goal.L) < 0.04;
            if (near || still || since > 1.6) { holdMug(true); blendMug(0); go('lift'); }
          } else {
            const k = Math.max(0, 1 - since / 0.5);
            measureHand(0);
            blendMug(k);
            if ((near && k === 0) || since > 1.6) { holdMug(false); go('done'); duration = time + 0.5; }
          }
        } else if (sipping.stage === 'lift') {
          measureHand(SIP_TIP * 0.35);
          blendMug(Math.min(1, since / 0.6));
          aimCup(mouthSpot(), goal.L);
          goal.lean = base.lean + 0.04;
          goal.head.set(0.04, 0, 0); // 口もとを、マグに少し寄せる
          if (since > 1.0) go('drink');
        } else if (sipping.stage === 'drink') {
          // ゆっくり傾けながら、ひとくち飲む（目を閉じて、頭を少し上げる）
          const k = Math.min(1, since / 0.7);
          measureHand(SIP_TIP * (0.35 + 0.65 * k));
          blendMug(1);
          aimCup(mouthSpot(), goal.L);
          goal.head.set(-0.1, 0, 0);
          goal.eye = since > 0.25 ? 1 : 0;
          if (since > 1.7) go('after');
        } else if (sipping.stage === 'after') {
          // マグを口から少し離して、ほっとひと息
          measureHand(SIP_TIP * 0.2);
          blendMug(1);
          aimCup(tmp2.copy(mouthSpot()).add(SIP_AWAY), goal.L);
          goal.head.set(0.06, 0, 0);
          goal.eye = 0;
          if (since > 0.8) go('lower');
        } else {
          goHome();
        }
      },
      exit() { holdMug(false); sipping = null; },
      next: () => 'settle',
    },
  };

  // 編み物を持ったまま、ほかのしぐさへは移らない。先に机へ置く（pending = 置いたあとにするしぐさ）。
  const KNIT_PLAYS = ['knit', 'knitPull', 'knitCheck', 'putDown'];
  let pending = null;
  function play(next) {
    if (knit?.held && !KNIT_PLAYS.includes(next)) {
      pending = next;
      if (name === 'putDown') return;
      next = 'putDown';
    } else if (next !== 'putDown') pending = null;
    BEHAVIOURS[name]?.exit?.();
    name = next;
    time = 0;
    goHome();
    BEHAVIOURS[name].enter();
  }

  /** タイマーの様子に合わせて切り替える。'work' | 'break' | 'rest' */
  function setMode(next) {
    if (next === mode && name) return;
    mode = next;
    if (name === 'sip') return; // 飲んでいる途中なら、飲み終わってから切り替える
    play(mode === 'break' ? 'stretch' : homeBehaviour());
  }

  function update(dt) {
    if (!name) play(homeBehaviour());
    time += dt;
    let behaviour = BEHAVIOURS[name];
    behaviour.update?.(dt);
    if (time >= duration) {
      play(behaviour.next());
      behaviour = BEHAVIOURS[name];
    }

    const fast = 1 - Math.exp(-dt * 7);
    const slow = 1 - Math.exp(-dt * 4);

    // いまの姿勢を、目標へなめらかに近づける。
    now.R.slerp(goal.R, fast);
    now.L.slerp(goal.L, fast);
    now.head.lerp(goal.head, slow);
    now.lean += (goal.lean - now.lean) * slow;
    now.eye += (goal.eye - now.eye) * fast;

    // 手を動かすしぐさのあいだだけ、腕を小さく動かす（書く：ペン先／打つ：両手／描く：大きな線）。
    const moving = ['write', 'type', 'draw', 'journal', 'knit'].includes(name) && stroke.pause <= 0;
    stroke.flow += ((moving ? 1 : 0) - stroke.flow) * fast;
    stroke.wobble += dt;
    const w = stroke.wobble;
    const flow = stroke.flow;
    let leftBob = 0;
    let leftSway = 0;
    if (stroke.kind === 'knit') {
      // 右の針の先で小さな輪をかく。左は、受けるように少しだけ動く。
      overlayEuler.set(0.038 * Math.sin(w * 6.5) * flow, 0.042 * Math.cos(w * 6.5) * flow, 0);
      leftBob = 0.01 * Math.sin(w * 6.5 + 2.4) * flow;
      leftSway = -0.012 * Math.cos(w * 6.5) * flow;
    } else if (stroke.kind === 'type') {
      overlayEuler.set(0.035 * Math.sin(w * 19) * flow, 0.02 * Math.sin(w * 3.1) * flow, 0);
      leftBob = 0.035 * Math.sin(w * 23 + 2) * flow;
    } else if (stroke.kind === 'draw') {
      overlayEuler.set(
        (0.05 * Math.sin(w * 1.9) + 0.008 * Math.sin(w * 15)) * flow,
        0.13 * Math.sin(w * 1.3 + 1) * flow,
        0,
      );
    } else {
      overlayEuler.set(
        0.012 * Math.sin(w * 17 + 1) * flow,
        ((0.5 - stroke.line) * 0.12 + 0.012 * Math.sin(w * 21)) * flow,
        0,
      );
    }
    overlay.setFromEuler(overlayEuler);
    overlayL.setFromEuler(overlayEuler.set(leftBob, leftSway, 0));

    arms.right.quaternion.copy(now.R).premultiply(overlay);
    arms.left.quaternion.copy(now.L).premultiply(overlayL);
    head.rotation.set(now.head.x, now.head.y, now.head.z);
    lean.rotation.x = now.lean;
    // まばたき（idle.js）のあとに呼ばれる前提で、目を閉じるしぐさを重ねる。
    eyes.open = Math.min(eyes.open, 1 - now.eye);
    if (knit) poseKnit(dt);
  }

  return {
    setMode,
    update,
    /** 確認用：しぐさを指定して、すぐに再生する。 */
    play(behaviourName) {
      if (!BEHAVIOURS[behaviourName]) return;
      if (behaviourName === 'sip' && !held) return;
      if (behaviourName === 'type' && !laptop) return;
      if (KNIT_PLAYS.includes(behaviourName) && !knit) return;
      play(behaviourName);
    },
    get current() { return name; },
    /** 見たいほう（頭の向きの目標と、手もとへ落とす目線）。目線は、頭より先に動く（life.js → face.js）。 */
    get aim() {
      const down = ['write', 'draw', 'read', 'turnPage', 'settle', 'journal', 'reread', 'knit', 'knitPull', 'putDown'].includes(name) ? -0.55 : 0;
      return { x: goal.head.x, y: goal.head.y, down, side: name === 'write' || name === 'journal' ? (stroke.line - 0.5) * -0.9 : 0 };
    },
    /** いまの体の姿勢から、なめらかに動きを引き継ぐ（歩いてきて座った直後など）。 */
    adopt() {
      now.R.copy(arms.right.quaternion);
      now.L.copy(arms.left.quaternion);
      now.head.set(head.rotation.x, head.rotation.y, head.rotation.z);
      now.lean = lean.rotation.x;
    },
    /** 机に出したもの・手に持ったものを片づける（別の場所へ移るとき）。 */
    dispose() {
      BEHAVIOURS[name]?.exit?.();
      holdMug(false);
      for (const thing of [held, book, laptop, sketchbook, journal, knit?.group, knit?.ball]) thing?.removeFromParent();
      if (notebook) {
        notebook.visible = true;
        notebook.userData.open?.(false); // 席を立ったら、閉じて置いておく
      }
      pen.visible = false;
    },
  };
}
