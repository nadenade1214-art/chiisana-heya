# 出典一覧

使っている道具と素材の一覧です。素材を足したら、必ずここに1行足します。

## 道具（ライブラリ）

| 名前 | 用途 | ライセンス | 入手先 |
| --- | --- | --- | --- |
| three.js 0.170.0 | 3D の描画 | MIT（無料・商用可） | https://threejs.org/ （jsDelivr の CDN から読み込み） |
| Blender 4.5 LTS | 家具のモデル作り（作るときだけ使う。動かすときは不要） | GPL（無料・作ったモデルの利用は自由） | https://www.blender.org/ |

## 3Dモデル

外部の素材は使っていません。すべてこのプロジェクトで作ったオリジナルです。

- 部屋・キャラ：コードで箱・球・円柱などを組み合わせて作っています（`src/room/`、`src/characters/`）。
- キャラの顔の絵（`assets/characters/*.png`）：このプロジェクトのキャラを `tools/concepts/portrait.html` で写したものです。
- 家具40種（`assets/models/*.glb`）：Blender で作ったモデルです。
  形は `tools/blender/make_furniture.py` に書いてあり、同じコマンドでいつでも作り直せます。
  「見た目の案 → 家具の形 → 角ばり」にすると、コードで作った以前の形（`src/furniture/catalog.js`）になります。
- 額の絵・鏡の面・金魚（`src/furniture/extras.js`）：コードで描いたオリジナルです。

## 音

環境音と、タイマーの合図の音は、下の素材を使っています（`assets/sounds/`）。
どれも CC0（パブリックドメイン。商用可・クレジット不要）で、2026年12月13日に各ページで確認しました。

| ファイル | 用途 | 素材名（作者） | ライセンス | 入手先 |
| --- | --- | --- | --- | --- |
| `rain/rain.mp3` | 環境音・雨 | RAIN on glass window.wav（nicoproson） | CC0 | https://freesound.org/people/nicoproson/sounds/648529/ |
| `waves/waves.mp3` | 環境音・波 | Calm ocean waves（SamsterBirdies） | CC0 | https://freesound.org/people/SamsterBirdies/sounds/578524/ |
| `fire/fire.mp3` | 環境音・焚き火 | Fireplace #3（Joseph Sardin） | CC0 | https://bigsoundbank.com/fireplace-3-s2855.html |
| `bowl/bowl.mp3` | 集中・休憩の終わりの合図 | Tibetan bowl struck #4（Joseph Sardin） | CC0 | https://bigsoundbank.com/tibetan-bowl-struck-4-s2555.html |

- Freesound の2つは、サイトが配っている試聴用の MP3 です（元の WAV / FLAC はログインが必要なため）。
- ファイルは加工していません。くり返しのつなぎ目・音量の調整・合図の長さは、再生するときにコードで行っています
  （`src/audio/ambient.js`、`src/audio/chime.js`）。
- 素材を読み込めなかったときは、ブラウザの機能（Web Audio）でその場で作る音に切り替わります。

利用者が読み込む音楽ファイルは、その端末の中だけで再生し、このプロジェクトには含めません。

## フォント

端末に入っているフォントを使っています（同梱なし）。
