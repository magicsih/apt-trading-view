import { properties } from './auction-data.ts';
import { districtCodes, DISTRICTS } from './market.ts';
import { sitePath } from './site-path.ts';
const sorted = properties.toSorted((a, b) => b.item.end.localeCompare(a.item.end));
const groups = districtCodes.map((code) => ({
  id: code,
  title: DISTRICTS[code],
  rows: sorted.filter((p) => p.item.district === code),
}));
const years = [...new Set(sorted.flatMap((p) => [p.item, ...p.records].map((b) => b.end.slice(0, 4))))]
  .sort()
  .reverse();
export const archives = [
  ...groups,
  ...years.map((year) => ({
    id: year,
    title: year + '년',
    rows: sorted
      .flatMap((p) => {
        const item = [p.item, ...p.records].find((b) => b.end.startsWith(year));
        return item ? [{ ...p, item }] : [];
      })
      .sort((a, b) => b.item.end.localeCompare(a.item.end)),
  })),
]
  .filter((g) => g.rows.length)
  .map((g) => ({ ...g, url: sitePath(`/auctions/archive/${g.id}/`) }));
