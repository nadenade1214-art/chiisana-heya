// 「記録」の画面の下にある、控えの書き出しと読み込み。中身の扱いは state/backup.js。
import { CHEAT } from '../core/cheat.js';
import { cellsText } from '../room/sizes.js';
import { makeBackup, previousRoom, readBackup, replaceRoom } from '../state/backup.js';
import { minutesText } from './logbook.js';

const MAX_BYTES = 20 * 1024 * 1024; // これより大きいものは、控えではない
const PROBLEMS = {
  newer: 'この控えは、もっと新しい版で作られています。ページを読み込み直してから、もう一度どうぞ。',
  broken: 'このファイルは、控えとして読めませんでした。今の部屋はそのままです。',
};

const pad = (n) => String(n).padStart(2, '0');

function dateText(ms) {
  const date = new Date(ms);
  const year = date.getFullYear() === new Date().getFullYear() ? '' : `${date.getFullYear()}年`;
  return `${year}${date.getMonth() + 1}月${date.getDate()}日 ${date.getHours()}:${pad(date.getMinutes())}`;
}

/** 見くらべる項目。 */
function facts(state) {
  const minutes = state.sessions.reduce((sum, one) => sum + one.minutes, 0);
  return [
    ['集中した時間', minutesText(minutes)],
    ['集中した回数', `${state.sessions.length}回`],
    ['来た日', `${state.visits?.days ?? 0}日`],
    ['ベル', String(state.bells)],
    ['家具', `${state.furniture.length}個`],
    ['部屋', cellsText(state.room.w)],
  ];
}

/** iPad など指で触る画面：共有シートから「ファイルに保存」できるようにする。使えなければ false */
async function share({ name, text }) {
  if (!matchMedia('(pointer: coarse)').matches || !navigator.canShare) return false;
  const file = new File([text], name, { type: 'application/json' });
  if (!navigator.canShare({ files: [file] })) return false;
  try {
    await navigator.share({ files: [file] });
    return true;
  } catch (error) {
    return error?.name === 'AbortError' ? null : false; // null = 自分でやめた
  }
}

/** ホーム画面から開いたアプリか（iPad の Safari では、そうでないと、しばらく開かないとセーブが消えることがある） */
const standalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const iPadSafari = () => /iPad|iPhone/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

function download({ name, text }) {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

export function createBackupPanel({ state, onSaved, toast }) {
  const $ = (id) => document.getElementById(id);
  const panel = $('logbook');
  const check = $('backup-check');
  const fileInput = $('backup-file');
  let waiting = null; // 確かめている控え

  function setChecking(found) {
    waiting = found;
    check.hidden = !found;
    panel.classList.toggle('checking', Boolean(found));
  }

  function refresh() {
    setChecking(null);
    const last = state.settings.lastBackup;
    $('backup-last').textContent = last ? `最後に作ったのは ${dateText(last)}` : 'まだ作っていません';
    $('backup-undo').hidden = !previousRoom();
  }

  function ask(found, title) {
    $('backup-title').textContent = title;
    const now = facts(state);
    $('backup-rows').replaceChildren(...facts(found.state).map(([label, text], i) => {
      const row = document.createElement('tr');
      const head = document.createElement('th');
      head.scope = 'row';
      head.textContent = label;
      row.append(head, ...[now[i][1], text].map((value) => {
        const cell = document.createElement('td');
        cell.textContent = value;
        return cell;
      }));
      return row;
    }));
    const notes = ['今の部屋は残しておくので、呼び戻せます。'];
    if (state.timer.phase !== 'idle') notes.unshift('動いているタイマーは止まります。途中の分は記録に残りません。');
    if (found.cheat && !CHEAT) notes.unshift('これは、チートモードで作った控えです。');
    $('backup-note').textContent = notes.join('\n');
    setChecking(found);
    $('backup-cancel').focus();
  }

  $('backup-home').hidden = !(iPadSafari() && !standalone());

  $('backup-make').addEventListener('click', async () => {
    const date = new Date();
    const file = makeBackup(state, date);
    const shared = await share(file);
    if (shared === null) return; // 共有シートを閉じた：作らなかったことにする
    if (!shared) download(file);
    state.settings.lastBackup = date.getTime();
    onSaved();
    refresh();
    toast(shared ? `控え「${file.name}」を渡しました。「ファイルに保存」を選んだ場所にあります。` : `控えを書き出しました。ダウンロードの中の「${file.name}」です。`);
  });

  fileInput.addEventListener('change', async () => {
    const file = fileInput.files[0];
    if (!file) return;
    let found = { problem: 'broken' };
    try {
      if (file.size <= MAX_BYTES) found = readBackup(await file.text());
    } catch { /* 読めないファイル */ }
    fileInput.value = ''; // 同じファイルを、もう一度選べるように
    if (found.problem) toast(PROBLEMS[found.problem]);
    else ask(found, found.savedAt ? `${dateText(found.savedAt)} の控えに入れ替えますか？` : 'この控えに入れ替えますか？');
  });

  $('backup-undo').addEventListener('click', () => {
    const found = previousRoom();
    if (found) ask(found, `${dateText(found.savedAt)} に入れ替える前の部屋を、呼び戻しますか？`);
  });

  $('backup-go').addEventListener('click', () => {
    if (!waiting) return;
    if (replaceRoom(state, waiting.state)) location.reload();
    else toast('端末に空きがなく、入れ替えられませんでした。今の部屋はそのままです。');
  });
  $('backup-cancel').addEventListener('click', refresh);

  refresh();
  return { refresh };
}
