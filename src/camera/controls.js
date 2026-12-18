// カメラの操作：部屋を左右・上下に回す、拡大する。見え方そのものは core/stage.js が映す。
//   マウス    ドラッグで回す（横で左右、縦で上下）／右ドラッグ（または Shift＋ドラッグ）で見る場所をずらす／ホイールで拡大（カーソルの場所に寄る）／ダブルクリックでもとに戻す
//   指        1本でなぞって回す／2本でつまんで拡大、2本のまま動かして見る場所をずらす／2回つづけてタップでもとに戻す
// 画面のボタン（＋−・矢印・戻す）は、ユーザーの希望でなくした（2026-12-16）。
//   キーボード ← → ↑ ↓ で回す／＋ − で拡大・縮小／0 でもとに戻す
// 動きはいつも少しなめらかに追いかける（急に切り替わらない）。
import { DEFAULT_VIEW, VIEW_LIMITS } from '../core/stage.js';

const ROTATE_PER_PIXEL = 0.0035; // ドラッグ1ピクセルで回る角度（ラジアン）
const ROTATE_STEP = (8 * Math.PI) / 180; // キー1回で回る角度
const ZOOM_STEP = 1.3; // キー1回の倍率
const DOUBLE_TAP = { ms: 350, px: 24 }; // 2回つづけてタップとみなす間と、ずれ
const TAP_SLOP = 4; // これより小さい動きは、ドラッグとみなさない（ピクセル）
const FOLLOW = 14; // 追いかける速さ。大きいほどきびきび
const KEYS = ['yaw', 'pitch', 'zoom', 'x', 'y'];

/**
 * @param canStart ドラッグを始めてよいか。模様替えで家具をつかんでいるときは false を返してもらう。
 * @param canReset 2回つづけてタップ（ダブルクリック）で、もとの見え方に戻してよいか。
 * @param onChange 見え方の「行き先」が変わるたびに呼ぶ（保存に使う）。
 */
