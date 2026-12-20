// 模様替え：家具をつかんで動かす・回す・しまう・出す。
// 家具は床のマス目（furniture/grid.js）に合わせて置き、ほかの家具と同じマスには置けない。
// 壁に掛けるものは、壁の面の上を動かす（furniture/wall.js）。見えている壁なら、となりの壁へも移せる。
// ここはセーブデータの家具リスト（state.furniture）を書きかえるだけ。画面の作り直しは外に頼む。
//   onSlide(landed)  家具がすべっている（毎コマ）。landed = 置き場所が別のマスに変わったとき true
//   onPlaced()       動かした・回した（見た目はここで動かし終えている。セーブするだけでよい）
//   onTurned()       回した家具が、向き直り終えた
//   onChanged()      しまった・出した・色を変えた（部屋を作り直してセーブする合図）
//   onSelect(item)   選んだ家具が変わった
//   onBlocked(why)   できなかった：'rotate'（回す場所がない）｜'full'（置く場所がない）
//   onPalette()      C で、色の画面を開け閉めしたい
//   onExit()         Esc で模様替えを終えたい
//
// なめらかに動かすために、家具の「置き場所」（item。いつもマス目の上）と「見えている場所」（object）を分けている。
//   つかんでいるあいだ … object は少し浮いて、指にそのままついてくる。離したら入るマスを、白い印で示す。
//   離したあと・キーや回したとき … object が item の場所へ、すべって落ち着く（slide）。部屋の作り直しはしない。
//
// 操作：
//   指・マウス  家具にふれて選ぶ → そのままドラッグで動かす／選んである家具をもう一度タップで回す
//   キーボード  矢印 = 1マス動かす／R = 回す／C = 色の画面／Delete = しまう／Esc = 選ぶのをやめる（もう一度で終わる）
import * as THREE from 'three';
import { CATALOG } from '../furniture/catalog.js';
import { CELL, footprint, snapToGrid, collides, findFreeSpot } from '../furniture/grid.js';
import { WALLS, WALL_CELL, hang, isWall, wallCells, wallGrid, wallOf, wallRange } from '../furniture/wall.js';
import { isShown } from '../furniture/touch.js';

const QUARTER = Math.PI / 2;
const NUDGE_LIMIT = 1.01; // 回すときに、これより遠くへは動かさない
const REACH = 1.3; // 指している所がふさがっているとき、ここまで近くのあいているマスを探す
const SLOP = 5; // これより小さい動きは、タップとみなす（ピクセル）
const LIFT = 0.07; // つかんでいるあいだ、浮かせる高さ
const CLING = 30; // 指についてくる速さ
const SETTLE = 15; // 置き場所へ落ち着く速さ

