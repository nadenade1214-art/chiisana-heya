// キャラと着替え：上の顔の列でだれを部屋に呼ぶか、下のワードローブで服と小物を選ぶ画面。
// さおに掛けるのは服の種類だけ。色は、その下の丸で、部品（上着・ズボンなど）ごとに選ぶ。
// セーブデータのキャラ（state.characters の1つ）を書きかえて、onChange で知らせるだけ。
// 服は、子ごとに覚えておく（outfits）。別の子にかえて戻っても、前に選んだ服のまま。
import * as THREE from 'three';
import { CAST } from '../characters/model/cast.js';
import { CLOTH_COLORS, accentOf, clothParts, colorSamples, kindName, kindsFor, outfitColors, outfitKey, paintOutfit, readOutfit } from '../characters/model/wardrobe.js';
import { ACCESSORIES, GLASSES_COLOR, buildAccessory, accessoryOf } from '../characters/accessory.js';
import { bottomOf, clothesOf, outfitSaved, whoOf } from '../characters/build.js';
import { snapshot } from '../furniture/thumbnails.js';
import { disposeTree } from '../core/lowpoly.js';
import { createPaintBox } from './colorDots.js';
import { createDressingStage } from './dressingStage.js';

const IDS = Object.keys(CAST);
const $ = (id) => document.getElementById(id);
function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

// ---------------------------------------------------------------- 絵：ハンガーに掛けた服と、小物
const pictures = new Map();
const wood = new THREE.MeshStandardMaterial({ color: '#a87648', roughness: 0.6 });
const metal = new THREE.MeshStandardMaterial({ color: '#8d8378', roughness: 0.4 });
/** 木のハンガー。かぎは、画面のさおに掛かる高さ */
function hanger(top) {
  const g = new THREE.Group();
  const v = (x, y) => new THREE.Vector3(x, y, 0);
  const tube = (points, r, material) => g.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), 32, r, 10), material));
  tube([v(-0.13, top - 0.06), v(-0.06, top - 0.005), v(0, top + 0.012), v(0.06, top - 0.005), v(0.13, top - 0.06)], 0.013, wood);
  tube([v(0, top + 0.01), v(0, top + 0.075), v(0.026, top + 0.1), v(0.024, top + 0.14), v(-0.004, top + 0.155), v(-0.026, top + 0.136)], 0.0065, metal);
  return g;
}
const FRONT = new THREE.Vector3(0.3, 0.1, 1).normalize();
/** 一度描いた絵は取っておく。色は自由なので、増えすぎたら古いものから忘れる */
function picture(key, draw) {
  if (!pictures.has(key)) {
    pictures.set(key, draw());
    if (pictures.size > 80) pictures.delete(pictures.keys().next().value);
  }
  return pictures.get(key);
}
function clothesPicture(who, saved) {
  return picture(`${bottomOf(who)}|${outfitKey(saved, bottomOf(who))}`, () => {
    const g = new THREE.Group();
    for (const { geometry, material } of clothesOf(who, saved)) g.add(new THREE.Mesh(geometry, material));
    const rail = hanger(0.545);
    g.add(rail);
    const image = snapshot(g, { view: FRONT, center: new THREE.Vector3(0, 0.385, 0), half: 0.325, light: 2.7 });
    disposeTree(rail);
    return image;
  });
}
function accessoryPicture(id, color) {
  return picture(`accessory|${id}|${color}`, () => {
    const ball = new THREE.SphereGeometry(0.26, 32, 24);
    const one = buildAccessory(id, { who: IDS[0], size: 1, color, heads: [ball], bun: [] });
    ball.dispose();
    const image = snapshot(one, { view: new THREE.Vector3(0.2, 0.25, 1).normalize(), light: 2.4 });
    disposeTree(one);
    return image;
  });
}

