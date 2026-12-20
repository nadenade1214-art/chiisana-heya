// 模様替えの画面：下の操作バー（回す・色・しまう）と、持ち物の一覧と、部屋の色。
import { CATALOG } from '../furniture/catalog.js';
import { thumbnail } from '../furniture/thumbnails.js';
import { PARTS, SAMPLES, canTint, colorOfPart, isTinted } from '../furniture/tints.js';
import { DEFAULT_PALETTE, PALETTES, getPalette } from '../room/palettes.js';
import { createCarousel } from './carousel.js';
import { createPaintBox } from './colorDots.js';

const HINT = '家具に触れて選ぶ・動かす';

/** @param onRoomColor(id)  部屋の色（room/palettes.js の PALETTES の名前）を選んだとき */
export function createDecorPanel({ state, editor, onToggle, onRoomColor }) {
  const $ = (id) => document.getElementById(id);
  const bar = $('decor-bar');
  const nameEl = $('decor-name');
  const rotateButton = $('decor-rotate');
  const storeButton = $('decor-store');
  const tintButton = $('decor-tint');
  const inventory = createCarousel($('inventory-items'));

  $('decor-toggle').addEventListener('click', () => onToggle(!editor.active));
  $('decor-done').addEventListener('click', () => onToggle(false));
  rotateButton.addEventListener('click', () => editor.rotate());
  storeButton.addEventListener('click', () => editor.store());
  tintButton.addEventListener('click', togglePalette);
  const roomButton = $('decor-room');
  roomButton.addEventListener('click', () => open(picking === 'room' ? false : 'room'));
  $('decor-inventory-open').addEventListener('click', () => { if (picking) { picking = false; refresh(); } });
  $('tint-reset').addEventListener('click', () => editor.recolor());
  // 色の画面：false＝閉じている、'item'＝選んだ家具の色（別の家具を選んでも、開いたまま）、'room'＝部屋の色
  let picking = false;
  function open(what) {
    if (what && !$('inventory').hidden) $('decor-inventory-open').click(); // 持ち物の一覧とは、同じ場所に出るので、どちらか1つ
    picking = what;
    refresh();
  }
  function togglePalette() {
    if (picking === 'item') open(false);
    else if (editor.selected && canTint(editor.selected.type)) open('item');
  }

  // 部屋の色の見本（壁・床・ラグの色を並べた小さな絵）
  const roomColors = $('room-colors');
  const roomChoices = Object.entries(PALETTES).map(([id, palette]) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'room-color';
    const art = document.createElement('i');
    for (const [name, key] of [['--wall', 'wall'], ['--trim', 'trim'], ['--floor', 'floorA'], ['--rug', 'rug'], ['--rug-inner', 'rugInner']]) art.style.setProperty(name, palette[key]);
    button.append(art, palette.label);
    button.addEventListener('click', () => {
      if (state.room.paletteId !== id) onRoomColor(id);
      refresh();
    });
    roomColors.append(button);
    return { id, button };
  });

  const paint = createPaintBox($('tint-colors'), { onPick: (part, color) => editor.recolor(part, color) });
  function renderPalette(item) {
    const forItem = picking === 'item' && editor.active && Boolean(item) && canTint(item.type);
    const forRoom = picking === 'room' && editor.active;
    $('tint-panel').hidden = !(forItem || forRoom);
    tintButton.setAttribute('aria-expanded', String(forItem));
    roomButton.setAttribute('aria-expanded', String(forRoom));
    roomButton.setAttribute('aria-pressed', String(forRoom));
    if (forItem || forRoom) $('tint-panel').style.bottom = `${window.innerHeight - bar.getBoundingClientRect().top + 10}px`; // 操作バーのすぐ上（細い画面では、バーが2段になる）
    $('tint-colors').hidden = !forItem;
    $('tint-reset').hidden = !forItem;
    roomColors.hidden = !forRoom;
    if (forRoom) {
      $('tint-title').textContent = '部屋の色';
      for (const { id, button } of roomChoices) button.setAttribute('aria-pressed', String(id === (PALETTES[state.room.paletteId] ? state.room.paletteId : DEFAULT_PALETTE)));
    }
    if (!forItem) return;
    $('tint-title').textContent = `${CATALOG[item.type].name}の色`;
    $('tint-reset').disabled = !isTinted(item);
    const palette = getPalette(state.room.paletteId);
    paint.show(Object.fromEntries(Object.entries(PARTS[item.type]).map(([part, { label, kind }]) => [
      part, { label, color: colorOfPart(palette, item, part), samples: SAMPLES[kind], own: Boolean(item.colors?.[part]) },
    ])));
  }

  function refresh() {
    const on = editor.active;
    bar.hidden = !on;
    $('decor-toggle').setAttribute('aria-pressed', String(on));
    document.body.classList.toggle('decorating', on);

    const item = editor.selected;
    nameEl.textContent = item ? (CATALOG[item.type]?.name ?? item.type) : HINT;
    rotateButton.disabled = !item || Boolean(CATALOG[item.type]?.wall); // 壁に掛けるものは、回さない
    storeButton.disabled = !item || Boolean(CATALOG[item.type]?.fixed); // 窓は、しまわない
    tintButton.disabled = !(item && canTint(item.type));
    if (!on) picking = false;
    renderPalette(item);

    // 持ち物：しまってある家具と、買ってまだ置いていない家具。
    const stored = state.furniture.filter((f) => f.stored && CATALOG[f.type]);
    $('decor-inventory-open').textContent = stored.length ? `持ち物（${stored.length}）` : '持ち物';
    if ($('inventory').hidden) return;
    $('inventory').style.bottom = `${window.innerHeight - bar.getBoundingClientRect().top + 10}px`; // 操作バーのすぐ上（バーが2段になっても重ならない）
    inventory.setItems(
      stored.map((f) => ({
        image: thumbnail(f.type, state.room.paletteId, f),
        title: CATALOG[f.type].name,
        action: '置く',
        onClick: () => editor.takeOut(f.id),
      })),
      '持ち物は空です。お店で買った家具や、しまった家具がここに入ります。',
    );
  }

  refresh();
  return { refresh, togglePalette };
}
