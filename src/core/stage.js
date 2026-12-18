// 描画の舞台：レンダラー、斜め上から見下ろすカメラ、毎フレームの呼び出し。
// カメラの「見え方」（view）は { yaw, pitch, zoom, x, y } の5つで決まる。
//   yaw   もとの向きから、左右に何ラジアン回したか
//   pitch もとの高さから、上下に何ラジアン動かしたか（プラスで、より上から見下ろす）
//   zoom  拡大の倍率（1 = 部屋ぜんたいが収まる）
//   x, y  拡大したときの、画面の中心のずれ（ワールド単位。右・上がプラス）
// 指やマウスでの操作は camera/controls.js にあり、ここは決まった見え方を映すだけ。
import * as THREE from 'three';

// カメラが部屋を見る、もとの向き（部屋の中心から見たカメラの方向）。
const VIEW_DIRECTION = new THREE.Vector3(0.72, 0.78, 1).normalize();
const BASE_AZIMUTH = Math.atan2(VIEW_DIRECTION.x, VIEW_DIRECTION.z);
const BASE_ELEVATION = Math.asin(VIEW_DIRECTION.y); // 見下ろす角度（約32度）
const MARGIN = 1.06;
const DISTANCE = 30;
const degrees = (d) => (d * Math.PI) / 180;

// 左右は、ぐるりと一周できる（カメラの手前にくる壁は、main.js が隠す）。
// 上下は、ほぼ横から（6度）〜ほぼ真上から（85度）まで。
export const VIEW_LIMITS = {
  pitchMin: degrees(6) - BASE_ELEVATION,
  pitchMax: degrees(85) - BASE_ELEVATION,
  zoomMin: 1,
  zoomMax: 2.6,
};
// 見る場所をずらせる範囲。拡大していなくても、画面の半分より少し先までずらせる。
const PAN_SLACK = 0.65;
export const DEFAULT_VIEW = { yaw: 0, pitch: 0, zoom: 1, x: 0, y: 0 };

const clamp = THREE.MathUtils.clamp;
const finite = (value, fallback) => (Number.isFinite(value) ? value : fallback);

/** その向き・高さのときの、カメラの方向・画面の右・画面の上。 */
function basisAt(yaw, pitch) {
  const a = BASE_AZIMUTH + yaw;
  const e = BASE_ELEVATION + pitch;
  const dir = new THREE.Vector3(Math.sin(a) * Math.cos(e), Math.sin(e), Math.cos(a) * Math.cos(e));
  const right = new THREE.Vector3(Math.cos(a), 0, -Math.sin(a));
  const up = new THREE.Vector3().crossVectors(dir, right);
  return { dir, right, up };
}

// 重い端末への備え：描くのが追いつかない状態が続いたら、画面の細かさを1段ずつ下げる。
const SLOW_FRAME = 1 / 27; // 1コマにこれより長くかかったら「重い」
const SLOW_SECONDS = 4; // 重い状態が、これだけ続いたら下げる
const PIXEL_STEPS = [2, 1.5, 1.25, 1];

// 開きっぱなしで熱くならないように：描く回数に上限をつけ、しばらく操作がなければ、さらに半分にする。
const FRAME_ACTIVE = 1000 / 60; // 操作しているあいだ（ミリ秒）
const FRAME_CALM = 1000 / 30; // 見ているだけのとき
const CALM_AFTER = 15000; // 最後の操作から、これだけたったら「見ているだけ」とみなす
const FRAME_SLACK = 3; // 画面の書きかえの間隔と、ぴったり合わないぶんのゆとり

// 指で触る画面（iPad など）は、画面が細かいわりに絵を描く力が小さいので、はじめから軽くする（ユーザー 2026-12-18「iPad だともっさり」）。
//   - 細かさは 1.5 倍から（iPad は画面が2倍なので、描く点の数が約半分になる）
//   - 影は 1秒に15回だけ描き直す（影は光から見た絵なので、カメラを回しても描き直さなくてよい。動くのはキャラと、動かしている家具くらい）
const TOUCH = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
const START_SHARPNESS = TOUCH ? 1.5 : 2;
const SHADOW_EVERY = TOUCH ? 1 / 15 : 0; // 秒。0 = 毎回
const FRAME_REST = 1000 / 8; // 着替えの画面などが前にあるとき（部屋は後ろで、ゆっくり動くだけでよい）
/** 公開している所では、shader の間違いさがしをしない（そのぶん、開くときに止まらない）。手元（localhost）では続ける */
export const CHECK_SHADERS = typeof location === 'undefined' || /(^|\.)localhost$|^127\./.test(location.hostname);

