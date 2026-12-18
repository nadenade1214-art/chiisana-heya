// 記録帳：いつ・何分・何に集中したかを、日ごとに並べて見せる。ベルの数字もここで更新する。
import { activityLabel } from '../characters/activities.js';
import { dayKey } from '../core/dates.js';

const WEEKDAYS = '日月火水木金土';

const pad = (n) => String(n).padStart(2, '0');

export function minutesText(total) {
  if (total < 60) return `${total}分`;
  const h = Math.floor(total / 60);
  const m = total % 60;
  return m ? `${h}時間${m}分` : `${h}時間`;
}

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

export function createLogbook(state) {
  const $ = (id) => document.getElementById(id);
  const panel = $('logbook');
  const visitDays = $('log-days');
  const summary = $('log-summary');
  const list = $('log-list');
  const wallet = $('wallet');
  const bells = $('bells');

  function render() {
    bells.textContent = String(state.bells);
    if (panel.hidden) return;

    const days = state.visits?.days ?? 0;
    visitDays.textContent = days > 0 ? `この部屋に来た日　通算 ${days}日` : '';

    const today = dayKey(new Date());
    const byDay = new Map();
    let allMinutes = 0;
    for (const session of state.sessions) {
      const key = dayKey(new Date(session.startedAt));
      if (!byDay.has(key)) byDay.set(key, []);
      byDay.get(key).push(session);
      allMinutes += session.minutes;
    }

    list.replaceChildren();
    if (state.sessions.length === 0) {
      summary.textContent = '';
      list.append(el('p', 'log-empty', 'まだ記録がありません。集中を終えると、ここに残ります。'));
      return;
    }

    const todays = byDay.get(today) ?? [];
    const todayMinutes = todays.reduce((sum, s) => sum + s.minutes, 0);
    summary.textContent =
      `今日　　 ${minutesText(todayMinutes)}・${todays.length}回\nこれまで ${minutesText(allMinutes)}・${state.sessions.length}回`;

    // 新しい日から順に。
    for (const key of [...byDay.keys()].sort().reverse()) {
      const sessions = byDay.get(key);
      const date = new Date(sessions[0].startedAt);
      const title = key === today ? '今日' : `${date.getMonth() + 1}月${date.getDate()}日（${WEEKDAYS[date.getDay()]}）`;
      const head = el('div', 'log-day', title);
      head.append(el('span', '', minutesText(sessions.reduce((sum, s) => sum + s.minutes, 0))));
      list.append(head);
      for (const session of [...sessions].reverse()) {
        const start = new Date(session.startedAt);
        const row = el('div', 'log-row');
        row.append(
          el('span', 'time', `${pad(start.getHours())}:${pad(start.getMinutes())}`),
          el('span', 'mins', `${session.minutes}分`),
          el('span', session.label ? 'what' : 'what blank', session.label || '（書いていない）'),
          el('span', 'kind', activityLabel(session.activity)),
        );
        list.append(row);
      }
    }
  }

  /** ベルが増えたときに、数字を小さくはずませる。 */
  function celebrate() {
    wallet.classList.remove('gain');
    void wallet.offsetWidth;
    wallet.classList.add('gain');
  }

  render();
  return { render, celebrate };
}