export function createDecorEditor({
  stage, state, getWorld,
  onSlide = () => {}, onPlaced = () => {}, onTurned = () => {}, onChanged = () => {}, onSelect = () => {}, onBlocked = () => {}, onPalette = () => {}, onExit = () => {},
}) {
  const canvas = stage.renderer.domElement;
  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  const floor = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const hit = new THREE.Vector3();

  let active = false;
  let selectedId = null;
  let drag = null;

  // 床と壁のマス目（模様替えのあいだだけ見せる）。壁のマス目は、壁といっしょに隠れる。
  const gridMaterial = new THREE.LineBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.5 });
  const wallGridMaterial = new THREE.LineBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.42 });
  let grids = [];
  const lines = (points, material) => {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
    const one = new THREE.LineSegments(geometry, material);
    one.visible = false;
    stage.scene.add(one);
    return one;
  };
  function buildGrid() {
    for (const { object } of grids) {
      stage.scene.remove(object);
      object.geometry.dispose();
    }
    grids = [];
    if (!active) return;
    const { w, d } = state.room;
    const points = [];
    for (let x = -w / 2; x <= w / 2 + 0.001; x += CELL) points.push(x, 0, -d / 2, x, 0, d / 2);
    for (let z = -d / 2; z <= d / 2 + 0.001; z += CELL) points.push(-w / 2, 0, z, w / 2, 0, z);
    const ground = lines(points, gridMaterial);
    ground.position.y = 0.036; // ラグのすぐ上
    grids.push({ object: ground, wall: null });
    for (const [name, { along, across, out }] of Object.entries(WALLS)) {
      const at = (out * (across === 'x' ? w : d)) / 2 - out * 0.005; // 壁の面の、すぐ手前
      const spot = (u, y) => (along === 'x' ? [u, y, at] : [at, y, u]);
      grids.push({ object: lines(wallGrid(name, state.room).flatMap(([u0, y0, u1, y1]) => [...spot(u0, y0), ...spot(u1, y1)]), wallGridMaterial), wall: name });
    }
  }
  function showGrids() {
    const shown = shownWalls();
    for (const { object, wall } of grids) object.visible = active && (!wall || shown.includes(wall));
  }

  // 選んだ家具が占めているマスを、白く示す。
  const marker = new THREE.Mesh(
    new THREE.PlaneGeometry(1, 1),
    new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.3, depthTest: false }),
  );
  marker.rotation.x = -Math.PI / 2;
  marker.renderOrder = 10;
  marker.visible = false;
  stage.scene.add(marker);

  const itemById = (id) => state.furniture.find((item) => item.id === id) ?? null;
  const selected = () => itemById(selectedId);

  const markerAt = { position: new THREE.Vector3(), w: 1, h: 1 };
  /** 選んだ家具の置き場所に、印を出す。sliding = いまの場所から、すべらせる */
  function showMarker(sliding = false) {
    const item = selected();
    const was = marker.visible;
    marker.visible = active && Boolean(item) && !item.stored;
    if (!marker.visible) return;
    const before = marker.rotation.y;
    if (isWall(item)) {
      const [w, h] = wallCells(item);
      marker.rotation.set(0, item.rot, 0);
      markerAt.position.set(item.x + Math.sin(item.rot) * 0.008, item.y, item.z + Math.cos(item.rot) * 0.008);
      markerAt.w = w * WALL_CELL - 0.02;
      markerAt.h = h * WALL_CELL - 0.02;
    } else {
      const [w, d] = footprint(item);
      marker.rotation.set(-Math.PI / 2, 0, 0);
      markerAt.position.set(item.x, 0.04, item.z);
      markerAt.w = w * CELL - 0.04;
      markerAt.h = d * CELL - 0.04;
    }
    if (!sliding || !was || Math.abs(before - marker.rotation.y) > 0.01) {
      marker.position.copy(markerAt.position);
      marker.scale.set(markerAt.w, markerAt.h, 1);
    }
  }

  function select(id) {
    selectedId = id;
    showMarker();
    onSelect(selected());
  }

  const spotOf = (item) => ({ x: item.x, z: item.z, rot: item.rot, y: item.y });
  const sameSpot = (a, b) => a.x === b.x && a.z === b.z && a.rot === b.rot && a.y === b.y;

  /** キーで1マス動かす。ほかの家具に当たるときは、動かさない。 */
  function tryMove(item, x, z) {
    const before = spotOf(item);
    item.x = x;
    item.z = z;
    snapToGrid(item, state.room);
    if (!sameSpot(item, before) && !collides(item, state.furniture, state.room)) return true;
    Object.assign(item, before);
    return false;
  }
  /** 指している場所 (x, z) のマスへ置く。ふさがっていれば、近くのあいているマスへ。それもなければ、いまのまま。変わったら true。 */
  function land(item, x, z) {
    const before = spotOf(item);
    item.x = x;
    item.z = z;
    snapToGrid(item, state.room);
    if (collides(item, state.furniture, state.room)
      && !(findFreeSpot(item, state.furniture, state.room, { x, z }) && Math.hypot(item.x - x, item.z - z) < REACH)) Object.assign(item, before);
    return !sameSpot(item, before);
  }

  // ---------- 壁に掛けるもの ----------
  const shownWalls = () => getWorld().walls.filter((wall) => wall.group.visible).map((wall) => wall.name);
  const wallPlane = new THREE.Plane();
  const wallHit = new THREE.Vector3();
  /** いま指している、見えている壁の上の場所 { name, u（壁にそった場所）, y }。壁の外を指していれば、name の壁の面でいちばん近い所。 */
  function aimWall(name) {
    const on = (one, loose) => {
      const { along, across, out } = WALLS[one];
      const at = (out * (across === 'x' ? state.room.w : state.room.d)) / 2;
      wallPlane.normal.set(across === 'x' ? -out : 0, 0, across === 'z' ? -out : 0);
      wallPlane.constant = out * at;
      if (!raycaster.ray.intersectPlane(wallPlane, wallHit)) return null;
      const half = (along === 'x' ? state.room.w : state.room.d) / 2;
      if (!loose && (Math.abs(wallHit[along]) > half || wallHit.y < 0 || wallHit.y > 2.8)) return null;
      return { name: one, u: wallHit[along], y: wallHit.y };
    };
    const order = [name, ...shownWalls().filter((one) => one !== name)];
    for (const one of order) {
      const spot = on(one, false);
      if (spot) return spot;
    }
    return on(name, true);
  }
  /** キーで、壁の上を1マス動かす。 */
  function tryHang(item, name, u, y) {
    const before = spotOf(item);
    hang(item, name, u, y, state.room);
    if (!sameSpot(item, before) && !collides(item, state.furniture, state.room)) return true;
    Object.assign(item, before);
    return false;
  }
  /** 指している壁のマスへ掛ける。ふさがっていれば、同じ壁の近くのマスへ。変わったら true。 */
  function landOnWall(item, name, u, y) {
    const before = spotOf(item);
    const { along } = WALLS[name];
    hang(item, name, u, y, state.room);
    if (collides(item, state.furniture, state.room)
      && !(findFreeSpot(item, state.furniture, state.room, { walls: [name], u, y }) && Math.hypot(item[along] - u, item.y - y) < REACH)) Object.assign(item, before);
    return !sameSpot(item, before);
  }

  // ---------- なめらかに動かす ----------
  const sliding = new Set(); // 置き場所へ向かっている途中の家具の id
  const goal = new THREE.Vector3();
  const turnGap = (from, to) => Math.atan2(Math.sin(to - from), Math.cos(to - from));
  let landed = false; // 前のコマから、置き場所のマスが変わったか

  function slideAll(dt) {
    showGrids();
    if (marker.visible) {
      const k = 1 - Math.exp(-dt * 26);
      marker.position.lerp(markerAt.position, k);
      marker.scale.x += (markerAt.w - marker.scale.x) * k;
      marker.scale.y += (markerAt.h - marker.scale.y) * k;
    }
    if (!sliding.size) return;
    for (const id of sliding) {
      const item = itemById(id);
      const entry = getWorld().furniture.byId.get(id);
      if (!entry || !item || item.stored) {
        sliding.delete(id);
        continue;
      }
      const { object } = entry;
      const held = drag?.moved && drag.id === id;
      const wall = isWall(item);
      if (held) goal.set(drag.x, drag.y, drag.z);
      else goal.set(item.x, wall ? item.y : 0, item.z);
      const k = 1 - Math.exp(-dt * (held ? CLING : SETTLE));
      object.position.lerp(goal, k);
      const gap = turnGap(object.rotation.y, item.rot ?? 0);
      object.rotation.y += gap * (1 - Math.exp(-dt * SETTLE));
      if (!held && object.position.distanceTo(goal) < 0.0015 && Math.abs(gap) < 0.004) {
        object.position.copy(goal);
        object.rotation.y = item.rot ?? 0;
        sliding.delete(id);
        if (entry.turning) {
          entry.turning = false;
          onTurned();
        }
      }
      // 床の陰は、浮いているあいだも床に残す
      const shade = wall ? null : object.getObjectByName('contactShade');
      if (shade) {
        shade.userData.y ??= shade.position.y;
        shade.position.y = shade.userData.y - object.position.y;
      }
    }
    onSlide(landed);
    landed = false;
  }
  stage.onFrame(slideAll);

  /** 置き場所が変わったあと：見た目を、そこへすべらせる。 */
  function follow(item) {
    const entry = getWorld().furniture.byId.get(item.id);
    if (entry?.wall) entry.wall = wallOf(item);
    sliding.add(item.id);
    landed = true;
    showMarker(true);
  }

  function rotate() {
    const item = selected();
    if (!item || isWall(item)) return; // 壁に掛けるものは、回さない
    const before = { x: item.x, z: item.z, rot: item.rot ?? 0 };
    item.rot = (before.rot + QUARTER) % (Math.PI * 2);
    snapToGrid(item, state.room);
    if (collides(item, state.furniture, state.room)) {
      // 向きを変えると当たるときは、すぐ近くのあいている場所へ寄せる。なければ回さない。
      const found = findFreeSpot(item, state.furniture, state.room, before);
      if (!found || Math.hypot(item.x - before.x, item.z - before.z) > NUDGE_LIMIT) {
        Object.assign(item, before);
        onBlocked('rotate');
        return;
      }
    }
    const entry = getWorld().furniture.byId.get(item.id);
    if (entry) entry.turning = true;
    follow(item);
    onPlaced();
  }

  /** 選んだ家具の部品を、その色にする。part を省くと、全部を部屋の色に戻す。 */
  function recolor(part, color) {
    const item = selected();
    if (!item) return;
    if (part) {
      item.colors = { ...(item.colors ?? {}), [part]: color };
    } else {
      delete item.colors;
      delete item.tint;
    }
    onChanged();
  }

  function store() {
    const item = selected();
    if (!item || CATALOG[item.type]?.fixed) return; // 窓は、部屋についているので、しまわない
    item.stored = true;
    select(null);
    onChanged();
  }

  // ---------- 指・マウス ----------
  function aimRay(event) {
    const rect = canvas.getBoundingClientRect();
    pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(pointer, stage.camera);
  }

  /** 画面のその場所にある家具の id。なければ null。 */
  function pick() {
    const hits = raycaster.intersectObject(getWorld().furniture.group, true);
    for (const { object } of hits) {
      if (!isShown(object)) continue;
      for (let node = object; node; node = node.parent) {
        if (node.name.startsWith('furniture:')) return node.name.slice('furniture:'.length);
      }
    }
    // 棚や旗のような細いものは、すき間をさわっても、占めているマスの中ならつかめる。
    const shown = shownWalls();
    const spot = shown.length ? aimWall(shown[0]) : null;
    if (!spot) return null;
    return state.furniture.find((item) => {
      if (item.stored || !CATALOG[item.type] || !isWall(item) || wallOf(item) !== spot.name) return false;
      const [w, h] = wallCells(item).map((n) => (n * WALL_CELL) / 2);
      return Math.abs(item[WALLS[spot.name].along] - spot.u) < w && Math.abs(item.y - spot.y) < h;
    })?.id ?? null;
  }

  canvas.addEventListener('pointerdown', (event) => {
    if (!active || event.button > 0) return;
    aimRay(event);
    const id = pick();
    const again = Boolean(id) && id === selectedId; // 選んである家具を、もう一度さわった
    select(id);
    const item = selected();
    if (!item) return;
    const object = getWorld().furniture.byId.get(id)?.object;
    if (!object) return;
    // つかんだ所と家具のまんなかのずれを覚えて、つかんだ所が指の下にあるようにする。
    drag = { id, again, moved: false, startX: event.clientX, startY: event.clientY, x: 0, y: 0, z: 0, dx: 0, dz: 0, du: 0, dy: 0 };
    if (isWall(item)) {
      const name = wallOf(item);
      const spot = aimWall(name);
      if (spot?.name === name) {
        drag.du = object.position[WALLS[name].along] - spot.u;
        drag.dy = object.position.y - spot.y;
      }
    } else if (raycaster.ray.intersectPlane(floor, hit)) {
      drag.dx = object.position.x - hit.x;
      drag.dz = object.position.z - hit.z;
    }
    try {
      canvas.setPointerCapture(event.pointerId);
    } catch { /* つかめない種類の入力でも、そのまま続ける */ }
  });

  const clamp = (n, min, max) => Math.min(Math.max(min, max), Math.max(min, n));
  canvas.addEventListener('pointermove', (event) => {
    if (!drag) return;
    if (!drag.moved && Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY) < SLOP) return;
    aimRay(event);
    const item = selected();
    if (!item) return;
    let changed;
    if (isWall(item)) {
      const name = wallOf(item);
      const spot = aimWall(name);
      if (!spot) return;
      if (spot.name !== name) drag.du = drag.dy = 0; // となりの壁へ移った
      const [left, right, low, high] = wallRange(item, spot.name, state.room);
      const u = clamp(spot.u + drag.du, left, right);
      const y = clamp(spot.y + drag.dy, low, high);
      changed = landOnWall(item, spot.name, u, y);
      if (wallOf(item) !== spot.name) return; // その壁には、あいている所がない
      const { along, across, out } = WALLS[spot.name];
      drag[along] = u;
      drag[across] = item[across] - out * LIFT * 0.6;
      drag.y = y;
    } else {
      if (!raycaster.ray.intersectPlane(floor, hit)) return;
      const [w, d] = footprint(item).map((n) => (n * CELL) / 2);
      drag.x = clamp(hit.x + drag.dx, -state.room.w / 2 + w, state.room.w / 2 - w);
      drag.z = clamp(hit.z + drag.dz, -state.room.d / 2 + d, state.room.d / 2 - d);
      drag.y = CATALOG[item.type].layer === 'floor' ? 0.012 : LIFT;
      changed = land(item, drag.x, drag.z);
    }
    drag.moved = true;
    sliding.add(item.id);
    if (changed) follow(item);
  });

  function endDrag(event) {
    if (!drag) return;
    const { moved, again } = drag;
    drag = null;
    if (canvas.hasPointerCapture(event.pointerId)) canvas.releasePointerCapture(event.pointerId);
    if (moved) onPlaced(); // 見た目は、slideAll が置き場所へ落ち着かせる
    else if (again && event.type === 'pointerup') rotate(); // 動かさずに離した ＝ タップ
  }
  canvas.addEventListener('pointerup', endDrag);
  canvas.addEventListener('pointercancel', endDrag);

  // ---------- キーボード ----------
  /**
   * 画面の右・上を、床の向きに割り当てる（カメラを回していても、見たままに動くように）。
   * 斜めから見ているので、右をどちらかの軸に決めたら、上は必ずもう一方の軸にする。
   */
  function screenAxes() {
    const m = stage.camera.matrixWorld.elements;
    const rightOnX = Math.abs(m[0]) >= Math.abs(m[2]);
    const sign = (n) => (n < 0 ? -1 : 1);
    return rightOnX
      ? { right: [sign(m[0]), 0], up: [0, sign(-m[10])] }
      : { right: [0, sign(m[2])], up: [sign(-m[8]), 0] };
  }

  window.addEventListener('keydown', (event) => {
    if (!active || event.metaKey || event.ctrlKey || event.altKey) return;
    if (event.target instanceof Element && event.target.closest('input, select, textarea')) return;
    const item = selected();
    const key = event.key;
    if (key === 'Escape') {
      if (item) select(null);
      else onExit();
    } else if (!item) {
      return; // 何も選んでいないときの矢印は、カメラに任せる
    } else if (key === 'r' || key === 'R') {
      rotate();
    } else if (key === 'c' || key === 'C') {
      onPalette();
    } else if (key === 'Delete' || key === 'Backspace') {
      store();
    } else if (key.startsWith('Arrow')) {
      const { right, up } = screenAxes();
      if (isWall(item)) { // 左右 = 壁にそって、上下 = 高さ
        const name = wallOf(item);
        const { along } = WALLS[name];
        const m = stage.camera.matrixWorld.elements;
        const toRight = (along === 'x' ? m[0] : m[2]) < 0 ? -1 : 1;
        const du = { ArrowRight: toRight, ArrowLeft: -toRight }[key] ?? 0;
        const dy = { ArrowUp: 1, ArrowDown: -1 }[key] ?? 0;
        if (tryHang(item, name, item[along] + du * WALL_CELL, item.y + dy * WALL_CELL)) {
          follow(item);
          onPlaced();
        }
        event.preventDefault();
        event.stopImmediatePropagation();
        return;
      }
      const [dx, dz] = {
        ArrowRight: right,
        ArrowLeft: [-right[0], -right[1]],
        ArrowUp: up,
        ArrowDown: [-up[0], -up[1]],
      }[key];
      if (tryMove(item, item.x + dx * CELL, item.z + dz * CELL)) {
        follow(item);
        onPlaced();
      }
    } else {
      return;
    }
    event.preventDefault();
    event.stopImmediatePropagation(); // カメラの矢印操作と取り合いにならないように
  });

  return {
    get active() { return active; },
    get selected() { return selected(); },
    /** いま家具をつかんでいるか（カメラの操作と取り合いにならないように使う）。 */
    get dragging() { return Boolean(drag); },

    setActive(on) {
      active = on;
      if (!on) drag = null;
      buildGrid();
      select(on ? selectedId : null);
    },

    /** 部屋の広さが変わったあとに呼ぶ。 */
    refresh() {
      buildGrid();
      showMarker();
    },

    /** 選んだ家具を90度回す。 */
    rotate,
    recolor,
    /** 選んだ家具をしまう（データは残り、持ち物に入る）。 */
    store,

    /** 持ち物の家具を、部屋のあいている場所（手前のまんなかに近いところ）に出す。 */
    takeOut(id) {
      const item = itemById(id);
      if (!item || !CATALOG[item.type]) return false;
      item.stored = false;
      const shown = shownWalls();
      const near = { x: 0, z: state.room.d / 2 - 1, walls: [...shown, ...Object.keys(WALLS).filter((name) => !shown.includes(name))] };
      if (!findFreeSpot(item, state.furniture, state.room, near)) {
        item.stored = true;
        onBlocked('full');
        return false;
      }
      selectedId = item.id;
      onChanged();
      select(item.id);
      const entry = getWorld().furniture.byId.get(item.id);
      if (entry) { // 少し上から、ふわっと置く
        if (!isWall(item)) entry.object.position.y = LIFT * 2;
        sliding.add(item.id);
      }
      return true;
    },
  };
}
