// タイマーの画面（index.html の #timer）とボタンをつなぐ。計算は timer/timer.js に任せる。
import { formatTime } from '../timer/timer.js';
import { ACTIVITIES, DEFAULT_ACTIVITY } from '../characters/activities.js';

const FOCUS_CHOICES = [15, 25, 45, 60];
const BREAK_CHOICES = [5, 10, 15];

export const PHASE_NAMES = { idle: 'タイマー', focus: '集中', break: '休憩' };

export function phaseName(view) {
  return view.paused ? '止まっています' : PHASE_NAMES[view.phase];
}

export function createTimerPanel({ state, timer, onGesture, onSettings, onActivity }) {
  const $ = (id) => document.getElementById(id);
  const root = $('timer');
  const phaseEl = $('timer-phase');
  const timeEl = $('timer-time');
  const labelInput = $('timer-label');
  const recentList = $('timer-recent');
  const lengths = root.querySelector('.timer-lengths');
  const mainButton = $('timer-main');
  const endButton = $('timer-end');

  function fillSelect(select, choices, key) {
    const values = choices.includes(state.settings[key]) ? choices : [...choices, state.settings[key]].sort((a, b) => a - b);
    for (const minutes of values) {
      const option = document.createElement('option');
      option.value = String(minutes);
      option.textContent = `${minutes}分`;
      select.append(option);
    }
    select.value = String(state.settings[key]);
    select.addEventListener('change', () => {
      state.settings[key] = Number(select.value);
      onSettings();
    });
  }
  fillSelect($('focus-min'), FOCUS_CHOICES, 'focusMinutes');
  fillSelect($('break-min'), BREAK_CHOICES, 'breakMinutes');

  // 作業パターン（activities.js の一覧）。選ぶとキャラの動きが変わる。
  const activityButtons = Object.entries(ACTIVITIES).map(([id, activity]) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.dataset.activity = id;
    button.textContent = activity.label;
    if (activity.label.length > 5) button.classList.add('long'); // 長い名前は、となりと幅を分け合う（style.css の .segmented）
    $('activity').append(button);
    return button;
  });
  function showActivity() {
    const saved = state.characters[0]?.activity;
    const current = ACTIVITIES[saved] ? saved : DEFAULT_ACTIVITY;
    for (const button of activityButtons) {
      button.setAttribute('aria-pressed', String(button.dataset.activity === current));
    }
  }
  for (const button of activityButtons) {
    button.addEventListener('click', () => {
      onActivity(button.dataset.activity);
      showActivity();
    });
  }
  showActivity();

  labelInput.value = state.timer.label ?? '';
  // 集中している途中でも、何に集中しているかを書ける。
  labelInput.addEventListener('input', () => timer.setLabel(labelInput.value));
  labelInput.addEventListener('change', onSettings);
  labelInput.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && !event.isComposing && state.timer.phase === 'idle') begin();
  });

  function begin() {
    onGesture();
    timer.start(labelInput.value);
  }

  mainButton.addEventListener('click', () => {
    const { phase, paused } = state.timer;
    if (phase === 'idle') begin();
    else if (paused) timer.resume();
    else timer.pause();
  });
  endButton.addEventListener('click', () => timer.end());

  /** これまでに書いた「なにに集中する？」を、入力の候補に出す。 */
  function refreshRecent() {
    const seen = new Set();
    recentList.replaceChildren();
    for (let i = state.sessions.length - 1; i >= 0 && seen.size < 8; i--) {
      const label = state.sessions[i].label;
      if (!label || seen.has(label)) continue;
      seen.add(label);
      const option = document.createElement('option');
      option.value = label;
      recentList.append(option);
    }
  }
  refreshRecent();

  function render(view) {
    root.dataset.phase = view.phase;
    root.dataset.paused = String(view.paused);
    phaseEl.textContent = phaseName(view);
    timeEl.textContent = formatTime(view.remainingMs);

    const idle = view.phase === 'idle';
    const focus = view.phase === 'focus';
    lengths.hidden = !idle;
    labelInput.disabled = view.phase === 'break';
    labelInput.hidden = view.phase === 'break' && !view.label;
    if (document.activeElement !== labelInput && labelInput.value !== (view.label ?? '')) {
      labelInput.value = view.label ?? '';
    }

    mainButton.hidden = view.phase === 'break';
    mainButton.textContent = idle ? '始める' : view.paused ? '続ける' : '止める';
    mainButton.classList.toggle('primary', idle || view.paused);
    endButton.hidden = idle;
    endButton.textContent = focus ? '終わる' : '休憩を終わる';
  }

  return {
    render,
    refreshRecent,
  };
}
