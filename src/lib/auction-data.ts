import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { matchingApartments } from './onbid.ts';
import { snapshot, catalog } from './catalog.ts';
import { type Bid, normalize, upcoming, koreaTime, dateOf, moment, outcome } from './onbid.ts';
import { monthsEnding, type Apartment } from './market.ts';
import { maturePeriods, median } from './insights.ts';
import { sitePath } from './site-path.ts';

const fixture = snapshot.kind === 'fixture';
const file = (source: string): Bid[] =>
  JSON.parse(gunzipSync(readFileSync('.data/' + source + '.gz')).toString());
const info = fixture ? null : JSON.parse(readFileSync('.data/housing-status.json', 'utf8'));
export const asOf = (source: string) => koreaTime(info?.sources[source].checkedAt ?? snapshot.collectedAt);
export const now = koreaTime(info?.generatedAt ?? info?.sources.openBids.checkedAt ?? snapshot.collectedAt);
const sample = {
  cltrMngNo: '2026-00001-001',
  pbctCdtnNo: 123,
  cltrUsgSclsCtgrNm: '아파트',
  dspsMthodNm: '매각',
  onbidCltrNm: '서울특별시 송파구 가락동 1 예시 송파구 1단지',
  cltrBidBgngDt: '202612101000',
  cltrBidEndDt: '202612142000',
  pbctStatNm: '입찰중',
  apslEvlAmt: 1000000000,
  lowstBidPrcIndctCont: '950000000',
  bldSqms: 84.95,
  alcYn: 'N',
  totalamtUnpcDivNm: '총액',
};
const schedule = fixture ? [normalize(sample, false)!] : file('openBids');
export const history = (
  fixture
    ? [
        normalize(
          {
            ...sample,
            cltrMngNo: '2026-00002-001',
            pbctStatNm: '낙찰',
            cltrOpbdDt: '202612051000',
            scfbAmt: 951000000,
            vldBddrNope: 3,
          },
          true,
        )!,
      ]
    : file('bidResults')
).sort((a, b) => b.end.localeCompare(a.end));
const closed = new Set(history.map((b) => b.id + ':' + b.key));
const available = schedule.filter((b) => !closed.has(b.id + ':' + b.key));
export const current = upcoming(available, now);
export const phase = (b: Bid) => (b.start > now ? '입찰 예정' : '입찰 중');
export const urlFor = (b: Bid) => sitePath(`/auctions/${b.id}/`);
export const money = (n: number | null) => (n === null ? '미공개' : n.toLocaleString('ko-KR') + '원');
export const percent = (n: number | null) => (n === null ? '–' : n.toFixed(1) + '%');
const byLot = Map.groupBy(catalog.apartments, (a) => [a.district, a.neighborhood, a.lot].join('|'));
const last = maturePeriods(dateOf(now)).recent[2];
export const months = monthsEnding(last, 12);
function findApartment(b: Bid) {
  const options = byLot.get([b.district, b.dong, b.lot].join('|')) ?? [];
  return matchingApartments(options, b.area);
}
function compare(b: Bid, aliases: Apartment[]) {
  if (!aliases.length || b.limited || !b.comparable || !b.minimum || !b.area) return;
  const matches = aliases.flatMap((a) => a.areas.filter((x) => Math.abs(Number(x.area) - b.area!) < 0.001));
  if (new Set(matches.map((x) => Number(x.area))).size !== 1) return;
  const trades = matches.flatMap((m) => m.trades.filter((t) => months.includes(t.date.slice(0, 7))));
  if (trades.length < 3) return;
  const price = median(trades.map((t) => t.price * 10000).sort((x, y) => x - y));
  return { price, count: trades.length, gap: (100 * (price - b.minimum)) / price };
}
const byId = Map.groupBy(history, (b) => b.id);
const pending = Map.groupBy(
  available.filter((b) => b.end > now),
  (b) => b.id,
);
const open = new Map(current.map((b) => [b.id, b]));
export const properties = [...new Set([...current, ...history].map((b) => b.id))].map((id) => {
  const records = byId.get(id) ?? [];
  const bid = open.get(id);
  const item = bid ?? records[0];
  const aliases = findApartment(item);
  const apt = aliases[0];
  return {
    item,
    apt,
    aliases,
    records,
    bid,
    comparison: bid ? compare(bid, aliases) : undefined,
    future: bid
      ? (pending.get(id) ?? [])
          .filter((b) => b.key !== bid.key && b.start >= bid.end)
          .sort((a, b) => a.end.localeCompare(b.end))
      : [],
  };
});
export const forApt = Map.groupBy(
  properties.flatMap((p) => p.aliases.map((a) => ({ item: p.item, bid: p.bid, id: a.id }))),
  (p) => p.id,
);
export const active = properties.filter((p) => p.bid);
export const ending = current.filter(
  (b) => Date.parse(dateOf(b.end)) - Date.parse(dateOf(now)) < 7 * 86400000,
);
export const recent = history.filter(
  (b) => b.end.slice(0, 6) >= monthsEnding(dateOf(now).slice(0, 7), 12)[0].replace('-', ''),
);
export const trend = monthsEnding(dateOf(now).slice(0, 7), 12).map((month) => ({
  month,
  ...outcome(recent.filter((b) => dateOf(b.end).startsWith(month))),
}));
export const updated =
  '목록 ' + moment(asOf('openBids')) + ' · 결과 ' + moment(asOf('bidResults')) + ' 확인 (한국 시간)';
