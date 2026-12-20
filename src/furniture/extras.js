// Blender のモデルに、ブラウザ側で足すもの：動くもの（時計の針・金魚）、光るもの（明かり・火）、すけるもの（ガラス）、描いた絵。
// どれもカタログの fitModel から呼ぶ。動くものは root.userData.tick(秒, いまの時刻) に入れておくと、main.js が毎コマ呼ぶ。
import * as THREE from 'three';
import { at, rbox, solidPart, sphere } from '../core/lowpoly.js';
import { buildFire } from './fire.js';
import { buildGoldfish, buildWeeds } from './aquarium.js';

const own = (material) => { material.userData.own = true; return material; };

/**
 * 光る部品（name）と、まわりを照らす明かりを足す。明るさは、空の暗さと手での入り切りに合わせて main.js が変える。
 * decay = 離れると暗くなる強さ（小さいほど、すぐそばだけが白くなりすぎない）
 * glow = 光の色、power = 明るさ（1 = フロアランプ）、height = 明かりの高さ、reach = 届く距離
 */
export function addGlow(root, name, color, { glow = '#ffc670', light = '#ffcf8a', power = 1, height, reach = 7, decay = 1.6 }) {
  const shade = root.getObjectByName(name);
  if (!shade) return;
  shade.material = own(new THREE.MeshLambertMaterial({ color, emissive: glow, emissiveIntensity: 0, side: THREE.DoubleSide }));
  shade.castShadow = false;
  const point = new THREE.PointLight(light, 0, reach, decay);
  point.position.set(0, height, 0);
  root.add(point);
  root.userData.lamp = { shade, light: point, power };
}

/**
 * ランプのかさの内側に、陰を落とす（光っている分 = emissive は、そのまま）。
 * かさには厚みがあり、内側の面も表向き。内側も外側と同じ明るさだと、消えているのに、昼の光で内側が白く光って、
 * ついているように見えた（ユーザー 2026-12-20「電源つけてないのについてるみたい」）。
 * 面の向きが軸のほうを向いている所（内側）ほど、照らされた分を暗くする。
 */
export function shadeInside(material, dark = 0.6) {
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying float vInside;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvInside = 1.0 - smoothstep(-0.35, 0.0, dot(normalize(normal.xz + 1e-5), normalize(position.xz + 1e-5)));');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vInside;')
      .replace('#include <opaque_fragment>', `
        float inside = gl_FrontFacing ? vInside : 1.0;
        outgoingLight -= (reflectedLight.directDiffuse + reflectedLight.indirectDiffuse) * ${dark.toFixed(2)} * inside;
        #include <opaque_fragment>`);
  };
  material.customProgramCacheKey = () => `shadeInside${dark}`;
  return material;
}

/** 時計の針。いまの時刻を指す。 */
export function addHands(root, color = '#5b4636') {
  const hand = (length, width, z) => {
    const one = new THREE.Group();
    one.add(at(rbox(width, length, 0.008, color, 0.004, { cast: false, roughness: 0.6 }), 0, length / 2 - 0.022, 0));
    one.position.z = z;
    root.add(one);
    return one;
  };
  const hour = hand(0.115, 0.017, 0.069);
  const minute = hand(0.165, 0.012, 0.077);
  root.add(at(sphere(0.014, color, { cast: false }), 0, 0, 0.078));
  root.userData.tick = (dt, now) => {
    hour.rotation.z = -(now / 12) * Math.PI * 2;
    minute.rotation.z = -(now % 1) * Math.PI * 2;
  };
  root.userData.tick(0, 10 + 9 / 60); // お店の見本では、10時9分
}

