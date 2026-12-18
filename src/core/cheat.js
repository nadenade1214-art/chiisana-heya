// チートモード：長い時間を待たずに、ひととおり試すためのモード。
//   アドレスの末尾に ?cheat を付けると入る（画面左下の「チートモード」からも入れる）。
//   ?cheat=1  … 1分を1秒で進める（25分 → 25秒）
//   ?cheat=6  … 1分を6秒で進める（25分 → 2分30秒）
//   ?cheat=60 … 時間はふつうの速さ（ベル追加などの道具だけ使う）
// チートモードの記録・ベル・配置は、本番とは別の場所に保存する（save.js）。
const params = new URLSearchParams(location.search);

export const CHEAT = false; // 公開版：チートモードは使えない
export const CHEAT_SPEEDS = [
  { seconds: 1, label: '1分＝1秒' },
  { seconds: 6, label: '1分＝6秒' },
  { seconds: 60, label: '普通' },
];

function secondsPerMinute() {
  if (CHEAT) {
    const asked = Number(params.get('cheat'));
    return CHEAT_SPEEDS.some((s) => s.seconds === asked) ? asked : 1;
  }
  return 60; // 公開版：?fast も効かない // ?fast は開発中の確認用（記録は本番に入る）
}

/** タイマーの「1分」を、実際の何秒で進めるか。ふつうは60。 */
export const SECONDS_PER_MINUTE = secondsPerMinute();
