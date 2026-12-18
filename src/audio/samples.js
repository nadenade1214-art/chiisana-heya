// 録音した音の素材（assets/sounds/）を読み込む。出典は CREDITS.md。
// 読み込みに失敗したとき（ファイルがない・通信できない）は、呼び出した側がその場で作る音に切り替える。

const loading = new Map(); // url → Promise<AudioBuffer>

/** 素材の場所。このファイルからの相対で決めるので、ページをどこに置いても読める。 */
export const soundUrl = (path) => new URL(`../../assets/sounds/${path}`, import.meta.url).href;

/** 素材を読み込んで、鳴らせる形にする。同じ素材は1回だけ読む。 */
export function loadSample(context, url) {
  if (!loading.has(url)) {
    const job = fetch(url)
      .then((response) => {
        if (!response.ok) throw new Error(`${response.status} ${url}`);
        return response.arrayBuffer();
      })
      .then((data) => context.decodeAudioData(data));
    job.catch(() => loading.delete(url)); // 次のときに、もう一度試せるように
    loading.set(url, job);
  }
  return loading.get(url);
}

/** 読み込んだ素材を忘れる（長い環境音は大きいので、使わなくなったら手放す）。 */
export function forgetSample(url) {
  loading.delete(url);
}

/**
 * 素材の大きさ（音量）の目安。
 *   peak     いちばん大きいところ
 *   typical  「大きめのところ」の大きさ（上から0.1%の位置）。ごくまれな「ぱちっ」に引っぱられない。
 */
export function measure(buffer) {
  const STEP = 16;
  const data = buffer.getChannelData(0);
  const levels = new Float32Array(Math.floor(data.length / STEP));
  for (let i = 0; i < levels.length; i++) levels[i] = Math.abs(data[i * STEP]);
  levels.sort();
  return {
    peak: levels.length ? levels[levels.length - 1] : 0,
    typical: levels.length ? levels[Math.floor(levels.length * 0.999)] : 0,
  };
}
