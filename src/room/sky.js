// 窓の外の空と、部屋に入る光。現実の時刻で朝・昼・夕・夜に変わる。
import * as THREE from 'three';
import { CLOUDS, VIEW, cloudPicture, farView, haloPicture, hazePicture, homeLights, moonPicture, nearView } from './view.js';
import { createDrops, createRain, createStars } from './weather.js';

// 時刻ごとの見本。あいだの時刻はなめらかに混ぜる。
//   top/bottom: 空の上と下の色　sun: 差し込む光の色　hemi: 部屋全体の明かりの色
//   dirI/hemiI: 光の強さ　lamp: 部屋の照明のつき具合(0〜1)　day: 昼らしさ(0〜1)
const NIGHT = {
  top: '#141a3c', bottom: '#2c3263', sun: '#9fb0ff', hemi: '#7f8fd6',
  dirI: 0.5, hemiI: 1.0, lamp: 1, day: 0,
};
const KEYS = [
  { h: 0, ...NIGHT },
  { h: 4.5, ...NIGHT },
  { h: 6, top: '#5a6bb0', bottom: '#f6b99a', sun: '#ffc9a0', hemi: '#d9c9e0', dirI: 1.4, hemiI: 1.4, lamp: 0.4, day: 0.5 },
  { h: 8, top: '#7cc0f0', bottom: '#e6f4ff', sun: '#fff1d6', hemi: '#eaf4ff', dirI: 2.2, hemiI: 2.1, lamp: 0, day: 1 },
  { h: 12, top: '#5fb0ee', bottom: '#cfe9fb', sun: '#ffffff', hemi: '#f2f8ff', dirI: 2.3, hemiI: 2.2, lamp: 0, day: 1 },
  { h: 16, top: '#74b6ea', bottom: '#fbe9c4', sun: '#ffe9c0', hemi: '#f6efe2', dirI: 2.2, hemiI: 2.1, lamp: 0, day: 1 },
  { h: 18, top: '#5a5fa6', bottom: '#ff9f6e', sun: '#ff9c5e', hemi: '#e6b9a6', dirI: 1.6, hemiI: 1.3, lamp: 0.7, day: 0.45 },
  { h: 19.5, top: '#232a5c', bottom: '#5a4a80', sun: '#9fb0ff', hemi: '#8f93cc', dirI: 0.6, hemiI: 1.0, lamp: 1, day: 0.05 },
  { h: 21, ...NIGHT },
  { h: 24, ...NIGHT },
].map((k) => ({
  ...k,
  top: new THREE.Color(k.top),
  bottom: new THREE.Color(k.bottom),
  sun: new THREE.Color(k.sun),
  hemi: new THREE.Color(k.hemi),
}));

const COLOR_FIELDS = ['top', 'bottom', 'sun', 'hemi'];
const NUMBER_FIELDS = ['dirI', 'hemiI', 'lamp', 'day'];

let hourOverride = null;
/** 時刻を固定する（チートモード用）。null で現実の時刻に戻す。 */
export function setHourOverride(hour) {
  hourOverride = hour;
}

/** いまの時刻（0〜24）。確認用に URL の ?hour=21 で上書きできる。 */
export function currentHour() {
  if (hourOverride !== null) return hourOverride;
  const q = new URLSearchParams(location.search).get('hour');
  if (q !== null && q !== '' && !Number.isNaN(Number(q))) return ((Number(q) % 24) + 24) % 24;
  const now = new Date();
  return now.getHours() + now.getMinutes() / 60 + now.getSeconds() / 3600;
}

