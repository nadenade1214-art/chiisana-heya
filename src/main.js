// 入口。セーブデータを読み、部屋・家具・キャラ・タイマー・模様替え・音を組み立てて、動かす。
// それぞれの中身は別のファイルにあり、ここは「つなぐ」だけ。
import * as THREE from 'three';
import { createStage } from './core/stage.js';
import { createViewControls } from './camera/controls.js';
import { CHEAT } from './core/cheat.js';
import { disposeTree } from './core/lowpoly.js';
import { buildRoom, WALL_THICKNESS, WALL_HEIGHT } from './room/room.js';
import { createSky, currentHour, setHourOverride } from './room/sky.js';
import { getPalette } from './room/palettes.js';
import { CATALOG } from './furniture/catalog.js';
import { placeFurniture } from './furniture/placement.js';
import { createWallShades } from './furniture/wallShade.js';
import { createTouch } from './furniture/touch.js';
import { WALLS, isWall, wallOf } from './furniture/wall.js';
import { WINDOW } from './furniture/window.js';
import { collides, findFreeSpot } from './furniture/grid.js';
import { loadModels } from './furniture/models.js';
import { buildCharacter } from './characters/build.js';
import { createIdle } from './characters/idle.js';
import { createLife } from './characters/life.js';
import { loadState, saveState, clearCheatSave } from './state/save.js';
import { onRestoredElsewhere, takeRestored } from './state/backup.js';
import { checkIn, WEEK } from './state/visits.js';
import { createTimer, formatTime } from './timer/timer.js';
import { createDecorEditor } from './decor/editor.js';
import { unlockAudio } from './audio/context.js';
import { keepAwake } from './core/wakeLock.js';
import { playChime, prepareChime } from './audio/chime.js';
import { createAmbient } from './audio/ambient.js';
import { createMusic } from './audio/music.js';
import { createLayout } from './ui/layout.js';
import { createPanels } from './ui/panels.js';
import { createTimerPanel, phaseName } from './ui/timerPanel.js';
import { createLogbook } from './ui/logbook.js';
import { createBackupPanel } from './ui/backupPanel.js';
import { createDecorPanel } from './ui/decorPanel.js';
import { createShopPanel } from './ui/shopPanel.js';
import { expandRoom, cellsText } from './room/sizes.js';
import { createSoundPanel } from './ui/soundPanel.js';
import { createWardrobePanel } from './ui/wardrobePanel.js';
import { createCheatPanel } from './ui/cheatPanel.js';
import { setupApp } from './core/app.js';

const $ = (id) => document.getElementById(id);
setupApp(); // 通信がなくても開けるように（sw.js）
const APP_TITLE = document.title;
const state = loadState();

// 家具のモデルは、部屋を作る前に読み終えておく（読めなくても、カタログの形で動く）。
await loadModels();
const stage = createStage($('stage'));
const sky = createSky();
stage.scene.add(sky.group, sky.lights);
stage.scene.background = sky.background;

// ---------- 部屋・家具・キャラ ----------
let world = null;

/** 家具を動かしたとき：キャラの居場所を、いまの家具の位置に合わせ直す。 */
function reseat(sliding) {
  for (const character of world.characters) character.life.relocate(sliding);
  world.wallShades.update();
}
/** 家具と壁のあいだの陰を作り直す（家具の向きが変わると、陰の形も変わる）。 */
function refreshWallShades() {
  world.group.remove(world.wallShades.group);
  disposeTree(world.wallShades.group);
  world.wallShades = createWallShades(world.furniture, state.room, () => opening);
  world.group.add(world.wallShades.group);
}

