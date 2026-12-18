// 画面の上の並び：左上のボタンの列が、どこまで下に来ているかを測って、CSS と部屋の置き方に伝える。
//   --hud-bottom … ボタンの列の下のはし（px）。狭い画面のタイマーや、「記録」などの画面は、この下に置く（style.css）
//   covered()    … 画面の上のうち、タイマーが横いっぱいにふさいでいる割合。部屋は、その下に収める

const MOST = 0.5; // 部屋のために、少なくとも下半分は空ける

export function createLayout({ onResize }) {
  const hud = document.getElementById('hud');
  const timer = document.getElementById('timer');
  let key = ''; // 画面の大きさと、タイマーの見せ方
  let tallest = 0;

  function measure() {
    document.documentElement.style.setProperty('--hud-bottom', `${Math.round(hud.getBoundingClientRect().bottom)}px`);
  }

  /** タイマーが画面の隅にあるときは 0（部屋は、いままでどおりの場所に置く）。 */
  function covered() {
    const box = timer.getBoundingClientRect();
    if (box.left > window.innerWidth / 2) return 0;
    // 集中が始まるとタイマーは低くなる。そのたびに部屋が動かないよう、いちばん高いときに合わせておく。
    const now = `${window.innerWidth}x${window.innerHeight}`;
    if (now !== key) tallest = 0;
    key = now;
    tallest = Math.max(tallest, box.bottom + 8);
    return Math.min(MOST, tallest / window.innerHeight);
  }

  measure();
  new ResizeObserver(measure).observe(hud); // ベルの桁が増えて、折り返したときのため
  window.addEventListener('resize', () => {
    measure();
    onResize();
  });
  return { covered };
}
