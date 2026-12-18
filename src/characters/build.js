// 部屋で動くキャラを組み立てる。形は model/cast.js（8体）と model/wardrobe.js（服）にあり、ここでは関節に取りつける。
// 原点はおしり（座面に触れる点）、正面は +z。
// 動かす関節は parts にまとめて返し、動き（idle.js・actions.js・life.js）はそれを触るだけにする。
// そのあとで settle() を呼ぶと、動きに合わせて 服のすそ・腕ののび・耳・しっぽ を整える。
import * as THREE from 'three';
import { pill as capsule, tube as cyl, softCone as cone, at } from '../core/lowpoly.js';
import { CAST, DEFAULT_WHO, INK } from './model/cast.js';
import { HIP } from './model/bodies.js';
import { drape, frontAt, hipJoint, shoulderMatrix } from './model/body.js';
import { SEAT, accentOf, outfitKey, tailDrop, tailTuck, tailor } from './model/wardrobe.js';
import { GLASSES_COLOR, buildAccessory, accessoryOf } from './accessory.js';
import { createFace } from './face.js';

/** まっすぐ立ったときの、床からおしり（原点）までの高さ。 */
export const STAND_HEIGHT = 0.18;
const SIZE = 1.12; // 見本（足の裏が 0、背の高さ約 1）から、部屋の家具に合う大きさへ
// SEAT（wardrobe.js）= STAND_HEIGHT / SIZE = 見本の中での、おしりの高さ
/** 足の向き（0 = 真下、マイナス = 前）。 */
export const LEGS = { sit: -1.38, stand: 0 };
/** 足のつけ根の高さ（歩くとき、ここから持ち上げる）。 */
export const HIP_HEIGHT = HIP * SIZE - STAND_HEIGHT;
const REACH = 0.24; // 腕を前や上へ伸ばしたとき、これだけ長くする（短い腕でも机に届くように）

const { clamp, smoothstep } = THREE.MathUtils;
const DOWN = new THREE.Vector3(0, -1, 0);

// 形は、キャラごと・服ごとに1回だけ作って、使い回す。（同じ子を2人出すときは、顔の絵だけ分けること）
const models = new Map();
const outfits = new Map();
function keep(geometry) {
  geometry.userData.keep = true; // 部屋を作り直しても捨てない（lowpoly.js の disposeTree）
  return geometry;
}
/** own = 着替え画面の舞台用。顔の絵を部屋の子と分けるため、もう1つ作る（部屋で眠っていても、舞台では目が開く） */
function modelOf(who, own = false) {
  const key = own ? `${who}|stage` : who;
  if (!models.has(key)) {
    const group = CAST[who].build();
    group.remove(group.getObjectByName('clothes')); // 服は、下の outfitOf で着せる
    group.traverse((one) => { if (one.geometry) keep(one.geometry); });
    models.set(key, group);
  }
  return models.get(key);
}
/** 色は自由に選べるので、作った服は新しいものから KEPT 着だけ取っておく */
const KEPT = 30;
function outfitOf(who, frame, saved) {
  const key = `${who}|${outfitKey(saved, frame.bottom)}`;
  if (!outfits.has(key)) {
    const outfit = tailor(frame, saved);
    for (const one of outfit.pieces) {
      one.material.userData.top = one.geometry.userData.top;
      one.geometry.computeBoundingBox();
      const { y } = one.geometry.boundingBox.min;
      // 座ると形が変わる布（胴のまわりの、低い所にあるもの。ボタンも、布といっしょに動かす）。
      // スカートに重なる上着は少し外へ。いちばん下の布は、座面までとどかせる
      const above = !frame.pants && y > outfit.hem + 0.01;
      if (one.joint === 'body' && !one.still && y < 0.4) drape(frame, one.geometry, SEAT, { over: above ? 0.009 : 0, hem: frame.pants || above ? 0 : outfit.hem });
      keep(one.geometry);
    }
    outfits.set(key, outfit);
    const [oldest] = outfits.keys();
    if (outfits.size > KEPT) {
      for (const { geometry, material } of outfits.get(oldest).pieces) { geometry.dispose(); material.dispose(); } // まだ着ている子がいても、次に描くときに送り直されるだけ
      outfits.delete(oldest);
    }
  }
  return outfits.get(key);
}

