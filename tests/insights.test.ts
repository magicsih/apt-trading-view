import assert from 'node:assert/strict';
import { test } from 'node:test';
import { annualMarket, budgetMatches, compareArea, maturePeriods, observationChanges } from '../src/lib/insights.ts';
import { fixtureSnapshot } from '../src/lib/fixture.ts';
import { type Trade } from '../src/lib/market.ts';

const t: Trade = { apartmentId: '11710-a', name: '테스트단지', neighborhood: '가락동', lot: '1', area: '84.91', date: '2026-10-01', price: 100000, floor: 5, type: 'brokered', cancelled: false };
const periods = maturePeriods('2026-12-11');

test('비교는 신고 기간이 지난 월부터 시작하고 전년과 같은 달을 찾는다', () => {
  assert.deepEqual(periods, { recent: ['2026-08', '2026-09', '2026-10'], prior: ['2026-05', '2026-06', '2026-07'], yearAgo: ['2025-08', '2025-09', '2025-10'] });
  assert.equal(maturePeriods('2026-11-30').recent.at(-1), '2026-10');
  assert.equal(maturePeriods('2026-11-29').recent.at(-1), '2026-09');
});

test('연도별 통계는 빈 달이 있는 연도를 제외하고 올해 누계를 전년 같은 달과 비교한다', () => {
  const rows: Trade[] = [{ ...t, date: '2023-12-01' }];
  for (const year of [2024, 2025]) {
    for (const month of Array.from({ length: 12 }, (_, index) => String(index + 1).padStart(2, '0'))) {
      rows.push({ ...t, date: `${year}-${month}-01`, price: year === 2024 ? 90000 : 100000 });
    }
  }
  rows.push({ ...t, date: '2026-01-01', price: 105000 }, { ...t, date: '2026-02-01', price: 110000 },
    { ...t, date: '2026-02-03', area: '59.97', price: 70000 }, { ...t, date: '2026-02-04', cancelled: true },
    { ...t, date: '2026-03-01' });
  const report = annualMarket(rows, '2026-04-10', '2026-02');
  assert.deepEqual(report.completed.map(({ year, count, median84, change }) => [year, count, median84, change]), [
    [2024, 12, 90000, null], [2025, 12, 100000, 0],
  ]);
  assert.deepEqual(report.yearToDate, { year: 2026, through: 2, count: 3, previousCount: 2, change: 50 });
  assert.equal(annualMarket(rows, '2026-01-10', '2025-11').yearToDate, null);
  assert.equal(annualMarket(rows.filter(({ date }) => date !== '2025-01-01'), '2026-04-10', '2026-02').yearToDate?.previousCount, null);
});

test('같은 단지·같은 전용면적을 비교하고 한 단지에 같은 비중을 둔다', () => {
  const rows: Trade[] = [];
  for (const [id, area, price, count] of [['11710-a', '84.91', 110000, 3], ['11710-a', '84.92', 130000, 6], ['11710-b', '84.91', 90000, 3], ['11710-c', '84.99', 150000, 2]] as const) {
    rows.push(...Array.from({ length: count }, () => ({ ...t, apartmentId: id, area, price })));
    rows.push(...Array.from({ length: 3 }, () => ({ ...t, apartmentId: id, area, price: 100000, date: '2026-07-03' })));
  }
  rows.push({ ...t, price: 900000, cancelled: true });
  const result = compareArea(rows, periods, 84, 2);
  assert.equal(result.candidates, 3);
  assert.equal(result.matched, 2);
  assert.equal(result.recent.count, 14);
  assert.equal(result.change?.toFixed(1), '5.0');
  assert.deepEqual(result.direction, { up: 1, flat: 0, down: 1 });
  assert.equal(compareArea(rows, periods, 84, 3).change, null);
});

test('예산 검색은 유효한 계약을 단지별 최신 건으로 보여준다', () => {
  const items = [t, { ...t, date: '2026-10-04', price: 110000 }, { ...t, date: '2026-10-03', price: 95000 }, { ...t, area: '59.99', date: '2026-10-05' }, { ...t, date: '2026-10-06', price: 90000, cancelled: true }];
  const matches = budgetMatches(items, periods.recent, 84, 100000, '11710');
  assert.deepEqual(matches.map(({ date, price }) => [date, price]), [['2026-10-03', 95000]]);
  assert.equal(budgetMatches(items, periods.recent, 84, 100000, '11740').length, 0);
});

test('예산 검색은 계약가가 높은 단지부터 표시해 예산을 올리면 새로 포함된 단지가 위로 온다', () => {
  const cheaper = { ...t, price: 85000, date: '2026-10-20' };
  const closer = { ...t, apartmentId: '11710-b', price: 95000, date: '2026-10-10' };
  const above = { ...t, apartmentId: '11710-c', price: 110000 };
  const items = [cheaper, closer, above];
  assert.deepEqual(budgetMatches(items, periods.recent, 84, 100000), [closer, cheaper]);
  assert.deepEqual(budgetMatches(items, periods.recent, 84, 120000), [above, closer, cheaper]);
});

test('관측일 비교는 공통 계약월에 대해서만 유효 건수의 순증감을 집계한다', () => {
  const before = fixtureSnapshot('2026-11-30T13:40:00.000Z');
  const after = fixtureSnapshot('2026-12-07T13:40:00.000Z');
  before.partitions = [{ district: '11710', month: '2026-10', fetchedAt: before.collectedAt, rows: [t], unmatched: 0 }];
  after.partitions = [{ ...before.partitions[0], rows: [{ ...t, cancelled: true }] }, { ...before.partitions[0], month: '2026-11', rows: [{ ...t, date: '2026-11-01' }] }];
  assert.deepEqual(observationChanges(before, after), [{ month: '2026-10', before: 1, after: 0 }]);
});
