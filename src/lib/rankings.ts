import type { District } from './market.ts';

type Score = { code: District; value: number | null };
type Activity = { code: District; recent: number; prior: number };

export function rankDistricts(scores: readonly Score[], decimals = 0) {
  const sorted = scores.flatMap(({ code, value }) =>
    value === null ? [] : [{ code, value: Number(value.toFixed(decimals)) }])
    .sort((a, b) => b.value - a.value || a.code.localeCompare(b.code));
  let rank = 1;
  return sorted.map((score, index) => {
    if (index > 0 && score.value !== sorted[index - 1].value) rank = index + 1;
    return { ...score, rank };
  });
}

export function rankDistrictActivity(activity: readonly Activity[]) {
  const previousRanks = new Map(rankDistricts(activity.map(({ code, prior }) => ({
    code, value: prior > 0 ? prior : null,
  }))).map(({ code, rank }) => [code, rank]));
  return rankDistricts(activity.map(({ code, recent }) => ({ code, value: recent > 0 ? recent : null })))
    .map((score) => {
      const previous = previousRanks.get(score.code);
      return { ...score, movement: previous === undefined ? null : previous - score.rank };
    });
}
