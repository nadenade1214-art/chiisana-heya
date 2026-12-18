// 着替え画面の舞台：8体が輪に並び、選んだ子が前に出てくる（横に送ると、輪が回る）。
// 部屋とは別の小さな3D画面。開いているあいだだけ動かす。
import * as THREE from 'three';
import { CAST } from '../characters/model/cast.js';
import { buildCharacter, STAND_HEIGHT } from '../characters/build.js';
import { createIdle } from '../characters/idle.js';
import { disposeTree } from '../core/lowpoly.js';
import { CHECK_SHADERS } from '../core/stage.js';

const IDS = Object.keys(CAST);
const STEP = 0.56; // となりの子までの角度
const RADIUS = 1.95; // 輪の半径
const SEEN = 2.4; // 何人となりまで見せるか
const BACK = '#f0e3cd';
// iPad などでの重さ対策（ユーザー 2026-12-18「キャラ選択画面がまだもっさり」）
const TOUCH = matchMedia('(pointer: coarse)').matches;
const FRAME_MOVING = 1000 / 60; // 輪が回る・指でなぞる・はねるあいだ（ミリ秒）
const FRAME_STILL = 1000 / 30; // それ以外
const SHADOW_EVERY = TOUCH ? 1 / 15 : 0; // 影を描き直す間隔（秒）。0 = 毎回
const BUILD_GAP = 120; // 見えない子を、裏で作るときの間（ミリ秒）。作るたびに少し止まるので、続けては作らない

/** 近いほうの回り方で数えた、輪の上の差。 */
const around = (d) => { const n = IDS.length; return ((d % n) + n * 1.5) % n - n / 2; };

/**
 * @param look(who)  その子のセーブデータ（服・小物）を返す
 * @param onStep(by) となりの子を押したとき（-1 / 1）
 */
