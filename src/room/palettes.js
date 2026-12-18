// 部屋の色（3つ）。壁・床・ラグ・カーテン・木の色をまとめて切り替える。模様替えの「部屋の色」で選ぶ。
export const PALETTES = {
  hidamari: {
    label: '陽だまり',
    wall: '#f4e4c9',
    floorA: '#d3a06c',
    floorB: '#c9945f',
    trim: '#fff7ea',
    rug: '#e4826a',
    rugInner: '#f6d9b8',
    curtain: '#f0b45f',
    wood: '#b9824f',
    woodDark: '#9a6a3f',
    backdrop: '#efe6d8',
  },
  wakaba: {
    label: '若葉',
    wall: '#e2eedd',
    floorA: '#dcc097',
    floorB: '#d2b489',
    trim: '#ffffff',
    rug: '#7fb08a',
    rugInner: '#e6f0d6',
    curtain: '#f3d77c',
    wood: '#c79a67',
    woodDark: '#a57c4f',
    backdrop: '#e6ede3',
  },
  yofukashi: {
    label: '夜更かし',
    wall: '#cfcde6',
    floorA: '#a98463',
    floorB: '#9e7958',
    trim: '#f3f0ff',
    rug: '#5d6aa6',
    rugInner: '#c8cdea',
    curtain: '#e89aa0',
    wood: '#8d6548',
    woodDark: '#70503a',
    backdrop: '#dcdbe8',
  },
};

export const DEFAULT_PALETTE = 'hidamari';

export function getPalette(id) {
  return PALETTES[id] ?? PALETTES[DEFAULT_PALETTE];
}
