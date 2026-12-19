// キャラの暮らし：どこにいて、何をしているかを決める。
//   ふだん                      → 部屋を歩き回り、立ち止まり、座れる家具（ソファ・丸椅子・クッション・ベッド）に座る
//                                  窓の外・本棚・植物を眺めに行く
//   タイマーの集中が始まったら  → 机と椅子のセットがあれば、その椅子まで歩いて座り、机に向かう（しぐさは actions.js）
//   休憩・一時停止・終了        → 机で少し間をおいてから立ち上がり、また歩き回る
//   セットがない                → 集中中も歩き回る
//   本棚を眺めたあと            → ときどき本を1冊かかえて、座れる場所で読む
//   ほかに自分からすること      → 植物に水をやる・床を掃く・体をほぐす
//   部屋の変化に気づく          → 動かした家具・新しい家具を見にいく（notice）。触れられたら、こちらを見る（greet）
//   夜                          → 眠そうにして、あくびをし、ベッドがあれば布団に入って眠る（昼も、たまに昼寝）
//                                  集中が始まったら起きる。集中と休憩のあいだは、新しく眠りにいかない
// 行動が急に切り替わると機械のように見えるので、動きだす前に、行き先を見て少し迷う（mullOver）。
//
// 歩く道は、床のマス目（furniture/grid.js）で探す。家具のあるマスは通らない。
// 座るとき：席の手前まで歩く → その場で後ろを向く → 少しかがむ → 小さく後ろへ跳んで腰かける → 落ち着く。
// 立つとき：前へかがむ → 席の前へ降りる → 体を起こす。（足が短く、座面のほうが高いので、よじ登るかわりに小さく跳ぶ）
// 体の動かし方：足は毎回ここで決める。腕・頭は、座っているあいだは actions.js、立っているあいだはここで決める。
import * as THREE from 'three';
import { CELL, footprint } from '../furniture/grid.js';
import { CATALOG } from '../furniture/catalog.js';
import { LEGS, STAND_HEIGHT, HIP_HEIGHT } from './build.js';
import { createActor } from './actions.js';
import { CAN_TIP, createProps } from './props.js';

const WALK_SPEED = 0.42; // 1秒に進む長さ
const TURN_SPEED = 4.2; // 歩きながら向きを変える速さの上限（ラジアン／秒）
const STEP = 0.17; // 1歩の長さ
const SWING = 0.44; // 足を振る角度（1歩の長さと合わせて、床の上ですべらないようにする）
const LIFT = 0.028; // 歩くとき、前へ出す足を持ち上げる高さ
const LIE_TILT = -Math.PI / 2 + 0.2; // あおむけの傾き（枕のぶん、頭が少し高い）
const SEAT_GAP = 0.17; // 座る前に立つ場所：家具のふちから、これだけ手前
const WALL_GAP = 0.37; // 壁ぎわを歩くとき、壁からこれだけ離れる（頭が壁に入らないように）
const VIEW_GAP = { shelf: 0.32, lowshelf: 0.34, plant: 0.42, low: 0.2, fish: 0.26, fire: 0.36, hearth: 0.34, closet: 0.47 }; // 眺めるときに立つ場所：家具のふちからの距離
const rand = (min, max) => min + Math.random() * (max - min);
const armPose = (x, y, z) => new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, z, 'YXZ'));
const ease = (t) => t * t * (3 - 2 * t);
/** 角度 a を b へ、近いほうの回り方で近づける。 */
function turnToward(a, b, amount) {
  const diff = Math.atan2(Math.sin(b - a), Math.cos(b - a));
  return a + diff * amount;
}

// 腕の形。跳ぶ前に後ろへ引く、跳んでいるあいだ横へ広げる。
const ARMS_BACK = { right: armPose(0.4, 0, -0.5), left: armPose(0.4, 0, 0.5) };
const ARM_REACH = armPose(-1.75, 0.1, 0); // 前の本へ手をのばす（右手）
const ARMS_OVER = { right: armPose(-1.62, -0.5, 0), left: armPose(-1.62, 0.5, 0) }; // 机の上で、手を左右へよける
const ARMS_SLEEP = { right: armPose(0.12, 0, -0.12), left: armPose(0.12, 0, 0.12) };
const SIT_DOWN = 0.105; // あおむけの高さから、マットレスに座る高さまで
const SCOOT = 0.49; // 布団に入る前は、これだけ枕のほうに座る
const ARMS_RIM = { right: armPose(-0.42, 0, -0.1), left: armPose(-0.42, 0, 0.1) }; // おしりの前の、布団のふちをつかむ
const ARMS_PUSH = { right: armPose(-1.0, 0, -0.06), left: armPose(-1.0, 0, 0.06) }; // ふちを、足先のほうへめくる
const ARMS_BELLY = { right: armPose(-0.5, 0, -0.16), left: armPose(-0.5, 0, 0.16) }; // 横になりながら、おなかの上でふちを持つ
const ARMS_CHIN = { right: armPose(-1.9, 0.1, 0), left: armPose(-1.9, -0.1, 0) }; // あおむけで、ふちを胸の上まで引く
const ARM_YAWN = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, -1, 0), new THREE.Vector3(0.25, 0.22, 0.36).normalize()); // 口もとへ（右手）
const ARMS_LIFT = { right: armPose(-0.95, 0.12, 0), left: armPose(-0.95, -0.12, 0) }; // こたつ布団のすそを持ち上げる
const ARMS_NAP = { right: armPose(-1.36, 0.5, 0), left: armPose(-1.36, -0.5, 0) }; // こたつの上で、腕を組むように重ねる
const ARMS_OUT = { right: armPose(-0.3, 0, -0.85), left: armPose(-0.3, 0, 0.85) };
const ARM_LOW = armPose(-0.95, 0.1, 0); // 低い棚の本へ手をのばす（右手）
const ARM_HAIR = armPose(-2.35, 0.5, 0.2); // 頭に手をやる（右手）
const ARM_HUG = armPose(-1.12, -0.5, 0); // 本をかかえる（左手）
const setArms = (goal, pose) => {
  goal.right.copy(pose.right);
  goal.left.copy(pose.left);
};

/**
 * @param character buildCharacter の返り値
 * @param def       セーブデータのキャラ（activity = 作業パターン、seatId = いつもの椅子）
 * @param furniture placeFurniture の返り値
 * @param room      部屋の大きさ { w, d }
 * @param view      部屋の窓 { x, w }（奥の壁にある）
 * @param items     セーブデータの家具リスト
 * @param hour      いまの時刻（0〜24）を返す関数
 * @param pace      動きの間隔の倍率を返す関数（大きいほど、ゆったり）
 * @param from      作り直す前にいた場所（where() の返り値）。あれば、そこから続ける
 */