// ---------------------------------------------------------------- 横に送る列。まんなかに近いほど大きい
function createRail(root, { onPick }) {
  const prev = el('button', 'closet-arrow', '◀');
  const next = el('button', 'closet-arrow', '▶');
  const track = el('div', 'closet-track');
  for (const [button, text, by] of [[prev, '前のもの', -1], [next, '次のもの', 1]]) {
    button.type = 'button';
    button.setAttribute('aria-label', text);
    button.addEventListener('click', () => step(by));
  }
  root.append(prev, track, next);
  let items = [];
  let chosen = null;

  function size() {
    const middle = track.scrollLeft + track.clientWidth / 2;
    for (const { button } of items) {
      const far = Math.abs(button.offsetLeft + button.offsetWidth / 2 - middle) / button.offsetWidth;
      button.style.setProperty('--near', (1.08 - 0.3 * Math.min(1, far / 2.2)).toFixed(3));
    }
  }
  const centre = (button, smooth) => track.scrollTo({ left: button.offsetLeft + button.offsetWidth / 2 - track.clientWidth / 2, behavior: smooth ? 'smooth' : 'instant' });
  track.addEventListener('scroll', size, { passive: true });
  window.addEventListener('resize', () => { const now = items.find((one) => one.id === chosen); if (now) centre(now.button, false); size(); });
  // マウスの縦の回転でも、横に送れるように
  track.addEventListener('wheel', (event) => {
    if (Math.abs(event.deltaY) <= Math.abs(event.deltaX)) return;
    event.preventDefault();
    track.scrollLeft += event.deltaY;
  }, { passive: false });

  function pick(id, smooth = true) {
    const changed = chosen !== id;
    chosen = id;
    for (const { id: own, button } of items) button.setAttribute('aria-pressed', String(own === id));
    const now = items.find((one) => one.id === id);
    if (now) centre(now.button, smooth);
    size();
    return changed;
  }
  function step(by) {
    const at = items.findIndex((one) => one.id === chosen);
    const to = items[(at + by + items.length) % items.length];
    if (to && pick(to.id)) onPick(to.id);
  }

  return {
    step,
    /** 色を変えたものの絵だけ、描き直す。 */
    repaint(id) {
      const one = items.find((item) => item.id === id);
      if (one?.picture) one.button.querySelector('img').src = one.picture();
    },
    /** options: [{ id, label, picture() }]。絵は、1コマに1枚ずつ描く（開いたときに止まらないように） */
    set(options, now) {
      track.replaceChildren();
      items = options.map(({ id, label, picture }) => {
        const button = el('button', 'closet-item');
        button.type = 'button';
        button.title = label;
        button.setAttribute('aria-label', label);
        button.addEventListener('click', () => { if (pick(id)) onPick(id); });
        if (picture) button.append(el('img')); else button.append(el('span', 'closet-none', 'なし'));
        track.append(button);
        return { id, button, picture };
      });
      const mine = items;
      const waiting = items.filter((one) => one.picture);
      const near = items.findIndex((one) => one.id === now);
      waiting.sort((a, b) => Math.abs(items.indexOf(a) - near) - Math.abs(items.indexOf(b) - near));
      const paint = () => {
        const one = waiting.shift();
        if (!one || mine !== items) return;
        const image = one.button.querySelector('img');
        image.alt = '';
        image.src = one.picture();
        requestAnimationFrame(paint);
      };
      paint();
      pick(now, false);
    },
  };
}

/**
 * @param panel     画面の入れ物（index.html の #wardrobe）
 * @param character いま着がえるキャラのセーブデータを返す関数
 * @param onChange  何かを選んだあとに呼ぶ（セーブと、キャラの作り直し）
 */
