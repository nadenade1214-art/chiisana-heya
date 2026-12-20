// はじめて開いたときの部屋。セーブデータの形の見本でもある。
//   room:       部屋の大きさと色
//   furniture:  家具のリスト（位置・向き・しまってあるか）。colors = 部品ごとに選んだ色 { 部品: '#rrggbb' }（tints.js の PARTS。なければ部屋に合わせる）、tint = 前の版で選んだ色の組、lit = ランプを手でつけた・消した
//   characters: キャラのリスト。住民やオンラインに備えて、最初から複数いる前提の形。
//               1人 = { id, who(どの子か), outfits({ 子の名前: 着ている服の種類と色。形は characters/model/wardrobe.js }), accessories({ 子の名前: 小物 }。選んだときだけ), accessoryColors({ 小物: '#rrggbb' }。選んだときだけ), seatId(座る家具), activity(作業パターン) }
//   bells:      持っているベル
//   visits:     この部屋に来た日の数（ログインボーナス。通算で、リセットしない）
//   sessions:   集中の記録。1つ = { id, startedAt, endedAt, minutes, label(何に集中したか), activity, bells }
//   timer:      動いているタイマー。開き直しても続きから始まるように、ここに入れておく。
//   settings:   集中・休憩の長さ、音の設定、カメラの見え方（向き・拡大）、最後に控えを作った時刻など
export const SAVE_VERSION = 5; // 2: 家具をマス目に合わせた　3: キャラを新しい8体にした　4: 小物を子ごとにした　5: 窓を家具にした（save.js の MIGRATIONS）

export function defaultState() {
  return {
    version: SAVE_VERSION,
    room: { w: 4, d: 4, paletteId: 'hidamari' },
    furniture: [
      // 位置は、占めるマスのまんなか（1マス = 0.5。furniture/grid.js）。
      { id: 'window-1', type: 'window', x: 0.375, z: -2, rot: 0, y: 1.625, stored: false }, // 窓（動かせる。furniture/window.js）
      { id: 'rug-1', type: 'rug', x: 0.25, z: -0.25, rot: 0, stored: false },
      { id: 'desk-1', type: 'desk', x: 0.25, z: -0.5, rot: 0, stored: false },
      { id: 'stool-1', type: 'stool', x: 0.25, z: -1.25, rot: 0, stored: false },
      { id: 'bookshelf-1', type: 'bookshelf', x: -1.75, z: -0.25, rot: Math.PI / 2, stored: false },
      { id: 'plant-1', type: 'plant', x: -1.75, z: -1.75, rot: 0, stored: false },
      { id: 'lamp-1', type: 'lamp', x: 1.75, z: -1.75, rot: 0, stored: false },
    ],
    characters: [
      { id: 'me', who: 'kinako', outfits: {}, accessories: {}, seatId: 'stool-1', activity: 'study' },
    ],
    bells: 0,
    visits: { days: 0, lastDay: null },
    sessions: [],
    timer: { phase: 'idle', paused: false, endsAt: null, remainingMs: null, plannedMs: null, startedAt: null, label: '' },
    settings: {
      focusMinutes: 25,
      breakMinutes: 5,
      sound: { ambient: null, ambientVolume: 0.5, musicVolume: 0.6 },
      lastBackup: null, // 最後に控えを書き出した時刻（state/backup.js）
      camera: { yaw: 0, pitch: 0, zoom: 1, x: 0, y: 0 },
    },
  };
}