export function createStage(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.debug.checkShaderErrors = CHECK_SHADERS;
  // iPad で、ほかのアプリへ行って戻ると、3D の描画が失われることがある（画面が真っ黒になる）。
  // 戻ってきたら、開き直す（セーブもタイマーも保存してあるので、続きから始まる）
  canvas.addEventListener('webglcontextlost', (event) => event.preventDefault());
  canvas.addEventListener('webglcontextrestored', () => location.reload());
  let sharpness = START_SHARPNESS; // 画面の細かさの上限
  const pixelRatio = () => Math.min(window.devicePixelRatio || 1, sharpness);
  renderer.setPixelRatio(pixelRatio());
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.VSMShadowMap; // ふちのぼけた、やわらかい影
  renderer.shadowMap.autoUpdate = SHADOW_EVERY === 0;
  let shadowAge = Infinity; // 影を描き直してからの時間（秒）

  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 100);

  let centerU = 1; // 画面の上方向で測った、部屋のまんなかの高さ
  let half = { w: 4, h: 4 }; // zoom 1 のときに見えている範囲の半分（ワールド単位）
  let framed = { w: 4, d: 4, h: 2.7 };
  // 画面の上下に操作パネルを置くぶんの余白（ワールド単位）。
  // covered は、画面の上のうち、タイマーが横いっぱいにふさいでいる割合（0〜0.5。ui/layout.js）。
  let pad = { top: 0, bottom: 0.7, covered: 0 };
  let lift = 0; // その余白のぶん、部屋を下げる量
  const view = { ...DEFAULT_VIEW };

  /**
   * その高さ（pitch）から見たときに、部屋がちょうど収まる範囲を測る。
   * 左右に回しても大きさが変わらないよう、どの向きから見ても収まる広さをとる。
   * 上下に動かしたときは、そのつど測り直す（見下ろすほど床が広く、横から見るほど壁が高く映るため）。
   */
  function fit(pitch) {
    const { w, d, h } = framed;
    let maxR = 0, minU = Infinity, maxU = -Infinity;
    const corner = new THREE.Vector3();
    const STEPS = 16;
    for (let i = 0; i < STEPS; i++) {
      const yaw = (Math.PI * 2 * i) / STEPS;
      const { right, up } = basisAt(yaw, pitch);
      for (const x of [-w / 2, w / 2]) {
        for (const y of [-0.25, h]) {
          for (const z of [-d / 2, d / 2]) {
            corner.set(x, y, z);
            maxR = Math.max(maxR, Math.abs(corner.dot(right)));
            const u = corner.dot(up);
            minU = Math.min(minU, u);
            maxU = Math.max(maxU, u);
          }
        }
      }
    }
    const needWidth = maxR * 2 * MARGIN;
    const needHeight = (maxU - minU) * MARGIN + pad.top + pad.bottom;
    const aspect = (canvas.clientWidth || window.innerWidth) / (canvas.clientHeight || window.innerHeight);
    const covered = pad.covered ?? 0;
    const viewH = Math.max(needHeight / (1 - covered), needWidth / aspect);
    lift = (pad.top + viewH * covered - pad.bottom) / 2;
    return { centerU: (minU + maxU) / 2, half: { w: (viewH * aspect) / 2, h: viewH / 2 } };
  }

  /** 見え方を、決まりの範囲に収める。部屋が画面の外へ行ってしまわないところまで、中心をずらせる。 */
  function clampView(v) {
    const zoom = clamp(finite(v.zoom, 1), VIEW_LIMITS.zoomMin, VIEW_LIMITS.zoomMax);
    const maxX = half.w * (1 - (1 - PAN_SLACK) / zoom);
    const maxY = half.h * (1 - (1 - PAN_SLACK) / zoom);
    return {
      yaw: finite(v.yaw, 0),
      pitch: clamp(finite(v.pitch, 0), VIEW_LIMITS.pitchMin, VIEW_LIMITS.pitchMax),
      zoom,
      x: clamp(finite(v.x, 0), -maxX, maxX),
      y: clamp(finite(v.y, 0), -maxY, maxY),
    };
  }

  function applyView() {
    view.pitch = clamp(finite(view.pitch, 0), VIEW_LIMITS.pitchMin, VIEW_LIMITS.pitchMax);
    ({ centerU, half } = fit(view.pitch));
    camera.top = half.h;
    camera.bottom = -half.h;
    camera.left = -half.w;
    camera.right = half.w;
    Object.assign(view, clampView(view));
    const { dir, right, up } = basisAt(view.yaw, view.pitch);
    const target = new THREE.Vector3()
      .addScaledVector(right, view.x)
      .addScaledVector(up, centerU + lift + view.y);
    camera.position.copy(target).addScaledVector(dir, DISTANCE);
    camera.lookAt(target);
    camera.zoom = view.zoom;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
  }

  /** 部屋の大きさ（幅 w・奥行き d・壁の高さ h）と上下の余白に合わせて、全体が画面に収まるようにする。 */
  function frameRoom(room = framed, padding = pad) {
    framed = room;
    pad = padding;
    resize();
  }

  function resize() {
    const w = canvas.clientWidth || window.innerWidth;
    const h = canvas.clientHeight || window.innerHeight;
    renderer.setSize(w, h, false);
    applyView();
  }
  window.addEventListener('resize', resize);
  resize();

  const frameCallbacks = [];
  let resting = () => false; // true のあいだは、ゆっくり描く
  let last = performance.now();
  let slowTime = 0;
  let touchedAt = last;
  for (const type of ['pointermove', 'pointerdown', 'wheel', 'keydown']) {
    window.addEventListener(type, () => { touchedAt = performance.now(); }, { passive: true, capture: true });
  }
  /** 重い状態が続いていたら、画面の細かさを下げる。seconds = 前のコマからの時間 */
  function easeLoad(seconds) {
    if (seconds > 0.5) slowTime = 0; // タブを離れていた
    else slowTime = Math.max(0, slowTime + (seconds > SLOW_FRAME ? seconds : -seconds * 2));
    if (slowTime < SLOW_SECONDS) return;
    slowTime = 0;
    const next = PIXEL_STEPS.find((one) => one < pixelRatio() - 0.01);
    if (!next) return;
    sharpness = next;
    renderer.setPixelRatio(pixelRatio());
    resize();
  }
  function frame(now) {
    requestAnimationFrame(frame);
    const calm = now - touchedAt > CALM_AFTER;
    const rest = resting();
    if (now - last < (rest ? FRAME_REST : calm ? FRAME_CALM : FRAME_ACTIVE) - FRAME_SLACK) return;
    // タブを離れて戻ったときに動きが飛ばないよう、1コマの時間に上限をつける。
    const dt = Math.min((now - last) / 1000, 0.1);
    // 重さは、見ているだけのときも見る（30コマのときも、1/27 秒より長くかかれば重い）
    if (!rest) easeLoad((now - last) / 1000);
    last = now;
    for (const fn of frameCallbacks) fn(dt);
    if (SHADOW_EVERY) {
      shadowAge += dt;
      if (shadowAge >= SHADOW_EVERY) {
        renderer.shadowMap.needsUpdate = true;
        shadowAge = 0;
      }
    }
    renderer.render(scene, camera);
  }
  requestAnimationFrame(frame);

  return {
    renderer,
    scene,
    camera,
    frameRoom,
    onFrame: (fn) => frameCallbacks.push(fn),
    /** when() が true のあいだ、部屋はゆっくり描く（前に別の 3D 画面があるときなど） */
    restWhen: (when) => { resting = when; },
    /** 見え方を変える。範囲に収めた結果を返す。 */
    setView(next) {
      Object.assign(view, next);
      applyView();
      return { ...view };
    },
    clampView,
    get view() { return { ...view }; },
    /** zoom 1 のときに見えている範囲の半分（ワールド単位）。 */
    get viewHalf() { return { ...half }; },
  };
}