/** 金魚鉢のガラスと水と、ゆっくり泳ぐ金魚。 */
export function addFishbowl(root, colors) {
  const R = 0.168;
  const Y = 0.44 + 0.165; // 鉢のまんなか
  const bowl = new THREE.Group();
  bowl.position.y = Y;
  bowl.name = 'fish_bowl';
  root.add(bowl);
  const clear = (color, opacity, extra = {}) => own(new THREE.MeshStandardMaterial({ color, transparent: true, opacity, roughness: 0.12, metalness: 0, depthWrite: false, ...extra }));
  // ガラス：口が開いていて、底が平らな玉
  const outline = [];
  for (let i = 0; i <= 28; i++) {
    const a = -Math.PI / 2 + 0.42 + (i / 28) * (Math.PI - 0.42 - 0.72);
    outline.push(new THREE.Vector2(Math.cos(a) * R, Math.sin(a) * R * 0.95));
  }
  const glass = new THREE.Mesh(new THREE.LatheGeometry([new THREE.Vector2(0, outline[0].y), ...outline], 48), clear('#e6f4f5', 0.16, { side: THREE.DoubleSide }));
  glass.renderOrder = 4;
  const rim = solidPart(new THREE.TorusGeometry(outline[28].x + 0.004, 0.0085, 10, 48), '#e8f5f5', { cast: false, extra: { transparent: true, opacity: 0.75, roughness: 0.15 } });
  rim.rotation.x = Math.PI / 2;
  rim.position.y = outline[28].y;
  rim.renderOrder = 5;
  // 水：少し下まで入っている
  const level = 0.075;
  const inside = outline.filter((p) => p.y < level).map((p) => new THREE.Vector2(p.x * 0.955, p.y * 0.97));
  const waterline = Math.sqrt(Math.max(0, 1 - (level / (R * 0.95)) ** 2)) * R * 0.955;
  const water = new THREE.Mesh(new THREE.LatheGeometry([...inside, new THREE.Vector2(waterline, level), new THREE.Vector2(0, level)], 48), clear('#9adbe6', 0.2));
  water.renderOrder = 3;
  // 窓あかりの映りこみ
  const shine = new THREE.Mesh(new THREE.SphereGeometry(R * 1.004, 16, 12, 0.55, 0.36, 0.95, 0.62), own(new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.5, depthWrite: false })));
  shine.renderOrder = 6;
  for (const one of [glass, water, shine]) one.raycast = () => {};
  bowl.add(glass, rim, water, shine);

  // 水草：鉢の奥と左右に、細長い葉のしげみ（aquarium.js）
  const weeds = buildWeeds([
    [-0.045, -0.09, -0.055, 13, 0.16, '#4f8a3c'], [-0.085, -0.095, 0.0, 8, 0.12, '#5e9445'], [0.06, -0.095, -0.05, 9, 0.13, '#457a37'], [0.0, -0.092, -0.085, 7, 0.15, '#3f7a3a'],
  ]);
  bowl.add(weeds.mesh);
  // 金魚：うろこ・すけるひれ（aquarium.js）。1匹は金色（少しつやがある）
  const fish = colors.map((color, i) => {
    const { fish: one, swim } = buildGoldfish(color, i === 1);
    bowl.add(one);
    return { one, swim, phase: i * Math.PI + 0.6, way: i % 2 ? -1 : 1, y: i % 2 ? 0.022 : -0.03, r: i % 2 ? 0.074 : 0.088 };
  });
  let time = 0;
  root.userData.tick = (dt) => {
    time += dt;
    weeds.sway(time);
    for (const { one, swim, phase, way, y, r } of fish) {
      // 速くなったり、ゆっくりになったりしながら、ぐるりと回る
      const a = phase + way * (time * 0.42 + 0.5 * Math.sin(time * 0.31 + phase));
      const speed = 0.42 + 0.155 * Math.cos(time * 0.31 + phase);
      one.position.set(Math.cos(a) * r, y + 0.014 * Math.sin(time * 0.7 + phase), Math.sin(a) * r);
      one.rotation.y = -a + (way > 0 ? 0 : Math.PI);
      swim(time, speed, phase);
    }
  };
  root.userData.tick(0);
}