export function createSky() {
  // group の原点 = 窓の中心（奥の壁の外側の面）。
  const group = new THREE.Group();
  group.name = 'sky';

  const skyGeo = new THREE.PlaneGeometry(VIEW.w, VIEW.h);
  skyGeo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(12), 3));
  group.add(new THREE.Mesh(skyGeo, new THREE.MeshBasicMaterial({ vertexColors: true })));

  const flat = (geo, color, z) => {
    const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color, transparent: true }));
    m.position.z = z;
    group.add(m);
    return m;
  };

  /** 描いた絵の板 */
  const sheet = (map, w, h, z) => {
    const m = flat(new THREE.PlaneGeometry(w, h), '#ffffff', z);
    m.material.map = map;
    m.material.depthWrite = false;
    m.renderOrder = z * 1000; // 重なる順（奥から）
    return m;
  };

  const stars = createStars(VIEW.w);
  stars.mesh.position.z = 0.002;
  stars.mesh.renderOrder = 2;
  group.add(stars.mesh);
  const halo = sheet(haloPicture(), 1, 1, 0.004);
  const sun = flat(new THREE.CircleGeometry(0.13, 48), '#fff4cf', 0.006);
  const moon = sheet(moonPicture(), 0.3, 0.3, 0.006);
  moon.scale.setScalar(0.62);
  sun.renderOrder = 6;

  const clouds = [[-0.45, 0.34, 1], [0.62, 0.2, 0.85], [0.1, 0.44, 0.62]].map(([x, y, scale], i) => {
    const cloud = sheet(cloudPicture(CLOUDS[i % CLOUDS.length], 5 + i * 8), 0.62, 0.3, 0.008 + i * 0.001);
    cloud.position.x = x;
    cloud.position.y = y;
    cloud.scale.setScalar(scale);
    return cloud;
  });

  const far = sheet(farView(), VIEW.w, VIEW.h, 0.014);
  const near = sheet(nearView(), VIEW.w, VIEW.h, 0.018);
  const homes = sheet(homeLights(), VIEW.w, VIEW.h, 0.02);

  // 雨（環境音の「雨」をえらぶと降る）。けむった空気・降る雨・ガラスをつたう粒。
  const haze = [[0.016, 0.6], [0.022, 0.3]].map(([z, strength]) => ({ board: sheet(hazePicture(), VIEW.w, VIEW.h, z), strength }));
  const rain = createRain(VIEW.w, VIEW.h);
  rain.mesh.position.z = 0.026;
  rain.mesh.renderOrder = 26;
  const drops = createDrops(1.6, 1.1); // 窓ガラスと同じ大きさ（furniture/window.js の WINDOW）
  drops.mesh.position.z = 0.05; // ガラスのすぐ外側
  drops.mesh.renderOrder = 28;
  group.add(rain.mesh, drops.mesh);
  const wetOnes = [rain.mesh, drops.mesh, ...haze.map((one) => one.board)];
  for (const one of wetOnes) one.visible = false;
  let raining = false;
  let wet = 0; // 0 = 晴れ　1 = 雨
  const rainCloud = new THREE.Color();
  const rainLow = new THREE.Color(); // 空の下のほうは、少し明るい灰色
  const rainCloudDay = new THREE.Color('#9aa7b5');
  const rainCloudNight = new THREE.Color('#1c2030');

  // 部屋の明かり。
  const lights = new THREE.Group();
  lights.name = 'daylight';
  const hemi = new THREE.HemisphereLight('#ffffff', '#b89a7a', 1.8);
  const dir = new THREE.DirectionalLight('#ffffff', 2.4);
  // カメラと同じ向きから照らすと影が物の裏に隠れるので、右手から当てる。
  dir.position.set(5, 8, 4);
  dir.castShadow = true;
  dir.shadow.mapSize.set(1024, 1024);
  dir.shadow.radius = 5; // 影のふちのぼかし
  dir.shadow.blurSamples = 16;
  dir.shadow.camera.left = -6;
  dir.shadow.camera.right = 6;
  dir.shadow.camera.top = 6;
  dir.shadow.camera.bottom = -6;
  dir.shadow.camera.near = 1;
  dir.shadow.camera.far = 25;
  dir.shadow.bias = -0.0005;
  lights.add(hemi, dir, dir.target);

  // いまの空の状態。外からは読むだけ。
  const env = {
    top: new THREE.Color(), bottom: new THREE.Color(), sun: new THREE.Color(), hemi: new THREE.Color(),
    dirI: 1, hemiI: 1, lamp: 0, day: 1,
  };
  const background = new THREE.Color();
  const backdropBase = new THREE.Color('#efe6d8');
  const backdropNight = new THREE.Color('#23274a');
  // 景色の絵にかける色（昼 = そのまま、夜 = 青く暗く）
  const daylight = new THREE.Color('#ffffff');
  const nightFar = new THREE.Color('#3b4a82');
  const nightNear = new THREE.Color('#2f3d6c');
  const tint = new THREE.Color();
  const grassColor = new THREE.Color('#4f6b45');

  function blend(hour) {
    let i = 0;
    while (i < KEYS.length - 2 && hour >= KEYS[i + 1].h) i++;
    const a = KEYS[i];
    const b = KEYS[i + 1];
    const t = THREE.MathUtils.clamp((hour - a.h) / (b.h - a.h), 0, 1);
    for (const f of COLOR_FIELDS) env[f].copy(a[f]).lerp(b[f], t);
    for (const f of NUMBER_FIELDS) env[f] = THREE.MathUtils.lerp(a[f], b[f], t);
  }

  // 弧を描いて窓を横切る。u は 0（のぼる）〜1（しずむ）。
  function placeOnArc(disc, u) {
    disc.visible = u > 0 && u < 1;
    disc.position.x = THREE.MathUtils.lerp(-0.7, 0.7, u);
    disc.position.y = -0.5 + Math.sin(Math.PI * u) * 0.8;
  }

  function apply(hour) {
    blend(hour);
    // 雨のときは、空を灰色に寄せて、光を少し弱くする。
    rainCloud.copy(rainCloudNight).lerp(rainCloudDay, env.day);
    env.top.lerp(rainCloud, 0.9 * wet);
    env.bottom.lerp(rainLow.copy(rainCloud).lerp(daylight, 0.3 * env.day), 0.85 * wet);

    const colors = skyGeo.attributes.color;
    colors.setXYZ(0, env.top.r, env.top.g, env.top.b);
    colors.setXYZ(1, env.top.r, env.top.g, env.top.b);
    colors.setXYZ(2, env.bottom.r, env.bottom.g, env.bottom.b);
    colors.setXYZ(3, env.bottom.r, env.bottom.g, env.bottom.b);
    colors.needsUpdate = true;

    placeOnArc(sun, (hour - 5) / 14);
    placeOnArc(moon, ((hour - 18 + 24) % 24) / 12);
    const night = 1 - env.day;
    stars.uniforms.uOpacity.value = THREE.MathUtils.smoothstep(night, 0.5, 1) * (1 - wet);
    stars.mesh.visible = stars.uniforms.uOpacity.value > 0.01;
    moon.material.opacity = THREE.MathUtils.clamp(night * 1.5, 0, 1) * (1 - wet);
    sun.material.opacity = 1 - wet;
    // 太陽・月のまわりの光
    const lit = sun.visible && env.day > 0.3 ? sun : moon;
    halo.visible = lit.visible;
    halo.position.x = lit.position.x;
    halo.position.y = lit.position.y;
    halo.scale.setScalar(lit === sun ? 0.85 : 0.5);
    halo.material.color.set(lit === sun ? '#fff3c9' : '#cfd8ff');
    halo.material.opacity = (1 - wet) * (lit === sun ? 0.9 : 0.35);
    // 朝焼け・夕焼けの色を、雲と山に少し移す
    tint.copy(daylight).lerp(env.sun, 0.55);
    for (const c of clouds) {
      c.material.color.copy(nightFar).lerp(tint, env.day).lerp(rainCloud, 0.75 * wet);
      c.material.opacity = 0.35 + 0.6 * env.day;
    }
    far.material.color.copy(nightFar).lerp(tint, env.day);
    near.material.color.copy(nightNear).lerp(tint, env.day);
    // 雨：景色を少し暗くして、けむらせる
    far.material.color.multiplyScalar(1 - 0.22 * wet);
    near.material.color.multiplyScalar(1 - 0.22 * wet);
    for (const { board, strength } of haze) {
      board.material.color.copy(env.bottom);
      board.material.opacity = strength * wet;
    }
    rain.uniforms.uColor.value.copy(env.bottom).lerp(daylight, 0.35 + 0.3 * env.day);
    drops.uniforms.uSky.value.copy(env.bottom).lerp(daylight, 0.15 + 0.3 * env.day);
    drops.uniforms.uGround.value.copy(near.material.color).multiply(grassColor);
    drops.uniforms.uShine.value.copy(daylight).multiplyScalar(0.45 + 0.55 * env.day);
    homes.material.opacity = THREE.MathUtils.clamp(env.lamp * 1.3 - 0.2, 0, 1);

    hemi.color.copy(env.hemi);
    hemi.intensity = env.hemiI;
    dir.color.copy(env.sun);
    dir.intensity = env.dirI * (1 - 0.5 * wet);

    background.copy(backdropNight).lerp(backdropBase, env.day);
  }

  let sinceApply = Infinity;
  let clock = 200;
  function update(dt) {
    for (const c of clouds) {
      c.position.x += dt * 0.012;
      if (c.position.x > 1.4) c.position.x = -1.4;
    }
    const target = raining ? 1 : 0;
    if (Math.abs(target - wet) > 0.005) {
      wet += (target - wet) * Math.min(1, dt * 1.2);
      sinceApply = Infinity; // 空の色もいっしょに変える
    }
    const now = clock += dt;
    if (stars.mesh.visible) stars.uniforms.uTime.value = now % 3600;
    for (const one of wetOnes) one.visible = wet > 0.02;
    if (wet > 0.02) for (const { uniforms } of [rain, drops]) {
      uniforms.uTime.value = now % 3600;
      uniforms.uWet.value = wet;
    }
    sinceApply += dt;
    if (sinceApply >= 1) {
      sinceApply = 0;
      apply(currentHour());
    }
  }

  return {
    group,
    lights,
    env,
    background,
    update,
    /** 次のコマで、空と光を塗り直す。 */
    refresh() {
      sinceApply = Infinity;
    },
    setRain(on) {
      raining = on;
    },
    setBackdrop(color) {
      backdropBase.set(color);
      sinceApply = Infinity;
    },
  };
}
