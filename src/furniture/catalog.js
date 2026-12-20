// 家具のカタログ。1種類 = 名前 + 値段(ベル) + 床に占めるマスの数 cells[幅, 奥行き] + 形を作る関数
// (+ 座る場所などの目印)。
// study: 'desk' と study: 'chair' の家具が向かい合うと「勉強のセット」になる（furniture/placement.js）。
// facing = 隣の丸椅子・クッションに座ったとき、こちらを向く台。'high' は手を台の上に置く、'low' はひざに置く。
//   study: 'own' は、それ1つで勉強できるもの（こたつ）。まわりの席（anchors.seats）の、どこからでも向かえる。
// anchors.seats の under: true は、台の下に足を入れて座る席（こたつ）。rot は外向きで、座ると、その反対（台のほう）を向く。
// rocks: true … 座ると前後にゆれるもの。back: true … 背もたれがある（しっぽを横へ回す）。backed は、背中が平らで壁に寄せるもの
// anchors.seat = 座る場所。any: true は、どの向きにも座れるもの（丸椅子・クッション）。
//1マスは 0.5（furniture/grid.js）。形は、占めるマスからはみ出さない大きさで作る。
// tint = 前の版の色の組の種類（いま選べる色は、tints.js の PARTS）。feel = 触れたときの反応（touch.js の FEEL。なければ、わずかにはずむ）。
// layer: 'floor' をつけたもの（ラグ）は敷きもので、上に家具を置ける。
// 形の原点は床の上の中心。正面は +z（机と椅子は、座る人が +z を向く）。
// group = お店の棚の分け方（下の GROUPS）。tall = 壁ぎわに置くと、その高さまで壁を隠す（壁に掛けたものと重ねない）。
// 壁に掛けるもの：wall = 大きさ [横, 縦]。deep = 壁から大きく出ている所の、まんなかから下のはしまでの長さ（低く掛けると、その前は歩けない）。
// dress: true … 針・金魚・絵など、fitModel で足すものを、角ばった形（build）のときにも足す。
// 家具を増やすときは、ここに1つ足すだけでよい。
// 形を実際に作るときは、ここの build を直接呼ばず、furniture/models.js の buildFurniture を通す。
import * as THREE from 'three';
import { box, cyl, ball, part, at, seededRandom, rbox, round, solidPart } from '../core/lowpoly.js';
import { closedBook, openBook } from '../core/book.js';
import { shadeInside, addCalendar, addDoors, addFire, addFishbowl, addGlobe, addGlow, addHands, addLandscape, addMirror, addRecord, addSmallPictures } from './extras.js';
import { KOTATSU_SEAT, KOTATSU_TOP, addKotatsu } from './kotatsu.js';
import { buildWindow } from './window.js';

export const DESK_TOP_Y = 0.66;
export const SEAT_Y = 0.4;

/**
 * ノート。座る人は -z 側。ふだんは閉じて置いておき、座って勉強するあいだだけ開く（ユーザー 2026-12-20「机の上にデフォルトで本は開いておかない」）。
 * userData.open(true/false) で開け閉めする（characters/actions.js）。
 */
function buildNotebook() {
  const notebook = new THREE.Group();
  notebook.name = 'notebook';
  const open = openBook(0.215, 0.29, 0.014, '#6f9bd1', 'ruled', { flip: true });
  const shut = closedBook(0.215, 0.02, 0.29, '#6f9bd1', { title: false });
  shut.rotation.y = Math.PI + 0.08; // 背は向こう側。少しだけ斜めに置く
  notebook.add(open, shut);
  notebook.userData.open = (on) => {
    open.visible = on;
    shut.visible = !on;
  };
  notebook.userData.open(false);
  return notebook;
}
/**
 * 湯呑み（こたつの上）。取っ手のない、少しすぼまった筒。下に小さな高台、上の方に釉薬の帯。中は緑茶。
 * 飲むしぐさ（characters/actions.js）は、userData.grip（手で包むところ）と top（口のまんなか）を見る。
 */
function buildYunomi() {
  const cup = new THREE.Group();
  cup.name = 'mug'; // 飲むしぐさが探す名前（furniture/placement.js）
  // 焼き締めの、炭色の湯呑み。小さな高台、ふくらんだ下、まんなかのくびれ（溝）、少し開いた口
  const wall = [[0, 0.006], [0.027, 0.006], [0.028, 0], [0.033, 0], [0.034, 0.006], [0.04, 0.012], [0.0465, 0.026], [0.0478, 0.038],
    [0.0462, 0.045], [0.0452, 0.048], [0.0462, 0.052], [0.0472, 0.066], [0.0482, 0.082], [0.0496, 0.093], [0.049, 0.0962], [0.0466, 0.0952],
    [0.0452, 0.086], [0.0438, 0.066], [0.0426, 0.05]];
  const pts = new THREE.SplineCurve(wall.map(([r, y]) => new THREE.Vector2(r, y))).getPoints(90).map((q) => new THREE.Vector2(Math.max(q.x, 0), q.y));
  cup.add(solidPart(new THREE.LatheGeometry(pts, 44), '#4a4644', { roughness: 0.62, surface: 'clay' }));
  cup.add(at(round(0.0448, 0.0448, 0.003, '#a7ad52', { cast: false, roughness: 0.2 }), 0, 0.082, 0)); // 緑茶
  cup.userData.grip = new THREE.Vector3(0.072, 0.048, 0); // 手のまんなか：湯呑みの横に手を添える
  cup.userData.top = new THREE.Vector3(0, 0.094, 0);
  return cup;
}
/** マグカップ。口のふちが丸く、内側がくぼんだ器。横に、上着の色の帯 */
function buildMug() {
  const mug = new THREE.Group();
  mug.name = 'mug';
  const wall = [[0, 0.002], [0.034, 0], [0.043, 0.003], [0.048, 0.012], [0.0535, 0.06], [0.055, 0.106], [0.0535, 0.111], [0.0505, 0.109], [0.049, 0.098], [0.047, 0.07]];
  mug.add(solidPart(new THREE.LatheGeometry(new THREE.SplineCurve(wall.map(([r, y]) => new THREE.Vector2(r, y))).getPoints(48).map((q) => new THREE.Vector2(Math.max(q.x, 0), q.y)), 36), '#fffaf0', { roughness: 0.28 }));
  for (const [y, h, color] of [[0.042, 0.012, '#7fa6c9'], [0.0555, 0.004, '#7fa6c9']]) {
    const r = 0.0495 + y * 0.06;
    mug.add(at(round(r + h * 0.04, r, h, color, { cast: false, roughness: 0.3 }), 0, y, 0));
  }
  mug.add(at(round(0.0485, 0.0485, 0.004, '#7b4c31', { cast: false, roughness: 0.22 }), 0, 0.094, 0));
  const loop = new THREE.CatmullRomCurve3([[0.05, 0.09], [0.074, 0.093], [0.088, 0.072], [0.08, 0.044], [0.05, 0.03]].map(([x, y]) => new THREE.Vector3(x, y, 0)));
  mug.add(solidPart(new THREE.TubeGeometry(loop, 24, 0.0082, 10), '#fffaf0', { roughness: 0.28 }));
  return mug;
}

