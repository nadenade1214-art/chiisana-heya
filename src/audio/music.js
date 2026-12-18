// 手持ちの音楽ファイル（mp3 など）を読み込んで流す。
// ファイルはこの端末の中だけで使い、どこにも送らない。ページを閉じると、読み込みはやり直しになる。

export function createMusic({ onChange }) {
  const player = new Audio();
  player.preload = 'metadata';
  const tracks = []; // { name, url }
  let index = -1;

  function load(i) {
    index = i;
    player.src = tracks[i].url;
  }

  async function play() {
    if (index < 0) return;
    try {
      await player.play();
    } catch {
      // 再生できないファイルは飛ばさず、止まったままにする（表示で分かるようにする）
    }
    onChange();
  }

  player.addEventListener('ended', () => {
    if (tracks.length === 0) return;
    load((index + 1) % tracks.length); // 最後まで流れたら、次の曲へ。最後の曲のあとは最初に戻る
    play();
  });
  player.addEventListener('pause', onChange);
  player.addEventListener('play', onChange);
  player.addEventListener('error', onChange);

  return {
    /** ファイルを足す。音声ファイルだけを受けつける。 */
    addFiles(files) {
      for (const file of files) {
        if (!file.type.startsWith('audio/')) continue;
        tracks.push({ name: file.name.replace(/\.[^.]+$/, ''), url: URL.createObjectURL(file) });
      }
      if (index < 0 && tracks.length > 0) load(0);
      onChange();
    },
    select(i) {
      if (!tracks[i]) return;
      load(i);
      play();
    },
    toggle() {
      if (index < 0) return;
      if (player.paused) play();
      else player.pause();
    },
    next() {
      if (tracks.length === 0) return;
      const wasPlaying = !player.paused;
      load((index + 1) % tracks.length);
      if (wasPlaying) play();
      else onChange();
    },
    setVolume(value) {
      player.volume = value;
    },
    get tracks() { return tracks; },
    get index() { return index; },
    get playing() { return !player.paused; },
    get failed() { return Boolean(player.error); },
  };
}
