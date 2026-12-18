// タイマーが動いているあいだは、画面を消さない（iPad は、しばらく触らないと画面が暗くなり、部屋もタイマーの合図も止まるため）。
// 使えないブラウザ（古い Safari・通信が https でないとき）では、何もしない。
let want = false;
let lock = null;

async function take() {
  if (!want || lock || document.visibilityState !== 'visible' || !('wakeLock' in navigator)) return;
  try {
    lock = await navigator.wakeLock.request('screen');
    lock.addEventListener('release', () => { lock = null; });
  } catch {
    lock = null; // 電池が少ないときなど、ことわられることがある
  }
}

/** on = 画面を消さないでほしいか */
export function keepAwake(on) {
  want = on;
  if (on) take();
  else if (lock) { lock.release().catch(() => {}); lock = null; }
}

// ほかのアプリから戻ってきたら、もう一度たのむ（見えなくなると、自動で外れる）
document.addEventListener('visibilitychange', take);