/** 鏡の面。上ほど明るく、ななめの光のすじが入る（本当に映すと重いので、塗りで表す）。 */
export function addMirror(root) {
  const face = root.getObjectByName('mirror_face');
  if (!face) return;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  const c = canvas.getContext('2d');
  const sky = c.createLinearGradient(0, 0, 60, 256);
  sky.addColorStop(0, '#eef7f7');
  sky.addColorStop(0.55, '#cfe2e6');
  sky.addColorStop(1, '#b3cdd4');
  c.fillStyle = sky;
  c.fillRect(0, 0, 256, 256);
  c.fillStyle = 'rgba(255,255,255,0.55)';
  for (const [x, w] of [[58, 34], [106, 12]]) {
    c.beginPath();
    c.moveTo(x + 80, 0); c.lineTo(x + 80 + w, 0); c.lineTo(x - 70 + w, 256); c.lineTo(x - 70, 256);
    c.fill();
  }
  face.visible = false;
  root.add(picturePlane(canvas, 0.456, 0.456, 0, 0, 0.0425, true));
}

/** 描いた絵を貼った面。 */
function picturePlane(canvas, w, h, x, y, z, disc = false) {
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  const geometry = disc ? new THREE.CircleGeometry(w / 2, 64) : new THREE.PlaneGeometry(w, h);
  const mesh = new THREE.Mesh(geometry, own(new THREE.MeshStandardMaterial({ map, roughness: disc ? 0.35 : 0.9 })));
  mesh.material.addEventListener('dispose', () => map.dispose());
  mesh.position.set(x, y, z);
  mesh.receiveShadow = true;
  return mesh;
}
function paper(w, h, color) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const c = canvas.getContext('2d');
  c.fillStyle = color;
  c.fillRect(0, 0, w, h);
  return { canvas, c };
}

/** 横長の額の絵：丘と、湖と、夕方の空。main = 丘の色 */
export function addLandscape(root, main = '#7fa08c') {
  const { canvas, c } = paper(608, 416, '#f7dcae');
  const sky = c.createLinearGradient(0, 0, 0, 260);
  sky.addColorStop(0, '#f3c98f');
  sky.addColorStop(1, '#fbeccb');
  c.fillStyle = sky;
  c.fillRect(0, 0, 608, 260);
  const round = (x, y, r, color) => { c.fillStyle = color; c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fill(); };
  round(432, 132, 44, '#fff6df');
  const hill = (points, color) => {
    c.fillStyle = color;
    c.beginPath();
    c.moveTo(0, 416);
    c.lineTo(0, points[0]);
    for (let i = 1; i < points.length; i++) {
      const x0 = ((i - 1) / (points.length - 1)) * 608;
      const x1 = (i / (points.length - 1)) * 608;
      c.bezierCurveTo((x0 + x1) / 2, points[i - 1], (x0 + x1) / 2, points[i], x1, points[i]);
    }
    c.lineTo(608, 416);
    c.fill();
  };
  const tone = (k) => `#${new THREE.Color(main).lerp(new THREE.Color(k > 0 ? '#fbeccb' : '#3f5550'), Math.abs(k)).getHexString()}`;
  hill([212, 168, 226, 182, 236], tone(0.5));
  hill([258, 236, 206, 262, 232], tone(0.25));
  hill([300, 296, 304, 298, 302], '#a9cdd2');
  c.fillStyle = 'rgba(255,255,255,0.5)';
  for (const [x, y, w] of [[392, 322, 92], [420, 338, 56], [150, 330, 70]]) { c.beginPath(); c.roundRect(x, y, w, 5, 3); c.fill(); }
  hill([330, 356, 382, 366, 340], main);
  for (const [x, y, r] of [[92, 306, 34], [126, 322, 26], [60, 326, 24]]) round(x, y, r, tone(-0.35));
  c.fillStyle = '#7a5a44';
  c.fillRect(88, 332, 9, 34);
  root.add(picturePlane(canvas, 0.77, 0.53, 0, 0, 0.0215));
}

