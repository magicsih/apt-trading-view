import test from 'node:test';
import assert from 'node:assert/strict';
import { leaseCells, leaseSummary } from '../src/lib/leases.ts';

const lease = (deposit: number, rent = 0, floor: number | null = 11, renewal = '갱신') => ({
  date: '2026-12-11',
  deposit,
  rent,
  floor,
  renewal,
});

test('전세 요약은 건수와 보증금 중위값을 표시한다', () => {
  assert.equal(leaseSummary([lease(50000), lease(30000), lease(41000)], false), '3건 · 보증금 중위값 4억 1,000만원');
});
test('월세 요약은 보증금과 월세의 중위값을 따로 계산한다', () => {
  assert.equal(
    leaseSummary([lease(10000, 44), lease(14000, 22), lease(12000, 10)], true),
    '3건 · 보증금 중위값 1억 2,000만원 · 월세 중위값 22만원',
  );
});
test('요약은 원본 순서를 바꾸지 않고 짝수 건의 중위값을 만원 단위로 반올림한다', () => {
  const rows = [lease(10001, 21), lease(10000, 20)];
  assert.equal(leaseSummary(rows, true), '2건 · 보증금 중위값 1억 1만원 · 월세 중위값 21만원');
  assert.deepEqual(rows.map((r) => r.deposit), [10001, 10000]);
});
test('조건에 맞는 계약이 없으면 안내한다', () => {
  assert.equal(leaseSummary([], true), '조건에 맞는 계약이 없습니다.');
});
test('표의 칸은 월세일 때만 월세를 넣고 빈 값은 줄표로 쓴다', () => {
  assert.deepEqual(leaseCells(lease(10000, 44), true), ['2026-12-11', '1억원', '44만원', '11', '갱신']);
  assert.deepEqual(leaseCells(lease(11800, 0, null, ''), false), ['2026-12-11', '1억 1,800만원', '–', '–']);
});
