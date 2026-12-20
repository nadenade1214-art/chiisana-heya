// 家具を壁に寄せたときの、家具と壁のあいだのやわらかい陰。壁に近いほど濃い。
// 大きくて背中の平らな家具だけ（カタログの backed: true）。
import * as THREE from 'three';
import { shadeTexture } from './contact.js';

const NEAR = 0.3; // 壁からこの距離より離れたら、陰は出さない
const DARKEST = 0.32;
const GAP = 0.006;

/**
 * @param furniture placeFurniture の返り値
 * @param room      部屋の大きさ { w, d }
 * @param view      いまの窓 { wall, x, z, y, w, h } を返す関数（なければ null。窓ガラスの上には陰を描かない）
 * @returns { group, update(), show(壁の名前が見えているかを返す関数) }
 */
export function createWallShades(furniture, room, view) {
  const group = new THREE.Group();
  group.name = 'wallShades';
  const walls = [
    { name: 'back', axis: 'z', at: -room.d / 2, inward: 1, turn: 0 },
    { name: 'front', axis: 'z', at: room.d / 2, inward: -1, turn: Math.PI },
    { name: 'left', axis: 'x', at: -room.w / 2, inward: 1, turn: Math.PI / 2 },
    { name: 'right', axis: 'x', at: room.w / 2, inward: -1, turn: -Math.PI / 2 },
  ];
  const shades = [];

  for (const { def, object } of furniture.byId.values()) {
    if (!def.backed) continue;
    const floorShade = object.getObjectByName('contactShade');
    floorShade?.removeFromParent(); // 床の陰は、家具の大きさに数えない
    const box = new THREE.Box3().setFromObject(object).translate(new THREE.Vector3(-object.position.x, 0, -object.position.z));
    if (floorShade) object.add(floorShade);
    const size = box.getSize(new THREE.Vector3());

    for (const wall of walls) {
      const along = wall.axis === 'z' ? 'x' : 'z';
      const width = size[along] * 1.3 + 0.12;
      const height = size.y * 1.3 + 0.12;
      const material = new THREE.MeshBasicMaterial({ map: shadeTexture(), transparent: true, depthWrite: false });
      material.userData.own = true;
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, height), material);
      mesh.rotation.y = wall.turn;
      mesh.position.y = size.y / 2;
      mesh.raycast = () => {};
      group.add(mesh);
      shades.push({ spot: object.position, box, wall, along, mesh, width });
    }
  }

  /** 家具の位置に合わせ直す（模様替えで動かしているあいだも呼ぶ）。 */
  function update() {
    for (const { spot, box, wall, along, mesh, width } of shades) {
      const face = spot[wall.axis] + (wall.inward > 0 ? box.min[wall.axis] : box.max[wall.axis]);
      const distance = Math.max(0, (face - wall.at) * wall.inward);
      const center = spot[along] + (box.min[along] + box.max[along]) / 2;
      mesh.position[wall.axis] = wall.at + wall.inward * GAP;
      mesh.position[along] = center;
      mesh.material.opacity = DARKEST * (1 - distance / NEAR);
      const win = view();
      const overWindow = Boolean(win) && wall.name === win.wall && box.max.y * 1.15 > win.y - win.h / 2
        && Math.abs(center - win[along]) < (width + win.w) / 2;
      mesh.userData.near = distance < NEAR && !overWindow;
    }
  }
  update();

  return {
    group,
    update,
    show(shown) {
      for (const { mesh, wall } of shades) mesh.visible = mesh.userData.near && shown(wall.name);
    },
  };
}
