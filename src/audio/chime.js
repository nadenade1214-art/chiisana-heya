// タイマーが終わったときの、小さな合図の音。
// 録音したシンギングボウル（assets/sounds/bowl/）を、短く切って鳴らす。出典は CREDITS.md。
// 素材をまだ読めていないとき・読めなかったときは、その場で作る音で代わりにする。
import { audioContext } from './context.js';
import { soundUrl, loadSample, measure } from './samples.js';

const BOWL = soundUrl('bowl/bowl.mp3');
let bowl = null; // { buffer, peak }

/** 合図の音を、先に読み込んでおく（音が使えるようになってから呼ぶ）。 */
export function prepareChime() {
  const context = audioContext();
  if (!context || bowl) return;
  loadSample(context, BOWL)
    .then((buffer) => { bowl = { buffer, peak: measure(buffer).peak || 1 }; })
    .catch((error) => console.warn('合図の音の素材を読めませんでした。その場で作る音を使います。', error));
}

/** ボウルの音を、volume の大きさで鳴らし、seconds で消えるようにする。 */
function ring(context, volume, seconds) {
  const source = context.createBufferSource();
  source.buffer = bowl.buffer;
  const level = context.createGain();
  const t = context.currentTime + 0.05;
  const loud = volume / bowl.peak;
  level.gain.setValueAtTime(loud, t);
  level.gain.setValueAtTime(loud, t + seconds * 0.4);
  level.gain.exponentialRampToValueAtTime(0.0001, t + seconds);
  source.connect(level).connect(context.destination);
  source.start(t);
  source.stop(t + seconds + 0.05);
}

function note(context, frequency, startAt, seconds, volume) {
  const osc = context.createOscillator();
  const gain = context.createGain();
  osc.type = 'sine';
  osc.frequency.value = frequency;
  gain.gain.setValueAtTime(0, startAt);
  gain.gain.linearRampToValueAtTime(volume, startAt + 0.03);
  gain.gain.exponentialRampToValueAtTime(0.0001, startAt + seconds);
  osc.connect(gain).connect(context.destination);
  osc.start(startAt);
  osc.stop(startAt + seconds + 0.05);
}

/** kind: 'focus'（集中の終わり・長めに響く） / 'break'（休憩の終わり・小さく短く） */
export function playChime(kind) {
  const context = audioContext();
  if (!context) return;
  if (bowl) {
    if (kind === 'focus') ring(context, 0.4, 7);
    else ring(context, 0.25, 4);
    return;
  }
  prepareChime();
  const t = context.currentTime + 0.05;
  if (kind === 'focus') {
    note(context, 659.25, t, 1.4, 0.09);
    note(context, 880, t + 0.28, 1.8, 0.09);
  } else {
    note(context, 587.33, t, 1.6, 0.07);
  }
}