/** セーブデータのキャラが、だれで、何を着ているか。知らない名前なら、基本に戻す。 */
export const whoOf = (def) => (CAST[def.who] ? def.who : DEFAULT_WHO);
export const outfitSaved = (def) => def.outfits?.[whoOf(def)] ?? CAST[whoOf(def)].outfit; // まだ選んでいなければ、その子のはじめの服

/** その子が下にはくもの。'skirt' | 'pants' */
export const bottomOf = (who) => CAST[who].bottom ?? 'skirt';
/** 服だけの部品（ワードローブの絵に使う）。 */
export const clothesOf = (who, saved) => outfitOf(who, modelOf(who).userData.frame, saved).pieces;

export function buildCharacter(def, { own = false } = {}) {
  const who = whoOf(def);
  const model = modelOf(who, own);
  const { frame, headY, earRoot, tailRoot, face } = model.userData;
  const accent = accentOf(outfitSaved(def), frame.bottom);

  const HAND = -(frame.arm.long + 0.003) * SIZE; // 肩から手のまんなかまで

  const root = new THREE.Group();
  root.name = `character:${def.id}`;
  root.rotation.order = 'YXZ'; // 向き（y）を決めてから、寝かせる（x）・ゆらす（z）

  const group = (parent, position = [0, 0, 0]) => {
    const one = new THREE.Group();
    one.position.set(...position);
    parent.add(one);
    return one;
  };
  /** 見本の中の場所 → 原点（おしり）から見た場所 */
  const place = ([x, y, z]) => [x * SIZE, (y - SEAT) * SIZE, z * SIZE];
  /** 見本の部品を、関節に取りつける入れ物。rest = 見本の中での、その関節の場所と向き */
  const holder = (joint, rest) => {
    const one = group(joint);
    one.matrixAutoUpdate = false;
    one.matrix.makeScale(SIZE, SIZE, SIZE).multiply(rest.clone().invert());
    return one;
  };
  const move = (position) => new THREE.Matrix4().setPosition(...position);

  // ---- 関節：上半身（胴・頭・腕・しっぽ）と、足
  const lean = group(root); // 上半身の前かがみ
  const torso = group(lean); // 胴：呼吸でふくらむ
  const head = group(lean, place([0, headY, 0]));
  const tail = group(lean, place(tailRoot));
  const arms = {};
  const hands = {}; // 手に持つものは、ここにつける（腕がのびても、いっしょに動く）
  const stretch = {};
  const legs = {};
  const hems = {}; // ズボンの足の布。足より少しひかえめに動く（settle）
  const ears = {};
  const hold = { body: holder(torso, move([0, SEAT, 0])), head: holder(head, move([0, headY, 0])), tail: holder(tail, move(tailRoot)) };
  for (const [side, tag, s] of [['right', 'R', -1], ['left', 'L', 1]]) {
    const rest = shoulderMatrix(frame, s);
    const shoulder = new THREE.Vector3().setFromMatrixPosition(rest).toArray();
    arms[side] = group(lean, place(shoulder));
    arms[side].rotation.order = 'YXZ';
    stretch[side] = group(arms[side]);
    hands[side] = group(arms[side], [0, HAND, 0]);
    hold[`arm${tag}`] = holder(stretch[side], rest);
    const hip = hipJoint(frame, s);
    legs[side] = group(root, place(hip));
    hold[`leg${tag}`] = holder(legs[side], move(hip));
    hems[side] = group(root);
    hold[`hem${tag}`] = holder(hems[side], move(hip));
    const ear = [earRoot[0] * s, earRoot[1], earRoot[2]];
    ears[side] = group(head, ear.map((v) => v * SIZE));
    hold[`ear${tag}`] = holder(ears[side], move([ear[0], ear[1] + headY, ear[2]]));
  }

  // ---- 体と服
  /** 腰・右足・左足といっしょに曲がる布（ズボン）。hold の入れ物が「見本の中の場所 → いまの場所」を持っているので、そのまま関節として使う */
  const jointed = (geometry, material) => {
    const bones = [hold.body, hold.hemR, hold.hemL];
    const mesh = new THREE.SkinnedMesh(geometry, material);
    mesh.bind(new THREE.Skeleton(bones, bones.map(() => new THREE.Matrix4())), new THREE.Matrix4());
    return mesh;
  };
  const put = (joint, geometry, material, position = [0, 0, 0], shade = true) => {
    const mesh = geometry.userData.jointed ? jointed(geometry, material) : new THREE.Mesh(geometry, material);
    mesh.position.set(...position);
    mesh.castShadow = true;
    mesh.receiveShadow = shade;
    mesh.frustumCulled = false;
    hold[joint].add(mesh);
    return mesh;
  };
  const named = {};
  const tails = [];
  for (const one of model.children) {
    const mesh = put(one.userData.joint, one.geometry, one.material, one.position.toArray(), false);
    if (one.userData.joint === 'tail') tails.push({ mesh, root: one.userData.root });
    if (one.userData.halo) mesh.castShadow = false; // もふもふの毛先の層は、影を落とさない
    if (one.name) (named[one.name] ??= []).push(mesh);
  }
  const outfit = outfitOf(who, frame, outfitSaved(def));
  const skirts = []; // 座ると形が変わる布
  for (const { joint, geometry, material } of outfit.pieces) {
    const mesh = put(joint, geometry, material, undefined, false);
    if (geometry.morphAttributes.position) skirts.push(mesh);
  }
  for (const { mesh, root: base } of tails) mesh.position.set(mesh.position.x, tailDrop(outfit.hem, base), mesh.position.z + tailTuck(outfit.pieces, base));
  for (const one of named.torso) one.visible = outfit.belly || !outfit.pieces.some(({ still }) => still); // ズボンのときは、服の中の胴を隠す（おなかが見える服は別）

  // ---- ペン（右手）
  const pen = new THREE.Group();
  const shaft = cyl(0.012, 0.012, 0.17, '#f2c14e', 5);
  shaft.rotation.x = Math.PI / 2;
  const tip = cone(0.012, 0.035, INK, 5);
  tip.rotation.x = -Math.PI / 2;
  pen.add(shaft, at(tip, 0, 0, -0.1));
  pen.position.set(0.015, -0.015, 0.058);
  pen.rotation.x = 0.25;
  hands.right.add(pen);

  const wearing = accessoryOf(def, who); // 小物は子ごと（前は1つを全員で共有していて、全員についた）
  const accessory = buildAccessory(wearing, { who, size: SIZE, color: def.accessoryColors?.[wearing] ?? (wearing === 'glasses' ? GLASSES_COLOR : accent), heads: [...named.head, ...(named.hair ?? [])].map((one) => one.geometry), bun: named.bun });
  if (accessory) head.add(accessory);

  // ---------------------------------------------------------------- 動きのあとの整え
  const way = new THREE.Vector3();
  const armZ = arms.right.position.z;
  const hipZ = legs.right.position.z;
  const last = new THREE.Vector3();
  const now = new THREE.Vector3();
  const speed = new THREE.Vector3();
  const tailLift = model.userData.tailHole ? 0 : 0.35; // くまの丸いしっぽだけ、座ると持ち上げる（座面に埋まらないように）
  const sway = { x: 0, vx: 0, y: 0, vy: 0 }; // 耳としっぽの、遅れてついてくる揺れ
  const loose = CAST[who].loose ?? 0.25;
  const bend = { amount: 0 }; // 腕を曲げている量（ひじがないので、短くして見せる）。布団を胸まで引くとき
  const curl = { goal: 0, amount: 0 }; // しっぽを体の横へ回している量（背もたれや壁のある席。goal を life.js が決める）
  const flat = { amount: 0 }; // 布団の下で、体を平たくする量（life.js）
  let started = false;
  let time = Math.random() * 10;
  function settle(dt) {
    time += dt;
    // 足：座ると前へ出る。布は、その上にのる。
    let sit = 0;
    for (const side of ['right', 'left']) {
      const folded = clamp(-legs[side].rotation.x / -LEGS.sit, 0, 1);
      legs[side].position.z = hipZ + frame.leg.ahead * SIZE * smoothstep(folded, 0.4, 1);
      sit += smoothstep(folded, 0.3, 1) / 2;
      // ズボン：歩くときは、布が足の半分だけついてくる（いっしょに振ると、すそが大きくかたむく）。座るときは、足と同じ向きになる
      hems[side].position.copy(legs[side].position);
      hems[side].scale.copy(legs[side].scale);
      hems[side].rotation.x = legs[side].rotation.x * (0.5 + 0.5 * smoothstep(folded, 0.35, 0.8));
      // 腕：前や上へ上げるほど、少しのびる。肩も少し前へ出る。
      way.copy(DOWN).applyQuaternion(arms[side].quaternion);
      const raised = smoothstep(Math.max(way.z, way.y + 0.55), 0.35, 0.95);
      const long = (1 + REACH * raised) * (1 - 0.5 * bend.amount);
      stretch[side].scale.y = long;
      hands[side].position.y = HAND * long;
      arms[side].position.z = armZ + 0.03 * raised + frame.arm.ahead * SIZE * smoothstep(way.z, 0.15, 0.6);
    }
    for (const one of skirts) one.morphTargetInfluences[0] = sit;

    // 耳としっぽ：頭が動くと、少し遅れて揺れる。
    head.getWorldPosition(now);
    if (!started || now.distanceTo(last) > 0.4) { last.copy(now); started = true; }
    speed.copy(now).sub(last).divideScalar(Math.max(dt, 0.004));
    last.copy(now);
    const pull = (key, v, goal) => {
      const step = Math.min(dt, 0.04);
      sway[v] += ((goal - sway[key]) * 130 - sway[v] * 13) * step;
      sway[key] = clamp(sway[key] + sway[v] * step, -0.3, 0.3);
    };
    pull('y', 'vy', clamp(-speed.y * 1.1, -0.25, 0.25));
    pull('x', 'vx', clamp(-Math.hypot(speed.x, speed.z) * 0.35, -0.2, 0.2));
    ears.left.rotation.set(sway.x * loose, 0, sway.y * loose);
    ears.right.rotation.set(sway.x * loose, 0, -sway.y * loose);
    const walk = Math.min(1, Math.hypot(speed.x, speed.z) * 2.5);
    curl.amount = dt ? curl.amount + (curl.goal - curl.amount) * (1 - Math.exp(-dt * 6)) : curl.goal;
    const side = model.userData.tailHole ? -1.3 * smoothstep(curl.amount, 0, 1) : 0;
    tail.rotation.set(tailLift * sit - 0.1 * walk, side + 0.07 * Math.sin(time * 1.3) + 0.16 * walk * Math.sin(time * 6.5), 0);
  }
  for (const [side, s] of [['right', -1], ['left', 1]]) arms[side].rotation.set(-0.08, 0, s * frame.arm.open);

  const eyes = { open: 1 }; // 目の開き具合。idle.js・actions.js・life.js が決め、face.js が絵にする
  return {
    root,
    who,
    look: { outfit: accent },
    keepEyes: Boolean(CAST[who].keepEyes), // 夜も、眠たげに目を細めない（むぎ。ユーザー）
    armOpen: frame.arm.open, // 腕を下ろしたとき、体から開く角度
    front: (height) => frontAt(frame, height / SIZE + SEAT) * SIZE, // その高さ（おしりから測る）での、おなかの前の面
    armLap: frame.arm.lap, // 座って手を置くときの、腕の上げ方
    face: createFace(face, eyes),
    settle,
    parts: { lean, torso, head, eyes, ears, tail, accessory, arms, hands, legs, pen, bend, flat, curl },
  };
}
