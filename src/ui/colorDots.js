// 色を選ぶところ：部品の札（上着・ズボン、木・布など）と、色の丸の列（見本の丸と、好きな色を選ぶ虹の丸。家具・服・小物のどれにも出す）。
// 家具の色（decorPanel.js）と、服の色（wardrobePanel.js）で使う。
const HEX = /^#[0-9a-f]{6}$/i;

/** 丸の列。samples = すぐ選べる色。好きな色を選ぶあいだは何度も知らせが来るので、少し間をあけて onPick を呼ぶ */
function createColorDots({ label, samples, onPick, free: anyColor }) {
  const row = document.createElement('div');
  row.className = 'tint-colors';
  let waiting = 0;
  const dots = samples.map((color) => {
    const dot = document.createElement('button');
    dot.type = 'button';
    dot.className = 'tint-dot';
    dot.style.setProperty('--c', color);
    dot.setAttribute('aria-label', `${label}を ${color} にする`);
    dot.addEventListener('click', () => { clearTimeout(waiting); onPick(color); });
    row.append(dot);
    return { dot, color: color.toLowerCase() };
  });
  const free = document.createElement('label');
  free.className = 'tint-dot tint-free';
  free.title = '好きな色';
  const input = document.createElement('input');
  input.type = 'color';
  input.setAttribute('aria-label', `${label}を好きな色にする`);
  input.addEventListener('input', () => {
    free.style.setProperty('--c', input.value);
    clearTimeout(waiting);
    waiting = setTimeout(() => onPick(input.value), 120);
  });
  free.append(input);
  if (anyColor) row.append(free);

  return {
    row,
    /** now = いまの色、chosen = 自分で選んだ色か（false なら、どの丸にも印をつけない） */
    show(now, chosen = true) {
      const color = HEX.test(now) ? now.toLowerCase() : '#ffffff';
      let matched = false;
      for (const one of dots) {
        const on = chosen && one.color === color;
        matched ||= on;
        one.dot.setAttribute('aria-pressed', String(on));
      }
      free.classList.toggle('chosen', chosen && !matched);
      free.style.setProperty('--c', color);
      if (document.activeElement !== input) input.value = color;
    },
  };
}

/**
 * 部品の札と、選んだ部品の色の丸。札は1つずつ選ぶので、部品が増えても高さは変わらない。
 * @param root  入れ物（class="paint-box"）
 * @param onPick(part, color)
 * @param free  好きな色を選ぶ虹の丸も出すか
 */
export function createPaintBox(root, { onPick, free = true }) {
  const chips = document.createElement('div');
  chips.className = 'paint-parts';
  const place = document.createElement('div');
  root.append(chips, place);
  let chosen = null; // いま選んでいる部品
  let shown = ''; // いま出している丸の列。同じなら作り直さない（好きな色を選ぶ小窓が、途中で閉じないように）
  let dots = null;
  let parts = {};

  /** next = { 部品: { label, color, samples, own } }。own = 自分で選んだ色か */
  function show(next) {
    parts = next;
    if (!parts[chosen]) chosen = Object.keys(parts)[0] ?? null;
    if (!chosen) return;
    chips.replaceChildren(...Object.entries(parts).map(([part, { label, color }]) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'paint-part';
      const dot = document.createElement('i');
      dot.style.background = color;
      button.append(dot, label);
      button.setAttribute('aria-pressed', String(part === chosen));
      button.addEventListener('click', () => {
        chosen = part;
        show(parts);
        chips.querySelector('[aria-pressed="true"]').focus({ preventScroll: true });
      });
      return button;
    }));
    const { label, color, samples, own = true } = parts[chosen];
    const key = `${chosen}|${label}|${samples.join()}`;
    if (shown !== key) {
      shown = key;
      const part = chosen;
      dots = createColorDots({ label, samples, free, onPick: (picked) => onPick(part, picked) });
      place.replaceChildren(dots.row);
    }
    dots.show(color, own);
  }
  return { show };
}
