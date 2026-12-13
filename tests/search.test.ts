import test from 'node:test';
import assert from 'node:assert/strict';
import { areaDetail, marketStats, pageDate } from '../src/lib/search.ts';
test('면적별 계약이 10건 이상인 경우만 상세 페이지 생성', () => {
  assert.equal(areaDetail(9), false);
  assert.equal(areaDetail(10), true);
});
test('거래가 없는 달과 중위가 계산', () => {
  assert.equal(marketStats([]).price, null);
  assert.deepEqual(marketStats([{ price: 300 }, { price: 100 }]), {
    count: 2,
    price: 200,
  });
});
test('변경되지 않은 페이지는 최종 변경일 유지', () => {
  const prev = { hash: 'x', date: '2026-12-01' };
  assert.equal(pageDate(prev, 'x', '2026-12-13'), prev.date);
  assert.equal(pageDate(prev, 'z', '2026-12-13'), '2026-12-13');
});
