// チートモードの道具箱（右下）。チートモードのときだけ出す。
import { CHEAT_SPEEDS, SECONDS_PER_MINUTE } from '../core/cheat.js';

const HOURS = [
  { hour: null, label: '今' },
  { hour: 7, label: '朝' },
  { hour: 12, label: '昼' },
  { hour: 18, label: '夕' },
  { hour: 21, label: '夜' },
];

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

export function createCheatPanel(root, { onBells, onHour, onNextDay, onReset }) {
  root.hidden = false;
  // 見出しを押すと、たためる。狭い画面・低い画面では、部屋やボタンを隠さないよう、たたんでおく。
  const head = el('button', 'cheat-head', 'チートモード');
  head.type = 'button';
  const body = el('div', 'cheat-body');
  function fold(folded) {
    body.hidden = folded;
    head.setAttribute('aria-expanded', String(!folded));
  }
  head.addEventListener('click', () => fold(!body.hidden));
  const small = window.matchMedia('(max-width: 700px), (max-height: 780px)');
  small.addEventListener('change', () => fold(small.matches)); // 開いたまま画面を縮めたとき・広げたときも
  fold(small.matches);
  root.append(head, body);
  body.append(el('p', 'note', '記録・ベル・配置は、本番とは別に保存されます。'));

  function group(label) {
    const row = el('div', 'cheat-row');
    row.append(el('span', 'group-label', label));
    body.append(row);
    return row;
  }
  function button(parent, text, onClick, pressed) {
    const node = el('button', '', text);
    node.type = 'button';
    if (pressed !== undefined) node.setAttribute('aria-pressed', String(pressed));
    node.addEventListener('click', onClick);
    parent.append(node);
    return node;
  }

  // 速さ：切り替えると、その速さで開き直す。
  const speeds = group('速さ');
  for (const speed of CHEAT_SPEEDS) {
    button(speeds, speed.label, () => { location.search = `?cheat=${speed.seconds}`; }, speed.seconds === SECONDS_PER_MINUTE);
  }

  // 時刻：窓の外と部屋の明るさを切り替える。
  const hours = group('時刻');
  const hourButtons = HOURS.map(({ hour, label }) => {
    const node = button(hours, label, () => {
      onHour(hour);
      for (const other of hourButtons) other.setAttribute('aria-pressed', String(other === node));
    }, hour === null);
    return node;
  });

  const tools = group('道具');
  button(tools, 'ベル +100', onBells);
  button(tools, '次の日にする', onNextDay); // ログインボーナスを試す
  button(tools, 'やり直す', () => {
    if (window.confirm('チートモードの記録・ベル・配置を消して、本番の部屋の写しからやり直します。本番の記録は消えません。')) onReset();
  });

  const exit = el('a', 'cheat-exit', '普通のモードに戻る');
  exit.href = location.pathname;
  body.append(exit);
}
