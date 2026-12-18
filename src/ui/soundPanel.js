// 音の画面：環境音をえらぶ、手持ちの音楽ファイルを読み込んで流す、それぞれの音量。
import { SOUNDS } from '../audio/ambient.js';

export function createSoundPanel({ state, ambient, music, onAmbient, onSettings }) {
  const $ = (id) => document.getElementById(id);
  const sound = state.settings.sound;

  // ---------- 環境音 ----------
  const choices = $('ambient-choices');
  const options = [{ id: null, label: 'なし' }, ...Object.entries(SOUNDS).map(([id, s]) => ({ id, label: s.label }))];
  const buttons = options.map((option) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = option.label;
    button.addEventListener('click', () => onAmbient(option.id));
    choices.append(button);
    return { button, id: option.id };
  });

  const ambientVolume = $('ambient-volume');
  ambientVolume.value = String(sound.ambientVolume);
  ambient.setVolume(sound.ambientVolume);
  ambientVolume.addEventListener('input', () => {
    sound.ambientVolume = Number(ambientVolume.value);
    ambient.setVolume(sound.ambientVolume);
  });
  ambientVolume.addEventListener('change', onSettings);

  // ---------- 音楽 ----------
  const nowEl = $('music-now');
  const listEl = $('music-list');
  const toggle = $('music-toggle');
  const next = $('music-next');

  $('music-files').addEventListener('change', (event) => {
    music.addFiles(event.target.files);
    event.target.value = ''; // 同じファイルをもう一度えらべるように
  });
  toggle.addEventListener('click', () => music.toggle());
  next.addEventListener('click', () => music.next());

  const musicVolume = $('music-volume');
  musicVolume.value = String(sound.musicVolume);
  music.setVolume(sound.musicVolume);
  musicVolume.addEventListener('input', () => {
    sound.musicVolume = Number(musicVolume.value);
    music.setVolume(sound.musicVolume);
  });
  musicVolume.addEventListener('change', onSettings);

  function render() {
    for (const { button, id } of buttons) button.setAttribute('aria-pressed', String(id === sound.ambient));

    const { tracks, index } = music;
    const has = tracks.length > 0;
    toggle.disabled = !has;
    next.disabled = tracks.length < 2;
    toggle.textContent = music.playing ? '止める' : '流す';
    if (!has) nowEl.textContent = 'まだ読み込んでいません';
    else if (music.failed) nowEl.textContent = `「${tracks[index].name}」は再生できませんでした`;
    else nowEl.textContent = `${music.playing ? '♪ ' : ''}${tracks[index].name}`;

    listEl.replaceChildren();
    tracks.forEach((track, i) => {
      const item = document.createElement('li');
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = track.name;
      button.setAttribute('aria-pressed', String(i === index));
      button.addEventListener('click', () => music.select(i));
      item.append(button);
      listEl.append(item);
    });
  }

  render();
  return { render };
}