const BOOK_COLORS = ['#d9705f', '#e8b45a', '#6f9bd1', '#7fb08a', '#b58bc4', '#f1e3c6', '#5d6aa6', '#e89aa0'];

export const CATALOG = {
  desk: {
    name: '机',
    group: 'table',
    tall: 0.9,
    tint: 'wood',
    price: 120,
    cells: [3, 2],
    study: 'desk',
    facing: 'high',
    build(palette) {
      const root = new THREE.Group();
      // 座る人の側（-z）へ少し寄せて、となりのマスの椅子から手が届くようにする。
      const g = new THREE.Group();
      g.position.z = -0.07;
      root.add(g);
      g.add(at(box(1.45, 0.07, 0.85, palette.wood), 0, DESK_TOP_Y - 0.035, 0));
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          g.add(at(box(0.08, DESK_TOP_Y - 0.07, 0.08, palette.woodDark), sx * 0.645, (DESK_TOP_Y - 0.07) / 2, sz * 0.345));
        }
      }
      // 引き出し。
      g.add(at(box(0.38, 0.26, 0.7, palette.woodDark), 0.47, DESK_TOP_Y - 0.2, 0));
      g.add(at(box(0.12, 0.03, 0.03, palette.trim), 0.47, DESK_TOP_Y - 0.2, -0.36));
      root.add(this.props(palette));
      return root;
    },
    /** 机の上の小物（動かすもの）。Blender のモデルを使うときも、これを足す（furniture/models.js）。 */
    props(palette) {
      const g = new THREE.Group();
      g.position.z = -0.07;
      g.add(at(buildNotebook(), 0, DESK_TOP_Y, -0.24)); // 座る人の手もと
      g.add(at(buildMug(), 0.33, DESK_TOP_Y, -0.28)); // 座る人の左手が届く場所（飲むしぐさで使う）

      // 積んだ本。
      const stack = new THREE.Group();
      [['#e8b45a', 0.3, 0.05], ['#d9705f', 0.27, -0.12], ['#7fb08a', 0.24, 0.1]].forEach(([color, w, rot], i) => {
        const b = at(closedBook(w, 0.045, 0.2, color), 0, i * 0.0455, 0);
        b.rotation.y = rot;
        stack.add(b);
      });
      g.add(at(stack, -0.5, DESK_TOP_Y, 0.1));
      return g;
    },
  },

  stool: {
    name: '丸椅子',
    tall: 0.4,
    group: 'seat',
    tint: 'cloth',
    feel: 'soft',
    price: 50,
    cells: [1, 1],
    anchors: { seat: { y: SEAT_Y, any: true } },
    study: 'chair',
    build(palette) {
      const g = new THREE.Group();
      g.add(at(cyl(0.22, 0.22, 0.05, palette.rug, 10), 0, SEAT_Y - 0.025, 0));
      g.add(at(cyl(0.2, 0.18, 0.05, palette.wood, 10), 0, SEAT_Y - 0.075, 0));
      for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
        const leg = at(cyl(0.025, 0.02, SEAT_Y - 0.1, palette.woodDark, 5), sx * 0.13, (SEAT_Y - 0.1) / 2, sz * 0.13);
        leg.rotation.z = -sx * 0.12;
        leg.rotation.x = sz * 0.12;
        g.add(leg);
      }
      return g;
    },
  },

  chair: {
    name: '椅子',
    group: 'seat',
    tint: 'cloth',
    feel: 'soft',
    price: 80,
    cells: [1, 1],
    tall: 0.86,
    back: true,
    anchors: { seat: { x: 0, y: SEAT_Y, z: 0.02 } },
    study: 'chair', // 背もたれがあるので、机と同じ向きに置いたときだけ組になる
    build(palette) {
      const g = new THREE.Group();
      g.add(at(box(0.36, 0.06, 0.34, palette.rug), 0, SEAT_Y - 0.02, 0));
      g.add(at(box(0.4, 0.04, 0.38, palette.wood), 0, SEAT_Y - 0.075, 0));
      for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
        g.add(at(cyl(0.02, 0.018, SEAT_Y - 0.09, palette.wood, 6), sx * 0.155, (SEAT_Y - 0.09) / 2, sz * 0.155));
      }
      for (const sx of [-1, 1]) g.add(at(cyl(0.018, 0.02, 0.46, palette.wood, 6), sx * 0.15, SEAT_Y + 0.2, -0.18));
      g.add(at(box(0.33, 0.11, 0.03, palette.wood), 0, 0.8, -0.2));
      return g;
    },
  },

  rug: {
    name: '丸いラグ',
    group: 'decor',
    tint: 'cloth',
    feel: 'none',
    price: 100,
    cells: [5, 5],
    layer: 'floor',
    flat: true, // 平らなので、影を落とさない
    build(palette) {
      const g = new THREE.Group();
      g.add(at(cyl(1.25, 1.25, 0.02, palette.rug, 24, { cast: false }), 0, 0.01, 0));
      g.add(at(cyl(1.02, 1.02, 0.02, palette.rugInner, 24, { cast: false }), 0, 0.016, 0));
      g.add(at(cyl(0.8, 0.8, 0.02, palette.rug, 24, { cast: false }), 0, 0.022, 0));
      return g;
    },
  },

  bookshelf: {
    name: '本棚',
    group: 'table',
    tall: 1.95,
    tint: 'wood',
    price: 150,
    cells: [3, 1],
    watch: 'shelf', // キャラが前に立って眺める（life.js）
    backed: true, // 壁に寄せると、壁に陰が落ちる（wallShade.js）
    build(palette) {
      const root = new THREE.Group();
      // 背中を、マスのうしろの端（壁ぎわ）に寄せる。
      const g = new THREE.Group();
      g.position.z = -0.07;
      root.add(g);
      const W = 1.4;
      const H = 1.72;
      const D = 0.34;
      g.add(at(box(W, H, 0.04, palette.woodDark), 0, H / 2, -D / 2 + 0.02));
      for (const sx of [-1, 1]) g.add(at(box(0.05, H, D, palette.wood), sx * (W / 2 - 0.025), H / 2, 0));
      const boards = [0.05, 0.6, 1.14, H - 0.02];
      for (const y of boards) g.add(at(box(W - 0.1, 0.04, D - 0.02, palette.wood), 0, y, 0));

      // 本。毎回同じ並びになるように、決まった乱数で置く。
      const rnd = seededRandom(7);
      for (let shelf = 0; shelf < 3; shelf++) {
        const baseY = boards[shelf] + 0.02;
        let x = -W / 2 + 0.08;
        while (x < W / 2 - 0.16) {
          const bw = 0.05 + rnd() * 0.05;
          const bh = 0.28 + rnd() * 0.16;
          if (rnd() < 0.14) {
            x += 0.16; // すきま
            continue;
          }
          const color = BOOK_COLORS[Math.floor(rnd() * BOOK_COLORS.length)];
          g.add(at(box(bw, bh, 0.22, color), x + bw / 2, baseY + bh / 2, 0.02));
          x += bw + 0.008;
        }
      }
      // 上にのせた小さな鉢。
      g.add(at(cyl(0.09, 0.07, 0.12, '#f1e3c6', 7), -0.3, H + 0.06, 0));
      g.add(at(ball(0.11, '#7fb08a', 0), -0.3, H + 0.2, 0));
      return root;
    },
  },

  plant: {
    name: '観葉植物',
    group: 'decor',
    tall: 1.35,
    feel: 'sway',
    price: 60,
    cells: [1, 1],
    watch: 'plant',
    pour: 0.37, // 水やりで、じょうろの注ぎ口が通る高さ（鉢のふち 0.33 の少し上。葉はそれより上。life.js）
    build() {
      const g = new THREE.Group();
      g.add(at(cyl(0.22, 0.16, 0.32, '#e9d2b0', 7), 0, 0.16, 0));
      g.add(at(cyl(0.19, 0.19, 0.02, '#6b4a36', 7, { cast: false }), 0, 0.315, 0));
      g.add(at(cyl(0.03, 0.04, 0.6, '#8a6a4a', 5), 0, 0.6, 0));
      for (const [x, y, z, r, color] of [
        [0, 1.05, 0, 0.3, '#6fa873'],
        [0.2, 0.85, 0.1, 0.2, '#7fb98a'],
        [-0.18, 0.82, -0.06, 0.22, '#5f9a68'],
      ]) {
        g.add(at(ball(r, color, 0), x, y, z));
      }
      return g;
    },
  },

  lamp: {
    name: 'フロアランプ',
    group: 'light',
    tall: 1.8,
    tint: 'wood',
    price: 90,
    cells: [1, 1],
    build(palette) {
      const g = new THREE.Group();
      g.add(at(cyl(0.18, 0.2, 0.04, palette.woodDark, 8), 0, 0.02, 0));
      g.add(at(cyl(0.02, 0.02, 1.5, palette.woodDark, 5), 0, 0.77, 0));
      const shade = part(new THREE.CylinderGeometry(0.14, 0.26, 0.32, 8, 1, true), palette['#ffe9b8'] ?? '#ffe9b8', {
        cast: false,
        extra: { emissive: '#ffc670', emissiveIntensity: 0, side: THREE.DoubleSide },
      });
      g.add(at(shade, 0, 1.62, 0));
      const light = new THREE.PointLight('#ffcf8a', 0, 7, 1.6);
      light.position.set(0, 1.55, 0);
      g.add(light);
      // 空の時刻に合わせて、外から明るさを変えられるようにしておく。
      g.userData.lamp = { shade, light };
      return g;
    },
    /** Blender のモデルを使うとき：かさを光らせ、明かりを足す（furniture/models.js から呼ばれる）。 */
    fitModel(root, palette) {
      const shade = root.getObjectByName('lamp_shade');
      if (!shade) return;
      shade.material = shadeInside(new THREE.MeshLambertMaterial({ color: palette['#ffe9b8'] ?? '#ffe9b8', emissive: '#ffc670', emissiveIntensity: 0, side: THREE.DoubleSide }));
      shade.material.userData.own = true;
      shade.castShadow = false;
      const light = new THREE.PointLight('#ffcf8a', 0, 7, 1.6);
      light.position.set(0, 1.55, 0);
      root.add(light);
      root.userData.lamp = { shade, light };
    },
  },

  cushion: {
    name: 'クッション',
    tall: 0.15,
    group: 'seat',
    tint: 'cloth',
    feel: 'soft',
    price: 30,
    cells: [1, 1],
    anchors: { seat: { y: 0.15, any: true } },
    build(palette) {
      const g = new THREE.Group();
      const pad = at(ball(0.24, palette.curtain, 1), 0, 0.11, 0);
      pad.scale.set(1, 0.38, 1);
      const button = at(ball(0.04, palette.trim, 0), 0, 0.195, 0);
      button.scale.set(1, 0.5, 1);
      g.add(pad, button);
      return g;
    },
  },

  sofa: {
    name: 'ソファ',
    group: 'seat',
    tall: 0.85,
    tint: 'cloth',
    feel: 'soft',
    price: 200,
    cells: [3, 2],
    backed: true,
    anchors: { seat: { x: -0.29, y: 0.4, z: 0.06 } }, // 背もたれのクッションに、背中がふれる深さ
    build(palette) {
      const g = new THREE.Group();
      g.add(at(box(1.36, 0.2, 0.66, palette.curtain), 0, 0.2, -0.06));
      g.add(at(box(1.36, 0.5, 0.2, palette.curtain), 0, 0.45, -0.3));
      for (const sx of [-1, 1]) {
        g.add(at(box(0.18, 0.34, 0.7, palette.curtain), sx * 0.62, 0.37, 0));
        g.add(at(box(0.54, 0.12, 0.5, palette.trim), sx * 0.28, 0.36, 0));
      }
      return g;
    },
  },

  cactus: {
    name: 'サボテン',
    tall: 0.44,
    group: 'decor',
    feel: 'sway',
    price: 40,
    cells: [1, 1],
    watch: 'low',
    pour: 0.47, // 水やりで、じょうろの注ぎ口が通る高さ（横に出た腕があるので、てっぺん 0.43 より上から。life.js）
    build() {
      const g = new THREE.Group();
      g.add(at(cyl(0.11, 0.085, 0.14, '#d9705f', 7), 0, 0.07, 0));
      g.add(at(cyl(0.065, 0.075, 0.24, '#6fa873', 6), 0, 0.26, 0));
      g.add(at(ball(0.068, '#6fa873', 0), 0, 0.38, 0));
      g.add(at(ball(0.045, '#7fb98a', 0), 0.085, 0.27, 0));
      g.add(at(ball(0.03, '#f6b3a6', 0), 0.02, 0.45, 0.01));
      return g;
    },
  },

  sidetable: {
    name: 'サイドテーブル',
    tall: 0.48,
    group: 'table',
    tint: 'wood',
    price: 80,
    cells: [1, 1],
    build(palette) {
      const g = new THREE.Group();
      g.add(at(cyl(0.15, 0.17, 0.03, palette.woodDark, 8), 0, 0.015, 0));
      g.add(at(cyl(0.03, 0.03, 0.42, palette.woodDark, 5), 0, 0.23, 0));
      g.add(at(cyl(0.24, 0.24, 0.04, palette.wood, 10), 0, 0.46, 0));
      return g;
    },
  },

  bed: {
    name: 'ベッド',
    group: 'seat',
    tall: 0.8,
    tint: 'cloth',
    feel: 'soft',
    price: 250,
    cells: [2, 4],
    backed: true,
    // 左右のふちに腰かけられる（壁につけた側は、行けないので使われない）。
    anchors: {
      seats: [
        { x: 0.26, y: 0.45, z: 0.3, rot: Math.PI / 2 },
        { x: -0.26, y: 0.45, z: 0.3, rot: -Math.PI / 2 },
      ],
      sleep: { x: 0, y: 0.515, z: 0.19 }, // あおむけに寝たときの、おしりの場所（頭は枕の上、足は +z）
    },
    build(palette) {
      const g = new THREE.Group();
      g.add(at(box(1.0, 0.2, 1.9, palette.wood), 0, 0.14, 0));
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) g.add(at(box(0.08, 0.06, 0.08, palette.woodDark), sx * 0.44, 0.03, sz * 0.88));
      }
      g.add(at(box(0.94, 0.14, 1.84, '#fffaf0'), 0, 0.31, 0));
      g.add(at(box(0.6, 0.1, 0.34, '#ffffff'), 0, 0.42, -0.66));
      g.add(at(box(1.0, 0.62, 0.06, palette.woodDark), 0, 0.41, -0.95));
      return g;
    },
  },

  armchair: {
    name: 'ひとり掛けソファ',
    group: 'seat',
    tall: 0.85,
    feel: 'soft',
    price: 140,
    cells: [2, 2],
    backed: true,
    anchors: { seat: { x: 0, y: 0.4, z: 0.06 } },
    build(palette) {
      const g = new THREE.Group();
      g.add(at(box(0.84, 0.2, 0.68, palette.rug), 0, 0.2, -0.04));
      g.add(at(box(0.8, 0.62, 0.2, palette.rug), 0, 0.5, -0.3));
      for (const sx of [-1, 1]) g.add(at(box(0.17, 0.36, 0.68, palette.rug), sx * 0.37, 0.36, 0));
      g.add(at(box(0.55, 0.12, 0.5, palette.trim), 0, 0.36, 0.04));
      return g;
    },
  },

  lowtable: {
    name: 'ちゃぶ台',
    tall: 0.53,
    facing: 'low',
    group: 'table',
    price: 90,
    cells: [2, 2],
    build(palette) {
      const g = new THREE.Group();
      g.add(at(cyl(0.46, 0.46, 0.05, palette.wood, 14), 0, 0.315, 0));
      for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) g.add(at(cyl(0.04, 0.03, 0.3, palette.woodDark, 6), sx * 0.22, 0.15, sz * 0.22));
      g.add(at(cyl(0.13, 0.08, 0.07, palette.woodDark, 8), 0.05, 0.375, -0.04));
      for (const [x, z] of [[0, 0], [0.09, 0.02], [0.05, -0.08]]) g.add(at(ball(0.05, '#e9973f', 1), x, 0.42, z));
      return g;
    },
  },

  dresser: {
    name: 'チェスト',
    group: 'table',
    tall: 1.05,
    price: 160,
    cells: [2, 1],
    backed: true,
    build(palette) {
      const g = new THREE.Group();
      g.add(at(box(0.92, 0.7, 0.38, palette.woodDark), 0, 0.45, -0.05));
      g.add(at(box(0.96, 0.05, 0.42, palette.wood), 0, 0.79, -0.04));
      for (const y of [0.22, 0.44, 0.65]) {
        g.add(at(box(0.82, 0.18, 0.03, palette.wood), 0, y, 0.15));
        for (const x of [-0.2, 0.2]) g.add(at(box(0.05, 0.04, 0.04, palette.trim), x, y, 0.18));
      }
      return g;
    },
  },

  lowshelf: {
    name: '低い棚',
    group: 'table',
    tall: 0.9,
    price: 130,
    cells: [2, 1],
    watch: 'lowshelf',
    backed: true,
    build(palette) {
      const g = new THREE.Group();
      for (const x of [-0.45, 0, 0.45]) g.add(at(box(0.05, 0.56, 0.35, palette.wood), x, 0.31, -0.06));
      for (const y of [0.06, 0.6]) g.add(at(box(0.97, 0.05, 0.37, palette.wood), 0, y, -0.06));
      g.add(at(box(0.36, 0.28, 0.28, palette.curtain), -0.225, 0.23, -0.04));
      ['#6f9bd1', '#f1e3c6', '#d9705f', '#7fb08a', '#e8b45a'].forEach((color, i) => g.add(at(box(0.06, 0.34, 0.22, color), 0.08 + i * 0.07, 0.26, -0.04)));
      g.add(at(ball(0.11, '#7ba9cf', 1), 0.26, 0.75, -0.06));
      return g;
    },
  },

  flowers: {
    name: '花の鉢',
    group: 'decor',
    tall: 0.85,
    feel: 'sway',
    price: 50,
    cells: [1, 1],
    watch: 'plant',
    pour: 0.3, // 水やりで、じょうろの注ぎ口が通る高さ（鉢のふち 0.26 の少し上。life.js）
    build(palette) {
      const g = new THREE.Group();
      g.add(at(cyl(0.18, 0.13, 0.25, palette['#7ba3cc'] ?? '#7ba3cc', 8), 0, 0.125, 0));
      for (const [x, z, y] of [[0, 0, 0.74], [0.12, -0.05, 0.63], [-0.11, 0.04, 0.6]]) {
        g.add(at(cyl(0.012, 0.012, y - 0.25, '#6fa07c', 5), x, (y + 0.25) / 2, z));
        g.add(at(ball(0.06, palette['#e08a8f'] ?? '#e08a8f', 1), x, y + 0.04, z));
      }
      return g;
    },
  },

  fishbowl: {
    name: '金魚鉢',
    group: 'decor',
    tall: 0.8,
    feel: 'none', // 水が入っているので、はずませない
    price: 110,
    cells: [1, 1],
    watch: 'fish',
    dress: true,
    build(palette) {
      const g = new THREE.Group();
      g.add(at(cyl(0.21, 0.21, 0.04, palette.wood, 10), 0, 0.42, 0));
      for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) g.add(at(cyl(0.025, 0.02, 0.4, palette.woodDark, 5), sx * 0.11, 0.2, sz * 0.11));
      g.add(at(cyl(0.1, 0.11, 0.05, '#efe0c4', 8), 0, 0.48, 0));
      return g;
    },
    fitModel(root, palette) {
      addFishbowl(root, [palette['#e8743b'] ?? '#e8743b', '#e3ad3a']); // 2匹とも金魚。1匹は金色（ユーザー）
    },
  },

  stove: {
    name: '丸いストーブ',
    tall: 0.73,
    group: 'light',
    price: 150,
    cells: [1, 1],
    watch: 'fire', // ついているときだけ、手をかざす
    dress: true,
    build(palette) {
      const g = new THREE.Group();
      const body = palette['#5f8f86'] ?? '#5f8f86';
      g.add(at(cyl(0.18, 0.2, 0.2, body, 10), 0, 0.12, 0));
      g.add(at(cyl(0.16, 0.17, 0.1, body, 10), 0, 0.46, 0));
      const fire = at(cyl(0.13, 0.13, 0.2, '#ffd9a0', 10, { cast: false }), 0, 0.32, 0);
      fire.name = 'stove_fire';
      g.add(fire);
      g.add(at(cyl(0.07, 0.1, 0.1, '#d9b25f', 8), 0, 0.57, 0));
      return g;
    },
    fitModel(root) {
      addGlow(root, 'stove_fire', '#ffd9a0', { glow: '#ff8a3c', light: '#ffa45e', power: 0.42, height: 0.36, reach: 4, decay: 1.2 });
    },
  },

  globelamp: {
    name: '丸い明かり',
    tall: 0.4,
    group: 'light',
    price: 70,
    cells: [1, 1],
    dress: true,
    build(palette) {
      const g = new THREE.Group();
      g.add(at(cyl(0.12, 0.14, 0.07, palette.wood, 8), 0, 0.035, 0));
      const globe = at(ball(0.17, '#fff0cf', 1), 0, 0.235, 0);
      globe.name = 'globe_light';
      g.add(globe);
      return g;
    },
    fitModel(root, palette) {
      addGlow(root, 'globe_light', palette['#fff0cf'] ?? '#fff0cf', { power: 0.24, height: 0.4, reach: 4.5, decay: 0.9 });
    },
  },

  squarerug: {
    name: '四角いラグ',
    group: 'decor',
    feel: 'none',
    price: 110,
    cells: [4, 3],
    layer: 'floor',
    flat: 'woven', // 平らな織りもの
    build(palette) {
      const g = new THREE.Group();
      g.add(at(box(1.96, 0.02, 1.46, palette.rug, { cast: false }), 0, 0.01, 0));
      for (const sx of [-1, 1]) g.add(at(box(0.16, 0.02, 1.44, palette.rugInner, { cast: false }), sx * 0.72, 0.016, 0));
      return g;
    },
  },

  kotatsu: {
    name: 'こたつ',
    tall: 0.42,
    group: 'table',
    feel: 'soft',
    price: 220,
    cells: [3, 3],
    study: 'own',
    anchors: { seats: [2, 3, 0, 1].map((i) => ({ x: Math.round(Math.sin(i * Math.PI / 2)) * KOTATSU_SEAT.off, y: KOTATSU_SEAT.y, z: Math.round(Math.cos(i * Math.PI / 2)) * KOTATSU_SEAT.off, rot: i * Math.PI / 2, under: true })) }, // 奥・左・手前・右（kotatsu.js の辺の番号と同じ並び）
    dress: true,
    build(palette) {
      const g = new THREE.Group();
      g.add(at(box(1.46, 0.03, 1.46, palette.rugInner), 0, 0.015, 0));
      g.add(at(box(0.84, 0.036, 0.84, palette.wood), 0, KOTATSU_TOP - 0.018, 0));
      for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) g.add(at(box(0.06, 0.22, 0.06, palette.woodDark), sx * 0.31, 0.14, sz * 0.31));
      return g;
    },
    fitModel: (root, palette) => addKotatsu(root, palette, { notebook: buildNotebook(), mug: buildYunomi() }), // こたつには湯呑みと緑茶（ユーザー）
  },

  roundtable: {
    name: '食卓',
    tall: 0.75, // ほんとうはもう少し高い。前の版で、この上に掛けた絵と重ならない高さにしてある
    group: 'table',
    tint: 'wood',
    facing: 'high',
    price: 130,
    cells: [2, 2],
    build(palette) {
      const g = new THREE.Group();
      g.add(at(cyl(0.48, 0.48, 0.05, palette.wood, 14), 0, DESK_TOP_Y - 0.025, 0));
      g.add(at(cyl(0.06, 0.1, 0.5, palette.woodDark, 8), 0, 0.36, 0), at(cyl(0.2, 0.32, 0.06, palette.woodDark, 10), 0, 0.05, 0));
      g.add(at(cyl(0.05, 0.08, 0.12, '#fffaf0', 8), 0.02, DESK_TOP_Y + 0.06, -0.05));
      return g;
    },
  },

  rockingchair: {
    name: 'ゆり椅子',
    tall: 0.75, // ほんとうはもう少し高い。前の版で、この上に掛けた絵と重ならない高さにしてある
    group: 'seat',
    feel: 'none',
    price: 160,
    cells: [2, 2],
    rocks: true,
    back: true,
    anchors: { seat: { x: 0, y: 0.415, z: 0 } },
    build(palette) {
      const g = new THREE.Group();
      g.add(at(box(0.47, 0.05, 0.47, palette.wood), 0, 0.33, 0.02), at(box(0.42, 0.06, 0.42, palette.rug), 0, 0.385, 0.02));
      for (const s of [-1, 1]) {
        g.add(at(box(0.04, 0.04, 0.8, palette.woodDark), s * 0.25, 0.04, 0));
        g.add(at(box(0.04, 0.52, 0.04, palette.wood), s * 0.23, 0.3, 0.2), at(box(0.04, 0.95, 0.04, palette.wood), s * 0.2, 0.52, -0.23), at(box(0.05, 0.04, 0.48, palette.wood), s * 0.23, 0.58, 0));
      }
      g.add(at(box(0.42, 0.4, 0.03, palette.wood), 0, 0.78, -0.24));
      return g;
    },
  },

  beanbag: {
    name: '大きなビーズクッション',
    tall: 0.56,
    group: 'seat',
    feel: 'soft',
    price: 120,
    cells: [2, 2],
    back: true,
    anchors: { seat: { x: 0, y: 0.25, z: 0.03 } },
    build(palette) {
      const g = new THREE.Group();
      g.add(at(cyl(0.36, 0.44, 0.3, palette.curtain, 10), 0, 0.15, 0), at(ball(0.3, palette.curtain, 1), 0, 0.32, -0.16));
      return g;
    },
  },

  fireplace: {
    name: '暖炉',
    group: 'light',
    tall: 1.3,
    price: 300,
    cells: [3, 1],
    watch: 'hearth', // ついているときだけ、前で手をかざす
    backed: true,
    dress: true,
    build(palette) {
      const g = new THREE.Group();
      const stone = palette['#efe4d2'] ?? '#efe4d2';
      for (const s of [-1, 1]) g.add(at(box(0.32, 0.95, 0.36, stone), s * 0.49, 0.5, -0.06));
      g.add(at(box(0.66, 0.34, 0.36, stone), 0, 0.81, -0.06), at(box(0.66, 0.6, 0.04, '#6b4f43'), 0, 0.35, -0.22));
      g.add(at(box(1.44, 0.05, 0.48, '#b9aa98'), 0, 0.025, 0), at(box(1.48, 0.09, 0.46, palette.wood), 0, 1.02, -0.02));
      const ember = at(ball(0.1, '#ff9a4a', 1), 0, 0.085, -0.06);
      ember.scale.set(1.7, 0.3, 0.75);
      ember.name = 'fire_ember';
      g.add(ember);
      return g;
    },
    fitModel: (root) => addFire(root),
  },

  andon: {
    name: '行灯',
    tall: 0.74,
    group: 'light',
    price: 80,
    cells: [1, 1],
    dress: true,
    build(palette) {
      const g = new THREE.Group();
      g.add(at(box(0.36, 0.04, 0.36, palette.woodDark), 0, 0.03, 0), at(box(0.33, 0.03, 0.33, palette.woodDark), 0, 0.6, 0));
      const light = at(box(0.28, 0.52, 0.28, '#fff0d2'), 0, 0.33, 0);
      light.name = 'andon_paper';
      g.add(light);
      return g;
    },
    fitModel(root, palette) {
      addGlow(root, 'andon_paper', palette['#fff0d2'] ?? '#fff0d2', { power: 0.34, height: 0.72, reach: 4.8, decay: 1 });
    },
  },

  recordplayer: {
    name: 'レコードの台',
    group: 'table',
    tall: 0.95,
    price: 180,
    cells: [2, 1],
    watch: 'lowshelf',
    backed: true,
    dress: true,
    build(palette) {
      const g = new THREE.Group();
      g.add(at(box(0.94, 0.42, 0.4, palette.wood), 0, 0.35, -0.04), at(box(0.44, 0.06, 0.33, palette.trim), -0.2, 0.59, -0.04));
      for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) g.add(at(box(0.04, 0.15, 0.04, palette.woodDark), sx * 0.39, 0.07, sz * 0.13 - 0.04));
      const plate = at(cyl(0.13, 0.13, 0.012, '#3d3a3c', 16), -0.25, 0.632, -0.04);
      plate.name = 'record_disc';
      g.add(plate, at(box(0.17, 0.25, 0.16, palette.woodDark), 0.33, 0.685, -0.06));
      return g;
    },
    fitModel: (root) => addRecord(root),
  },

  closet: {
    name: '洋服だんす',
    group: 'table',
    tall: 1.75,
    tint: 'wood',
    price: 240,
    cells: [2, 1],
    watch: 'closet', // 着替えるときは、ここへ来る
    backed: true,
    dress: true,
    build(palette) {
      const g = new THREE.Group();
      g.add(at(box(0.94, 1.5, 0.4, palette.wood), 0, 0.84, -0.03), at(box(0.98, 0.05, 0.45, palette.woodDark), 0, 1.62, -0.02));
      for (const s of [-1, 1]) g.add(at(box(0.42, 1.14, 0.02, palette.wood), s * 0.22, 0.97, 0.18), at(box(0.03, 0.05, 0.03, palette.trim), s * 0.04, 0.92, 0.2));
      return g;
    },
    fitModel: (root) => addDoors(root),
  },

  piano: {
    name: 'ピアノ',
    group: 'table',
    tall: 1.35,
    tint: 'wood',
    facing: 'high', // 前に丸椅子を置くと、鍵盤に手をのせて座る
    price: 350,
    cells: [3, 1],
    backed: true,
    build(palette) {
      const g = new THREE.Group();
      g.add(at(box(1.4, 1.1, 0.25, palette.woodDark), 0, 0.55, -0.12), at(box(1.44, 0.04, 0.29, palette.wood), 0, 1.115, -0.1));
      g.add(at(box(1.4, 0.05, 0.26, palette.woodDark), 0, 0.585, 0.115), at(box(1.24, 0.03, 0.2, '#fffaf0'), 0, 0.62, 0.125));
      for (const s of [-1, 1]) g.add(at(box(0.06, 0.56, 0.06, palette.woodDark), s * 0.65, 0.28, 0.18));
      return g;
    },
  },

  screen: {
    name: 'ついたて',
    group: 'decor',
    tall: 1.25,
    price: 110,
    cells: [3, 1],
    build(palette) {
      const g = new THREE.Group();
      for (const k of [-1, 0, 1]) {
        const one = new THREE.Group();
        one.add(at(box(0.48, 1.24, 0.03, palette.wood), 0, 0.62, 0), at(box(0.42, 0.72, 0.035, palette.rugInner), 0, 0.82, 0));
        one.rotation.y = (k === 0 ? 1 : -1) * 0.38;
        g.add(at(one, k * 0.455, 0, 0));
      }
      return g;
    },
  },

  coatrack: {
    name: 'コート掛け',
    group: 'decor',
    tall: 1.6,
    feel: 'sway',
    price: 80,
    cells: [1, 1],
    build(palette) {
      const g = new THREE.Group();
      g.add(at(cyl(0.022, 0.026, 1.48, palette.wood, 6), 0, 0.74, 0), at(cyl(0.06, 0.2, 0.06, palette.woodDark, 8), 0, 0.03, 0));
      g.add(at(cyl(0.08, 0.16, 0.7, palette.curtain, 8), 0, 1.0, 0.09), at(cyl(0.1, 0.16, 0.1, palette.rug, 10), 0, 1.5, 0));
      return g;
    },
  },

  globe: {
    name: '地球儀',
    tall: 0.75, // ほんとうはもう少し高い。前の版で、この上に掛けた絵と重ならない高さにしてある
    group: 'decor',
    feel: 'none',
    price: 70,
    cells: [1, 1],
    watch: 'fish',
    dress: true,
    build(palette) {
      const g = new THREE.Group();
      g.add(at(cyl(0.03, 0.18, 0.4, palette.wood, 6), 0, 0.25, 0));
      const globe = at(ball(0.165, '#8fbcd6', 2), 0, 0.66, 0);
      globe.name = 'globe_ball';
      g.add(globe);
      return g;
    },
    fitModel: (root, palette) => addGlobe(root, palette['#8fbcd6'], palette['#a9bd84']),
  },

  tatami: {
    name: '畳',
    group: 'decor',
    feel: 'none',
    price: 120,
    cells: [4, 4],
    layer: 'floor',
    flat: 'tatami',
    build(palette) {
      const g = new THREE.Group();
      for (const s of [-1, 1]) {
        g.add(at(box(0.978, 0.022, 1.968, palette['#c3c48f'] ?? '#c3c48f', { cast: false }), s * 0.494, 0.011, 0));
        for (const e of [-1, 1]) g.add(at(box(0.056, 0.026, 1.97, palette['#6f8a6b'] ?? '#6f8a6b', { cast: false }), s * 0.494 + e * 0.4615, 0.013, 0));
      }
      return g;
    },
  },

  // ---------------------------------------------------------------- 壁に掛けるもの
  // wall = [幅, 高さ]、hang = 最初に掛ける高さ、behind = 後ろの陰 [幅, 高さ, 上下のずれ]（null = なし）。
  // 形の原点は壁の面のまんなか。正面は +z。置き方は furniture/wall.js。
  clock: {
    name: '掛け時計',
    group: 'wall',
    price: 90,
    wall: [0.48, 0.48],
    hang: 2,
    feel: 'hung',
    watch: 'clock',
    dress: true,
    build(palette) {
      const g = new THREE.Group();
      g.add(wallDisc(0.24, 0.05, palette.wood, 0.025), wallDisc(0.2, 0.02, '#fffaf0', 0.052));
      return g;
    },
    fitModel: (root) => addHands(root),
  },

  picture: {
    name: '風景の絵',
    group: 'wall',
    price: 80,
    wall: [0.86, 0.62],
    feel: 'hung',
    watch: 'art',
    dress: true,
    build(palette) {
      const g = new THREE.Group();
      for (const s of [-1, 1]) g.add(at(box(0.86, 0.05, 0.045, palette.wood), 0, s * 0.285, 0.022), at(box(0.05, 0.6, 0.045, palette.wood), s * 0.405, 0, 0.022));
      return g;
    },
    fitModel: (root, palette) => addLandscape(root, palette['#7fa08c']),
  },

  pictures: {
    name: '小さな3枚の絵',
    group: 'wall',
    price: 100,
    wall: [1.06, 0.42],
    feel: 'hung',
    watch: 'art',
    dress: true,
    build(palette) {
      const g = new THREE.Group();
      for (const x of [-0.37, 0, 0.37]) g.add(at(box(0.31, 0.4, 0.02, palette.wood), x, 0, 0.01));
      return g;
    },
    fitModel: (root, palette) => addSmallPictures(root, palette['#d9705f']),
  },

  mirror: {
    name: '丸い鏡',
    group: 'wall',
    price: 90,
    wall: [0.56, 0.56],
    hang: 1.1, // キャラの顔が映る高さ
    feel: 'hung',
    watch: 'mirror',
    dress: true,
    build(palette) {
      const g = new THREE.Group();
      const face = wallDisc(0.23, 0.01, '#cfe0e6', 0.03);
      face.name = 'mirror_face';
      g.add(wallDisc(0.27, 0.035, palette.wood, 0.018), face);
      return g;
    },
    fitModel: (root) => addMirror(root),
  },

  wallshelf: {
    name: '壁の棚',
    group: 'wall',
    price: 100,
    wall: [0.94, 0.58],
    deep: 0.29,
    hang: 1.6,
    behind: [0.9, 0.14, -0.18],
    watch: 'art',
    build(palette) {
      const g = new THREE.Group();
      g.add(at(box(0.92, 0.04, 0.22, palette.wood), 0, -0.14, 0.11));
      ['#5d6aa6', '#e8b45a', '#e89aa0'].forEach((color, i) => g.add(at(box(0.05, 0.22, 0.16, color), -0.37 + i * 0.06, -0.01, 0.1)));
      g.add(at(cyl(0.08, 0.06, 0.11, palette['#d9705f'] ?? '#d9705f', 8), 0.27, -0.065, 0.11), at(ball(0.09, '#7fb08a', 1), 0.27, 0.03, 0.11));
      return g;
    },
  },

  calendar: {
    name: '暦',
    group: 'wall',
    price: 60,
    wall: [0.46, 0.66],
    hang: 1.7,
    feel: 'hung',
    watch: 'clock',
    dress: true, // 今日の日付を指す
    build(palette) {
      const g = new THREE.Group();
      g.add(at(box(0.42, 0.5, 0.024, '#fffcf2'), 0, -0.02, 0.012), at(box(0.45, 0.04, 0.034, palette.wood), 0, 0.235, 0.018));
      return g;
    },
    fitModel: (root, palette) => addCalendar(root, palette['#d9705f']),
  },

  garland: {
    name: '旗の飾り',
    group: 'wall',
    price: 60,
    wall: [1.56, 0.44],
    hang: 2.2,
    behind: null,
    feel: 'hung',
    build(palette) {
      const g = new THREE.Group();
      for (let i = 0; i < 7; i++) {
        const x = (i - 3) * 0.21;
        const flag = at(part(new THREE.ConeGeometry(0.09, 0.2, 3), [palette.rug, palette.rugInner, palette.curtain][i % 3]), x, 0.04 + 0.16 * (x / 0.75) ** 2 - 0.12, 0.02);
        flag.rotation.x = Math.PI;
        flag.scale.z = 0.16;
        g.add(flag);
      }
      return g;
    },
  },

  // 窓。部屋についているもので、売らない・しまわない（fixed）。好きな壁・好きな場所へ動かせる。高さは wall の高さで1つに決まる。
  // wall の幅は、カーテンとレールのはしの飾りまで（前に、奥の壁で掛けられなかった場所と同じ）。
  window: {
    name: '窓',
    group: 'wall',
    fixed: true,
    wall: [2.6, 1.75],
    deep: 0.6, // 窓台の下のはしまで
    behind: null,
    feel: 'still',
    build: (palette) => buildWindow(palette),
  },
};

/** 壁を背にした、丸い板。 */
function wallDisc(radius, depth, color, z) {
  const disc = at(cyl(radius, radius, depth, color, 20), 0, 0, z);
  disc.rotation.x = Math.PI / 2;
  return disc;
}

/** お店の棚の分け方。 */
export const GROUPS = { seat: '座る・寝る', table: '机・棚', light: '明かり', decor: '飾り・敷きもの', wall: '壁' };
