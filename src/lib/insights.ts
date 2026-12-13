import { monthsEnding, partitionKey, type Snapshot, type Trade } from './market.ts';

export const AREA_BANDS = [84, 59] as const;
export type AreaBand = typeof AREA_BANDS[number];
export type BudgetTrade = Pick<Trade, 'apartmentId' | 'name' | 'neighborhood' | 'area' | 'price' | 'date' | 'cancelled'>;
const daylight = 86_400_000;
const byPrice = (a: number, b: number) => a - b;

export function maturePeriods(day: string) {
  const cutoff = new Date(Date.parse(day) - 30 * daylight).toISOString().slice(0, 10);
  const cutoffMonth = cutoff.slice(0, 7);
  const [year, month] = cutoffMonth.split('-').map(Number);
  const monthEnd = new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10);
  const anchor = cutoff === monthEnd ? cutoffMonth : monthsEnding(cutoffMonth, 2)[0];
  const months = monthsEnding(anchor, 15);
  return { recent: months.slice(-3), prior: months.slice(-6, -3), yearAgo: months.slice(0, 3) };
}

export const isInBand = (trade: Pick<Trade, 'area'>, band: AreaBand) => Math.floor(Number(trade.area)) === band;
export const percentChange = (value: number, base: number) => base ? ((value - base) / base) * 100 : null;
export const median = (values: number[]) => (values[Math.floor(values.length / 2)] + values[Math.floor((values.length - 1) / 2)]) / 2;

export function annualMarket(trades: readonly Trade[], observedDay: string, matureThrough: string) {
  const byMonth = Map.groupBy(trades.filter((trade) => !trade.cancelled), ({ date }) => date.slice(0, 7));
  const [matureYear, matureMonth] = matureThrough.split('-').map(Number);
  const observedYear = Number(observedDay.slice(0, 4));
  const years = [...new Set([...byMonth.keys()].map((month) => Number(month.slice(0, 4))))].sort(byPrice);

  function coveredTrades(year: number, through: number) {
    const end = `${year}-${String(through).padStart(2, '0')}`;
    const groups = monthsEnding(end, through).map((month) => byMonth.get(month) ?? []);
    return groups.some((group) => !group.length) ? null : groups.flat();
  }

  const medianFor = (rows: Trade[], band: AreaBand) => {
    const prices = rows.filter((trade) => isInBand(trade, band)).map(({ price }) => price).sort(byPrice);
    return prices.length ? median(prices) : null;
  };
  const completed = years.filter((year) => year < matureYear || (year === matureYear && matureMonth === 12)).flatMap((year) => {
    const rows = coveredTrades(year, 12);
    if (!rows) return [];
    const previous = coveredTrades(year - 1, 12);
    return [{
      year, count: rows.length, median59: medianFor(rows, 59), median84: medianFor(rows, 84),
      change: previous ? percentChange(rows.length, previous.length) : null,
    }];
  });

  const current = observedYear === matureYear ? coveredTrades(observedYear, matureMonth) : null;
  const previous = current ? coveredTrades(observedYear - 1, matureMonth) : null;
  const yearToDate = current ? {
    year: observedYear, through: matureMonth, count: current.length, previousCount: previous?.length ?? null,
    change: previous ? percentChange(current.length, previous.length) : null,
  } : null;
  return { completed, yearToDate };
}

function describe(values: number[]) {
  values.sort(byPrice);
  const count = values.length;
  return {
    count, median: count ? median(values) : null,
    low: count ? values[Math.ceil(count * 0.25) - 1] : null,
    high: count ? values[Math.ceil(count * 0.75) - 1] : null,
  };
}

export function compareMatchedAreas(trades: readonly Trade[], periods: ReturnType<typeof maturePeriods>, band: AreaBand) {
  const recent: number[] = [];
  const prior: number[] = [];
  const areas = new Map<string, { id: string; recent: number[]; prior: number[] }>();
  const candidates = new Set<string>();
  for (const trade of trades) {
    if (trade.cancelled || !isInBand(trade, band)) continue;
    const month = trade.date.slice(0, 7);
    const period = periods.recent.includes(month) ? 'recent' : periods.prior.includes(month) ? 'prior' : null;
    if (!period) continue;
    const key = `${trade.apartmentId}:${trade.area}`;
    const group = areas.get(key) ?? { id: trade.apartmentId, recent: [], prior: [] };
    group[period].push(trade.price);
    areas.set(key, group);
    candidates.add(trade.apartmentId);
    (period === 'recent' ? recent : prior).push(trade.price);
  }

  const apartments = new Map<string, number[]>();
  for (const group of areas.values()) {
    if (group.recent.length < 3 || group.prior.length < 3) continue;
    const change = percentChange(median(group.recent.sort(byPrice)), median(group.prior.sort(byPrice)))!;
    const changes = apartments.get(group.id) ?? [];
    changes.push(change);
    apartments.set(group.id, changes);
  }
  const apartmentChanges = [...apartments].map(([id, values]) => ({
    id, value: median(values.sort(byPrice)), sample: values.length,
  }));
  return { recent, prior, candidates: candidates.size, apartmentChanges };
}

export function compareArea(trades: readonly Trade[], periods: ReturnType<typeof maturePeriods>, band: AreaBand, minimum = 10) {
  const { recent, prior, candidates, apartmentChanges } = compareMatchedAreas(trades, periods, band);
  const changes = apartmentChanges.map(({ value }) => value).sort(byPrice);
  const matched = changes.length;
  const direction = matched >= minimum ? changes.reduce((counts, value) => {
    counts[value >= 1 ? 'up' : value <= -1 ? 'down' : 'flat']++;
    return counts;
  }, { up: 0, flat: 0, down: 0 }) : null;
  return {
    recent: describe(recent), prior: describe(prior), candidates, matched,
    change: matched && matched >= minimum ? median(changes) : null, direction,
  };
}

export function budgetMatches(trades: readonly BudgetTrade[], months: readonly string[], band: AreaBand, price: number, district = '') {
  const matches = new Map<string, BudgetTrade>();
  const sorted = trades.filter((trade) => !trade.cancelled && isInBand(trade, band) && trade.price <= price &&
    months.includes(trade.date.slice(0, 7)) && (!district || trade.apartmentId.startsWith(`${district}-`)))
    .sort((a, b) => b.date.localeCompare(a.date) || a.price - b.price || a.apartmentId.localeCompare(b.apartmentId));
  for (const trade of sorted) {
    if (!matches.has(trade.apartmentId)) matches.set(trade.apartmentId, trade);
  }
  return [...matches.values()].sort((a, b) => b.price - a.price);
}

export function observationChanges(before: Snapshot, after: Snapshot) {
  const old = new Map(before.partitions.map((part) => [partitionKey(part.district, part.month), part]));
  const months = new Map<string, { month: string; before: number; after: number }>();
  const count = (rows: Trade[]) => rows.reduce((total, row) => total + Number(!row.cancelled), 0);
  for (const part of after.partitions) {
    const previous = old.get(partitionKey(part.district, part.month));
    if (!previous) continue;
    const current = months.get(part.month) ?? { month: part.month, before: 0, after: 0 };
    current.before += count(previous.rows);
    current.after += count(part.rows);
    months.set(part.month, current);
  }
  return [...months.values()].filter((month) => month.before !== month.after).sort((a, b) => b.month.localeCompare(a.month));
}

export function formatPercent(value: number | null) {
  if (value === null) return '표본 부족';
  const rounded = Number(value.toFixed(1));
  return (rounded > 0 ? '+' : '') + rounded.toFixed(1) + '%';
}