// ---------- 窓 ----------
// 窓は家具の1つ（furniture/window.js）。いま見えている窓の場所（模様替えで動かしている途中も）に合わせて、
// 壁の穴・窓の外の景色・キャラが眺めに行く場所を動かす。
let opening = null; // { wall, x, z, y, w, h, rot }（ガラスのまんなかと大きさ、掛けてある壁）。窓がなければ null
let openingKey = '';
function windowNow(furniture) {
  for (const { def, object, item, wall: hung } of furniture.byId.values()) {
    if (!def.fixed) continue;
    const wall = hung ?? wallOf(item);
    // となりの壁へ移っている途中（向きを変えているあいだ）は、穴をあけない（壁のはしをまたいで、形がくずれるので）。
    if (Math.abs(Math.sin((object.rotation.y - WALLS[wall].rot) / 2)) > 0.03) return null;
    return { wall, x: object.position.x, z: object.position.z, y: object.position.y + WINDOW.rise, w: WINDOW.w, h: WINDOW.h, rot: WALLS[wall].rot };
  }
  return null;
}
/** 窓が動いていたら、壁の穴と景色を合わせ直す。 */
function syncWindow(force = false) {
  const now = windowNow(world.furniture);
  const key = now ? `${now.wall}|${now.x.toFixed(3)}|${now.z.toFixed(3)}|${now.y.toFixed(3)}` : '';
  if (key === openingKey && !force) return;
  openingKey = key;
  opening = now;
  world.cutWall(now);
  if (now) {
    // 景色の板は、ガラスのまんなかの、壁の外側の面に（部屋の中を向ける）
    sky.group.position.set(now.x - Math.sin(now.rot) * WALL_THICKNESS, now.y, now.z - Math.cos(now.rot) * WALL_THICKNESS);
    sky.group.rotation.y = now.rot;
  }
  world.wallShades.update();
}

/** セーブデータの内容どおりに、部屋の中身を作り直す。 */
function rebuild() {
  const before = new Map((world?.characters ?? []).map((character) => [character.def.id, character.life.where()]));
  if (world) {
    stage.scene.remove(world.group);
    disposeTree(world.group);
  }
  clearWalls();
  const palette = getPalette(state.room.paletteId);
  const group = new THREE.Group();
  group.name = 'world';

  const room = buildRoom(state.room, palette);
  group.add(room);
  const furniture = placeFurniture(state.furniture, palette);
  group.add(furniture.group);
  opening = windowNow(furniture);
  const wallShades = createWallShades(furniture, state.room, () => opening);
  group.add(wallShades.group);

  const characters = state.characters.map((def) => {
    const character = buildCharacter(def);
    group.add(character.root);
    // どこで何をするか（机で勉強する／歩き回る／座る）は life.js が決める。
    const life = createLife(character, {
      def,
      furniture,
      room: state.room,
      view: () => opening, // 窓の外を眺めに行くため（窓は動かせる）
      items: state.furniture,
      hour: currentHour, // 夜は眠くなる
      from: before.get(def.id), // 作り直す前にいた場所から続ける
    });
    return { def, ...character, idle: createIdle(character), life };
  });

  sky.setBackdrop(palette.backdrop);
  document.body.style.background = palette.backdrop;

  stage.scene.add(group);
  world = { group, furniture, characters, wallShades, walls: room.userData.walls, corners: room.userData.corners, cutWall: room.userData.cut };
  syncWindow(true);
  frameView();
  syncActors();
}

/** タイマーの様子を、キャラのしぐさに伝える。 */
function syncActors() {
  if (!world) return;
  const { phase, paused } = state.timer;
  const mode = phase === 'focus' && !paused ? 'work' : phase === 'break' ? 'break' : 'rest';
  // いまは自分のキャラだけ。住民が来たら、それぞれの様子を渡す。
  world.characters[0]?.life.setMode(mode);
}

/** カメラの手前にくる壁を隠す（どの向きから見ても、部屋の中が見えるように）。 */
const lookDirection = new THREE.Vector3();
function hideNearWalls() {
  stage.camera.getWorldDirection(lookDirection); // カメラから部屋へ向かう向き
  for (const wall of world.walls) wall.group.visible = lookDirection.dot(wall.normal) >= -0.02;
  const shown = (name) => world.walls.find((wall) => wall.name === name).group.visible;
  for (const corner of world.corners) corner.group.visible = corner.walls.every(shown);
  world.wallShades.show(shown);
  for (const { object, wall } of world.furniture.byId.values()) if (wall) object.visible = shown(wall);
  sky.group.visible = Boolean(opening) && shown(opening.wall); // 窓の外の景色は、窓のある壁といっしょに出し入れする
}