export function createWardrobePanel({ panel, character, onChange }) {
  let stage = null; // 初めて開いたときに作る
  let tab = 'clothes';
  let timer = 0;
  /** 続けて選んでいるあいだは、部屋の作り直しを待つ（回る動きを止めないように）。 */
  function changed() {
    clearTimeout(timer);
    timer = setTimeout(onChange, 450);
  }
  const who = () => whoOf(character());
  const accessory = () => accessoryOf(character(), who());

  const faces = IDS.map((id) => {
    const button = el('button');
    button.type = 'button';
    button.title = CAST[id].name;
    button.setAttribute('aria-label', `${CAST[id].name}（${CAST[id].animal}）`);
    const face = el('img');
    face.src = `assets/characters/${id}.png`;
    face.alt = '';
    face.draggable = false;
    button.append(face);
    button.addEventListener('click', () => call(id));
    $('dressing-cast').append(button);
    return { id, button };
  });
  const stepCast = (by) => call(IDS[(IDS.indexOf(who()) + by + IDS.length) % IDS.length]);
  $('dressing-prev').addEventListener('click', () => stepCast(-1));
  $('dressing-next').addEventListener('click', () => stepCast(1));

  const bottom = () => bottomOf(who());
  const kind = () => readOutfit(outfitSaved(character()), bottom()).kind;
  /** その種類の服に着がえたときの、セーブの値 */
  const inKind = (id) => ({ ...readOutfit(outfitSaved(character()), bottom()), kind: id });
  const setOutfit = (value) => { character().outfits = { ...(character().outfits ?? {}), [who()]: value }; };
  const accessoryColor = (id) => character().accessoryColors?.[id] ?? (id === 'glasses' ? GLASSES_COLOR : accentOf(outfitSaved(character()), bottom()));

  const rail = createRail($('closet-rail'), {
    onPick(id) {
      if (tab === 'clothes') setOutfit(inKind(id));
      else { character().accessories = { ...(character().accessories ?? {}), [who()]: id }; stage?.forget(who()); }
      stage?.dress(who());
      label();
      colors();
      changed();
    },
  });

  const paint = createPaintBox($('closet-colors'), {
    free: true, // 並んだ丸のほかに、好きな色を選ぶ虹の丸も出す（一度なくしたが、2026-12-17 にユーザーが「やっぱり追加で」）
    onPick(part, color) {
      if (tab === 'clothes') {
        setOutfit(paintOutfit(outfitSaved(character()), bottom(), part, color));
        rail.repaint(kind());
      } else {
        character().accessoryColors = { ...(character().accessoryColors ?? {}), [part]: color };
        rail.repaint(part);
        stage?.forget(who());
      }
      stage?.dress(who());
      colors();
      changed();
    },
  });
  function colors() {
    const clothes = tab === 'clothes';
    const one = (label, color, samples = CLOTH_COLORS) => ({ label: `${label}の色`, color, samples });
    $('closet-colors').classList.toggle('nothing', !clothes && accessory() === 'none'); // 場所は残す（高さが変わって、舞台が動かないように）
    if (clothes) {
      const look = outfitColors(outfitSaved(character()), kind(), bottom());
      paint.show(Object.fromEntries(Object.entries(clothParts(kind(), bottom())).map(([part, label]) => [part, one(label, look[part], part === 'top' ? colorSamples(kind()) : CLOTH_COLORS)])));
    } else {
      paint.show({ [accessory()]: one(ACCESSORIES[accessory()].label, accessoryColor(accessory())) });
    }
  }

  const tabs = [['clothes', '服'], ['accessory', '小物']].map(([id, text]) => {
    const button = el('button', '', text);
    button.type = 'button';
    button.addEventListener('click', () => { if (tab !== id) { tab = id; fill(); } });
    $('closet-tabs').append(button);
    return { id, button };
  });

  /** だれを部屋に呼ぶか。 */
  function call(id) {
    if (id === who()) return;
    character().who = id;
    if ($('dressing-cast').contains(document.activeElement)) faces.find((one) => one.id === id).button.focus({ preventScroll: true });
    stage?.show(id);
    names();
    fill(); // 服の色は子ごとに違うので、掛けてある服も取りかえる
    changed();
  }
  function names() {
    const id = who();
    for (const { id: own, button } of faces) button.setAttribute('aria-pressed', String(own === id));
    $('dressing-name').querySelector('strong').textContent = CAST[id].name;
    $('dressing-name').querySelector('span').textContent = CAST[id].animal;
  }
  function label() {
    $('closet-name').textContent = tab === 'clothes' ? kindName(kind(), bottom()) : ACCESSORIES[accessory()].label;
  }
  function fill() {
    for (const { id, button } of tabs) button.setAttribute('aria-pressed', String(id === tab));
    $('closet-rail').classList.toggle('plain', tab !== 'clothes');
    if (tab === 'clothes') {
      rail.set(kindsFor(bottom(), who()).map((id) => ({ id, label: kindName(id, bottom()), picture: () => clothesPicture(who(), inKind(id)) })), kind());
    } else {
      rail.set(Object.entries(ACCESSORIES).map(([id, one]) => ({ id, label: one.label, picture: id === 'none' ? null : () => accessoryPicture(id, accessoryColor(id)) })), accessory());
    }
    label();
    colors();
  }

  // ← → は、キャラか服（最後にさわったほう）を送る。Esc で閉じる
  panel.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') panel.querySelector('.panel-close').click();
    const by = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
    if (!by) return;
    event.preventDefault();
    event.stopPropagation();
    if (event.target.closest('.closet')) rail.step(by); else stepCast(by);
  });

  return {
    open() {
      const first = !stage;
      stage ??= createDressingStage($('dressing-canvas'), { look: () => character(), onStep: stepCast });
      if (!first) stage.dress(who());
      stage.show(who(), true);
      stage.start();
      names();
      fill();
      faces.find(({ id }) => id === who())?.button.focus({ preventScroll: true });
    },
  };
}
