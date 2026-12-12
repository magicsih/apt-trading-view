import { directory, rentals, bills, listings, perMeter, comparable, today } from './housing-data.ts';
import { amount } from './housing.ts';
import { DISTRICTS, monthsEnding } from './market.ts';
import { median, maturePeriods } from './insights.ts';
import { sitePath } from './site-path.ts';

type Score = { name: string; url: string; value: number; detail: string };
const boards = new Map<string, Score[]>();
const periods = maturePeriods(today);
export const period = periods.recent.join(', ');
const mid = (numbers: number[]) => median(numbers.sort((a, b) => a - b));
function add(title: string, score: Score) {
  if (!Number.isFinite(score.value)) return;
  if (!boards.has(title)) boards.set(title, []);
  boards.get(title)!.push(score);
}
const current = [...bills.values()]
  .map((h) => h[0].month)
  .sort()
  .at(-1);
export const billMonth = current;
for (const apt of directory) {
  const name = DISTRICTS[apt.district] + ' ' + apt.name,
    url = sitePath(`/apt/${apt.id}/`);
  const rows = rentals.get(apt.id) ?? [];
  const recent = rows.filter((r) => periods.recent.includes(r.date.slice(0, 7)));
  const monthly = recent.filter((r) => r.kind === '월세');
  if (recent.length >= 3) {
    const detail = recent.length + '건';
    add('전월세 계약 건수', { name, url, value: recent.length, detail: '건' });
    add('월세 비중', { name, url, value: (100 * monthly.length) / recent.length, detail: '% · ' + detail });
    const known = recent.filter((r) => ['갱신', '신규'].includes(r.renewal));
    if (known.length >= 3)
      add('갱신 계약 비중', {
        name,
        url,
        value: (100 * known.filter((r) => r.renewal === '갱신').length) / known.length,
        detail: '% · 신규·갱신 확인 ' + known.length + '건',
      });
  }
  for (const [area, group] of Map.groupBy(
    recent.filter((r) => r.kind === '전세'),
    (r) => r.area,
  )) {
    if (group.length < 3) continue;
    const price = mid(group.map((r) => r.deposit));
    const past = rows.filter(
      (r) => r.kind === '전세' && r.area === area && periods.prior.includes(r.date.slice(0, 7)),
    );
    const trades =
      apt.areas
        .find((x) => x.area === area)
        ?.trades.filter((t) => periods.recent.includes(t.date.slice(0, 7))) ?? [];
    const detail = '% · ' + area + '㎡ · 전세 ' + group.length + '건';
    if (trades.length >= 3)
      add('전세가율', {
        name,
        url,
        value: (price * 100) / mid(trades.map((t) => t.price)),
        detail: detail + ' · 매매 ' + trades.length + '건',
      });
    if (past.length >= 3) {
      const change = (price / mid(past.map((r) => r.deposit)) - 1) * 100;
      if (change) add(change > 0 ? '전세 상승률' : '전세 하락률', { name, url, value: change, detail });
    }
  }
  for (const [bucket, group] of Map.groupBy(monthly, (r) =>
    [5000, 10000, 30000, Infinity].findIndex((v) => r.deposit < v),
  )) {
    const same = group.filter((r) => Math.floor(+r.area) === 84);
    if (same.length >= 3)
      add('84㎡대 월세 · 보증금 ' + ['5천만 미만', '5천만~1억 미만', '1억~3억 미만', '3억 이상'][bucket], {
        name,
        url,
        value: mid(same.map((r) => r.rent)),
        detail: '만원 · ' + same.length + '건',
      });
  }
  const history = bills.get(apt.id);
  if (!history || history[0].month !== current) continue;
  const c = history[0];
  add('㎡당 공용관리비', { name, url, value: perMeter(c), detail: '원' });
  for (const item of ['경비비', '청소비'])
    add(item + ' 비중', { name, url, value: (100 * c.items[item]) / c.total, detail: '%' });
  const old = history.find((h) => h.month === monthsEnding(c.month, 13)[0]);
  if (old)
    add('관리비 전년 동월 대비', { name, url, value: 100 * (perMeter(c) / perMeter(old) - 1), detail: '%' });
}
for (const n of listings) {
  const url = sitePath(`/subscriptions/${n.id}/`),
    name = n.name;
  add(n.kind + ' 공급 규모', { name, url, value: n.count, detail: '세대' });
  for (const r of n.rates) {
    const value = amount(r.CMPET_RATE);
    if (value !== null)
      add(n.kind + ' 경쟁률', {
        name,
        url,
        value,
        detail:
          ' 대 1 · ' +
          r.HOUSE_TY +
          ' ' +
          (r.RESIDE_SENM ?? '') +
          (r.SUBSCRPT_RANK_CODE ? ' ' + r.SUBSCRPT_RANK_CODE + '순위' : ''),
      });
  }
  for (const r of n.scores) {
    const value = amount(r.LWET_SCORE);
    if (value !== null)
      add(n.kind + ' 최저 당첨 가점', {
        name,
        url,
        value,
        detail: '점 · ' + r.HOUSE_TY + ' ' + r.RESIDE_SENM,
      });
  }
  for (const m of n.models) {
    const price = amount(m.LTTOT_TOP_AMOUNT);
    const nearby = comparable(n, String(m.HOUSE_TY));
    if (price && nearby.length >= 3)
      add(n.kind + ' 주변 매매 중위가 − 분양 최고금액', {
        name,
        url,
        value: mid(nearby.map((t) => t.price)) - price,
        detail: '만원 · ' + m.HOUSE_TY + ' · ' + nearby.length + '건',
      });
  }
}
export const rankings = [...boards].map(([title, list]) => ({
  title,
  list: list.sort((a, b) => (title === '전세 하락률' ? a.value - b.value : b.value - a.value)).slice(0, 10),
}));