export function createDressingStage(canvas, { look, onStep }) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, matchMedia('(pointer: coarse)').matches ? 1.5 : 2)); // iPad などは軽く（stage.js と同じ）
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.autoUpdate = SHADOW_EVERY === 0;
  renderer.debug.checkShaderErrors = CHECK_SHADERS;
  let shadowAge = Infinity;
  let builtAt = 0; // 最後に子を作った時刻
  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(BACK, 5.3, 8.2); // 奥の子ほど、背景にとけこませる
  scene.add(new THREE.HemisphereLight('#fff8ec', '#d8bfa4', 2.5));
  const sun = new THREE.DirectionalLight('#fff1da', 1.75);
  sun.position.set(-1.2, 4.4, 2.6);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  Object.assign(sun.shadow.camera, { left: -2.4, right: 2.4, top: 2.4, bottom: -2.4 });
  sun.shadow.radius = 6;
  scene.add(sun);
  const floor = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.66, 0.07, 64), new THREE.MeshStandardMaterial({ color: '#dcc49c', roughness: 0.9 }));
  floor.position.y = -0.035;
  floor.receiveShadow = true;
  scene.add(floor);
  const camera = new THREE.PerspectiveCamera(22, 1, 0.1, 30);

  const actors = new Map(); // 子の名前 → { root, idle, ... }
  let goal = 0; // 前に出す子の番号（輪なので、どこまでも増減してよい）
  let turn = 0;
  let spin = 0; // 前の子の向き。指でなぞると回る
  let spinGoal = 0;
  let hop = 0; // はねる残り時間
  let frame = 0;
  let before = 0;

  function make(who) {
    const old = actors.get(who);
    const character = buildCharacter({ ...look(who), id: `stage-${who}`, who }, { own: true });
    character.parts.pen.visible = false;
    const one = { ...character, idle: createIdle(character) };
    scene.add(one.root);
    if (old) {
      scene.remove(old.root);
      disposeTree(old.root);
    }
    actors.set(who, one);
    return one;
  }

  function resize() {
    const { clientWidth: w, clientHeight: h } = canvas;
    if (!w || !h) return;
    const size = renderer.getSize(new THREE.Vector2());
    if (size.x === w && size.y === h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    // 縦長の画面でも、前の子が切れないところまで下がる
    const away = Math.max(1, 0.95 / camera.aspect);
    camera.position.set(0, 1.05, 4.35 * away);
    camera.lookAt(0, 0.53, 0);
    camera.updateProjectionMatrix();
  }

  function draw(now) {
    if (!canvas.offsetParent && canvas.clientWidth === 0) { // 画面が閉じられた
      frame = 0;
      return;
    }
    frame = requestAnimationFrame(draw);
    const moving = drag || hop > 0 || Math.abs(goal - turn) > 0.002 || Math.abs(spinGoal - spin) > 0.002;
    if (now - before < (moving ? FRAME_MOVING : FRAME_STILL) - 3) return; // 止まっているときは 30 コマで十分
    const dt = Math.min(0.05, (now - before) / 1000);
    before = now;
    resize();
    turn += (goal - turn) * (1 - Math.exp(-dt * 9));
    spin += (spinGoal - spin) * (1 - Math.exp(-dt * 10));
    hop = Math.max(0, hop - dt);

    // まだ作っていない子は、前に近い子から1人ずつ作る（開いたときに止まらないように）。
    // 見えている子は、1コマに1人。見えない子は、輪が止まっていて、指も触れていないときに、間をあけて作る
    const missing = IDS.map((who, i) => ({ who, d: Math.abs(around(i - turn)) })).filter(({ who }) => !actors.has(who)).sort((a, b) => a.d - b.d)[0];
    if (missing && (missing.d < SEEN || (!moving && now - builtAt > BUILD_GAP))) {
      make(missing.who);
      builtAt = performance.now();
    }

    IDS.forEach((who, i) => {
      const one = actors.get(who);
      if (!one) return;
      const d = around(i - turn);
      one.root.visible = Math.abs(d) < SEEN;
      if (!one.root.visible) return;
      const front = Math.max(0, 1 - Math.abs(d));
      const angle = d * STEP;
      const jump = front > 0.5 ? Math.abs(Math.sin((hop / 0.55) * Math.PI)) * 0.07 : 0;
      one.root.position.set(Math.sin(angle) * RADIUS, STAND_HEIGHT + jump, (Math.cos(angle) - 1) * RADIUS);
      one.root.scale.setScalar(0.84 + 0.16 * front);
      one.root.position.y *= 0.84 + 0.16 * front;
      one.root.rotation.y = -angle * 0.4 + spin * front;
      one.idle.update(dt);
      one.face.update(dt);
      one.settle(dt);
    });
    if (SHADOW_EVERY) {
      shadowAge += dt;
      if (shadowAge >= SHADOW_EVERY || moving) { // 回っているあいだは、影がおくれないように毎回
        renderer.shadowMap.needsUpdate = true;
        shadowAge = 0;
      }
    }
    renderer.render(scene, camera);
  }

  // ---- 指で：なぞると前の子が回る。となりの子を押すと、その子が前に出る
  let drag = null;
  canvas.addEventListener('pointerdown', (event) => {
    drag = { x: event.clientX, from: spinGoal, moved: false };
    canvas.setPointerCapture(event.pointerId);
  });
  canvas.addEventListener('pointermove', (event) => {
    if (!drag) return;
    const dx = event.clientX - drag.x;
    if (Math.abs(dx) > 6) drag.moved = true;
    if (drag.moved) spinGoal = drag.from + dx * 0.014;
  });
  canvas.addEventListener('pointerup', (event) => {
    if (drag && !drag.moved) {
      const box = canvas.getBoundingClientRect();
      const x = (event.clientX - box.left) / box.width;
      if (x < 0.34) onStep(-1);
      else if (x > 0.66) onStep(1);
      else cheer();
    }
    drag = null;
  });
  canvas.addEventListener('pointercancel', () => { drag = null; });

  /** 前の子が、ぴょんとはねて、ほほえむ。 */
  function cheer() {
    hop = 0.55;
    actors.get(IDS[((goal % IDS.length) + IDS.length) % IDS.length])?.face.smile(2.2);
  }

  return {
    /** who を前に出す。instant = 回さずに、すぐ */
    show(who, instant = false) {
      goal += around(IDS.indexOf(who) - goal);
      spinGoal = Math.round(spinGoal / (Math.PI * 2)) * Math.PI * 2; // 正面へ戻す
      if (instant) { turn = goal; spin = spinGoal; } else cheer();
    },
    /** 服や小物を着せかえる。向きはそのまま、その場で着がえるだけ（回るのは、うるさく感じるのでなし）。 */
    dress(who) {
      make(who);
    },
    /** 小物のように全員に関わるものが変わったとき：ほかの子は、次に見えるときに作り直す。 */
    forget(except) {
      for (const [who, one] of actors) {
        if (who === except) continue;
        scene.remove(one.root);
        disposeTree(one.root);
        actors.delete(who);
      }
    },
    start() {
      if (frame) return;
      before = performance.now() - FRAME_MOVING;
      shadowAge = Infinity;
      frame = requestAnimationFrame(draw);
    },
  };
}
