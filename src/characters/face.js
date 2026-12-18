// 顔：目線・まばたき・口。顔は頭に貼った絵（model/kit.js の facePicture）なので、ようすが変わったときだけ描き直す。
//   目線  見たいほうへ、頭より先に動く。何もないときも、ときどき小さく動く
//   目    開き具合（まばたき・眠気）は idle.js・actions.js・life.js が eyes.open に入れる。ここは絵にするだけ
//   口    ふだんは「なんでもない口」。うれしいときだけ、しばらくほほえむ
import * as THREE from 'three';

const rand = (min, max) => min + Math.random() * (max - min);
const clamp = THREE.MathUtils.clamp;
const FINE = 12; // 目線と目の開きは、この細かさで区切る（描き直す回数を減らす）

/** @param picture 顔の絵　@param eyes { open } 目の開き具合（1 = ふつう、0 = 閉じる） */
export function createFace(picture, eyes) {
  const gaze = { x: 0, y: 0 };
  const goal = { x: 0, y: 0 };
  const drift = { x: 0, y: 0, left: 1 };
  let smileLeft = 0;
  let open = 0;
  let drawn = '';

  return {
    /** 見たいほう。x = 左右（プラス = キャラの左）、y = 上下（プラス = 上）。-1〜1 */
    look(x, y) {
      goal.x = clamp(x, -1, 1);
      goal.y = clamp(y, -1, 1);
    },
    /** しばらく、ほほえむ。 */
    smile(seconds = 3) { smileLeft = Math.max(smileLeft, seconds); },
    /** 口を開く（あくび）。0 = 閉じる */
    yawn(amount) { open = amount; },
    /** 目の開き具合が決まったあとに呼ぶ。 */
    update(dt) {
      drift.left -= dt;
      if (drift.left <= 0) {
        drift.left = rand(1.2, 3.6);
        const still = Math.random() < 0.45;
        drift.x = still ? 0 : rand(-0.4, 0.4);
        drift.y = still ? 0 : rand(-0.3, 0.3);
      }
      // 目は、すっと動いて止まる。
      const quick = 1 - Math.exp(-dt * 16);
      const calm = 1 - Math.min(1, Math.hypot(goal.x, goal.y) * 2);
      gaze.x += (clamp(goal.x + drift.x * calm, -1, 1) - gaze.x) * quick;
      gaze.y += (clamp(goal.y + drift.y * calm, -1, 1) - gaze.y) * quick;
      smileLeft -= dt;

      const step = (v) => Math.round(v * FINE) / FINE;
      const state = {
        open: step(eyes.open),
        gaze: [step(gaze.x), step(gaze.y)],
        mouth: smileLeft > 0 ? 'smile' : 'plain',
        yawn: open > 0.05 ? step(open) : 0,
      };
      const key = JSON.stringify(state);
      if (key === drawn) return;
      drawn = key;
      picture.userData.redraw(state);
    },
  };
}