/** 小さな3枚組の絵：葉・山・実。main = 差し色 */
export function addSmallPictures(root, main = '#d9705f') {
  const W = 256;
  const H = 348;
  const scenes = [
    (c) => { // 葉
      c.strokeStyle = '#5f8f70';
      c.lineWidth = 8;
      c.lineCap = 'round';
      c.beginPath();
      c.moveTo(128, 300);
      c.quadraticCurveTo(120, 180, 134, 70);
      c.stroke();
      for (let i = 0; i < 6; i++) {
        const s = i % 2 ? 1 : -1;
        c.save();
        c.translate(126 + i, 258 - i * 33);
        c.rotate(s * (1.0 - i * 0.06));
        c.fillStyle = ['#7fb08a', '#6fa07c'][i % 2];
        c.beginPath();
        c.ellipse(0, -40, 19, 42 - i * 2.4, 0, 0, Math.PI * 2);
        c.fill();
        c.restore();
      }
    },
    (c) => { // 山と月
      c.fillStyle = main;
      c.beginPath();
      c.arc(168, 112, 32, 0, Math.PI * 2);
      c.fill();
      for (const [x, y, half, color] of [[86, 150, 96, '#9db4c4'], [172, 186, 104, '#6f8ca3']]) {
        c.fillStyle = color;
        c.beginPath();
        c.moveTo(x - half, 290);
        c.quadraticCurveTo(x - 14, y - 4, x, y);
        c.quadraticCurveTo(x + 14, y - 4, x + half, 290);
        c.fill();
      }
      c.clearRect(0, 290, W, H - 290);
      c.fillStyle = '#fdf7ea';
      c.fillRect(0, 290, W, H - 290);
    },
    (c) => { // 枝と実
      c.strokeStyle = '#8a6a4a';
      c.lineWidth = 8;
      c.lineCap = 'round';
      for (const [x1, y1, x2, y2] of [[128, 304, 128, 92], [128, 220, 182, 158], [128, 182, 76, 130]]) { c.beginPath(); c.moveTo(x1, y1); c.lineTo(x2, y2); c.stroke(); }
      c.fillStyle = main;
      for (const [x, y, r] of [[128, 84, 23], [186, 150, 21], [72, 122, 21], [158, 236, 17], [96, 206, 17]]) { c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fill(); }
    },
  ];
  scenes.forEach((draw, i) => {
    const { canvas, c } = paper(W, H, '#fdf7ea');
    draw(c);
    root.add(picturePlane(canvas, 0.258, 0.348, (i - 1) * 0.37, 0, 0.0215));
  });
}

/**
 * 暖炉の火。薪・炭・炎（fire.js）と、もえさしの明かり。ついている強さは、明かり（lamp.glow）に合わせる。
 */
export function addFire(root) {
  const ember = root.getObjectByName('fire_ember');
  if (!ember) return;
  addGlow(root, 'fire_ember', '#8a4a34', { glow: '#ff7a2c', light: '#ffa055', power: 0.85, height: 0.42, reach: 5.5, decay: 1.25 });
  const { light } = root.userData.lamp;
  light.position.z = 0.28; // 口の前。炉の中だと、自分の石で白くなりすぎる
  // 薪・炭・炎は fire.js。まわりの明かりは、わずかにゆれる（ちらつくほどにはしない）
  ember.position.y -= 0.045;
  ember.scale.x *= 0.75; // もえさしの光は、炭のすきまから少し見えるだけに
  const burn = buildFire(root);
  let time = Math.random() * 10;
  const lamp = root.userData.lamp;
  lamp.glow = 0;
  /** glow = 火の強さ（0〜1）。main.js が、明かりといっしょに伝える */
  const show = (glow, dt) => {
    time += dt;
    burn(glow, dt);
    return 1 + 0.07 * Math.sin(time * 5.3) + 0.05 * Math.sin(time * 8.9 + 1);
  };
  lamp.show = show;
  show(1, 0); // お店の見本では、ついている
}