stage.onFrame((dt) => {
  sky.update(dt);
  syncWindow();
  hideNearWalls();
  const now = currentHour();
  for (const { object } of world.furniture.byId.values()) {
    if (object.userData.record) object.userData.record.playing = music.playing; // レコードは、音楽を流しているあいだだけ回る
    object.userData.tick?.(dt, now); // 時計の針・金魚
  }
  for (const lamp of world.furniture.lamps) {
    // ふだんは空の暗さに合わせる。手でつけた・消したランプは、空のほうが同じになるまで、そのままにする。
    const auto = sky.env.lamp > 0.5;
    if (lamp.item.lit === auto) delete lamp.item.lit;
    const goal = lamp.item.lit === undefined ? sky.env.lamp : lamp.item.lit ? 1 : 0;
    lamp.glow = lamp.glow === undefined ? goal : lamp.glow + (goal - lamp.glow) * (1 - Math.exp(-dt * 10));
    const strong = 0.35 + 0.65 * sky.env.lamp; // 明るい昼につけたときは、ひかえめに光る
    const flicker = lamp.show?.(lamp.glow, dt) ?? 1; // 暖炉の炎
    lamp.light.intensity = lamp.glow * 5 * strong * (lamp.power ?? 1) * flicker;
    lamp.shade.material.emissiveIntensity = lamp.glow * 0.9 * strong;
  }
  for (const character of world.characters) {
    character.idle.update(dt);
    character.life.update(dt);
  }
});

// ---------- お知らせ ----------
const toastEl = $('toast');
let toastTimeout = 0;
function toast(text) {
  toastEl.textContent = text;
  toastEl.hidden = false;
  clearTimeout(toastTimeout);
  toastTimeout = setTimeout(() => { toastEl.hidden = true; }, 9000);
}

// ---------- タイマー・ベル・記録 ----------
const panels = createPanels();

const timer = createTimer(state, {
  onChange() {
    saveState(state);
    refreshTimer();
  },
  onFocusDone(session) {
    if (!session) return; // 1分たたずに終えたときは、何も残さない
    playChime('focus');
    logbook.render();
    logbook.celebrate();
    refreshShelves();
    timerPanel.refreshRecent();
    const what = session.label ? `「${session.label}」に` : '';
    toast(`お疲れさま。${what}${session.minutes}分 集中しました（+${session.bells}ベル）`);
  },
  onBreakDone({ early }) {
    if (early) return;
    playChime('break');
    toast('休憩終わり。準備ができたら、またどうぞ。');
  },
});
saveState(state); // 速さを切り替えた直後の直し（timer.js の matchSpeed）を、すぐ保存しておく

const logbook = createLogbook(state);
const backup = createBackupPanel({ state, onSaved: () => saveState(state), toast });
panels.add({
  button: $('log-open'),
  panel: $('logbook'),
  onOpen() {
    logbook.render();
    backup.refresh();
  },
});
onRestoredElsewhere(() => location.reload()); // 別のタブで控えから戻したら、こちらも新しい中身で開き直す

const timerPanel = createTimerPanel({
  state,
  timer,
  onGesture() {
    unlockAudio();
    prepareChime(); // 終わりの合図を、いまのうちに読んでおく
  },
  onSettings() {
    saveState(state);
    refreshTimer();
  },
  onActivity(id) {
    state.characters[0].activity = id;
    saveState(state);
    rebuild();
  },
});

function refreshTimer() {
  const view = timer.view();
  const time = formatTime(view.remainingMs);
  timerPanel.render(view);
  syncActors();
  keepAwake(view.phase !== 'idle' && !view.paused); // タイマーが動いているあいだは、画面を消さない
  // ほかのタブを見ているときも、残り時間がタブの名前でわかる。
  document.title = view.phase === 'idle' ? APP_TITLE : `${time} ${phaseName(view)}｜${APP_TITLE}`;
}

/** 壁に掛けたものが、窓と重なっていたら、あいている所へ動かす（なければ、持ち物へ）。部屋を広げたときのため。動かしたら true。 */
function clearWalls() {
  let moved = false;
  for (const item of state.furniture) {
    if (item.stored || !isWall(item) || CATALOG[item.type]?.fixed || !collides(item, state.furniture, state.room)) continue; // 窓は動かさず、重なったほうを動かす
    if (!findFreeSpot(item, state.furniture, state.room, null)) item.stored = true;
    moved = true;
  }
  return moved;
}

