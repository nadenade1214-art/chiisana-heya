// 集中/休憩タイマーの中身。画面のことは知らず、セーブデータ（state）だけを書きかえる。
//   - 残り時間は「終わる時刻」から計算する。タブを裏にしていても、開き直しても、ずれない。
//   - 集中を終えると、記録（state.sessions）が1つ増え、ベル（state.bells）がもらえる。
//   - 途中で終えても、そこまでの分はちゃんと記録する。
//
// state.timer の形:
//   { phase: 'idle'|'focus'|'break', paused, endsAt, remainingMs, plannedMs, startedAt, label, minuteMs }
//   minuteMs は、この時間を数えたときの「1分」の長さ。速さを切り替えたときの直しに使う。

import { SECONDS_PER_MINUTE } from '../core/cheat.js';

// タイマーの「1分」の長さ。ふつうは60秒。チートモードでは短くなる（core/cheat.js）。
export const MINUTE_MS = SECONDS_PER_MINUTE * 1000;
export const BELLS_PER_MINUTE = 10;

export function idleTimer(label = '') {
  return { phase: 'idle', paused: false, endsAt: null, remainingMs: null, plannedMs: null, startedAt: null, label, minuteMs: MINUTE_MS };
}

export function createTimer(state, { onChange, onFocusDone, onBreakDone }) {
  const now = () => Date.now();

  // 「1分」の長さが前に開いたときと違うとき（チートモードで速さを切り替えたとき）は、
  // 動いているタイマーの残りと予定を、いまの速さに直す。25分の集中は、どの速さで終えても25分。
  function matchSpeed() {
    const t = state.timer;
    const was = t.minuteMs > 0 ? t.minuteMs : MINUTE_MS;
    if (t.phase !== 'idle' && was !== MINUTE_MS) {
      const scale = MINUTE_MS / was;
      t.plannedMs *= scale;
      if (t.paused) t.remainingMs *= scale;
      else t.endsAt = now() + Math.max(0, t.endsAt - now()) * scale;
    }
    t.minuteMs = MINUTE_MS;
  }
  matchSpeed();

  function remainingMs() {
    const t = state.timer;
    if (t.phase === 'idle') return state.settings.focusMinutes * MINUTE_MS;
    if (t.paused) return t.remainingMs;
    return Math.max(0, t.endsAt - now());
  }

  /** 画面に出すための、いまの様子。 */
  function view() {
    const t = state.timer;
    return {
      phase: t.phase,
      paused: t.paused,
      remainingMs: remainingMs(),
      plannedMs: t.phase === 'idle' ? state.settings.focusMinutes * MINUTE_MS : t.plannedMs,
      label: t.label,
    };
  }

  function start(label = '') {
    if (state.timer.phase !== 'idle') return;
    const plannedMs = state.settings.focusMinutes * MINUTE_MS;
    state.timer = {
      ...idleTimer(label.trim()),
      phase: 'focus',
      endsAt: now() + plannedMs,
      plannedMs,
      startedAt: now(),
    };
    onChange();
  }

  function pause() {
    const t = state.timer;
    if (t.phase !== 'focus' || t.paused) return;
    t.remainingMs = Math.max(0, t.endsAt - now());
    t.endsAt = null;
    t.paused = true;
    onChange();
  }

  function resume() {
    const t = state.timer;
    if (!t.paused) return;
    t.endsAt = now() + t.remainingMs;
    t.remainingMs = null;
    t.paused = false;
    onChange();
  }

  function setLabel(label) {
    state.timer.label = label;
  }

  // 集中を終える。1分以上なら記録してベルを渡し、休憩に入る。
  function finishFocus(endedAt, focusedMs) {
    const t = state.timer;
    const minutes = Math.floor(focusedMs / MINUTE_MS + 1e-6);
    const label = (t.label ?? '').trim();
    if (minutes < 1) {
      state.timer = idleTimer(label);
      onFocusDone(null);
      return;
    }
    const session = {
      id: `s-${endedAt}`,
      startedAt: t.startedAt,
      endedAt,
      minutes,
      label,
      activity: state.characters[0]?.activity ?? null,
      bells: minutes * BELLS_PER_MINUTE,
    };
    state.sessions.push(session);
    state.bells += session.bells;

    const breakMs = state.settings.breakMinutes * MINUTE_MS;
    state.timer = {
      ...idleTimer(label),
      phase: 'break',
      endsAt: endedAt + breakMs,
      plannedMs: breakMs,
      startedAt: endedAt,
    };
    onFocusDone(session);
  }

  /** いまの集中／休憩を、自分で終える。 */
  function end() {
    const t = state.timer;
    if (t.phase === 'focus') {
      finishFocus(now(), t.plannedMs - remainingMs());
    } else if (t.phase === 'break') {
      state.timer = idleTimer(t.label);
      onBreakDone({ early: true });
    } else {
      return;
    }
    onChange();
  }

  /** 時間が来ていたら次へ進める。画面を閉じていた間に終わった分も、ここで片づく。 */
  function tick() {
    let changed = false;
    let t = state.timer;
    if (t.phase === 'focus' && !t.paused && now() >= t.endsAt) {
      finishFocus(t.endsAt, t.plannedMs);
      changed = true;
      t = state.timer;
    }
    if (t.phase === 'break' && now() >= t.endsAt) {
      state.timer = idleTimer(t.label);
      onBreakDone({ early: false });
      changed = true;
    }
    if (changed) onChange();
  }

  return { view, start, pause, resume, end, tick, setLabel };
}

/** 残り時間を「25:00」の形にする。チートモードでも、タイマーの上での分・秒で出す。 */
export function formatTime(ms) {
  const total = Math.ceil((ms / MINUTE_MS) * 60 - 1e-6);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}
