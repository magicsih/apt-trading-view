import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { catalog, snapshot } from './catalog.ts';
import { DISTRICTS, monthsEnding, seoulDay, type Apartment } from './market.ts';
import { statusOf, compactName, type Notice, type Lease, type Cost } from './housing.ts';
import { median } from './insights.ts';
const demo = snapshot.kind === 'fixture';
const load = (name: string) => JSON.parse(gunzipSync(readFileSync('.data/' + name + '.gz')).toString());
const info = demo
  ? { day: seoulDay(snapshot.collectedAt), sources: {} }
  : JSON.parse(readFileSync('.data/housing-status.json', 'utf8'));
export const today: string = info.day;
export const checked = (source: string) =>
  info.sources[source] ? seoulDay(info.sources[source].checkedAt) : today;
const sample = {
  id: '11710-rental',
  district: '11710' as const,
  neighborhood: '가락동',
  name: '임대예시',
  lot: '5',
  date: '2026-10-20',
  area: '84.95',
  floor: 3,
  deposit: 55000,
  rent: 0,
  kind: '전세',
  renewal: '신규',
};
const rows: Lease[] = demo
  ? [sample, { ...sample, kind: '월세', deposit: 10000, rent: 130 }]
  : load('leases');
export const rentals = Map.groupBy(rows, (r) => r.id);
export const sales = new Map(catalog.apartments.map((a) => [a.id, a]));
export const directory = [...catalog.apartments];
for (const [id, [r]] of rentals) {
  if (!sales.has(id))
    directory.push({
      id,
      district: r.district,
      name: r.name,
      neighborhood: r.neighborhood,
      lot: r.lot,
      latest: r.date,
      areas: [],
      defaultArea: '',
      count: 0,
    });
}
const raw: Notice[] = demo
  ? [
      {
        id: '2026000011',
        manage: '1',
        name: '예시 분양',
        kind: '일반분양',
        address: '서울특별시 송파구 가락동 1',
        posted: '2026-12-01',
        start: '2026-12-10',
        end: '2026-12-15',
        announcement: '2026-12-22',
        count: 10,
        url: 'https://www.applyhome.co.kr/',
        models: [{ HOUSE_TY: '084.9500A', LTTOT_TOP_AMOUNT: '110000', SUPLY_HSHLDCO: 10 }],
        scores: [],
        rates: [],
      },
    ]
  : load('notices');
export const listings = raw
  .map((n) => ({ ...n, status: statusOf(n, today) }))
  .sort((a, b) => b.posted.localeCompare(a.posted));
export const active = listings
  .filter((n) => ['접수 중', '접수 예정'].includes(n.status))
  .sort((a, b) => a.start.localeCompare(b.start));
export const costs: Cost[] = demo ? [] : load('fees').costs;
export const perMeter = (c: Cost) => Math.round(c.total / c.area);
const locationKey = (district: string, dong: string, name: string) =>
  [district, dong, compactName(name)].join('|');
const grouped = Map.groupBy(directory, (a) => locationKey(DISTRICTS[a.district], a.neighborhood, a.name));
export const bills = new Map<string, Cost[]>();
for (const c of costs) {
  const options = grouped.get(locationKey(c.district, c.neighborhood, c.name)) ?? [];
  const matches = options.filter((a) => a.lot === c.lot);
  if (matches.length !== 1) continue;
  const id = matches[0].id;
  const history = bills.get(id) ?? [];
  history.push(c);
  bills.set(id, history);
}
for (const history of bills.values()) history.sort((a, b) => b.month.localeCompare(a.month));
export function peers(c: Cost) {
  const values = costs
    .filter(
      (b) =>
        b.month === c.month &&
        b.code !== c.code &&
        b.district === c.district &&
        b.heat === c.heat &&
        Math.abs(b.units / c.units - 1) <= 0.3,
    )
    .map(perMeter);
  return values.length >= 5 ? median(values.sort((a, b) => a - b)) : null;
}
export function relatedNotices(a: Apartment) {
  return listings.filter(
    (n) =>
      n.address.includes(DISTRICTS[a.district] + ' ' + a.neighborhood + ' ') &&
      compactName(n.name) === compactName(a.name) &&
      n.address.split(' ').some((s) => s.replace(/번지$/, '') === a.lot),
  );
}
export function comparable(n: Notice, ty: string) {
  const area = /^(\d+)\./.exec(ty);
  if (!area) return [];
  const start = monthsEnding(n.posted.slice(0, 7), 13)[0];
  return catalog.apartments
    .filter((a) => n.address.includes(DISTRICTS[a.district] + ' ' + a.neighborhood + ' '))
    .flatMap((a) =>
      a.areas
        .filter((x) => Math.floor(+x.area) === Number(area[1]))
        .flatMap((x) =>
          x.trades
            .filter((t) => t.date.slice(0, 7) >= start && t.date.slice(0, 7) < n.posted.slice(0, 7))
            .map((t) => ({ id: a.id, name: a.name, price: t.price })),
        ),
    );
}
export const monthlyShare = (() => {
  let count = 0,
    monthly = 0;
  const from = monthsEnding(today.slice(0, 7), 4)[0];
  for (const r of rows)
    if (r.date.slice(0, 7) >= from && r.date.slice(0, 7) < today.slice(0, 7)) {
      count++;
      if (r.kind === '월세') monthly++;
    }
  return count ? ((100 * monthly) / count).toFixed(1) + '%' : '자료 부족';
})();
