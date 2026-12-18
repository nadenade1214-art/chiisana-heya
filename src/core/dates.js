// 日付の小さな道具。日の区切りは、その端末の時計の0時。
const pad = (n) => String(n).padStart(2, '0');

/** その日を表す文字。例：'2026-12-13'。文字のまま、前後を比べられる。 */
export const dayKey = (date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
