// セーブデータの読み書き。バージョンアップしても消えないようにするための約束：
//   1. データには必ず version を入れる。
//   2. 形を変えるときは SAVE_VERSION を1つ上げ、MIGRATIONS に「古い形 → 新しい形」の変換を足す。
//   3. 項目を足すだけなら、defaults.js に足せば、古いデータには自動で補われる。
//   4. 読めないデータは捨てずに、別の名前で残しておく。形を変える前のデータも、控えを残す。
import { SAVE_VERSION, defaultState } from './defaults.js';
import { CHEAT } from '../core/cheat.js';
import { tidyLayout } from '../furniture/grid.js';

const BASE_KEY = 'chiisana-shuchu-beya/save';
const CHEAT_KEY = `${BASE_KEY}/cheat`;
// チートモードの記録は、本番とは別の場所に保存する。
export const KEY = CHEAT ? CHEAT_KEY : BASE_KEY;

// 控えから戻したあと、ページを開き直すまでのあいだに、古い中身で上書きしないための止め金。
let frozen = false;
export function freezeSave() {
  frozen = true;
}

// 例）1: (s) => { s.bells = 0; return s; }   ← version 1 のデータを version 2 の形にする
const MIGRATIONS = {
  // 1 → 2：家具をマス目に合わせ、重なりをなくす。置き場所がなくなった家具は、持ち物にしまう。
  1: (s) => {
    tidyLayout(s);
    return s;
  },
  // 2 → 3：キャラを新しい8体に入れかえる。前の動物・毛の色・柄はなくなり、だれにするかは着替えで選ぶ。小物・椅子・作業はそのまま。
  2: (s) => {
    s.characters = (s.characters ?? []).map(({ species, colors, coat, ...rest }) => ({ ...rest, who: 'kinako', outfits: {} }));
    return s;
  },
  // 3 → 4：小物を、全員で1つから、子ごとに。いままでの小物は、いま選んでいる子のものにする（ほかの子は、なし）。
  3: (s) => {
    s.characters = (s.characters ?? []).map(({ accessory, ...rest }) => ({
      ...rest,
      accessories: { ...(rest.accessories ?? {}), ...(accessory && accessory !== 'none' ? { [rest.who ?? 'kinako']: accessory } : {}) },
    }));
    return s;
  },
  // 4 → 5：窓を、部屋の作りから家具（動かせる壁のもの）にする。いままでと同じ、奥の壁の左から 2.35 のあたりに置く。
  4: (s) => {
    s.furniture = s.furniture ?? [];
    if (!s.furniture.some((f) => f.type === 'window')) s.furniture.unshift(windowAt(s.room));
    return s;
  },
};

/** 前の版の窓の場所（奥の壁の、左の壁から 2.35。マス目に合わせると 2.375）に置いた窓 */
function windowAt(room = { w: 4, d: 4 }) {
  return { id: 'window-1', type: 'window', x: -room.w / 2 + 2.375, z: -room.d / 2, rot: 0, y: 1.625, stored: false };
}
/** 窓は、いつも1つ部屋にある（しまわれていたら出し、なければ置く）。控えから戻したデータのためにも。 */
function keepWindow(state) {
  const one = state.furniture.find((f) => f.type === 'window');
  if (!one) state.furniture.unshift(windowAt(state.room));
  else {
    one.stored = false;
    state.furniture = state.furniture.filter((f) => f.type !== 'window' || f === one); // 窓は1つだけ（穴も1つしかあけられない）
  }
  return state;
}

function migrate(state) {
  let version = Number.isInteger(state.version) ? state.version : 1;
  while (version < SAVE_VERSION) {
    const step = MIGRATIONS[version];
    if (step) state = step(state);
    version += 1;
  }
  state.version = Math.max(version, SAVE_VERSION);
  return state;
}

function fillMissing(state) {
  const base = defaultState();
  for (const key of Object.keys(base)) {
    const fallback = base[key];
    const isGroup = fallback && typeof fallback === 'object' && !Array.isArray(fallback);
    if (state[key] === undefined || state[key] === null) {
      state[key] = fallback;
    } else if (isGroup) {
      // room・settings・timer のようなまとまりは、足りない項目だけを補う。
      state[key] = { ...fallback, ...state[key] };
    }
  }
  return state;
}

/** 読んだデータを、いまの版の形にそろえる。 */
/**
 * やめた設定の跡を消す（2026-12-16）。
 * 自動の着替え（dress）：服は、自分で選んだもの（outfits）に戻る。
 * 見た目の案（timerStyle・motion・furnitureStyle）：タイマーは隅、動きは普通、家具は丸みに決めた。部屋の色は模様替えで選ぶ（room.paletteId）。
 */
function dropDress(state) {
  for (const key of ['dress', 'timerStyle', 'motion', 'furnitureStyle']) delete state.settings[key];
  for (const one of state.characters) delete one.dress;
  return state;
}
export const upgrade = (parsed) => keepWindow(dropDress(fillMissing(migrate(parsed))));

export function loadState() {
  let raw = null;
  try {
    raw = localStorage.getItem(KEY);
    // チートモードをはじめて開いたときは、本番の部屋の写しから始める（本番は書きかえない）。
    if (!raw && CHEAT) raw = localStorage.getItem(BASE_KEY);
  } catch {
    return defaultState(); // 保存が使えない環境でも、部屋は見られるようにする
  }
  if (!raw) return defaultState();
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') throw new Error('セーブデータの形が違います');
    const before = Number.isInteger(parsed.version) ? parsed.version : 1;
    if (before < SAVE_VERSION) {
      try {
        localStorage.setItem(`${KEY}/before-v${SAVE_VERSION}`, raw);
      } catch { /* 控えが残せなくても続ける */ }
    }
    return upgrade(parsed);
  } catch (error) {
    console.warn('セーブデータを読めませんでした。控えを残して、最初の部屋から始めます。', error);
    try {
      localStorage.setItem(`${KEY}/unreadable-${Date.now()}`, raw);
    } catch { /* 控えが残せなくても続ける */ }
    return defaultState();
  }
}

/** チートモードの記録を消す。次に開くと、本番の部屋の写しから始まる。 */
export function clearCheatSave() {
  try {
    localStorage.removeItem(CHEAT_KEY);
  } catch { /* 消せなくても続ける */ }
}

export function saveState(state) {
  if (frozen) return false;
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
    return true;
  } catch (error) {
    console.warn('セーブできませんでした。', error);
    return false;
  }
}
