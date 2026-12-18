// 横にならべて、左右に送って見る一覧（お店・持ち物）。
// カード1枚 = 絵（image）か記号（icon） + 名前 + ひとこと + ボタン。
function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

export function createCarousel(root) {
  root.classList.add('carousel');
  const prev = el('button', 'carousel-arrow', '◀');
  const next = el('button', 'carousel-arrow', '▶');
  const track = el('div', 'carousel-track');
  track.tabIndex = 0; // キーボードの ← → でも送れる
  prev.type = 'button';
  next.type = 'button';
  prev.setAttribute('aria-label', '前へ');
  next.setAttribute('aria-label', '次へ');
  root.append(prev, track, next);

  const page = () => Math.max(140, track.clientWidth * 0.8);
  prev.addEventListener('click', () => track.scrollBy({ left: -page(), behavior: 'smooth' }));
  next.addEventListener('click', () => track.scrollBy({ left: page(), behavior: 'smooth' }));

  function refreshArrows() {
    const overflow = track.scrollWidth > track.clientWidth + 2;
    prev.hidden = !overflow;
    next.hidden = !overflow;
    prev.disabled = track.scrollLeft <= 2;
    next.disabled = track.scrollLeft >= track.scrollWidth - track.clientWidth - 2;
  }
  track.addEventListener('scroll', refreshArrows, { passive: true });
  window.addEventListener('resize', refreshArrows);

  /**
   * @param items     [{ image?, icon?, title, note?, action, disabled?, onClick }]
   * @param emptyText 1つもないときに出す文
   */
  function setItems(items, emptyText = '') {
    const left = track.scrollLeft; // 買う・置くのたびに、先頭へ戻らないように
    track.replaceChildren();
    if (items.length === 0) track.append(el('p', 'carousel-empty', emptyText));
    for (const item of items) {
      const card = el('div', 'carousel-card');
      if (item.image) {
        const image = el('img', 'carousel-art');
        image.src = item.image;
        image.alt = '';
        image.draggable = false;
        card.append(image);
      } else {
        card.append(el('div', 'carousel-art carousel-icon', item.icon ?? ''));
      }
      card.append(el('strong', '', item.title));
      if (item.note) card.append(el('span', 'carousel-note', item.note));
      const button = el('button', '', item.action);
      button.type = 'button';
      button.disabled = Boolean(item.disabled);
      button.addEventListener('click', item.onClick);
      card.append(button);
      track.append(card);
    }
    track.scrollLeft = left;
    refreshArrows();
  }

  return { setItems, refresh: refreshArrows };
}