export function createLife(character, { def, furniture, room, view, items, pace = () => 1, hour = () => 12, from = null }) {
  const { root, parts, face } = character;
  const props = createProps(character);
  const { lean, head, eyes, accessory, arms, legs, pen } = parts;
  const ARMS_DOWN = { right: armPose(-0.08, 0, -character.armOpen), left: armPose(-0.08, 0, character.armOpen) }; // 体の横に下ろす（開き方は体つきで違う）
  const ARMS_LAP = { right: armPose(-character.armLap, 0.08, 0), left: armPose(-character.armLap, -0.08, 0) }; // ひざ（くまは、おなか）に手を置く

  // ---- 水やり：じょうろの先を、鉢の上（カタログの water = { r: 鉢のまんなかからの距離, y: 床からの高さ }）へ持っていく。
  // 腕は曲がらないので、先の高さは腕の上げ方で、鉢までの距離は立つ場所で合わせる（前は、鉢のふちに横から刺さっていた）。
  const POUR = -0.75; // 注ぐときの、じょうろの先の向き（水平より下向き）
  const CARRY = 0.08; // 注ぐ前とあと（こぼれないように、少し上向き）
  const WATER_YAW = 0.2; // 腕を少し内へ向けて、じょうろを体のまんなかの前に
  const WATER_LEAN = 0.11;
  const DOWN = new THREE.Vector3(0, -1, 0);
  const armWay = new THREE.Vector3();
  /** 右腕を、いま前へどれだけ上げているか（0 = 下ろしている、π/2 = 水平） */
  const armRaise = () => {
    armWay.copy(DOWN).applyQuaternion(arms.right.quaternion);
    return Math.atan2(Math.hypot(armWay.x, armWay.z), -armWay.y);
  };
  // 腕の上げ方ごとの、注いでいるときのじょうろの先の場所（体のまんなかから前へ f、床から高さ y）。体つきで違うので、はじめに測っておく。
  const pourTable = (() => {
    const keep = { arm: arms.right.quaternion.clone(), lean: lean.rotation.x, can: props.can.rotation.x };
    const tip = new THREE.Vector3();
    const table = [];
    for (let a = 0.6; a <= 2.05; a += 0.05) {
      arms.right.quaternion.copy(armPose(-a, WATER_YAW, 0));
      lean.rotation.x = WATER_LEAN;
      props.can.rotation.x = a - POUR;
      character.settle(0); // 腕を上げると、少しのびる
      root.updateWorldMatrix(true, true);
      root.worldToLocal(props.can.localToWorld(tip.copy(CAN_TIP)));
      table.push({ a, f: tip.z, y: tip.y + STAND_HEIGHT });
    }
    arms.right.quaternion.copy(keep.arm);
    lean.rotation.x = keep.lean;
    props.can.rotation.x = keep.can;
    character.settle(0);
    return table;
  })();
  /** じょうろの先を高さ y に持っていくときの、腕の上げ方 a と、体のまんなかから先までの距離 f。 */
  function pourReach(y) {
    const i = Math.max(1, pourTable.findIndex((one) => one.y >= y));
    const [low, high] = i < 0 ? pourTable.slice(-2) : [pourTable[i - 1], pourTable[i]];
    const k = Math.min(1, Math.max(0, (y - low.y) / (high.y - low.y || 1)));
    return { a: low.a + (high.a - low.a) * k, f: low.f + (high.f - low.f) * k };
  }
  let pouring = null; // いまの水やり { a }

  let mode = 'rest';
  let actor = null;
  let place = ''; // 'desk' = 机に向かっている　'roam' = 歩き回っている
  let set = null; // いま使っている「机と椅子のセット」
  let available = null; // 部屋にある「机と椅子のセット」（なければ null）
  let leaveTimer = 0; // 集中が終わってから、机を離れるまでの残り時間
  /** 机へ向かうべきか：集中中で、セットがある。 */
  const wantDesk = () => mode === 'work' && Boolean(available);

  // ---- 歩き回るときの状態
  let phase = 'stand'; // 'stand' 立ち止まる | 'walk' 歩く | 'move' 座る・立つの途中 | 'sit' 座っている
  let timer = 0;
  let path = [];
  let goalSeat = null; // これから座る場所 { seat, facing, spot }（spot = 座る前に立つ場所）
  let seated = null; // いま座っている場所
  let lastSeatId = null;
  let goalSight = null; // これから眺めるもの { kind, facing }
  let lastSightId = null;
  let stride = 0;
  let walking = 0; // 歩きの動きの強さ（0〜1）
  let lookYaw = 0;
  let stages = []; // 座る・立つの動作を、順番に並べたもの [{ duration, begin?, tick(t, pose), end? }]
  let stageTime = 0;
  let sleeping = null; // 寝ているベッド { itemId, seat, spot }（布団に入ってから、出るまで）
  let grip = 0; // 布団のふちを手で持っている強さ（0〜1）
  let covered = 0; // 布団の中に入っている量（0〜1）
  const handSpot = new THREE.Vector3();
  const otherHand = new THREE.Vector3();
  let sleepTime = 0;
  let awake = rand(20, 60); // あと何秒は、眠りにいかないか
  let lids = 1; // まぶたの開き具合（1 = ふつう）
  let lidGoal = 1;
  let mull = null; // 歩きだす前の、迷っている間 { left, total, x, z, doubt, side }
  let curiosity = null; // 気になっている家具の id
  let carrying = false; // 本をかかえている
  let againstWall = false; // 壁を背にして座っている
  let reading = false; // 席で本を読んでいる
  let atTable = false; // 机やちゃぶ台に向かって座っている（手は、台の上をよけて動かす）
  let greeting = 0; // こちらを見ている残り時間
  let greetAmount = 0;
  let greetYaw = 0;
  let lastChore = '';
  let napping = 0; // こたつでうとうとしている量（0〜1）
  let napAt = 0; // 残り時間がこれより少なくなったら、うとうとする
  let rocking = 0; // ゆり椅子のゆれの大きさ（0〜1）
  let rockTime = 0;
  let rocker = null; // ゆれているゆり椅子
  const headAim = { x: 0, y: 0, down: 0, side: 0 }; // 見たいほう（目線に使う）
  const liftGoal = { right: 0, left: 0 };
  const legGoal = { right: LEGS.sit, left: LEGS.sit };
  /** 眠さ（0〜1）。夜10時から朝5時までは 1、その前後1時間は半分。 */
  function sleepiness() {
    const h = hour();
    if (h >= 22 || h < 5) return 1;
    return h >= 21 || h < 6 ? 0.5 : 0;
  }
  const armGoal = { right: new THREE.Quaternion(), left: new THREE.Quaternion() };

  // ---------------------------------------------------------------- マス目
  function readGrid() {
    const nx = Math.round(room.w / CELL);
    const nz = Math.round(room.d / CELL);
    const blocked = new Uint8Array(nx * nz);
    for (const item of items) {
      const kind = CATALOG[item.type];
      if (!kind || item.stored || kind.layer === 'floor' || kind.wall) continue; // 敷きものの上は歩ける。壁に掛けたものは、じゃまにならない
      const [w, d] = footprint(item);
      const x0 = Math.round((item.x - (w * CELL) / 2 + room.w / 2) / CELL);
      const z0 = Math.round((item.z - (d * CELL) / 2 + room.d / 2) / CELL);
      for (let i = 0; i < w; i++) {
        for (let j = 0; j < d; j++) {
          const cx = x0 + i;
          const cz = z0 + j;
          if (cx >= 0 && cx < nx && cz >= 0 && cz < nz) blocked[cx + cz * nx] = 1;
        }
      }
    }
    return { nx, nz, blocked };
  }
  const clamp = (n, max) => Math.min(max, Math.max(0, n));
  const cellAt = (grid, x, z) => clamp(Math.floor((x + room.w / 2) / CELL), grid.nx - 1)
    + clamp(Math.floor((z + room.d / 2) / CELL), grid.nz - 1) * grid.nx;
  const centerOf = (grid, index) => ({
    x: -room.w / 2 + ((index % grid.nx) + 0.5) * CELL,
    z: -room.d / 2 + (Math.floor(index / grid.nx) + 0.5) * CELL,
  });

  /** そのマスで立つ場所。ふつうはマスのまんなか、壁ぎわのマスでは少し内側。 */
  const within = (n, size) => Math.min(size / 2 - WALL_GAP, Math.max(-size / 2 + WALL_GAP, n));
  const inside = (spot) => ({ x: within(spot.x, room.w), z: within(spot.z, room.d) });
  const standAt = (grid, index) => inside(centerOf(grid, index));

  /** start から歩いて行けるマスを調べる。返り値は「1つ前のマス」の表（行けないマスは -1）。 */
  function flood(grid, start) {
    const { nx, nz, blocked } = grid;
    const prev = new Int32Array(nx * nz).fill(-1);
    prev[start] = start;
    const queue = [start];
    for (let head = 0; head < queue.length; head++) {
      const at = queue[head];
      const cx = at % nx;
      const cz = Math.floor(at / nx);
      for (let dz = -1; dz <= 1; dz++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (!dx && !dz) continue;
          const x = cx + dx;
          const z = cz + dz;
          if (x < 0 || x >= nx || z < 0 || z >= nz) continue;
          const next = x + z * nx;
          if (blocked[next] || prev[next] !== -1) continue;
          // ななめに進むときは、角の家具をすり抜けないようにする。
          if (dx && dz && (blocked[cx + dx + cz * nx] || blocked[cx + (cz + dz) * nx])) continue;
          prev[next] = at;
          queue.push(next);
        }
      }
    }
    return prev;
  }
  function pathTo(grid, prev, start, target) {
    const points = [];
    for (let at = target; at !== start; at = prev[at]) points.unshift(standAt(grid, at));
    return points;
  }
  /** (x, z) にいちばん近い、あいているマス。なければ -1。 */
  function nearestFree(grid, x, z) {
    let best = -1;
    let bestDistance = Infinity;
    for (let index = 0; index < grid.blocked.length; index++) {
      if (grid.blocked[index]) continue;
      const c = centerOf(grid, index);
      const distance = Math.hypot(c.x - x, c.z - z);
      if (distance < bestDistance) {
        best = index;
        bestDistance = distance;
      }
    }
    return best;
  }

  /** その席（または眺めるもの）へ行くとき、どのマスから近づくか。行けなければ null。gap = 家具のふちからの距離 */
  function approachTo(seat, grid, prev, gap = SEAT_GAP) {
    const entry = furniture.byId.get(seat.itemId);
    if (!entry) return null;
    const [w, d] = footprint(entry.item);
    const x0 = Math.round((entry.item.x - (w * CELL) / 2 + room.w / 2) / CELL);
    const z0 = Math.round((entry.item.z - (d * CELL) / 2 + room.d / 2) / CELL);
    const front = { x: Math.sin(seat.rot), z: Math.cos(seat.rot) };
    const want = seat.any
      ? { x: root.position.x, z: root.position.z } // どの向きでもよい席は、いまいる側から
      : { x: seat.position.x + front.x * 0.7, z: seat.position.z + front.z * 0.7 };
    let best = null;
    let bestDistance = Infinity;
    for (let i = -1; i <= w; i++) {
      for (let j = -1; j <= d; j++) {
        const edgeX = i === -1 || i === w;
        const edgeZ = j === -1 || j === d;
        if (edgeX === edgeZ) continue; // 家具のとなり（角を除く）だけ
        const cx = x0 + i;
        const cz = z0 + j;
        if (cx < 0 || cx >= grid.nx || cz < 0 || cz >= grid.nz) continue;
        const index = cx + cz * grid.nx;
        if (grid.blocked[index] || prev[index] === -1) continue;
        const c = centerOf(grid, index);
        const dx = c.x - seat.position.x;
        const dz = c.z - seat.position.z;
        if (!seat.any && dx * front.x + dz * front.z < 0.2) continue; // 向きのある席は、正面から
        const distance = Math.hypot(c.x - want.x, c.z - want.z);
        if (distance < bestDistance) {
          bestDistance = distance;
          // 座る前に立つ場所：席の正面で、家具のふちの少し手前。
          const facing = seat.any ? Math.atan2(dx, dz) : seat.rot;
          const reach = dx * Math.sin(facing) + dz * Math.cos(facing) - CELL / 2 + gap;
          let spot = inside({ x: seat.position.x + Math.sin(facing) * reach, z: seat.position.z + Math.cos(facing) * reach });
          // 2マス幅の家具の正面は、ちょうどマスの境目になるので、そのマスのほうへわずかに寄せて確かめる
          if (cellAt(grid, spot.x + (c.x - spot.x) * 0.02, spot.z + (c.z - spot.z) * 0.02) !== index) spot = standAt(grid, index);
          best = { index, facing, spot };
        }
      }
    }
    return best;
  }

  // ---------------------------------------------------------------- 体の動かし方
  function setLegs(angle) {
    legGoal.right = legGoal.left = angle;
  }
  function snapLegs() {
    for (const side of ['right', 'left']) legs[side].rotation.x = legGoal[side];
  }

  /** 座る・立つの動作を、順番に始める。 */
  function play(list) {
    phase = 'move';
    path = [];
    stages = list;
    stageTime = 0;
    stages[0]?.begin?.();
  }

  /** 座ったまま toRot のほうへ向き直る。終わったら then を呼ぶ。hands = そのあいだの腕の形 */
  function swivelStage(toRot, then, hands = ARMS_LAP) {
    let fromRot = 0;
    let diff = 0;
    const stage = {
      duration: 0.3,
      begin() {
        fromRot = root.rotation.y;
        diff = Math.atan2(Math.sin(toRot - fromRot), Math.cos(toRot - fromRot));
        stage.duration = 0.15 + 0.5 * (Math.abs(diff) / Math.PI);
      },
      tick(t, pose) {
        root.rotation.y = fromRot + diff * ease(t);
        setLegs(LEGS.sit);
        pose.lean = 0.1;
        setArms(armGoal, hands);
      },
      end: then,
    };
    return stage;
  }

  /** その場で toRot のほうを向く。足を小さく踏みかえる。 */
  function turnStage(toRot, slow = 1) {
    let fromRot = 0;
    let diff = 0;
    const stage = {
      duration: 0.3,
      begin() {
        fromRot = root.rotation.y;
        diff = Math.atan2(Math.sin(toRot - fromRot), Math.cos(toRot - fromRot));
        stage.duration = slow * (0.2 + 0.5 * (Math.abs(diff) / Math.PI));
      },
      tick(t) {
        root.rotation.y = fromRot + diff * ease(t);
        const steps = Math.abs(diff) > 1.2 ? 2 : 1;
        const step = Math.sin(t * Math.PI * 2 * steps) * Math.min(1, Math.abs(diff));
        legGoal.left = -0.2 * step;
        legGoal.right = 0.2 * step;
        liftGoal.left = 0.5 * LIFT * Math.max(0, step);
        liftGoal.right = 0.5 * LIFT * Math.max(0, -step);
        root.position.y = STAND_HEIGHT + 0.008 * Math.abs(step);
      },
    };
    return stage;
  }
  function standStill(seconds) {
    phase = 'stand';
    stages = [];
    mull = null;
    props.hold(carrying ? 'book' : null);
    timer = seconds;
    lookYaw = rand(-0.55, 0.55);
    setLegs(LEGS.stand);
  }
  /** その席に座ったときに向く方向。こたつ（under）は、近づいた側の反対＝台のほう。 */
  const facingOf = (seat) => (seat.under ? seat.rot + Math.PI : seat.rot);
  const kotatsuOf = (seat) => (seat?.under ? furniture.byId.get(seat.itemId)?.object.userData.kotatsu ?? null : null);

  /**
   * こたつに入る・出る動き。k = 入り具合（0 = 席の外に立っている、1 = 足を入れて座っている）だけで姿勢が決まるので、出るときは逆から進める。
   * 足を前へ出しながら腰を下ろすあいだ、手で布団のすそを持ち上げている。
   */
  function kotatsuPose(seat, spot, k, pose) {
    const { smoothstep } = THREE.MathUtils;
    const down = smoothstep(k, 0.12, 0.72);
    const along = smoothstep(k, 0.3, 1);
    root.position.x = spot.x + (seat.position.x - spot.x) * along;
    root.position.z = spot.z + (seat.position.z - spot.z) * along;
    root.position.y = seat.position.y + (STAND_HEIGHT - seat.position.y) * Math.cos(down * Math.PI / 2);
    root.rotation.y = facingOf(seat);
    setLegs(LEGS.sit * down);
    snapLegs();
    pose.lean = 0.34 * Math.sin(Math.PI * Math.min(1, k * 1.25)) + 0.06 * k;
    pose.headX = 0.16 * Math.sin(Math.PI * k);
    setArms(armGoal, k < 0.82 ? ARMS_LIFT : ARMS_OVER);
    kotatsuOf(seat)?.guest(seat.side, smoothstep(k, 0.75, 1), smoothstep(k, 0.04, 0.3) * (1 - smoothstep(k, 0.72, 0.95)));
  }
  /** こたつのわきから、足を入れて座る。 */
  function slipIn(target) {
    const { seat } = target;
    const spot = { x: root.position.x, z: root.position.z };
    target.spot ??= spot;
    play([
      turnStage(facingOf(seat)),
      {
        duration: 1.7,
        begin() { kotatsuOf(seat)?.face(seat.side); },
        tick(t, pose) { kotatsuPose(seated.seat, spot, ease(t), pose); },
        end() {
          root.position.copy(seated.seat.position);
          if (target.study && wantDesk() && available.seatId === seat.id) {
            enterDesk(available);
            return;
          }
          settleIn();
        },
      },
    ]);
  }
  /** 座って落ち着く。 */
  function settleIn(rest = restFor(seated.seat)) {
    phase = 'sit';
    stages = [];
    seated.facing = root.rotation.y;
    timer = rand(14, 28) * pace() * (seated.seat.under ? 1.7 : 1); // こたつからは、なかなか出られない
    napAt = seated.seat.under && mode === 'rest' && !carrying && Math.random() < 0.35 + 0.4 * sleepiness() ? timer * rand(0.55, 0.75) : 0;
    settleAt(rest);
  }

  /** 席の前から、後ろを向いて腰かける。 */
  function sitOn(target) {
    seated = target;
    lastSeatId = target.seat.id;
    if (target.seat.under) {
      slipIn(target);
      return;
    }
    const from = new THREE.Vector3();
    const rise = target.seat.position.y - STAND_HEIGHT;
    const peak = Math.min(0.09, Math.max(0.02, 0.03 + rise * 0.25));
    play([
      turnStage(target.facing),
      { // 少しかがんで、ためる
        duration: rise > 0.05 ? 0.24 : 0.12,
        tick(t, pose) {
          setLegs(LEGS.stand);
          root.position.y = STAND_HEIGHT;
          pose.lean = 0.2;
          pose.headX = 0.08;
          setArms(armGoal, ARMS_BACK);
        },
      },
      { // 小さく後ろへ跳ぶ。先に上がり、あとから奥へ進む（座面のふちに、めり込まないように）
        duration: 0.5 + Math.max(0, rise) * 0.4,
        begin() { from.copy(root.position); },
        tick(t, pose) {
          const to = seated.seat.position;
          const along = t ** 1.5;
          const up = 1 - (1 - t) ** 2.2;
          root.position.x = from.x + (to.x - from.x) * along;
          root.position.z = from.z + (to.z - from.z) * along;
          root.position.y = from.y + (to.y - from.y) * up + peak * 4 * t * (1 - t);
          root.rotation.y = seated.facing;
          setLegs(LEGS.sit * ease(Math.min(1, t * 1.3)));
          pose.lean = -0.06;
          setArms(armGoal, ARMS_OUT);
        },
      },
      { // 座面に沈んで、落ち着く
        duration: 0.45,
        tick(t, pose) {
          const to = seated.seat.position;
          root.position.set(to.x, to.y - 0.04 * Math.sin(Math.PI * t) * (1 - t), to.z);
          root.rotation.y = seated.facing;
          setLegs(LEGS.sit);
          pose.lean = t < 0.5 ? 0.17 : 0.1;
          pose.headX = t < 0.5 ? 0.06 : 0;
          setArms(armGoal, ARMS_LAP);
        },
        end() {
          root.position.copy(seated.seat.position);
          if (target.study && wantDesk() && available.seatId === target.seat.id) {
            const desk = available;
            play([swivelStage(desk.rot, () => enterDesk(desk), ARMS_OVER)]); // 机のほうへ向き直って、勉強を始める
            return;
          }
          if (target.sleep && mode === 'rest') {
            lieDown(target);
            return;
          }
          const rest = restFor(seated.seat);
          const settle = () => settleIn(rest);
          const gap = rest ? Math.atan2(Math.sin(rest.rot - root.rotation.y), Math.cos(rest.rot - root.rotation.y)) : 0;
          if (Math.abs(gap) > 0.05) play([swivelStage(rest.rot, settle, rest.table ? ARMS_OVER : ARMS_LAP)]);
          else settle();
        },
      },
    ]);
  }

  /**
   * どの向きにも座れる席（丸椅子・クッション）で、腰かけたあとに向く方向。横から座っても、ここで向き直る。
   * 机やちゃぶ台が隣にあれば、そちら。壁ぎわなら、壁を背にする。どちらでもなければ null（座ったときの向きのまま）。
   * @returns {{ rot: number, table: boolean, set: object | null } | null}
   */
  function restFor(seat) {
    if (seat.under) return { rot: facingOf(seat), table: true, set: furniture.studySets().find((one) => one.seatId === seat.id) ?? null };
    if (!seat.any) return null;
    const desk = furniture.studySets().find((one) => one.seatId === seat.id);
    if (desk) return { rot: desk.rot, table: true, set: desk };
    const { x, z } = seat.position;
    if (!carrying) { // 本を読むときは、ひざの上でひらくので、台には向かわない
      let best = null;
      for (const { item, def: kind } of furniture.byId.values()) {
        if (!kind.facing) continue;
        const [w, d] = footprint(item);
        const dx = item.x - x;
        const dz = item.z - z;
        const gapX = Math.abs(dx) - (w * CELL) / 2;
        const gapZ = Math.abs(dz) - (d * CELL) / 2;
        const onX = gapX > 0 && gapX < 0.3 && gapZ < -0.01;
        const onZ = gapZ > 0 && gapZ < 0.3 && gapX < -0.01;
        if (!onX && !onZ) continue;
        const off = Math.abs(onX ? dz : dx); // 台のまんなかから、どれだけずれているか
        if (!best || off < best.off) best = { off, rot: onX ? Math.atan2(Math.sign(dx), 0) : Math.atan2(0, Math.sign(dz)), table: kind.facing === 'high', set: null };
      }
      if (best) return best;
    }
    const nx = x + room.w / 2 < 0.3 ? 1 : room.w / 2 - x < 0.3 ? -1 : 0;
    const nz = z + room.d / 2 < 0.3 ? 1 : room.d / 2 - z < 0.3 ? -1 : 0;
    if (!nx && !nz) return null;
    const grid = readGrid();
    for (const [ax, az] of [[nx, nz], [0, nz], [nx, 0]]) {
      if ((ax || az) && !grid.blocked[cellAt(grid, x + ax * CELL, z + az * CELL)]) return { rot: Math.atan2(ax, az), table: false, wall: true, set: null };
    }
    return null;
  }
  /** 座っている所の、すぐ後ろに背もたれや壁があるか（しっぽを横へ回す）。 */
  function backBlocked() {
    if (!seated || sleeping) return false;
    const kind = furniture.byId.get(seated.seat.itemId)?.def;
    return Boolean((kind?.backed || kind?.back) && kind.anchors?.seat) || (phase === 'sit' && againstWall);
  }
  /** 座って落ち着いたときのしぐさに切り替える。机なら、手を机に置く。 */
  function settleAt(rest) {
    kotatsuOf(seated?.seat)?.face(seated.seat.side);
    againstWall = Boolean(rest?.wall);
    atTable = Boolean(rest?.table);
    if (atTable) {
      actor.dispose();
      actor = createActor(character, { mug: rest.set?.mug, notebook: rest.set?.notebook, table: true, activity: 'study', pace });
      pen.visible = false;
      actor.setMode(mode === 'break' ? 'break' : 'rest');
    }
    actor.adopt();
    if (carrying) startReading(rest?.set);
  }

  /** 持ってきた本をひらいて読む。机（desk = 勉強のセット）に座っていれば机の上で、なければひざの上で。 */
  function startReading(desk = null) {
    carrying = false;
    reading = true;
    props.hold(null);
    actor.dispose();
    actor = createActor(character, { mug: desk?.mug, notebook: desk?.notebook, activity: 'reading', pace });
    pen.visible = false;
    actor.setMode('work');
    timer = rand(40, 80) * pace();
  }

  // ---------------------------------------------------------------- 眠る
  const bedOf = (id) => furniture.beds().find((one) => one.itemId === id);
  /** 眠っているときの布団。寝息で、ゆっくり上下する。 */
  function coverAsleep() {
    bedOf(sleeping.itemId)?.cover?.pose({ body: { hip: bedHip(), tilt: -LIE_TILT, amount: 1 }, breath: Math.sin(sleepTime * 1.65) });
    parts.flat.amount = 1;
  }
  const bedHip = () => bedOf(sleeping.itemId).cover.local(root.position).z;
  /** 眼鏡やベレー帽は、寝るときだけ外す（amount 0〜1 = どれだけ横になったか）。 */
  function tuck(amount) {
    if (accessory && accessory.userData.kind !== 'ribbon') accessory.visible = amount < 0.5;
  }
  /** 布団から出た・ベッドがなくなったとき：寝ていた印を消す。 */
  function clearSleep() {
    grip = 0;
    covered = 0;
    parts.flat.amount = 0;
    parts.bend.amount = 0;
    if (!sleeping) return;
    bedOf(sleeping.itemId)?.cover?.pose(); // 敷いてある形へ
    sleeping = null;
    tuck(0);
    root.rotation.x = 0;
    awake = rand(60, 150) * pace();
  }
  /** 布団の中の姿勢にする。 */
  function poseAsleep(bed) {
    root.position.copy(bed.position);
    root.rotation.set(LIE_TILT, bed.rot, 0);
    setLegs(LEGS.stand);
  }

  /**
   * 布団に入る動き（寝るときは順に、起きるときは逆から進める）。
   * 敷いてある布団のふちを手でめくり、足をすべりこませて横になり、同じふちを胸まで引く。ふちは、いつも手についていく。
   * どの段も、進みぐあい k（0〜1）だけで姿勢が決まる。
   */
  function beddingStages() {
    const bed = () => bedOf(sleeping.itemId);
    /** back = 枕のほうへ下がった長さ、tilt = 倒れ方（0〜1）。足は、倒れてもベッドと平らなまま */
    const body = (back, tilt, raise = 0) => {
      const now = bed();
      root.position.copy(now.position);
      root.position.x -= Math.sin(now.rot) * back;
      root.position.z -= Math.cos(now.rot) * back;
      root.position.y -= SIT_DOWN * (1 - tilt);
      root.rotation.set(LIE_TILT * tilt, now.rot, 0);
      setLegs(LEGS.sit * (1 - tilt) - raise);
      parts.flat.amount = tilt;
    };
    const reach = (k, from, to) => { for (const side of ['right', 'left']) armGoal[side].slerpQuaternions(from[side], to[side], k); };
    const { smoothstep } = THREE.MathUtils;
    return [
      { // ふちに手をのばして、つかむ
        duration: 0.7,
        tick(k, pose) {
          body(SCOOT, 0);
          pose.lean = 0.08 + 0.1 * k;
          pose.headX = 0.2 * k;
          reach(k, ARMS_LAP, ARMS_RIM);
          grip = smoothstep(k, 0.7, 1);
          covered = 0;
          lidGoal = 0.6;
        },
      },
      { // 足を少し上げて、ふちを足先のほうへめくる
        duration: 1.1,
        tick(k, pose) {
          body(SCOOT, 0, 0.5 * smoothstep(k, 0, 0.5));
          pose.lean = 0.18 + 0.42 * k;
          pose.headX = 0.2;
          reach(k, ARMS_RIM, ARMS_PUSH);
          grip = 1;
          covered = 0;
          lidGoal = 0.6;
        },
      },
      { // めくった所へ足を入れ、すべりこみながら横になる
        duration: 2.0,
        tick(k, pose) {
          const down = smoothstep(k, 0.22, 1);
          body(SCOOT * (1 - smoothstep(k, 0.05, 0.9)), down, 0.5 * (1 - smoothstep(k, 0, 0.3)));
          pose.lean = 0.6 * (1 - smoothstep(k, 0, 0.6));
          pose.headX = 0.2 - 0.14 * down;
          reach(k, ARMS_PUSH, ARMS_BELLY);
          grip = 1;
          covered = smoothstep(k, 0.02, 0.2);
          tuck(down);
          lidGoal = 0.55;
        },
      },
      { // ふちを、おなかから胸まで引き上げる
        duration: 1.1,
        tick(k, pose) {
          body(0, 1);
          pose.lean = 0;
          pose.headX = 0.06 + 0.06 * Math.sin(Math.PI * k);
          reach(k, ARMS_BELLY, ARMS_CHIN);
          parts.bend.amount = smoothstep(k, 0, 0.5);
          grip = 1;
          covered = 1;
          lidGoal = 0.45;
        },
      },
      { // 手を布団の中へしまう
        duration: 0.9,
        tick(k, pose) {
          body(0, 1);
          pose.lean = 0;
          pose.headX = 0.04;
          reach(k, ARMS_CHIN, ARMS_SLEEP);
          parts.bend.amount = 1 - k;
          grip = 1 - smoothstep(k, 0, 0.6);
          covered = 1;
          lidGoal = k < 0.5 ? 0.4 : 0.08;
        },
      },
    ];
  }

  /** ふちに腰かけたところから、足をベッドに上げ、自分の手で布団をかけて、横になる。 */
  function lieDown(target) {
    const bed = bedOf(target.seat.itemId);
    if (!bed) return;
    sleeping = { itemId: bed.itemId, seat: target.seat, spot: target.spot };
    seated = null;
    sleepTime = 0;
    const from = root.position.clone();
    const fromRot = root.rotation.y;
    const stages = beddingStages().map((one) => ({ duration: one.duration, tick: (t, pose) => one.tick(ease(t), pose) }));
    stages[stages.length - 1].end = () => {
      grip = 0;
      phase = 'sleep';
      timer = (sleepiness() ? rand(150, 320) : rand(45, 90)) * Math.sqrt(pace());
    };
    play([
      { // おしりをずらしながら、枕を背にして、足もとのほうへ向く
        duration: 1.5,
        tick(t, pose) {
          const now = bedOf(sleeping.itemId);
          const k = ease(t);
          root.position.lerpVectors(from, pillowSide(now), k);
          root.position.y = from.y + (now.position.y - SIT_DOWN - from.y) * k + 0.05 * Math.abs(Math.sin(t * Math.PI * 2));
          root.rotation.y = turnToward(fromRot, now.rot, k);
          setLegs(LEGS.sit);
          pose.lean = 0.08;
          setArms(armGoal, ARMS_LAP);
          lidGoal = 0.55;
        },
      },
      ...stages,
    ]);
  }
  /** 布団に入る前後に座る、枕側の場所。 */
  const pillowSide = (bed) => new THREE.Vector3(-Math.sin(bed.rot), 0, -Math.cos(bed.rot)).multiplyScalar(SCOOT).add(bed.position).setY(bed.position.y - SIT_DOWN);

  /** 目を覚まし、布団を手でめくって起き上がり、ベッドのふちから降りる。hurry = 集中が始まったとき */
  function wakeUp(hurry) {
    const bed = bedOf(sleeping.itemId);
    const seat = furniture.seats().find((one) => one.id === sleeping.seat.id);
    if (!bed || !seat) {
      standUp();
      return;
    }
    const spot = sleeping.spot;
    const speed = hurry ? 0.6 : 0.9;
    const start = pillowSide(bed);
    play([
      ...beddingStages().reverse().map((one) => ({
        duration: one.duration * speed,
        tick(t, pose) {
          one.tick(ease(1 - t), pose);
          lidGoal = 0.6;
        },
      })),
      ...(hurry ? [] : [yawnStage(true)]),
      { // ふちへ向き直る
        duration: 1.2 * speed,
        tick(t, pose) {
          const k = ease(t);
          root.position.lerpVectors(start, seat.position, k);
          root.position.y += 0.05 * Math.abs(Math.sin(t * Math.PI * 2));
          root.rotation.y = turnToward(bed.rot, seat.rot, k);
          setLegs(LEGS.sit);
          pose.lean = 0.08;
          setArms(armGoal, ARMS_LAP);
        },
        end() {
          clearSleep();
          root.position.copy(seat.position);
          seated = { seat, facing: seat.rot, spot };
          standUp();
        },
      },
    ]);
  }

  /** 布団のふちを、手の場所に合わせる。手を放しているあいだは、敷いてある（かけ終わった）場所に落ち着く。 */
  function holdCover() {
    const cover = sleeping && phase === 'move' ? bedOf(sleeping.itemId)?.cover : null;
    if (!cover) return;
    const { right, left } = parts.hands;
    right.getWorldPosition(handSpot);
    handSpot.add(left.getWorldPosition(otherHand)).multiplyScalar(0.5);
    const { y, z } = cover.local(handSpot);
    const tilt = -root.rotation.x;
    const body = { hip: bedHip(), tilt, amount: covered };
    cover.pose({
      rim: cover.head + (Math.max(z - 0.01, cover.head) - cover.head) * grip,
      lift: grip > 0 ? (y + 0.032) * grip : null, // 手の厚みのぶん上げる（手先が布の表へ突き抜けないように）
      body,
    });
  }

  /** あくび：少し上を向いて目を閉じ、手を口もとへ。 */
  function yawnStage(sitting = false) {
    return {
      duration: 2.8,
      loose: !sitting, // 立っているときは、集中が始まったら途中でやめてよい
      tick(t, pose) {
        const open = Math.sin(Math.PI * Math.min(1, Math.max(0, (t - 0.12) / 0.7))) ** 0.7 || 0;
        setLegs(sitting ? LEGS.sit : LEGS.stand);
        pose.headX = -0.24 * open;
        pose.lean = 0.02 - 0.05 * open;
        setArms(armGoal, sitting ? ARMS_LAP : ARMS_DOWN);
        if (t > 0.14 && t < 0.8) armGoal.right.copy(ARM_YAWN);
        face.yawn(open);
        lidGoal = open > 0.3 ? 0.08 : 0.6;
      },
      end() {
        face.yawn(0);
        if (!sitting) standStill(rand(1, 2));
      },
    };
  }
  /** いまの場所（席の上など）から、席の前（なければ近くのあいているマス）へ降りて立つ。 */
  function standUp(fromDesk = false) {
    clearSleep();
    face.yawn(0);
    const clear = fromDesk || atTable; // 台の上をよけて、向き直る
    if (reading || atTable) useRoamActor();
    const grid = readGrid();
    let spot = seated?.spot;
    if (seated && (!spot || grid.blocked[cellAt(grid, spot.x, spot.z)])) {
      // 座ってから家具が動いた・前がふさがった：いまの席の前を探し直す。
      const anywhere = new Int32Array(grid.blocked.length); // どのマスも「行ける」ことにして調べる
      spot = approachTo(seated.seat, grid, anywhere)?.spot;
    }
    if (!spot || grid.blocked[cellAt(grid, spot.x, spot.z)]) {
      const index = nearestFree(grid, root.position.x, root.position.z);
      spot = index < 0 ? { x: root.position.x, z: root.position.z } : standAt(grid, index);
    }
    const wasSeated = Boolean(seated);
    napping = 0;
    if (seated?.seat.under && spot) {
      // こたつ：すそを持ち上げて、後ろへ抜けながら立つ
      const { seat } = seated;
      play([{
        duration: 1.5,
        tick(t, pose) { kotatsuPose(seat, spot, 1 - ease(t), pose); },
        end() {
          seated = null;
          root.position.set(spot.x, STAND_HEIGHT, spot.z);
          standStill(rand(0.6, 1.6));
        },
      }]);
      return;
    }
    seated = null;
    const from = new THREE.Vector3();
    const far = Math.hypot(spot.x - root.position.x, spot.z - root.position.z) > 0.05;
    const toRot = far ? Math.atan2(spot.x - root.position.x, spot.z - root.position.z) : root.rotation.y;
    let fromRot = 0;
    let startLegs = 0;
    play([
      // 降りるほうへ、座ったまま向き直る（机の椅子から立つとき）
      ...(wasSeated ? [swivelStage(toRot, undefined, clear ? ARMS_OVER : ARMS_LAP)] : []),
      { // 前へかがむ
        duration: 0.3,
        tick(t, pose) {
          pose.lean = 0.24;
          pose.headX = 0.1;
          setArms(armGoal, ARMS_LAP);
        },
      },
      { // 前へすべり降りる。先に前へ進み、あとから下がる（降りる場所が遠いときは、そのぶんゆっくり）
        duration: 0.55 * Math.max(1, Math.hypot(spot.x - root.position.x, spot.z - root.position.z) / 0.5),
        begin() {
          from.copy(root.position);
          fromRot = root.rotation.y;
          startLegs = legs.right.rotation.x;
        },
        tick(t, pose) {
          const along = 1 - (1 - t) ** 2;
          root.position.x = from.x + (spot.x - from.x) * along;
          root.position.z = from.z + (spot.z - from.z) * along;
          root.position.y = from.y + (STAND_HEIGHT - from.y) * t ** 3 + 0.02 * 4 * t * (1 - t);
          root.rotation.y = turnToward(fromRot, toRot, ease(Math.min(1, t * 1.5)));
          setLegs(startLegs * (1 - ease(Math.min(1, Math.max(0, (t - 0.2) / 0.8)))));
          pose.lean = 0.2;
          setArms(armGoal, ARMS_OUT);
        },
      },
      { // 着地して、体を起こす
        duration: 0.35,
        tick(t, pose) {
          root.position.set(spot.x, STAND_HEIGHT, spot.z);
          setLegs(LEGS.stand);
          pose.lean = 0.16 * (1 - t) + 0.03;
        },
        end() { standStill(rand(1, 2.5)); },
      },
    ]);
  }

  // 眺め方。t は 0〜1、s は始めてからの秒数。頭の向き（マイナス = 上）・体の傾き・腕を決める。
  const LOOKS = {
    // 窓の外：少し見上げて、ゆっくり左右へ目をやる。
    window(t, s, pose) {
      pose.headX = -0.16;
      pose.headY = 0.2 * Math.sin(s * 0.55);
      pose.headZ = 0.05 * Math.sin(s * 0.3);
      pose.lean = 0;
    },
    // 本棚：上の段から下の段へ、背表紙を目で追う。途中で1冊に手をのばす。
    shelf(t, s, pose) {
      const reaching = t > 0.45 && t < 0.72;
      pose.headX = reaching ? -0.04 : -0.2 + 0.38 * t;
      pose.headY = reaching ? -0.12 : 0.32 * Math.sin(s * 0.9);
      pose.lean = reaching ? 0.1 : 0.03;
      if (reaching) armGoal.right.copy(ARM_REACH);
    },
    // 植物：少しかがんで、首をかしげて葉を見る。
    plant(t, s, pose) {
      pose.headX = 0.02;
      pose.headY = 0.12 * Math.sin(s * 0.6);
      pose.headZ = t < 0.5 ? 0.12 : -0.08;
      pose.lean = 0.1;
    },
    // 小さなサボテン：かがんで見下ろす。
    low(t, s, pose) {
      pose.headX = 0.26;
      pose.headZ = t < 0.5 ? 0.1 : -0.06;
      pose.lean = 0.2;
      setArms(armGoal, ARMS_BACK);
    },
    // 低い棚：見下ろして、背表紙を目で追う。途中で1冊に手をのばす。
    lowshelf(t, s, pose) {
      const reaching = t > 0.5 && t < 0.75;
      pose.headX = 0.2;
      pose.headY = 0.24 * Math.sin(s * 0.8);
      pose.lean = reaching ? 0.22 : 0.12;
      if (reaching) armGoal.right.copy(ARM_LOW);
    },
    // 金魚：かがんで、泳ぐのを目で追う。
    fish(t, s, pose) {
      pose.headX = 0.18 + 0.03 * Math.sin(s * 0.9);
      pose.headY = 0.16 * Math.sin(s * 0.7);
      pose.headZ = 0.07 * Math.sin(s * 0.35);
      pose.lean = 0.16;
      setArms(armGoal, ARMS_BACK);
      if (t > 0.6 && t < 0.63) face.smile(1.6);
    },
    // ストーブ：両手をかざして、あたたまる。
    fire(t, s, pose) {
      const rub = t > 0.45 && t < 0.6 ? 0.05 * Math.sin(s * 9) : 0;
      setArms(armGoal, { right: armPose(-1.05 + rub, 0.22, 0), left: armPose(-1.05 - rub, -0.22, 0) });
      pose.headX = 0.12;
      pose.headZ = 0.05 * Math.sin(s * 0.4);
      pose.lean = 0.08;
      if (t > 0.65) lidGoal = 0.45; // ほっとした目
    },
    // 暖炉：ストーブと同じ。手をかざして、あたたまる。
    hearth: (t, s, pose) => LOOKS.fire(t, s, pose),
    // 洋服だんす：扉をあけて、どれにしようか眺める。
    closet(t, s, pose) {
      openCloset(t > 0.12 && t < 0.86);
      pose.headX = -0.06;
      pose.headY = t > 0.2 && t < 0.8 ? 0.28 * Math.sin(s * 0.9) : 0;
      pose.headZ = t > 0.5 && t < 0.7 ? 0.12 : 0;
      pose.lean = 0.04;
      if (t < 0.2 || (t > 0.8 && t < 0.92)) armGoal.right.copy(ARM_REACH);
    },
    // 掛け時計：見上げて、時刻をたしかめる。
    clock(t, s, pose) {
      pose.headX = -0.24;
      pose.headZ = t > 0.35 && t < 0.7 ? 0.12 : 0;
      pose.lean = -0.02;
    },
    // 絵・壁の棚：少し見上げて、首をかしげて眺める。
    art(t, s, pose) {
      pose.headX = -0.14;
      pose.headY = 0.14 * Math.sin(s * 0.5);
      pose.headZ = t < 0.5 ? 0.1 : -0.08;
      pose.lean = t > 0.4 && t < 0.7 ? 0.08 : 0;
      setArms(armGoal, ARMS_BACK);
    },
    // 鏡：右、左と顔の向きを変えて映し、髪（頭の毛）に手をやる。
    mirror(t, s, pose) {
      pose.headX = -0.04;
      pose.headY = t < 0.25 ? 0.3 : t < 0.5 ? -0.3 : 0;
      pose.headZ = t > 0.55 && t < 0.8 ? 0.1 : 0;
      pose.lean = 0.04;
      if (t > 0.55 && t < 0.8) armGoal.right.copy(ARM_HAIR);
      if (t > 0.85) face.smile(0.6);
    },
    // 新しいもの・動いたもの：首をかしげ、左右から見て、近づいてのぞきこむ。
    thing(t, s, pose) {
      const close = t > 0.55 && t < 0.85;
      pose.headX = close ? 0.16 : 0.08;
      pose.headY = t < 0.3 ? 0.22 : t < 0.55 ? -0.22 : 0;
      pose.headZ = t < 0.3 ? 0.12 : t < 0.55 ? -0.12 : 0;
      pose.lean = close ? 0.2 : 0.06;
      if (t > 0.85) face.smile(0.6);
    },
    // 水やり：じょうろをかたむけて、葉のようすを見る。
    water(t, s, pose) {
      const pour = ease(Math.min(1, Math.max(0, t < 0.8 ? (t - 0.2) / 0.12 : (0.92 - t) / 0.12)));
      const up = t < 0.94 ? 1 : 0; // 終わりに、腕を下ろす
      // じょうろの向きは、いまの腕の上げ方から決める（腕を上げ下げしているあいだも、水平に持っているように）
      props.can.rotation.x = armRaise() - (CARRY + (POUR - CARRY) * pour);
      pose.headX = 0.1;
      pose.headY = 0.1 * Math.sin(s * 0.8) * pour;
      pose.lean = 0.04 + (WATER_LEAN - 0.04) * pour;
      armGoal.right.copy(up ? armPose(-(pouring?.a ?? 1.15), WATER_YAW, 0) : ARMS_DOWN.right);
      armGoal.left.copy(ARMS_DOWN.left);
    },
  };

  /** 自分からすること（その場で）。sweep = 床を掃く、loosen = 体をほぐす。 */
  const CHORES = {
    sweep: {
      seconds: [7, 11],
      tick(t, s, pose) {
        const sway = Math.sin(s * 2.6);
        setArms(armGoal, { right: armPose(-1.0, 0.5 + 0.12 * sway, 0), left: armPose(-0.82, -0.46 + 0.12 * sway, 0) });
        props.broom.position.set(0.13 * sway, -STAND_HEIGHT, 0.29);
        props.broom.rotation.set(-0.12, 0, 0.2 * sway);
        pose.headX = 0.1;
        pose.headY = 0.16 * sway;
        pose.lean = 0.05;
        const step = Math.sin(s * 1.3);
        legGoal.left = -0.1 * step;
        legGoal.right = 0.1 * step;
        root.rotation.y += 0.0022 * step;
      },
    },
    loosen: {
      seconds: [6, 8],
      tick(t, s, pose) {
        // 腕を横へ上げて、左右へゆっくり傾く。最後に力を抜く。
        const up = ease(Math.min(1, Math.max(0, t < 0.8 ? t / 0.15 : (0.95 - t) / 0.15)));
        const bend = Math.sin(Math.max(0, t - 0.15) * Math.PI * 2 / 0.65) * up;
        setArms(armGoal, { right: armPose(0, 0, -0.42 - 1.25 * up), left: armPose(0, 0, 0.42 + 1.25 * up) });
        pose.bend = 0.2 * bend;
        pose.headZ = 0.1 * bend;
        pose.headX = -0.06 * up;
        if (up > 0.6 && t > 0.2) lidGoal = 0.08; // 気持ちよさそうに、目を閉じる
      },
    },
  };
  /** ほうきを動かせる、前のあいている向き。なければ null。 */
  function openSide() {
    const grid = readGrid();
    for (let i = 0; i < 8; i++) {
      const yaw = root.rotation.y + (i % 2 ? -1 : 1) * Math.ceil(i / 2) * (Math.PI / 4);
      const free = [-0.35, 0, 0.35].every((turn) => {
        const x = root.position.x + Math.sin(yaw + turn) * 0.5;
        const z = root.position.z + Math.cos(yaw + turn) * 0.5;
        return Math.abs(x) < room.w / 2 - 0.08 && Math.abs(z) < room.d / 2 - 0.08 && !grid.blocked[cellAt(grid, x, z)];
      });
      if (free) return yaw;
    }
    return null;
  }
  function doChore(wanted) {
    const yaw = wanted === 'sweep' ? openSide() : null;
    const name = wanted === 'sweep' && yaw === null ? 'loosen' : wanted;
    const chore = CHORES[name];
    const seconds = rand(...chore.seconds) * Math.sqrt(pace());
    lastChore = name;
    play([...(yaw === null ? [] : [turnStage(yaw, 1.8)]), {
      duration: seconds,
      loose: true,
      begin() { if (name === 'sweep') props.hold('broom'); },
      tick(t, pose) {
        setLegs(LEGS.stand);
        root.position.y = STAND_HEIGHT;
        chore.tick(t, t * seconds, pose);
      },
      end() { standStill(rand(0.8, 2)); },
    }]);
  }

  /** 目の前の洋服だんすの扉を、あける・しめる。 */
  function openCloset(open) {
    const entry = facingCloset && furniture.byId.get(facingCloset);
    if (entry?.object.userData.doors) entry.object.userData.doors.open = open ? 1 : 0;
  }
  let facingCloset = null;

  /** 目の前のものを、しばらく眺める。 */
  function lookAt(target) {
    const look = LOOKS[target.kind];
    facingCloset = target.kind === 'closet' ? target.id : null;
    const seconds = rand(5, 9) * Math.sqrt(pace());
    play([
      turnStage(target.facing),
      {
        duration: seconds,
        loose: true, // 集中が始まったら、途中でやめてよい
        begin() {
          if (target.kind !== 'water') return;
          pouring = { a: target.raise };
          props.can.rotation.x = armRaise() - CARRY;
          props.hold('can');
        },
        tick(t, pose) {
          setLegs(LEGS.stand);
          root.position.y = STAND_HEIGHT;
          look(t, t * seconds, pose);
        },
        end() {
          openCloset(false);
          // 本棚を眺めたあと、座れる場所があれば、ときどき1冊持っていって読む。
          if ((target.kind === 'shelf' || target.kind === 'lowshelf') && mode !== 'break' && furniture.seats().length && Math.random() < 0.55) carrying = true;
          standStill(rand(0.8, 2));
        },
      },
    ]);
  }

  /**
   * 水やり：眺めに行くもの pick が、水をやれる鉢なら、立つ場所・向き・腕の上げ方を返す（wanted = 水をやりたいか）。やらないなら null。
   * じょうろの先が、鉢の上（カタログの water）に来る所に立つ。壁ぎわで真正面に立てないときは、鉢のほうへ向き直る。
   */
  function waterSpot(pick, wanted) {
    const entry = furniture.byId.get(pick.id);
    const pot = entry?.def.water;
    if (!wanted || !pot) return null;
    const { a, f } = pourReach(pot.y);
    const { x, z } = entry.item;
    let spot = pick.spot;
    for (let i = 0; i < 2; i++) {
      const far = Math.hypot(spot.x - x, spot.z - z) || 1;
      spot = inside({ x: x + ((spot.x - x) / far) * (pot.r + f), z: z + ((spot.z - z) / far) * (pot.r + f) });
    }
    return { kind: 'water', id: pick.id, facing: Math.atan2(x - spot.x, z - spot.z), spot, raise: a };
  }

  /** 壁に掛けたもの（place = 場所と向き）を眺めるとき、どのマスに立つか。前に家具があれば、その手前から。行けなければ null。 */
  function beforeWall(place, grid, prev) {
    const nx = Math.sin(place.rot);
    const nz = Math.cos(place.rot);
    let best = null;
    for (let index = 0; index < prev.length; index++) {
      if (prev[index] === -1) continue;
      const c = standAt(grid, index);
      const dx = c.x - place.position.x;
      const dz = c.z - place.position.z;
      const back = dx * nx + dz * nz; // 壁からの距離
      const side = Math.abs(dx * nz - dz * nx);
      if (side > 0.6 || back < 0.35 || back > 1.9) continue;
      const score = Math.abs(back - 0.65) + side * 1.2;
      if (!best || score < best.score) best = { score, index, spot: c, facing: Math.atan2(dx, dz) };
    }
    return best;
  }

  /** いま行ける「眺めるもの」を集める。窓は、その前のあいているマスから。 */
  function sightOptions(grid, prev) {
    const options = [];
    for (const sight of furniture.sights()) {
      const approach = sight.wall ? beforeWall(sight, grid, prev) : approachTo(sight, grid, prev, VIEW_GAP[sight.kind]);
      if (approach) options.push({ id: sight.id, kind: sight.kind, facing: approach.facing + Math.PI, index: approach.index, spot: approach.spot });
    }
    let best = null;
    for (let index = 0; index < prev.length; index++) {
      if (prev[index] === -1) continue;
      const c = standAt(grid, index);
      const side = Math.abs(c.x - view.x);
      const back = c.z + room.d / 2; // 奥の壁からの距離
      if (side > view.w / 2 || back < 0.6 || back > 1.8) continue; // 近すぎると窓が見上げられない
      const score = back + side * 0.6;
      if (!best || score < best.score) best = { score, index, spot: c };
    }
    if (best) options.push({ id: 'window', kind: 'window', facing: Math.PI, index: best.index, spot: best.spot });
    return options.filter((one) => one.id !== lastSightId);
  }

  /** 動きだす前に、行き先を見て少し迷う。quick = 集中が始まったとき（机を見るだけ） */
  function mullOver(x, z, quick = false) {
    const total = quick ? 0.45 : rand(0.7, 1.8) * Math.sqrt(pace());
    mull = { left: total, total, x, z, doubt: !quick && Math.random() < 0.45, side: Math.random() < 0.5 ? -1 : 1 };
  }
  function tickMull(dt, pose) {
    mull.left -= dt;
    const t = 1 - mull.left / mull.total;
    const toward = Math.atan2(mull.x - root.position.x, mull.z - root.position.z);
    const gap = Math.atan2(Math.sin(toward - root.rotation.y), Math.cos(toward - root.rotation.y));
    if (Math.abs(gap) > 0.9) root.rotation.y = turnToward(root.rotation.y, toward, 1 - Math.exp(-dt * 2.2));
    pose.headY = Math.max(-0.85, Math.min(0.85, gap));
    if (mull.doubt && t > 0.4 && t < 0.75) { // いったん目をそらして、首をかしげる
      pose.headY = 0.35 * mull.side;
      pose.headZ = 0.1 * mull.side;
      pose.headX = -0.06;
    }
    if (mull.left <= 0) mull = null;
  }

  /** 気になる家具へ行く（座れるものなら、たいてい座ってみる）。行けたら true。 */
  function goSee(id, grid, prev, start) {
    const entry = furniture.byId.get(id);
    if (!entry) return false;
    const { item, def: kind } = entry;
    let pick = null;
    if (Math.random() < 0.65) {
      pick = furniture.seats().filter((seat) => seat.itemId === id)
        .map((seat) => ({ seat, approach: approachTo(seat, grid, prev) })).find((one) => one.approach);
    }
    if (pick) {
      goalSeat = { seat: pick.seat, facing: pick.approach.facing, spot: pick.approach.spot };
      path = pathTo(grid, prev, start, pick.approach.index);
      path.push(pick.approach.spot);
    } else {
      const place = { itemId: id, position: new THREE.Vector3(item.x, 0, item.z), rot: item.rot ?? 0, any: true };
      const approach = kind.wall ? beforeWall(place, grid, prev) : approachTo(place, grid, prev, kind.layer === 'floor' ? 0.05 : 0.3);
      if (!approach) return false;
      goalSight = { kind: kind.wall && LOOKS[kind.watch] ? kind.watch : 'thing', facing: approach.facing + Math.PI };
      path = pathTo(grid, prev, start, approach.index);
      path.push(approach.spot);
    }
    phase = 'walk';
    mullOver(item.x, item.z);
    return true;
  }

  /** 部屋の変化に気づく：動かした家具・新しく置いた家具の id を伝える。 */
  function notice(id) {
    if (place !== 'roam' || wantDesk() || !furniture.byId.has(id)) return;
    curiosity = id;
    if (phase === 'sit' && !reading) timer = Math.min(timer, 1.5);
    else if (phase === 'stand') timer = Math.min(timer, 0.6);
    else if ((phase === 'walk' && !goalSeat?.study) || stages[0]?.loose) standStill(0.6);
  }

  /** 触れられた：こちら（cameraYaw の向き）を見て、ほほえむ。 */
  function greet(cameraYaw) {
    if (phase === 'sleep' || sleeping) return;
    greeting = 2.4;
    greetYaw = cameraYaw;
    face.smile(2.8);
    if (place !== 'roam') return;
    const gap = Math.atan2(Math.sin(cameraYaw - root.rotation.y), Math.cos(cameraYaw - root.rotation.y));
    if (phase === 'stand' || (phase === 'walk' && !goalSeat?.study)) {
      if (Math.abs(gap) > 0.7) play([turnStage(cameraYaw, 1.9), { duration: 2, loose: true, tick() { setLegs(LEGS.stand); root.position.y = STAND_HEIGHT; }, end() { standStill(rand(0.6, 1.5)); } }]);
      else standStill(2.4);
    }
  }

  function goToBed({ seat, approach }, grid, prev, start) {
    if (!carrying) props.hold(null);
    goalSeat = { seat, facing: approach.facing, spot: approach.spot, sleep: true };
    path = pathTo(grid, prev, start, approach.index);
    path.push(approach.spot);
    phase = 'walk';
    mullOver(seat.position.x, seat.position.z);
  }

  /** 次に何をするか決める：席へ座りに行く、何かを眺めに行く、ただ歩く。 */
  function decide() {
    const grid = readGrid();
    const start = cellAt(grid, root.position.x, root.position.z);
    const prev = flood(grid, start);
    goalSeat = null;
    goalSight = null;
    mull = null;
    openCloset(false); // 眺めている途中でやめたときに、あけたままにしない

    if (wantDesk()) {
      carrying = false;
      props.hold(null);
      // 集中が始まった：机の椅子へ。どの側からでも近づける。行けないときは、その場で席につく。
      // 行ける席のうち、いちばん好きなもの（こたつは、どの辺からでも向かえる）。
      let seat = null;
      let approach = null;
      for (const one of [available, ...furniture.studySets()]) {
        seat = furniture.seats().find((own) => own.id === one.seatId);
        approach = seat ? approachTo(seat.under ? seat : { ...seat, any: true }, grid, prev) : null;
        if (approach) {
          available = one;
          break;
        }
      }
      if (!approach) {
        enterDesk(available);
        return;
      }
      goalSeat = { seat, facing: approach.facing, spot: approach.spot, study: true };
      path = pathTo(grid, prev, start, approach.index);
      path.push(approach.spot);
      phase = 'walk';
      mullOver(seat.position.x, seat.position.z, true);
      return;
    }

    if (curiosity) {
      const id = curiosity;
      curiosity = null;
      if (goSee(id, grid, prev, start)) return;
    }

    const sleepy = sleepiness();
    const h = hour();
    if (mode === 'rest' && awake <= 0 && !carrying) {
      // 眠いときは、ベッドへ。昼すぎは、たまに昼寝をする。
      const chance = sleepy === 1 ? 0.5 : sleepy ? 0.25 : h >= 13 && h < 16 ? 0.08 : 0.015;
      const edges = furniture.beds().length && Math.random() < chance
        ? furniture.seats()
          .filter((seat) => furniture.byId.get(seat.itemId)?.cover)
          .map((seat) => ({ seat, approach: approachTo(seat, grid, prev) }))
          .filter((option) => option.approach)
        : [];
      if (edges.length) {
        goToBed(edges[Math.floor(Math.random() * edges.length)], grid, prev, start);
        return;
      }
    }
    if (sleepy && mode !== 'work' && Math.random() < 0.22 * sleepy) {
      play([yawnStage()]);
      return;
    }

    const seatOptions = furniture.seats()
      .filter((seat) => carrying || seat.id !== lastSeatId || Math.random() < 0.25)
      .map((seat) => ({ seat, approach: approachTo(seat, grid, prev) }))
      .filter((option) => option.approach);
    if (!seatOptions.length && carrying) {
      carrying = false; // 座れる場所がない：本は戻したことにする
      props.hold(null);
    }
    const roll = carrying ? 0 : Math.random();
    if (seatOptions.length && roll < 0.33) {
      const pick = seatOptions[Math.floor(Math.random() * seatOptions.length)];
      goalSeat = { seat: pick.seat, facing: pick.approach.facing, spot: pick.approach.spot };
      path = pathTo(grid, prev, start, pick.approach.index);
      path.push(pick.approach.spot);
      phase = 'walk';
      mullOver(pick.seat.position.x, pick.seat.position.z);
      return;
    }

    // 自分からすること：掃除は昼だけ。体をほぐすのは、眠くないとき。
    if (roll >= 0.86 && !sleepy) {
      const chores = ['loosen', ...(h >= 8 && h < 19 ? ['sweep'] : [])].filter((name) => name !== lastChore);
      if (chores.length) {
        doChore(chores[Math.floor(Math.random() * chores.length)]);
        return;
      }
    }

    const sights = sightOptions(grid, prev);
    if (sights.length && roll < 0.7) {
      const pick = sights[Math.floor(Math.random() * sights.length)];
      lastSightId = pick.id;
      // 植物には、ときどき水をやる（朝は、たいてい）。
      const water = waterSpot(pick, Math.random() < (h >= 6 && h < 10 ? 0.75 : 0.35));
      goalSight = water ?? { kind: pick.kind, facing: pick.facing, id: pick.id };
      path = pathTo(grid, prev, start, pick.index);
      path.push(water?.spot ?? pick.spot);
      phase = 'walk';
      mullOver(pick.spot.x - Math.sin(pick.facing + Math.PI) * 0.6, pick.spot.z - Math.cos(pick.facing + Math.PI) * 0.6);
      return;
    }

    const here = centerOf(grid, start);
    const spots = [];
    for (let index = 0; index < prev.length; index++) {
      if (prev[index] === -1 || index === start) continue;
      const c = centerOf(grid, index);
      if (Math.hypot(c.x - here.x, c.z - here.z) >= CELL * 1.9) spots.push(index);
    }
    if (!spots.length) {
      standStill(rand(2, 4));
      return;
    }
    const target = spots[Math.floor(Math.random() * spots.length)];
    path = pathTo(grid, prev, start, target);
    phase = 'walk';
    if (Math.random() < 0.5) mullOver(centerOf(grid, target).x, centerOf(grid, target).z);
  }

  // ---------------------------------------------------------------- 居場所を決める
  /** いま座っている席のセット、いつもの椅子のセット、最初に見つかったセットの順に選ぶ。 */
  function pickSet(here = place === 'desk' ? set?.seatId : seated?.seat.id) {
    const sets = furniture.studySets();
    return sets.find((one) => one.seatId === here) ?? sets.find((one) => one.seatId === def.seatId) ?? sets[0] ?? null;
  }

  /** 机を離れるまでの間（休憩は伸びをしてから、一時停止・終了は少し待ってから）。 */
  const lingerFor = () => (mode === 'work' ? 0 : mode === 'break' ? 4.5 : 3);

  function enterDesk(next) {
    actor?.dispose();
    set = next;
    place = 'desk';
    seated = null;
    goalSeat = null;
    reading = carrying = atTable = false;
    mull = null;
    curiosity = null;
    props.hold(null);
    stages = [];
    path = [];
    liftGoal.left = liftGoal.right = 0;
    actor = createActor(character, { mug: set.mug, notebook: set.notebook, activity: def.activity, pace });
    root.position.copy(set.position);
    root.rotation.set(0, set.rot, 0);
    setLegs(LEGS.sit);
    snapLegs();
    actor.setMode(mode);
    leaveTimer = lingerFor();
  }

  /** 歩き回るとき用のしぐさ（机なし）に切り替える。ペンは持たない。 */
  function useRoamActor() {
    actor?.dispose();
    set = null;
    reading = atTable = false;
    place = 'roam';
    actor = createActor(character, { activity: 'study', pace });
    pen.visible = false;
    actor.setMode(mode === 'break' ? 'break' : 'rest');
  }

  /** 机の椅子から立ち上がって、歩き回る暮らしに戻る。 */
  function leaveDesk() {
    const seat = furniture.seats().find((one) => one.id === set.seatId);
    useRoamActor();
    seated = seat ? { seat, facing: root.rotation.y } : null;
    standUp(true);
  }

  function enterRoam(start) {
    useRoamActor();

    // 作り直す前に眠っていたベッドがまだあれば、そのまま眠り続ける。
    const bed = start?.sleep ? bedOf(start.sleep.itemId) : null;
    if (bed) {
      sleeping = start.sleep;
      poseAsleep(bed);
      snapLegs();
      arms.right.quaternion.copy(ARMS_SLEEP.right);
      arms.left.quaternion.copy(ARMS_SLEEP.left);
      lean.rotation.x = 0;
      coverAsleep();
      tuck(1);
      lids = lidGoal = 0.08;
      phase = 'sleep';
      timer = start.timer;
      return;
    }

    // 作り直す前に座っていた席がまだあれば、そのまま座り続ける。
    const seat = start?.seatId ? furniture.seats().find((one) => one.id === start.seatId) : null;
    if (seat) {
      seated = { seat, facing: seat.any ? start.rot : facingOf(seat) };
      lastSeatId = seat.id;
      root.position.copy(seat.position);
      root.rotation.set(0, seated.facing, 0);
      setLegs(LEGS.sit);
      snapLegs();
      phase = 'sit';
      carrying = Boolean(start.reading);
      const rest = restFor(seat);
      if (rest) root.rotation.y = seated.facing = rest.rot;
      settleAt(rest);
      kotatsuOf(seat)?.face(seat.side, true);
      kotatsuOf(seat)?.guest(seat.side, 1, 0, true);
      timer = start.timer ?? rand(8, 20) * pace();
      return;
    }

    const grid = readGrid();
    if (start) {
      // いた場所から続ける。座っていた・家具と重なっているなら、立ち上がって近くのマスへ。
      root.position.set(start.x, start.y, start.z);
      root.rotation.set(0, start.rot, 0);
      const free = !grid.blocked[cellAt(grid, start.x, start.z)];
      if (free && Math.abs(start.y - STAND_HEIGHT) < 0.03) {
        setLegs(LEGS.stand);
        snapLegs();
        standStill(rand(0.5, 1.5));
      } else {
        standUp();
      }
      return;
    }
    // はじめて部屋に入るとき：部屋のまんなか近くに立つ。
    const index = nearestFree(grid, 0, 0.25);
    const c = index < 0 ? { x: 0, z: 0 } : standAt(grid, index);
    root.position.set(c.x, STAND_HEIGHT, c.z);
    root.rotation.set(0, 0, 0);
    setLegs(LEGS.stand);
    snapLegs();
    arms.right.quaternion.copy(ARMS_DOWN.right);
    arms.left.quaternion.copy(ARMS_DOWN.left);
    standStill(rand(1, 2.5));
  }

  /** いまいる場所（作り直すときに、次へ引き継ぐ）。 */
  function where() {
    return {
      x: root.position.x, y: root.position.y, z: root.position.z, rot: root.rotation.y,
      seatId: place === 'roam' && phase === 'sit' ? seated?.seat.id : null,
      atDesk: place === 'desk' ? set.seatId : null,
      reading,
      sleep: place === 'roam' && phase === 'sleep' ? sleeping : null,
      timer,
    };
  }

  /**
   * 家具が動いたとき：居場所を合わせ直す。
   * @param sliding 家具がすべっている途中か（毎コマ呼ばれる）。座っている・寝ている家具に、いっしょについていくだけにする。
   */
  function relocate(sliding = false) {
    available = pickSet();
    if (place === 'desk') {
      // 机か椅子が動いた：セットのままなら、いっしょに動く。くずれたら、立ち上がる。
      if (available && available.seatId === set.seatId && available.deskId === set.deskId) {
        set = available;
        root.position.copy(set.position);
        root.rotation.y = set.rot;
      } else {
        leaveDesk();
      }
      return;
    }
    if (sleeping) {
      // 眠っているベッドが動いたら、いっしょに動く。起きる・寝る途中や、なくなったときは、立ち上がる。
      const bed = bedOf(sleeping.itemId);
      if (bed && phase === 'sleep') {
        sleeping.spot = null;
        poseAsleep(bed);
      } else {
        standUp();
      }
      return;
    }
    if (seated) {
      // 座っている家具が動いたら、いっしょに動く。なくなったら、立ち上がる。
      const seat = furniture.seats().find((one) => one.id === seated.seat.id);
      if (!seat) {
        standUp();
      } else if (phase === 'sit') {
        seated.seat = seat;
        seated.spot = null; // 座る前に立っていた場所は、もう席の前ではない
        if (!seat.any) seated.facing = facingOf(seat);
        root.position.copy(seat.position);
        if (!sliding && seat.any && !reading) { // 隣の机が動いた・机の前に来た：向き直る
          const rest = restFor(seat);
          if (atTable) useRoamActor();
          if (rest) seated.facing = rest.rot;
          settleAt(rest);
        }
        root.rotation.y = seated.facing;
      } else {
        seated.seat = seat; // 座る途中：動いた先へ向かう
        seated.spot = null;
        if (!seat.any) seated.facing = facingOf(seat);
      }
      return;
    }
    if (sliding) return;
    // 歩いている途中・立っているとき：家具が上に来たら、よける。道は選び直す。
    const grid = readGrid();
    if (grid.blocked[cellAt(grid, root.position.x, root.position.z)]) standUp();
    else if (phase === 'walk' || stages[0]?.loose) standStill(0.4);
  }

  // ---------------------------------------------------------------- 座っているあいだの、家具ごとの動き
  /** こたつでうとうとする：腕を台にのせ、こくりこくりと頭が下がる。終わりの少し前に、目をさます。 */
  function nap(dt) {
    const asleep = timer < napAt && timer > 2.5 && mode === 'rest';
    napping += ((asleep ? 1 : 0) - napping) * (1 - Math.exp(-dt * (asleep ? 0.9 : 3.5)));
    if (napping < 0.01) return;
    sleepTime += dt;
    const k = ease(Math.min(1, napping));
    const nod = 0.05 * Math.sin(sleepTime * 1.5) + 0.07 * Math.max(0, Math.sin(sleepTime * 0.37)) ** 4;
    for (const [side, arm] of [['right', arms.right], ['left', arms.left]]) arm.quaternion.slerp(ARMS_NAP[side], k);
    head.rotation.x += (0.34 + nod - head.rotation.x) * k;
    head.rotation.y *= 1 - k;
    head.rotation.z += (0.07 - head.rotation.z) * k;
    lean.rotation.x += (0.2 + 0.014 * Math.sin(sleepTime * 1.5) - lean.rotation.x) * k;
    Object.assign(headAim, { x: head.rotation.x, y: head.rotation.y, down: 0, side: 0 });
    lidGoal = 1 - 0.92 * k;
  }
  /** ゆり椅子：座っているあいだ、椅子とキャラがいっしょに、ゆっくり前後にゆれる。降りたあとも、椅子だけ少しゆれる。 */
  function rock(dt) {
    const entry = place === 'roam' && phase === 'sit' ? furniture.byId.get(seated.seat.itemId) : null;
    const on = Boolean(entry?.def.rocks);
    if (on && rocker !== entry) rocker = entry;
    if (!rocker) return;
    rocking += ((on ? 1 : 0) - rocking) * (1 - Math.exp(-dt * (on ? 0.8 : 1.4)));
    rockTime += dt;
    const { object, def: kind } = rocker;
    const angle = rocking * (0.075 * Math.sin(rockTime * 1.75) - 0.02);
    object.rotation.x = angle;
    if (on) {
      // 座る場所も、椅子といっしょにかたむく（ゆれの中心は、床）
      const { x = 0, y = 0, z = 0 } = kind.anchors.seat;
      handSpot.set(x, y, z).applyEuler(object.rotation).add(object.position);
      root.position.copy(handSpot);
      root.rotation.x = angle;
    } else {
      root.rotation.x = sleeping ? root.rotation.x : 0;
      if (rocking < 0.01) {
        object.rotation.x = 0;
        rocker = null;
        rocking = 0;
      }
    }
  }
  /** こたつに入っていることを、布団に伝える（毎コマ）。 */
  function keepWarm() {
    const seat = place === 'desk' ? (furniture.byId.get(set.deskId)?.def.study === 'own' ? furniture.seats().find((one) => one.id === set.seatId) : null) : phase === 'sit' ? seated?.seat : null;
    const kotatsu = kotatsuOf(seat);
    if (!kotatsu) return;
    kotatsu.face(seat.side);
    kotatsu.guest(seat.side, 1);
  }

  // ---------------------------------------------------------------- 毎フレーム
  function updateRoam(dt) {
    const smooth = 1 - Math.exp(-dt * 9);
    const pose = { lean: 0.03, headX: 0, headY: 0, headZ: 0, bend: 0 };
    let moving = 0;
    setArms(armGoal, ARMS_DOWN);
    if (carrying) armGoal.left.copy(ARM_HUG);
    liftGoal.left = liftGoal.right = 0;
    lidGoal = character.keepEyes ? 1 : 1 - 0.36 * sleepiness(); // 夜は眠たげに目を細める（keepEyes の子はそのまま）
    if (phase !== 'sleep') awake -= dt;

    if (phase === 'sleep') {
      // 寝息：布団がゆっくり上下し、ときどき頭の向きを変える。
      timer -= dt;
      sleepTime += dt;
      lidGoal = 0.08;
      coverAsleep();
      const side = Math.sin(sleepTime * 0.07) > 0 ? 1 : -1;
      const slow = 1 - Math.exp(-dt * 1.2);
      head.rotation.x += (0.04 - head.rotation.x) * slow;
      head.rotation.y += (0.3 * side - head.rotation.y) * slow;
      head.rotation.z += (-0.06 * side - head.rotation.z) * slow;
      lean.rotation.x += (0 - lean.rotation.x) * slow;
      if (mode === 'work') wakeUp(true);
      else if (timer <= 0) wakeUp(false);
      return;
    }

    if (phase === 'sit') {
      if (wantDesk() && seated.seat.id === available.seatId) {
        // ちょうど机の椅子に座っていた：机のほうへ向き直って、勉強を始める。
        const desk = available;
        napping = 0;
        if (seated.seat.under) enterDesk(desk);
        else play([swivelStage(desk.rot, () => enterDesk(desk), ARMS_OVER)]);
        return;
      }
      if (wantDesk()) timer = Math.min(timer, 0.4);
      timer -= dt;
      actor.update(dt);
      Object.assign(headAim, actor.aim);
      nap(dt);
      if (timer <= 0) standUp();
      return;
    }

    if (phase === 'move' && stages[0]?.loose && wantDesk()) {
      face.yawn(0);
      standStill(0.3); // 眺めるのをやめて、机へ
    }

    if (phase === 'walk') {
      // 集中が始まった・終わった：行き先を選び直す。
      if (wantDesk() && !goalSeat?.study) decide();
      else if (!wantDesk() && goalSeat?.study) standStill(0.4);
      else if (goalSeat?.sleep && mode !== 'rest') standStill(0.4);
      if (place !== 'roam') return;
    }

    if (phase === 'stand') {
      if (wantDesk()) timer = Math.min(timer, 0.3);
      timer -= dt;
      pose.headY = lookYaw;
      if (timer <= 0) decide();
      if (place !== 'roam') return;
    } else if (phase === 'walk' && mull) {
      tickMull(dt, pose);
    } else if (phase === 'walk') {
      const target = path[0];
      if (!target) {
        if (goalSeat) sitOn(goalSeat);
        else if (goalSight) lookAt(goalSight);
        else standStill(rand(2.5, 6) * pace());
        goalSeat = null;
        goalSight = null;
      } else {
        const dx = target.x - root.position.x;
        const dz = target.z - root.position.z;
        const distance = Math.hypot(dx, dz);
        // 向きが合うまでは、足踏みするように小さく進みながら向き直る（一瞬で振り向かない）。
        const toward = Math.atan2(dx, dz) - root.rotation.y;
        const gap = Math.atan2(Math.sin(toward), Math.cos(toward));
        const facing = Math.max(0.2, Math.cos(gap));
        const step = (WALK_SPEED / Math.sqrt(pace())) * (goalSeat?.study ? 1 : 1 - 0.2 * sleepiness()) * facing * dt;
        if (distance <= step) {
          root.position.x = target.x;
          root.position.z = target.z;
          path.shift();
        } else {
          root.position.x += (dx / distance) * step;
          root.position.z += (dz / distance) * step;
          const most = TURN_SPEED * dt;
          root.rotation.y += Math.max(-most, Math.min(most, gap * (1 - Math.exp(-dt * 7))));
        }
        stride += (Math.max(step, WALK_SPEED * 0.6 * dt) / STEP) * Math.PI;
        moving = 1;
        pose.lean = 0.07;
        pose.headX = 0.03;
      }
    } else if (phase === 'move') {
      const stage = stages[0];
      stageTime += dt;
      const t = Math.min(1, stageTime / stage.duration);
      stage.tick(t, pose);
      if (t >= 1) {
        stages.shift();
        stageTime = 0;
        const next = stages[0];
        stage.end?.();
        if (place !== 'roam' || phase === 'sit' || phase === 'sleep') return;
        if (phase === 'move' && next && stages[0] === next) next.begin?.(); // end が別の動作を始めたときは、そちらに任せる
      }
    }

    // 歩きの動き：前へ出す足を持ち上げ、床につけた足のほうへ体を少しかたむける。腕は足と逆に振る。
    walking += (moving - walking) * smooth;
    const swing = Math.sin(stride) * walking;
    const shift = Math.cos(stride) * walking; // プラス = 左足が前へ動いている（右足で立っている）
    if (phase !== 'move') {
      legGoal.left = -SWING * swing;
      legGoal.right = SWING * swing;
      liftGoal.left = LIFT * Math.max(0, shift);
      liftGoal.right = LIFT * Math.max(0, -shift);
      root.position.y = STAND_HEIGHT + 0.012 * Math.abs(Math.cos(stride)) * walking;
      if (!carrying) armGoal.left.multiply(armPose(0.38 * swing, 0, 0));
      armGoal.right.multiply(armPose(-0.38 * swing, 0, 0));
    }
    root.rotation.z = 0.05 * shift;
    pose.headZ -= 0.05 * shift; // 頭は、まっすぐに保とうとする

    arms.right.quaternion.slerp(armGoal.right, smooth);
    arms.left.quaternion.slerp(armGoal.left, smooth);
    head.rotation.x += (pose.headX - head.rotation.x) * smooth * 0.5;
    head.rotation.y += (pose.headY - head.rotation.y) * smooth * 0.35;
    head.rotation.z += (pose.headZ - head.rotation.z) * smooth * 0.35;
    lean.rotation.x += (pose.lean - lean.rotation.x) * smooth;
    lean.rotation.z += (pose.bend - lean.rotation.z) * smooth * 0.5;
    Object.assign(headAim, { x: pose.headX, y: pose.headY, down: 0, side: 0 });
  }

  function update(dt) {
    if (place === 'desk') {
      actor.update(dt);
      Object.assign(headAim, actor.aim);
      lean.rotation.z = 0;
      if (mode !== 'work') {
        leaveTimer -= dt;
        if (leaveTimer <= 0) leaveDesk();
      }
    } else {
      updateRoam(dt);
    }
    rock(dt);
    keepWarm();
    // 布団の下では、服と体を平たくする（盛り上がりすぎないように）
    const thin = 1 - 0.42 * parts.flat.amount;
    parts.torso.scale.z *= thin;
    for (const side of ['right', 'left']) legs[side].scale.z = thin;
    const smooth = 1 - Math.exp(-dt * 12);
    // 触れられたあいだは、顔をこちらへ向ける。
    greeting -= dt;
    greetAmount += ((greeting > 0 ? 1 : 0) - greetAmount) * (1 - Math.exp(-dt * 5));
    if (greetAmount > 0.01) {
      const gap = Math.atan2(Math.sin(greetYaw - root.rotation.y), Math.cos(greetYaw - root.rotation.y));
      const side = Math.max(-0.9, Math.min(0.9, gap));
      head.rotation.y += (side - head.rotation.y) * greetAmount;
      head.rotation.x += (-0.22 - head.rotation.x) * greetAmount;
      if (greeting > 0) Object.assign(headAim, { x: -0.3, y: gap, down: 0, side: 0 });
    }
    // 目線は、頭より先に、見たいほうへ動く。頭が追いつくと、まんなかへ戻る。
    face.look((headAim.y - head.rotation.y) * 3 + headAim.side, (head.rotation.x - headAim.x) * 3 + headAim.down);

    const quick = 1 - Math.exp(-dt * 24);
    for (const side of ['right', 'left']) {
      legs[side].rotation.x += (legGoal[side] - legs[side].rotation.x) * smooth;
      legs[side].position.y += (HIP_HEIGHT + liftGoal[side] - legs[side].position.y) * quick;
    }
    // まぶた：まばたき（idle.js）と、しぐさ（actions.js）のあとに重ねる。
    if (place === 'desk') lidGoal = 1;
    lids += (lidGoal - lids) * (1 - Math.exp(-dt * 6));
    eyes.open = Math.min(eyes.open, lids);
    face.update(dt);
    parts.curl.goal = backBlocked() ? 1 : 0;
    character.settle(dt); // 服のすそ・腕ののび・耳・しっぽ（build.js）
    holdCover();
  }

  /** タイマーの様子を伝える。'work' | 'break' | 'rest' */
  function setMode(next) {
    if (next === mode) return;
    mode = next;
    if (next === 'work') available = pickSet(); // こたつに入っているときに集中が始まったら、そのままこたつで
    if (next === 'break') face.smile(5);
    if (!reading) actor.setMode(place === 'desk' ? mode : mode === 'break' ? 'break' : 'rest');
    if (place === 'desk') leaveTimer = lingerFor();
  }

  // 作り直す前に机に向かっていたら、そのまま続ける。それ以外は、歩き回るところから。
  available = pickSet(from?.atDesk);
  if (from?.atDesk && available) {
    enterDesk(available);
    const seat = furniture.seats().find((one) => one.id === set.seatId);
    kotatsuOf(seat)?.face(seat.side, true);
    kotatsuOf(seat)?.guest(seat.side, 1, 0, true);
  }
  else enterRoam(from);

  return {
    update,
    setMode,
    relocate,
    where,
    notice,
    greet,
    get napping() { return napping > 0.5; },
    /** 確認用：自分からすることを、すぐに始める。 'sweep' | 'loosen' */
    chore: doChore,
    get carrying() { return carrying; },
    get reading() { return reading; },
    /** 確認用：いちばん近いベッドへ、すぐに眠りにいく。 */
    sleepNow() {
      const grid = readGrid();
      const start = cellAt(grid, root.position.x, root.position.z);
      const prev = flood(grid, start);
      for (const seat of furniture.seats()) {
        const approach = furniture.byId.get(seat.itemId)?.cover ? approachTo(seat, grid, prev) : null;
        if (approach) {
          goToBed({ seat, approach }, grid, prev, start);
          return true;
        }
      }
      return false;
    },
    /** 確認用：眺めるもの（家具の id。窓は 'window'）のところへ、すぐに行く。water = 水をやる。carry = 本棚なら、必ず1冊持っていく */
    seeNow(id, { water = false, carry = false } = {}) {
      if (place !== 'roam' || (phase !== 'stand' && phase !== 'walk')) return false;
      const grid = readGrid();
      const start = cellAt(grid, root.position.x, root.position.z);
      const prev = flood(grid, start);
      lastSightId = null;
      const pick = sightOptions(grid, prev).find((one) => one.id === id);
      if (!pick) return false;
      goalSeat = null;
      mull = null;
      const pot = waterSpot(pick, water);
      goalSight = pot ?? { kind: pick.kind, facing: pick.facing, id: pick.id, carry };
      path = pathTo(grid, prev, start, pick.index);
      path.push(pot?.spot ?? pick.spot);
      phase = 'walk';
      return true;
    },
    get place() { return place; },
    get phase() { return place === 'desk' ? 'desk' : phase; },
    get actor() { return actor; },
  };
}