/** 部屋が、画面に収まるようにする。上にタイマーが横いっぱいにあるとき（狭い画面）は、その下に。 */
function frameView() {
  stage.frameRoom(
    { w: state.room.w, d: state.room.d, h: WALL_HEIGHT },
    { top: 0, bottom: 0.45, covered: layout.covered() },
  );
}
const layout = createLayout({ onResize: frameView });

// ---------- 模様替え ----------
let touched = null; // 模様替えで、最後に動かした・出した・色を変えた家具（終わったら、キャラが見にいく）
const editor = createDecorEditor({
  stage,
  state,
  getWorld: () => world,
  onSlide: (landed) => reseat(!landed),
  onTurned: refreshWallShades,
  onPlaced() {
    touched = editor.selected?.id ?? touched;
    saveState(state);
  },
  onChanged() {
    touched = editor.selected?.id ?? touched;
    saveState(state);
    rebuild();
    refreshShelves();
  },
  onSelect: () => decorPanel.refresh(),
  onBlocked(why) {
    toast(why === 'full'
      ? '置ける場所がありません。家具を動かすか、しまってから、もう一度どうぞ。'
      : 'ここでは回せません。周りの家具に当たります。');
  },
  onPalette: () => decorPanel.togglePalette(),
  onExit: () => setDecorating(false),
});

function setDecorating(on) {
  panels.closeAll();
  editor.setActive(on);
  decorPanel.refresh();
  if (!on && touched) for (const character of world.characters) character.life.notice(touched);
  touched = null;
}

const decorPanel = createDecorPanel({
  state,
  editor,
  onToggle: setDecorating,
  onRoomColor(id) {
    state.room.paletteId = id;
    saveState(state);
    rebuild();
    editor.refresh();
    refreshShelves();
  },
});
panels.add({ button: $('decor-inventory-open'), panel: $('inventory'), onOpen: decorPanel.refresh });

// ---------- お店（家具を買う・部屋を広げる） ----------
const shop = createShopPanel({
  state,
  onBuy(type) {
    const def = CATALOG[type];
    if (!def || state.bells < def.price) return;
    state.bells -= def.price;
    // 買った家具は、まず持ち物に入る。置くのは模様替えで。
    state.furniture.push({ id: `${type}-${Date.now().toString(36)}`, type, x: 0, z: 0, rot: 0, stored: true });
    saveState(state);
    logbook.render();
    refreshShelves();
    toast(`${def.name}を買いました（-${def.price}ベル）。持ち物に入れたので、模様替えで置けます。`);
  },
  onExpand(step) {
    if (state.bells < step.price) return;
    state.bells -= step.price;
    expandRoom(state, step);
    saveState(state);
    rebuild();
    editor.refresh();
    logbook.render();
    refreshShelves();
    toast(`部屋が広くなりました（${cellsText(step.size)}・-${step.price}ベル）。手前と右に広がっています。`);
  },
});
panels.add({ button: $('shop-open'), panel: $('shop'), onOpen: shop.refresh });

/** お店と持ち物の一覧を、いまのベルと家具に合わせる。 */
function refreshShelves() {
  decorPanel.refresh();
  shop.refresh();
}

// ---------- きがえ ----------
// 着替えの画面を開いているあいだは、部屋の子を作り直さない（閉じたときに1回だけ）。
// 子を選ぶたびに部屋ごと作り直すと、iPad で1回1秒ほど止まっていた（ユーザー 2026-12-18「キャラ選択画面がもっさり」）。
let dressedWhileOpen = false;
const wardrobe = createWardrobePanel({
  panel: $('wardrobe'),
  character: () => state.characters[0],
  onChange() {
    saveState(state);
    if ($('wardrobe').hidden) rebuild();
    else dressedWhileOpen = true;
  },
});
panels.add({
  button: $('wardrobe-open'),
  panel: $('wardrobe'),
  onOpen: wardrobe.open,
  onClose() {
    if (!dressedWhileOpen) return;
    dressedWhileOpen = false;
    rebuild();
  },
});
stage.restWhen(() => !$('wardrobe').hidden); // 着替えの画面のあいだ、後ろの部屋はゆっくり（iPad で、3D を2つ同時に描かないように）