/** レコードの盤。音楽を流しているあいだだけ回る（spin を main.js が変える）。 */
export function addRecord(root) {
  const plate = root.getObjectByName('record_disc');
  if (!plate) return;
  let speed = 0;
  root.userData.record = { playing: false };
  root.userData.tick = (dt) => {
    speed += ((root.userData.record.playing ? 1 : 0) - speed) * (1 - Math.exp(-dt * 1.6));
    plate.rotation.y -= dt * 3.4 * speed;
  };
}

/** 地球儀の玉の絵（海と、ざっくりした陸）。ゆっくり回る。 */
export function addGlobe(root, sea = '#8fbcd6', land = '#a9bd84') {
  const ball = root.getObjectByName('globe_ball');
  if (!ball) return;
  const { canvas, c } = paper(1024, 512, sea);
  const X = (lon) => ((lon + 180) / 360) * 1024;
  const Y = (lat) => ((90 - lat) / 180) * 512;
  const dark = `#${new THREE.Color(sea).multiplyScalar(0.8).getHexString()}`;
  c.strokeStyle = dark;
  c.globalAlpha = 0.5;
  c.lineWidth = 1.6;
  for (let lon = -180; lon < 180; lon += 30) { c.beginPath(); c.moveTo(X(lon), 0); c.lineTo(X(lon), 512); c.stroke(); }
  for (let lat = -60; lat <= 60; lat += 30) { c.beginPath(); c.moveTo(0, Y(lat)); c.lineTo(1024, Y(lat)); c.stroke(); }
  c.globalAlpha = 1;
  // [経度, 緯度] の並びを、なめらかに囲む
  const LANDS = [
    [[-165, 65], [-125, 70], [-85, 72], [-62, 58], [-58, 48], [-72, 42], [-80, 27], [-97, 27], [-92, 17], [-82, 9], [-106, 20], [-122, 37], [-128, 52], [-152, 60]],
    [[-78, 8], [-60, 8], [-36, -6], [-41, -22], [-58, -37], [-67, -54], [-74, -48], [-71, -20], [-81, -5]],
    [[-16, 28], [-6, 36], [12, 36], [32, 31], [43, 12], [51, 11], [40, -6], [36, -22], [22, -35], [14, -20], [9, 2], [-8, 5], [-17, 14]],
    [[-9, 38], [0, 49], [8, 56], [8, 63], [24, 71], [60, 69], [100, 76], [140, 72], [178, 68], [160, 60], [142, 54], [132, 43], [121, 38], [121, 28], [108, 20], [105, 10], [99, 8], [92, 21], [80, 8], [72, 20], [58, 25], [45, 13], [35, 30], [27, 37], [12, 45], [2, 42]],
    [[114, -22], [130, -12], [142, -11], [153, -27], [146, -39], [130, -32], [116, -34]],
    [[-50, 60], [-22, 70], [-24, 82], [-58, 81], [-55, 70]],
    [[131, 32], [137, 34], [141, 38], [144, 44], [140, 43], [137, 37]],
    [[44, -14], [50, -16], [47, -25], [44, -22]],
    [[96, 4], [106, -6], [118, -8], [117, 5], [109, 1]],
  ];
  for (const [grow, color] of [[9, `#${new THREE.Color(sea).lerp(new THREE.Color('#ffffff'), 0.32).getHexString()}`], [0, land]]) {
    c.fillStyle = c.strokeStyle = color;
    c.lineWidth = grow;
    c.lineJoin = 'round';
    for (const points of LANDS) {
      const at2 = (i) => { const [lon, lat] = points[(i + points.length) % points.length]; return [X(lon), Y(lat)]; };
      const half = (i) => { const [a, b] = [at2(i), at2(i + 1)]; return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; };
      c.beginPath();
      c.moveTo(...half(-1));
      for (let i = 0; i < points.length; i++) c.quadraticCurveTo(...at2(i), ...half(i));
      c.closePath();
      c.fill();
      if (grow) c.stroke();
    }
  }
  c.fillStyle = '#f6f2e8';
  c.fillRect(0, Y(-69), 1024, 200);
  c.fillRect(0, 0, 1024, Y(84));
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  map.wrapS = THREE.RepeatWrapping;
  const material = own(new THREE.MeshStandardMaterial({ map, roughness: 0.45 }));
  material.addEventListener('dispose', () => map.dispose());
  const inner = new THREE.Mesh(new THREE.SphereGeometry(0.1655, 56, 36), material);
  inner.receiveShadow = true;
  inner.rotation.y = -2.2; // 正面に、アジアのあたり
  ball.visible = false;
  const axis = new THREE.Group();
  axis.position.copy(ball.position);
  axis.quaternion.copy(ball.quaternion);
  axis.add(inner);
  root.add(axis);
  root.userData.tick = (dt) => { inner.rotation.y += dt * 0.05; };
}

