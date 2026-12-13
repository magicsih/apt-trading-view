import { readFileSync } from 'node:fs';
import { snapshot } from './catalog.ts';
import { seoulDay, districtCodes, monthsEnding } from './market.ts';
import { AREA_BANDS, annualMarket, compareArea, isInBand, maturePeriods, percentChange, type BudgetTrade, type observationChanges } from './insights.ts';
import { rankDistrictActivity, rankDistricts } from './rankings.ts';

type Observations = { currentDay: string; previousDay: string | null; changes: ReturnType<typeof observationChanges> };
function loadObservations(): Observations {
  if (snapshot.kind === 'live') {
    try {
      const data = JSON.parse(readFileSync('.data/observations.json', 'utf8')) as Observations & { snapshotCollectedAt: string };
      if (data.snapshotCollectedAt === snapshot.collectedAt) return data;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    }
  }
  return { currentDay: seoulDay(snapshot.collectedAt), previousDay: null, changes: [] };
}

export const observations = loadObservations();
export const periods = maturePeriods(observations.currentDay);
const trades = snapshot.partitions.flatMap(({ rows }) => rows.filter((row) => !row.cancelled));
export const annual = annualMarket(trades, observations.currentDay, periods.recent[2]);
const districtTrades = Map.groupBy(trades, (row) => row.apartmentId.slice(0, 5));
const countMonths = new Map<string, number>();
for (const trade of trades) {
  const month = trade.date.slice(0, 7);
  countMonths.set(month, (countMonths.get(month) ?? 0) + 1);
}
const count = (months: string[]) => months.reduce((sum, month) => sum + (countMonths.get(month) ?? 0), 0);
export const volumes = {
  recent: count(periods.recent), prior: count(periods.prior), yearAgo: count(periods.yearAgo),
  monthly: monthsEnding(observations.currentDay.slice(0, 7), 12).map((month) => ({
    month, count: countMonths.get(month) ?? 0, provisional: month > periods.recent[2],
  })),
};

export const comparisons = AREA_BANDS.map((band) => ({
  band, seoul: compareArea(trades, periods, band),
  district: districtCodes.map((code) => ({ code, ...compareArea(districtTrades.get(code) ?? [], periods, band) })),
}));

export const activity = districtCodes.map((code) => {
  let recent = 0;
  let prior = 0;
  for (const { date } of districtTrades.get(code) ?? []) {
    const month = date.slice(0, 7);
    if (periods.recent.includes(month)) recent++;
    if (periods.prior.includes(month)) prior++;
  }
  return { code, recent, prior };
});
export const districtActivity = rankDistrictActivity(activity);
export const districtActivityChange = rankDistricts(activity.map(({ code, recent, prior }) => ({
  code, value: percentChange(recent, prior),
})), 1);
export const districtPriceRanks = comparisons.map(({ band, district }) => {
  const samples = new Map(district.map(({ code, matched }) => [code, matched]));
  return {
    band, rows: rankDistricts(district.map(({ code, change }) => ({ code, value: change })), 1)
      .map((row) => ({ ...row, matched: samples.get(row.code)! })),
  };
});

export const budgetTrades: BudgetTrade[] = trades
  .filter((trade) => periods.recent.includes(trade.date.slice(0, 7)) && AREA_BANDS.some((band) => isInBand(trade, band)))
  .map(({ apartmentId, name, neighborhood, area, price, date, cancelled }) => ({ apartmentId, name, neighborhood, area, price, date, cancelled }));