// ---------- 触れる（模様替えをしていないとき） ----------
createTouch({
  stage,
  getWorld: () => world,
  isFree: () => !editor.active,
  onFurniture(item) {
    const lamp = world.furniture.lamps.find((one) => one.item.id === item.id);
    if (!lamp) return;
    item.lit = !(item.lit ?? sky.env.lamp > 0.5);
    saveState(state);
  },
  onCharacter(character) {
    const toCamera = stage.camera.getWorldDirection(new THREE.Vector3()).negate();
    character.life.greet(Math.atan2(toCamera.x, toCamera.z));
  },
});

// ---------- カメラ（回す・拡大する） ----------
// 家具をつかんでいるあいだは回さない。この並び（模様替えのあと）で、つかんだかどうかが先に決まる。
let viewSaveTimeout = 0;
const viewControls = createViewControls({
  stage,
  initial: state.settings.camera,
  canStart: () => !editor.dragging,
  canReset: () => !editor.active, // 模様替えでは、2回タップは家具を回すのに使う
  onChange(view) {
    state.settings.camera = view;
    clearTimeout(viewSaveTimeout);
    viewSaveTimeout = setTimeout(() => saveState(state), 400); // 動かしている最中は保存しない
  },
});
// ---------- 音 ----------
const ambient = createAmbient();
const music = createMusic({ onChange: () => soundPanel.render() });

function setAmbient(id) {
  const ok = ambient.play(id);
  state.settings.sound.ambient = ok ? id : null;
  sky.setRain(state.settings.sound.ambient === 'rain');
  saveState(state);
  soundPanel.render();
  if (!ok) toast('このブラウザでは環境音を鳴らせませんでした。');
}

const soundPanel = createSoundPanel({
  state,
  ambient,
  music,
  onAmbient: setAmbient,
  onSettings: () => saveState(state),
});
panels.add({ button: $('sound-open'), panel: $('sound'), onOpen: soundPanel.render });

// 前回つけていた環境音は、最初に画面に触れたときに再開する（触れる前は鳴らせない決まり）。
if (state.settings.sound.ambient) {
  sky.setRain(state.settings.sound.ambient === 'rain');
  window.addEventListener('pointerdown', () => {
    if (state.settings.sound.ambient && !ambient.current) ambient.play(state.settings.sound.ambient);
  }, { once: true, capture: true });
}

// ---------- ログインボーナス ----------
let dayOffset = 0; // チートモードの「次の日にする」で進めた日数
/** きょうはじめて開いたのなら、来た日を1つ数えて、ベルを少し渡す。 */
function greetToday() {
  const date = new Date();
  date.setDate(date.getDate() + dayOffset);
  const visit = checkIn(state, date);
  if (!visit) return;
  saveState(state);
  logbook.render();
  logbook.celebrate();
  refreshShelves();
  const hello = visit.days === 1 ? 'ようこそ。今日が1日目です' : `お帰りなさい。通算${visit.days}日目です`;
  const extra = visit.extra ? `。${WEEK}日ごとのおまけ付き` : '';
  toast(`${hello}${extra}（+${visit.bells}ベル）`);
}

// ---------- はじめる ----------
refreshTimer(); // 部屋を収める前に、タイマーの大きさを決めておく
rebuild();
greetToday();
if (takeRestored()) toast('部屋を入れ替えました。前の部屋は、「記録」の画面の「戻す前の部屋にする」で呼び戻せます。');
// 描画が止まる裏のタブでも進むように、描画とは別に時間を確かめる。
setInterval(() => {
  timer.tick();
  refreshTimer();
  greetToday(); // 開いたまま日付が変わったときのため
}, 250);

// ---------- チートモード（?cheat のときだけ） ----------
if (CHEAT) {
  $('cheat-enter').hidden = true;
  createCheatPanel($('cheat'), {
    onBells() {
      state.bells += 100;
      saveState(state);
      logbook.render();
      logbook.celebrate();
      refreshShelves();
    },
    onHour(hour) {
      setHourOverride(hour);
      sky.refresh();
    },
    onNextDay() {
      dayOffset += 1;
      greetToday();
    },
    onReset() {
      clearCheatSave();
      location.reload();
    },
  });
}

// 開発中の確認用。
window.__heya = { state, stage, sky, timer, editor, ambient, music, viewControls, get world() { return world; } };