const WEEK = ['日', '月', '火', '水', '木', '金', '土'];
/** 暦の紙。今日の日付を描く（日付が変わったら、描き直す）。accent = 上の帯の色 */
export function addCalendar(root, accent = '#d9705f') {
  const { canvas, c } = paper(406, 486, '#fffcf2');
  const FONT = '"Hiragino Maru Gothic ProN", "Hiragino Sans", "Yu Gothic", sans-serif';
  const sheet = picturePlane(canvas, 0.4, 0.479, 0, -0.026, 0.0265);
  root.add(sheet);
  let drawn = '';
  const draw = () => {
    const now = new Date();
    const key = now.toDateString();
    if (key === drawn) return;
    drawn = key;
    const year = now.getFullYear();
    const month = now.getMonth();
    const today = now.getDate();
    c.fillStyle = '#fffcf2';
    c.fillRect(0, 0, 406, 486);
    c.fillStyle = accent;
    c.fillRect(0, 0, 406, 104);
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillStyle = '#fffaf0';
    c.font = `700 62px ${FONT}`;
    c.fillText(`${month + 1}月`, 203, 58);
    c.font = `600 22px ${FONT}`;
    c.fillText(String(year), 352, 78);
    const first = new Date(year, month, 1).getDay();
    const days = new Date(year, month + 1, 0).getDate();
    const x = (i) => 47 + i * 52;
    c.font = `700 23px ${FONT}`;
    WEEK.forEach((name, i) => { c.fillStyle = i === 0 ? '#c9604f' : i === 6 ? '#5b83ad' : '#8a7a6c'; c.fillText(name, x(i), 136); });
    const rows = Math.ceil((first + days) / 7);
    const gap = rows > 5 ? 51 : 59;
    c.font = `600 28px ${FONT}`;
    for (let day = 1; day <= days; day++) {
      const i = (first + day - 1) % 7;
      const y = 184 + Math.floor((first + day - 1) / 7) * gap;
      if (day === today) { c.fillStyle = accent; c.beginPath(); c.arc(x(i), y - 1, 23, 0, Math.PI * 2); c.fill(); }
      c.fillStyle = day === today ? '#fffaf0' : i === 0 ? '#c9604f' : i === 6 ? '#5b83ad' : '#5f5148';
      c.fillText(String(day), x(i), y);
    }
    sheet.material.map.needsUpdate = true;
  };
  draw();
  root.userData.tick = draw;
}

/** 洋服だんすの扉。userData.doors.open = どれだけ開けるか（0〜1）。キャラが着替えるときに開ける（life.js） */
export function addDoors(root) {
  const left = root.getObjectByName('closet_l');
  const right = root.getObjectByName('closet_r');
  if (!left || !right) return;
  const doors = { open: 0 };
  let now = 0;
  root.userData.doors = doors;
  root.userData.tick = (dt) => {
    if (Math.abs(doors.open - now) < 0.0005) return;
    now += (doors.open - now) * (1 - Math.exp(-dt * 5));
    left.rotation.y = -1.75 * now;
    right.rotation.y = 1.75 * now;
  };
}
