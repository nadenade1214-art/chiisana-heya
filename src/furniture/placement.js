// セーブデータの家具リストを、部屋の中に並べる。
// 1つの家具 = { id, type, x, z, rot(ラジアン), stored(しまってあるか) }
import * as THREE from 'three';
import { CATALOG } from './catalog.js';
import { buildFurniture } from './models.js';
import { contactShade, wallContact } from './contact.js';
import { wallOf } from './wall.js';
import { tintedPalette } from './tints.js';

export function placeFurniture(items, palette) {
  const group = new THREE.Group();
  group.name = 'furniture';
  const byId = new Map();
  const lamps = [];

  for (const item of items) {
    const def = CATALOG[item.type];
    if (!def || item.stored) continue; // 知らない種類・しまってある家具は置かない（データは残す）
    const colors = tintedPalette(palette, item);
    const object = buildFurniture(item.type, colors);
    object.name = `furniture:${item.id}`;
    // 床に敷くもの（ラグ）以外は、真下にうっすら陰を敷く。ラグの上でも見えるよう、少し浮かせる。
    if (def.wall) {
      if (def.behind !== null) object.add(wallContact(...(def.behind ?? def.wall)));
    } else if (def.layer !== 'floor') object.add(contactShade(object, 0.038));
    object.position.set(item.x, def.wall ? item.y : 0, item.z);
    object.rotation.order = 'YXZ'; // 向きを決めてから、その向きのまま前後にかたむける（ゆり椅子・触れたときのゆれ）
    object.rotation.y = item.rot ?? 0;
    group.add(object);
    byId.set(item.id, { item, def, object, cover: object.userData.cover ?? null, wall: def.wall ? wallOf(item) : null }); // cover = 掛け布団、wall = 掛けてある壁
    if (object.userData.lamp) lamps.push({ ...object.userData.lamp, item });
  }

  // 座る場所・寝る場所は、データの場所ではなく、いま見えている場所で答える。
  // 模様替えで家具がすべっている途中も、座っているキャラがいっしょに動けるように。
  const UP = new THREE.Vector3(0, 1, 0);
  const placeOn = ({ object }, spot) => new THREE.Vector3(spot.x ?? 0, spot.y ?? 0, spot.z ?? 0).applyAxisAngle(UP, object.rotation.y).add(object.position);

  /** 家具の「座る場所」を返す。なければ null。 */
  function seatOf(id) {
    const entry = byId.get(id);
    const seat = entry?.def.anchors?.seat;
    return seat ? { position: placeOn(entry, seat), rot: entry.object.rotation.y } : null;
  }

  /**
   * 座れる場所の一覧。1つ = { id, itemId（家具の id）, position, rot, any（どの向きにも座れる） }
   * under = 台の下に足を入れて座る席（こたつ）。rot は外向き（近づく側）で、座ると反対を向く。side = 何番めの席か
   * 席が1つの家具は id = 家具の id。席がいくつもある家具（ベッド）は「家具の id/番号」。
   */
  function seats() {
    const list = [];
    for (const [id, entry] of byId) {
      const seat = seatOf(id);
      if (seat) list.push({ id, itemId: id, ...seat, any: Boolean(entry.def.anchors.seat.any) });
      (entry.def.anchors?.seats ?? []).forEach((one, i) => {
        list.push({ id: `${id}/${i}`, itemId: id, position: placeOn(entry, one), rot: entry.object.rotation.y + one.rot, any: false, under: Boolean(one.under), side: i });
      });
    }
    return list;
  }

  /** 眠れるベッドの一覧。1つ = { itemId, position（寝たときのおしりの場所）, rot（足を向ける向き）, cover } */
  function beds() {
    const list = [];
    for (const [id, entry] of byId) {
      const spot = entry.def.anchors?.sleep;
      if (spot) list.push({ itemId: id, position: placeOn(entry, spot), rot: entry.object.rotation.y, cover: entry.cover });
    }
    return list;
  }

  /** 眺めて楽しめる家具の一覧。1つ = { id, itemId, position, rot, any, kind（眺め方。カタログの watch） } */
  function sights() {
    const list = [];
    for (const [id, { item, def }] of byId) {
      if (!def.watch) continue;
      if ((def.watch === 'fire' || def.watch === 'hearth') && !(lamps.find((lamp) => lamp.item === item)?.glow > 0.5)) continue; // 消えているストーブは、眺めない
      const any = !['shelf', 'lowshelf', 'hearth', 'closet'].includes(def.watch); // 本棚は正面から。植物はどこからでも。壁のものは、life.js が前の場所を探す
      list.push({ id, itemId: id, position: new THREE.Vector3(item.x, 0, item.z), rot: item.rot ?? 0, any, kind: def.watch, wall: Boolean(def.wall) });
    }
    return list;
  }

  /**
   * 勉強できる「机と椅子のセット」の一覧。椅子が、机の手前（座る側）のまんなかにあるものだけ。
   * 1つ = { seatId, deskId, position（座る場所）, rot（机に向かう向き）, mug, notebook }
   */
  function studySets() {
    const sets = [];
    const offset = new THREE.Vector3();
    for (const [deskId, desk] of byId) {
      if (desk.def.study === 'own') {
        // 台の上のもの（ノート・飲み物）は辺 0 を向いて置いてあるので、勉強はその席で。その席がふさがっていて使えないときだけ、ほかの辺から
        const around = seats().filter((seat) => seat.itemId === deskId);
        const front = around.filter((seat) => seat.side === 0);
        for (const seat of front.length ? front : around) {
          sets.push({
            seatId: seat.id, deskId,
            position: seat.position,
            rot: seat.rot + Math.PI,
            mug: desk.object.getObjectByName('mug') ?? null,
            notebook: desk.object.getObjectByName('notebook') ?? null,
          });
        }
        continue;
      }
      if (desk.def.study !== 'desk') continue;
      for (const [seatId, chair] of byId) {
        if (chair.def.study !== 'chair') continue;
        const seat = seatOf(seatId);
        offset.set(chair.item.x - desk.item.x, 0, chair.item.z - desk.item.z).applyAxisAngle(UP, -(desk.item.rot ?? 0)); // 組になるかは、マス目の上の場所で決める
        if (Math.abs(offset.x) > 0.3 || offset.z < -1.05 || offset.z > -0.55) continue;
        if (chair.def.back) {
          // 背もたれのある椅子は、机と同じ向き（背もたれが机の反対側）に置いたときだけ
          const turn = Math.abs(((((chair.item.rot ?? 0) - (desk.item.rot ?? 0)) % (2 * Math.PI)) + 3 * Math.PI) % (2 * Math.PI) - Math.PI);
          if (turn > 0.1) continue;
        }
        sets.push({
          seatId, deskId,
          position: seat.position,
          rot: desk.object.rotation.y,
          mug: desk.object.getObjectByName('mug') ?? null,
          notebook: desk.object.getObjectByName('notebook') ?? null,
        });
      }
    }
    return sets;
  }

  /** 部屋に置いてある家具のうち、座れるものを1つ返す。なければ null。 */
  function anySeat() {
    for (const id of byId.keys()) {
      const seat = seatOf(id);
      if (seat) return seat;
    }
    return null;
  }

  /** 名前のついた小物（机の上のマグなど）のうち、position にいちばん近いものを返す。 */
  function nearestProp(name, position, maxDistance = 1.2) {
    group.updateMatrixWorld(true);
    let best = null;
    let bestDistance = maxDistance;
    const spot = new THREE.Vector3();
    for (const { object } of byId.values()) {
      const prop = object.getObjectByName(name);
      if (!prop) continue;
      const distance = prop.getWorldPosition(spot).setY(position.y).distanceTo(position);
      if (distance < bestDistance) {
        best = prop;
        bestDistance = distance;
      }
    }
    return best;
  }

  return { group, byId, lamps, seatOf, anySeat, nearestProp, seats, beds, sights, studySets };
}
