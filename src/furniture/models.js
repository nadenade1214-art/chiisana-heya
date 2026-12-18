// 家具の形を作る入口。Blender で作ったモデル（assets/models/*.glb）があればそれを使い、
// なければカタログの「箱や球の組み合わせ」で作る。部屋に置くときも、お店の見本の絵も、ここを通る。
//   - モデルは tools/blender/make_furniture.py で作る（作り方と形の決まりは、そのファイルに書いてある）
//   - モデルの色は「材料の名前」で決まる（'wood' = 部屋の色の項目、'#e8b45a' = 決まった色、'rug*0.85' = 少し暗く）
//   - つや（木は少し光り、布はつや消し）も、モデルの材料に入っている
//   - 木の部品には木目、つや消し（1.0）の部品には布の織り目、本の紙（'#fffdf6'）には小口の線を重ねる（src/core/surface.js）
//   - すき間や床ぎわの陰は、モデルに頂点の色として焼き込んである
//   - 机の上のノートやマグのように動かす小物は、カタログの props で足す
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { CATALOG } from './catalog.js';
import { buildCover } from './cover.js';
import { dressSurface } from '../core/surface.js';

// モデルのある家具
const MODEL_TYPES = ['desk', 'stool', 'chair', 'bookshelf', 'sidetable', 'bed', 'plant', 'cactus', 'lamp', 'rug', 'cushion', 'sofa',
  'armchair', 'lowtable', 'dresser', 'lowshelf', 'flowers', 'fishbowl', 'stove', 'globelamp', 'squarerug',
  'clock', 'picture', 'pictures', 'mirror', 'wallshelf', 'garland',
  'kotatsu', 'roundtable', 'rockingchair', 'beanbag', 'fireplace', 'andon', 'recordplayer', 'closet', 'piano', 'screen', 'coatrack', 'globe', 'tatami', 'calendar'];
const models = new Map(); // 家具の種類 → 読み込んだモデル
const materials = new Map(); // 色 → 使い回すマテリアル

/** モデルを読み込む。読めなかった家具は、カタログの形のままになる。 */
export async function loadModels() {
  const loader = new GLTFLoader();
  await Promise.all(MODEL_TYPES.map(async (type) => {
    try {
      const url = new URL(`../../assets/models/${type}.glb`, import.meta.url).href;
      models.set(type, (await loader.loadAsync(url)).scene);
    } catch (error) {
      console.warn(`家具のモデル（${type}）を読めなかったので、カタログの形を使います。`, error);
    }
  }));
}

/** 材料の名前を、色にする。 */
function colorOf(name, palette) {
  const [base, factor] = name.split('*');
  const color = new THREE.Color(palette[base] ?? (base.startsWith('#') ? base : '#cccccc'));
  return factor ? color.multiplyScalar(Number(factor)) : color;
}

/** 材料の名前とつやから、重ねる模様を決める。平らな敷きもの（flat）は、true なら輪に編んだひも、文字ならその模様。 */
function surfaceOf(source, flat) {
  if (source.name.startsWith('wood')) return 'wood';
  if (source.name.startsWith('#d8c6a4')) return 'gravel'; // 金魚鉢の底の砂利
  if (source.name.startsWith('#fffdf6')) return 'paper'; // 本の小口
  if (source.name === '#fffaf0~1.0') return 'cotton'; // ベッドのシーツ（マットレスにかけた布）
  if ((source.roughness ?? 0.85) < 0.95) return null;
  return flat === true ? 'braid' : flat || 'fabric';
}

function paint(source, palette, shaded, flat) {
  const color = colorOf(source.name.split('~')[0], palette);
  const roughness = source.roughness ?? 0.85;
  const surface = surfaceOf(source, flat);
  const key = `${color.getHexString()}|${shaded}|${roughness}|${surface}`;
  let material = materials.get(key);
  if (!material) {
    material = dressSurface(new THREE.MeshStandardMaterial({ color, roughness, metalness: 0, vertexColors: shaded }), surface);
    materials.set(key, material);
  }
  return material;
}

/** 家具1つ分の形を作る。 */
export function buildFurniture(type, palette) {
  const def = CATALOG[type];
  const model = models.get(type);
  if (!model) {
    const simple = def.build(palette);
    if (def.dress) def.fitModel(simple, palette); // 針・金魚・絵などは、角ばった形にも足す
    return bedding(def, simple, palette);
  }

  const root = new THREE.Group();
  const body = model.clone(true);
  body.traverse((node) => {
    if (!node.isMesh) return;
    node.material = paint(node.material, palette, Boolean(node.geometry.attributes.color), def.flat);
    node.castShadow = !def.flat;
    node.receiveShadow = true;
  });
  root.add(body);
  def.fitModel?.(root, palette);
  const props = def.props?.(palette);
  if (props) root.add(props);
  return bedding(def, root, palette);
}

/** 眠れる家具（ベッド）には、掛け布団をのせる。動かすときは userData.cover を使う。 */
function bedding(def, root, palette) {
  if (!def.anchors?.sleep) return root;
  root.userData.cover = buildCover(palette);
  root.add(root.userData.cover.group);
  return root;
}
