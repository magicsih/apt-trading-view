import { createHash } from 'node:crypto';
import { directory, rentals, listings } from './housing-data.ts';
import { catalog, snapshot } from './catalog.ts';
import { DISTRICTS, districtCodes, monthsEnding, formatPrice, seoulDay, type Apartment } from './market.ts';
import { marketStats } from './search.ts';
import { maturePeriods, median } from './insights.ts';
import { pricePer33 } from './apartment-rankings.ts';
import { amount } from './housing.ts';
import { noteMonth, renderNote, reportNotes } from './report-notes.ts';
import { sitePath } from './site-path.ts';

export const last = maturePeriods(seoulDay(snapshot.collectedAt)).recent[2];
export const months = monthsEnding(last, 12);
export const period = months[0] + ' ~ ' + last;
export const price = (value: number | null) =>
  value === null ? '자료 없음' : formatPrice(Math.round(value)) + '원';
export const aptLink = (a: Apartment) => sitePath(`/apt/${a.id}/`);
export const areaLink = (a: Apartment, area: string) => sitePath(`/apt/${a.id}/${area}/`);
const key = (a: Apartment) =>
  a.district + '-' + createHash('sha256').update(a.neighborhood).digest('hex').slice(0, 12);
const districts = Map.groupBy(directory, (a) => a.district);
export const towns = [...Map.groupBy(directory, key)].flatMap(([slug, all]) => {
  const a = all[0];
  if (!a.neighborhood || all.length < 2 || all.reduce((n, x) => n + x.count, 0) < 10) return [];
  return [
    {
      slug,
      all,
      district: a.district,
      name: a.neighborhood,
      url: sitePath(`/town/${slug}/`),
    },
  ];
});
const byTown = new Map(towns.map((t) => [t.slug, t]));
export const townFor = (a: Apartment) => byTown.get(key(a));
const inYear = (r: { date: string }) => months.includes(r.date.slice(0, 7));
const annual = catalog.apartments.flatMap((a) =>
  a.areas.flatMap(({ area, trades }) => {
    const rows = trades.filter(inYear);
    if (!rows.length) return [];
    const sale = marketStats(rows).price!;
    return [{ a, area, rows, sale }];
  }),
);
const byApt = Map.groupBy(annual, (x) => x.a.id);
export function scores(all: Apartment[]) {
  const groups = all.flatMap((a) => byApt.get(a.id) ?? []);
  const eligible = groups.filter((g) => g.rows.length >= 3);
  const units = all
    .flatMap((a) => {
      const prices = (byApt.get(a.id) ?? []).flatMap((g) => g.rows.map((r) => pricePer33(r.price, g.area)));
      return prices.length < 3
        ? []
        : [
            {
              a,
              count: prices.length,
              value: Math.round(median(prices.sort((a, b) => a - b))),
            },
          ];
    })
    .sort((a, b) => b.value - a.value);
  return { groups, eligible, units };
}
export function regional(district: keyof typeof DISTRICTS) {
  const all = districts.get(district) ?? [];
  const { eligible, units } = scores(all);
  const ratios = eligible
    .flatMap((g) => {
      const leases = (rentals.get(g.a.id) ?? []).filter(
        (r) => r.kind === '전세' && r.area === g.area && inYear(r),
      );
      if (leases.length < 3) return [];
      const deposit = marketStats(leases.map((l) => ({ price: l.deposit }))).price!;
      return [
        {
          ...g,
          ratio: (deposit * 100) / g.sale,
          gap: g.sale - deposit,
          leases: leases.length,
        },
      ];
    })
    .sort((a, b) => b.ratio - a.ratio);
  const notices = listings
    .filter((n) => n.address.includes(DISTRICTS[district] + ' '))
    .flatMap((n) => {
      const rates = n.rates.flatMap((r) => {
        const v = amount(r.CMPET_RATE);
        return v === null ? [] : [v];
      });
      return rates.length ? [{ n, rate: Math.max(...rates) }] : [];
    })
    .sort((a, b) => b.rate - a.rate);
  const changes = eligible
    .flatMap((g) => {
      const first = g.rows.filter((r) => r.date.slice(0, 7) < months[6]);
      const second = g.rows.filter((r) => r.date.slice(0, 7) >= months[6]);
      if (first.length < 3 || second.length < 3) return [];
      const pct = 100 * (marketStats(second).price! / marketStats(first).price! - 1);
      return [{ ...g, pct }];
    })
    .sort((a, b) => a.pct - b.pct);
  return { units, ratios, notices, changes, eligible };
}
const valid = snapshot.partitions.flatMap((p) => p.rows.filter((r) => !r.cancelled));
const byMonth = Map.groupBy(valid, (r) => r.date.slice(0, 7));
export const reports = monthsEnding(last, 36)
  .flatMap((month) => {
    const rows = byMonth.get(month) ?? [];
    if (!rows.length) return [];
    const prior = byMonth.get(monthsEnding(month, 2)[0]) ?? [];
    const gu = Map.groupBy(rows, (r) => r.apartmentId.slice(0, 5));
    const regions = districtCodes
      .map((code) => {
        const local = gu.get(code) ?? [];
        return {
          code,
          count: local.length,
          band: marketStats(local.filter((r) => Math.floor(+r.area) === 84)),
        };
      })
      .sort((a, b) => b.count - a.count);
    return [
      {
        month,
        url: sitePath(`/reports/${month}/`),
        regions,
        prev: prior.length,
        // 해설 원고는 실제 자료를 설명하므로 견본 자료로 만든 빌드에는 싣지 않는다.
        note: snapshot.kind === 'live' ? renderNote(reportNotes[month] ?? [], noteMonth(rows, prior)) : [],
        ...marketStats(rows),
      },
    ];
  })
  .reverse();

export const comparisons = towns.flatMap((t) => {
  const pairs = [84, 59].flatMap((band) => {
    const rows = t.all
      .flatMap((a) => {
        const trades = (byApt.get(a.id) ?? [])
          .filter((g) => Math.floor(+g.area) === band)
          .flatMap((g) => g.rows);
        return trades.length >= 3 ? [{ a, ...marketStats(trades) }] : [];
      })
      .sort((a, b) => b.count - a.count || a.a.id.localeCompare(b.a.id));
    if (rows.length < 2 || rows[0].a.name === rows[1].a.name) return [];
    const pair = rows.slice(0, 2).sort((a, b) => a.a.id.localeCompare(b.a.id));
    const id = pair.map((r) => r.a.id).join('-') + '-' + band;
    return [{ id, t, band, pair, url: sitePath(`/compare/${id}/`) }];
  });
  return pairs;
});
