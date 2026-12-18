// 記録の控え：セーブデータをまるごと1つのファイルに書き出し、あとから戻す。
//   ファイルの形： { app, savedAt, cheat, save }　save = セーブデータそのもの（形は defaults.js）
//   - 古い版で作った控えも、save.js の移行を通して、いまの形にして読む。
//   - 戻すときは、その直前の部屋を `…/before-restore` に残す。だから、まちがえても呼び戻せる。
//   - 手持ちの音楽ファイルは、もともと保存していないので、控えにも入らない。
import { CHEAT } from '../core/cheat.js';
import { dayKey } from '../core/dates.js';
import { SAVE_VERSION, defaultState } from './defaults.js';
import { KEY, freezeSave, upgrade } from './save.js';

const APP = 'chiisana-shuchu-beya';
const PREVIOUS_KEY = `${KEY}/before-restore`;
const SIGNAL_KEY = `${KEY}/restored-at`; // 戻したことを、同じ部屋を開いているほかのタブに知らせる
const FLAG = `${KEY}/just-restored`; // 開き直したあとのお知らせ用（sessionStorage）

const isObject = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value);
const pad = (n) => String(n).padStart(2, '0');

const wrap = (state, date) => JSON.stringify({ app: APP, savedAt: date.getTime(), cheat: CHEAT, save: state });

/** 書き出すファイルの名前と中身。 */
export function makeBackup(state, date = new Date()) {
  const time = `${pad(date.getHours())}${pad(date.getMinutes())}`;
  return { name: `集中部屋の控え${CHEAT ? '（チート）' : ''}-${dayKey(date)}-${time}.json`, text: wrap(state, date) };
}

/** 部屋を組み立てられる中身か。こわれたファイルで、部屋が開かなくなるのを防ぐ。 */
function usable(save) {
  const roomOk = isObject(save.room) && [save.room.w, save.room.d].every((n) => Number.isFinite(n) && n >= 2 && n <= 20);
  const furnitureOk = Array.isArray(save.furniture) && save.furniture.every((item) => isObject(item)
    && typeof item.id === 'string' && typeof item.type === 'string' && Number.isFinite(item.x) && Number.isFinite(item.z));
  const peopleOk = Array.isArray(save.characters) && save.characters.length > 0 && save.characters.every(isObject);
  const sessionsOk = Array.isArray(save.sessions) && save.sessions.every((one) => isObject(one)
    && Number.isFinite(one.startedAt) && Number.isFinite(one.minutes));
  const settingsOk = isObject(save.settings) && save.settings.focusMinutes > 0 && save.settings.breakMinutes > 0;
  return roomOk && furnitureOk && peopleOk && sessionsOk && settingsOk && Number.isFinite(save.bells) && save.bells >= 0;
}

/**
 * 控えを読む。
 * @returns 読めたら { state, savedAt, cheat }。読めなければ { problem: 'newer'（新しい版で作った）| 'broken'（控えではない・こわれている） }
 */
export function readBackup(text) {
  try {
    const file = JSON.parse(text);
    if (!isObject(file) || file.app !== APP || !isObject(file.save)) return { problem: 'broken' };
    if (file.save.version > SAVE_VERSION) return { problem: 'newer' };
    const state = upgrade(file.save);
    if (!usable(state)) return { problem: 'broken' };
    // 控えを作ったときに動いていたタイマーは、続きにしない（とうに過ぎた時間で、集中が終わったことになるため）。
    state.timer = { ...defaultState().timer, label: typeof state.timer.label === 'string' ? state.timer.label : '' };
    // 先の日付まで数えてあったら（チートモードの「次の日にする」など）、今日までに直す。
    const today = dayKey(new Date());
    if (state.visits.lastDay > today) state.visits.lastDay = today;
    return { state, savedAt: Number.isFinite(file.savedAt) ? file.savedAt : null, cheat: file.cheat === true };
  } catch {
    return { problem: 'broken' };
  }
}

/** 最後に入れ替える前の部屋。なければ null。 */
export function previousRoom() {
  try {
    const text = localStorage.getItem(PREVIOUS_KEY);
    const found = text ? readBackup(text) : null;
    return found?.state ? found : null;
  } catch {
    return null;
  }
}

/**
 * いまの部屋を残してから、next に入れ替える。このあとは、ページを開き直すこと。
 * @returns できたら true。保存できなければ、何も変えずに false。
 */
export function replaceRoom(current, next) {
  let before = null;
  let kept = false;
  try {
    before = localStorage.getItem(PREVIOUS_KEY);
    const text = JSON.stringify(next);
    localStorage.setItem(PREVIOUS_KEY, wrap(current, new Date()));
    kept = true;
    localStorage.setItem(KEY, text);
  } catch (error) {
    console.warn('控えから戻せませんでした。', error);
    try {
      if (kept && before === null) localStorage.removeItem(PREVIOUS_KEY);
      else if (kept) localStorage.setItem(PREVIOUS_KEY, before);
    } catch { /* 元に戻せなくても、いまの部屋はそのまま */ }
    return false;
  }
  freezeSave();
  try {
    localStorage.setItem(SIGNAL_KEY, String(Date.now()));
    sessionStorage.setItem(FLAG, '1');
  } catch { /* 知らせられなくても、入れ替えは済んでいる */ }
  return true;
}

/** 入れ替えて開き直した直後なら true（1回だけ）。 */
export function takeRestored() {
  try {
    const found = sessionStorage.getItem(FLAG) !== null;
    sessionStorage.removeItem(FLAG);
    return found;
  } catch {
    return false;
  }
}

/** 別のタブで入れ替えたときに呼ぶ。古い中身で上書きしないよう、先に保存を止める。 */
export function onRestoredElsewhere(callback) {
  window.addEventListener('storage', (event) => {
    if (event.key !== SIGNAL_KEY || event.newValue === null) return;
    freezeSave();
    callback();
  });
}