export function createViewControls({ stage, initial, canStart = () => true, canReset = () => true, onChange = () => {} }) {
  const canvas = stage.renderer.domElement;
  let target = stage.clampView({ ...DEFAULT_VIEW, ...initial });
  let current = stage.setView(target);

  function setTarget(next) {
    target = stage.clampView(next);
    onChange({ ...target });
  }

  stage.onFrame((dt) => {
    target = stage.clampView(target); // 画面の大きさが変わると、ずらせる範囲も変わる
    if (KEYS.every((key) => current[key] === target[key])) return;
    const k = 1 - Math.exp(-dt * FOLLOW);
    const next = {};
    for (const key of KEYS) {
      const gap = target[key] - current[key];
      next[key] = Math.abs(gap) < 0.0005 ? target[key] : current[key] + gap * k;
    }
    current = stage.setView(next);
  });

  /** 画面の点（クライアント座標）を、中心 0・端 ±1 の座標にする。 */
  function toNdc(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    return [((clientX - rect.left) / rect.width) * 2 - 1, -(((clientY - rect.top) / rect.height) * 2 - 1)];
  }
  /** 画面の1ピクセルが、いまの拡大でワールドのどれだけにあたるか。 */
  function unitsPerPixel() {
    return (stage.viewHalf.w * 2) / canvas.getBoundingClientRect().width / target.zoom;
  }

  /** 左右に yaw、上下に pitch だけ回す。 */
  function rotateBy(yaw, pitch = 0) {
    let nextYaw = target.yaw + yaw;
    // 一周したら数を巻き戻す（見た目は同じ）。何周しても「戻す」がすぐ戻るように。
    if (Math.abs(nextYaw) > Math.PI) {
      const turn = nextYaw > 0 ? -Math.PI * 2 : Math.PI * 2;
      nextYaw += turn;
      current = stage.setView({ ...current, yaw: current.yaw + turn });
    }
    setTarget({ ...target, yaw: nextYaw, pitch: target.pitch + pitch });
  }
  function panBy(dxPixels, dyPixels) {
    const unit = unitsPerPixel();
    setTarget({ ...target, x: target.x - dxPixels * unit, y: target.y + dyPixels * unit });
  }
  /** その倍率にする。画面のその点（nx, ny）にあるものが、動かないようにする。 */
  function zoomTo(zoom, nx = 0, ny = 0) {
    const from = target.zoom;
    const to = Math.min(VIEW_LIMITS.zoomMax, Math.max(VIEW_LIMITS.zoomMin, zoom));
    const shift = 1 / from - 1 / to;
    const { w, h } = stage.viewHalf;
    setTarget({ ...target, zoom: to, x: target.x + nx * w * shift, y: target.y + ny * h * shift });
  }
  function zoomBy(factor, nx, ny) {
    zoomTo(target.zoom * factor, nx, ny);
  }
  function reset() {
    setTarget({ ...DEFAULT_VIEW });
  }

  // ---------- 指・マウス ----------
  const pointers = new Map(); // pointerId → { x, y }
  let gesture = null;

  function beginSingle(event, x, y) {
    const pan = Boolean(event) && (event.shiftKey || event.button === 1 || event.button === 2);
    gesture = { type: pan ? 'pan' : 'rotate', x, y, moved: false };
  }
  function beginPinch() {
    const [a, b] = [...pointers.values()];
    // zoom は、上限・下限で止める前の倍率。指を戻したぶんが、そのまま戻るようにする。
    gesture = { type: 'pinch', distance: Math.hypot(a.x - b.x, a.y - b.y), x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, zoom: target.zoom };
  }

  canvas.addEventListener('pointerdown', (event) => {
    if (event.button > 2) return;
    if (event.button === 1) event.preventDefault(); // 中ボタンの自動スクロールを出さない
    if (pointers.size === 0 && !canStart(event)) return;
    if (pointers.size >= 2) return;
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    try {
      canvas.setPointerCapture(event.pointerId); // 指が画面の外に出ても、動きを受け取りつづける
    } catch { /* つかめない種類の入力でも、そのまま続ける */ }
    if (pointers.size === 1) beginSingle(event, event.clientX, event.clientY);
    else beginPinch();
  });

  canvas.addEventListener('pointermove', (event) => {
    const point = pointers.get(event.pointerId);
    if (!point || !gesture) return;
    point.x = event.clientX;
    point.y = event.clientY;

    if (gesture.type === 'pinch') {
      const [a, b] = [...pointers.values()];
      const distance = Math.hypot(a.x - b.x, a.y - b.y);
      const x = (a.x + b.x) / 2;
      const y = (a.y + b.y) / 2;
      panBy(x - gesture.x, y - gesture.y);
      if (gesture.distance > 0 && distance > 0) {
        gesture.zoom *= distance / gesture.distance;
        zoomTo(gesture.zoom, ...toNdc(x, y));
      }
      Object.assign(gesture, { distance, x, y });
      return;
    }

    const dx = event.clientX - gesture.x;
    const dy = event.clientY - gesture.y;
    if (!gesture.moved && Math.hypot(dx, dy) < TAP_SLOP) return;
    gesture.moved = true;
    gesture.x = event.clientX;
    gesture.y = event.clientY;
    if (gesture.type === 'pan') panBy(dx, dy);
    else rotateBy(-dx * ROTATE_PER_PIXEL, dy * ROTATE_PER_PIXEL); // 指についてくるように、部屋を回す
    canvas.classList.add('turning');
  });

  let lastTap = null; // { time, x, y }
  /** 動かさずに離したら「タップ」。すぐにもう1回タップしたら、もとの見え方に戻す。 */
  function tapped(event) {
    const now = performance.now();
    const again = lastTap && now - lastTap.time < DOUBLE_TAP.ms && Math.hypot(event.clientX - lastTap.x, event.clientY - lastTap.y) < DOUBLE_TAP.px;
    lastTap = again ? null : { time: now, x: event.clientX, y: event.clientY };
    if (again && canReset()) reset();
  }

  function release(event) {
    if (!pointers.has(event.pointerId)) return;
    if (event.type === 'pointerup' && pointers.size === 1 && gesture?.type !== 'pinch' && !gesture?.moved) tapped(event);
    pointers.delete(event.pointerId);
    if (canvas.hasPointerCapture(event.pointerId)) canvas.releasePointerCapture(event.pointerId);
    if (pointers.size === 1) {
      // つまんでいた指の片方を離したら、残った指でそのまま回せる。
      const [rest] = [...pointers.values()];
      beginSingle(null, rest.x, rest.y);
    } else {
      gesture = null;
      canvas.classList.remove('turning');
    }
  }
  canvas.addEventListener('pointerup', release);
  canvas.addEventListener('pointercancel', release);

  // 右ドラッグを使うので、右クリックのメニューは出さない。
  canvas.addEventListener('contextmenu', (event) => event.preventDefault());

  canvas.addEventListener('wheel', (event) => {
    event.preventDefault(); // ページごと拡大・スクロールしないようにする
    const lines = event.deltaMode === 1 ? 16 : 1;
    // トラックパッドでつまむと ctrlKey つきで届く。動きが小さいので、強めに効かせる。
    const strength = event.ctrlKey ? 0.01 : 0.0015;
    zoomBy(Math.exp(-event.deltaY * lines * strength), ...toNdc(event.clientX, event.clientY));
  }, { passive: false });

  window.addEventListener('keydown', (event) => {
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    if (event.target instanceof Element && event.target.closest('input, select, textarea')) return;
    if (event.key === 'ArrowLeft') rotateBy(ROTATE_STEP);
    else if (event.key === 'ArrowRight') rotateBy(-ROTATE_STEP);
    else if (event.key === 'ArrowUp') rotateBy(0, ROTATE_STEP);
    else if (event.key === 'ArrowDown') rotateBy(0, -ROTATE_STEP);
    else if (event.key === '+' || event.key === '=') zoomBy(ZOOM_STEP);
    else if (event.key === '-') zoomBy(1 / ZOOM_STEP);
    else if (event.key === '0') reset();
    else return;
    event.preventDefault();
  });

  return {
    /** いま向かっている見え方。 */
    get target() { return { ...target }; },
    /** もとの見え方のままか。 */
    get isDefault() { return KEYS.every((key) => Math.abs(target[key] - DEFAULT_VIEW[key]) < 0.001); },
    reset,
  };
}
