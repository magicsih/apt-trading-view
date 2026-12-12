import { AREA_BANDS, compareMatchedAreas, isInBand, median, type maturePeriods } from './insights.ts';
import { monthsEnding, type Trade } from './market.ts';
import { rankScores } from './rankings.ts';

const apartmentId = (row: { id: string }) => row.id;

export function pricePer33(price: number, area: string) {
  return price * 3.3 / Number(area);
}

export function rankApartments(trades: readonly Trade[], periods: ReturnType<typeof maturePeriods>) {
  const recentMonths = new Set(periods.recent);
  const priceMonths = monthsEnding(periods.recent[2], 12);
  const matureYear = new Set(priceMonths);
  const valid = trades.filter(({ cancelled }) => !cancelled);
  const recent = Map.groupBy(valid.filter(({ date }) => recentMonths.has(date.slice(0, 7))), ({ apartmentId }) => apartmentId);
  const volume = rankScores([...recent].map(([id, rows]) => ({ id, value: rows.length })), apartmentId);
  const year = valid.filter(({ date }) => matureYear.has(date.slice(0, 7)));
  const bands = AREA_BANDS.map((band) => {
    const matched = compareMatchedAreas(valid, periods, band).apartmentChanges;
    const group = Map.groupBy(year.filter((trade) => isInBand(trade, band)), ({ apartmentId }) => apartmentId);
    const unitPrices = [...group].flatMap(([id, rows]) => {
      if (rows.length < 3) return [];
      const prices = rows.map(({ price, area }) => pricePer33(price, area)).sort((a, b) => a - b);
      return [{ id, value: median(prices), sample: rows.length }];
    });
    return {
      band, unitPrice: rankScores(unitPrices, apartmentId),
      risers: rankScores(matched.filter(({ value }) => Number(value.toFixed(1)) > 0), apartmentId, 1),
      fallers: rankScores(matched.filter(({ value }) => Number(value.toFixed(1)) < 0), apartmentId, 1, true),
    };
  });
  return { volume, bands, priceMonths };
}
