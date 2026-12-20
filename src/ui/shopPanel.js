// お店：ベルで家具を買う・部屋を広げる。買った家具は持ち物に入り、模様替えで置く。
import { CATALOG, GROUPS } from '../furniture/catalog.js';
import { thumbnail } from '../furniture/thumbnails.js';
import { nextRoomStep, cellsText } from '../room/sizes.js';
import { createCarousel } from './carousel.js';

/**
 * @param onBuy(type)    家具を買う
 * @param onExpand(step) 部屋を広げる
 */
export function createShopPanel({ state, onBuy, onExpand }) {
  const panel = document.getElementById('shop');
  const carousel = createCarousel(document.getElementById('shop-items'));

  // 棚の分け方：すべて・座る・机……
  const tabs = document.getElementById('shop-groups');
  let group = 'all';
  for (const [id, label] of Object.entries({ all: 'すべて', ...GROUPS })) {
    const tab = document.createElement('button');
    tab.type = 'button';
    tab.textContent = label;
    tab.dataset.group = id;
    tab.setAttribute('aria-pressed', String(id === group));
    tab.addEventListener('click', () => {
      group = id;
      for (const one of tabs.children) one.setAttribute('aria-pressed', String(one === tab));
      refresh();
      document.querySelector('#shop-items .carousel-track')?.scrollTo({ left: 0 });
    });
    tabs.append(tab);
  }

  function refresh() {
    if (panel.hidden) return;
    const items = [];

    // 部屋を広げる（次の広さがあるときだけ）。
    const step = nextRoomStep(state.room);
    if (step && group === 'all') {
      items.push({
        icon: '⤢',
        title: '部屋を広げる',
        note: `${step.price}ベル\n${cellsText(state.room.w)} → ${cellsText(step.size)}`,
        action: '広げる',
        disabled: state.bells < step.price,
        onClick: () => onExpand(step),
      });
    }

    for (const [type, def] of Object.entries(CATALOG)) {
      if (group !== 'all' && def.group !== group) continue;
      if (def.fixed) continue; // 窓は、部屋についているもので、売らない
      const owned = state.furniture.filter((f) => f.type === type).length;
      items.push({
        image: thumbnail(type, state.room.paletteId),
        title: def.name,
        note: `${def.price}ベル${owned ? `\n持っている数 ${owned}` : ''}`,
        action: '買う',
        disabled: state.bells < def.price,
        onClick: () => onBuy(type),
      });
    }
    carousel.setItems(items);
  }

  return { refresh };
}
