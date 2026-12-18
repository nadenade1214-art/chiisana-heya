// ログインボーナス：この部屋に来た日を数えて、その日の最初に少しベルを渡す。
// 数えるのは「通算」。あいだが何日空いても、減ったり、最初に戻ったりしない（急がせないため）。
//   state.visits = { days: 来た日の合計, lastDay: 最後に数えた日 'YYYY-MM-DD' }
import { dayKey } from '../core/dates.js';

export const DAILY_BELLS = 50; // 1日1回
export const WEEKLY_EXTRA = 20; // 通算7日ごとのおまけ
export const WEEK = 7;

/**
 * きょうの分をまだ数えていなければ数えて、ベルを渡す。
 * @returns 数えたときは { days, bells, extra }。きょうはもう数えていたら null。
 */
export function checkIn(state, date = new Date()) {
  const today = dayKey(date);
  const visits = state.visits && typeof state.visits === 'object' ? state.visits : (state.visits = {});
  if (!Number.isFinite(visits.days) || visits.days < 0) visits.days = 0;
  // 時計が前の日に戻っていても、数え直さない。
  if (typeof visits.lastDay === 'string' && today <= visits.lastDay) return null;

  visits.days += 1;
  visits.lastDay = today;
  const extra = visits.days % WEEK === 0 ? WEEKLY_EXTRA : 0;
  const bells = DAILY_BELLS + extra;
  state.bells += bells;
  return { days: visits.days, bells, extra };
}
