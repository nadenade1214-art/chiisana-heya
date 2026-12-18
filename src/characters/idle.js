// いつも続いている小さな動き：呼吸とまばたき。
// 「考える」「飲む」などの動きは、後でこの上に別のファイルとして重ねる。

const BREATH_SECONDS = 3.8;
const BLINK_CLOSE = 0.06;
const BLINK_OPEN = 0.1;

export function createIdle(character) {
  const { torso, head, eyes, arms } = character.parts;
  const headY = head.position.y;
  const armY = { left: arms.left.position.y, right: arms.right.position.y };

  // キャラごとに呼吸のタイミングをずらす（複数いても揃わないように）。
  let time = Math.random() * BREATH_SECONDS;
  let untilBlink = 1 + Math.random() * 3;
  let blinkTime = -1;
  let blinksLeft = 0;

  function update(dt) {
    time += dt;

    // 呼吸：胸がゆっくりふくらみ、頭と肩がわずかに持ち上がる。
    const breath = Math.sin((time / BREATH_SECONDS) * Math.PI * 2);
    torso.scale.set(1 + 0.018 * breath, 1 + 0.03 * breath, 1 + 0.03 * breath);
    head.position.y = headY + 0.012 * breath;
    arms.left.position.y = armY.left + 0.007 * breath;
    arms.right.position.y = armY.right + 0.007 * breath;

    // まばたき：2〜6秒おき。ときどき2回続けて。
    if (blinkTime < 0) {
      untilBlink -= dt;
      if (untilBlink <= 0) {
        blinkTime = 0;
        blinksLeft = Math.random() < 0.2 ? 1 : 0;
      }
    }
    let open = 1;
    if (blinkTime >= 0) {
      blinkTime += dt;
      if (blinkTime < BLINK_CLOSE) {
        open = 1 - blinkTime / BLINK_CLOSE;
      } else if (blinkTime < BLINK_CLOSE + BLINK_OPEN) {
        open = (blinkTime - BLINK_CLOSE) / BLINK_OPEN;
      } else if (blinksLeft > 0) {
        blinksLeft -= 1;
        blinkTime = 0;
      } else {
        blinkTime = -1;
        untilBlink = 2 + Math.random() * 4;
      }
    }
    eyes.open = open;
  }

  return { update };
}
