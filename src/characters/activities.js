// 作業パターンの一覧。選ぶと、集中中のキャラの動きと机の上のものが変わる。
// 増やすときは、ここに名前を足し、actions.js に「机に出すもの」と「しぐさ」を足す。
export const ACTIVITIES = {
  study: { label: '勉強' },
  reading: { label: '読書' },
  pc: { label: 'パソコン' },
  drawing: { label: 'お絵描き' },
  journal: { label: 'ジャーナリング' },
  knitting: { label: '編み物' },
};

export const DEFAULT_ACTIVITY = 'study';

/** 記録などに出す名前。知らない id なら空。 */
export const activityLabel = (id) => ACTIVITIES[id]?.label ?? '';
