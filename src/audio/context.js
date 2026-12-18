// 音を鳴らすための土台。合図の音（chime.js）と環境音（ambient.js）が共有する。
// ブラウザの決まりで、音は画面に触れたあとでないと鳴らせない。最初の操作で unlockAudio を呼ぶ。

let context = null;

export function unlockAudio() {
  try {
    context ??= new (window.AudioContext || window.webkitAudioContext)();
    if (context.state === 'suspended') context.resume();
  } catch {
    context = null; // 音が使えなくても、ほかは動かす
  }
  return context;
}

export function audioContext() {
  return context;
}
