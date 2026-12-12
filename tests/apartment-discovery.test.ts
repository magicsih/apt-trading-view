import assert from 'node:assert/strict';
import { test } from 'node:test';
import { rankApartments } from '../src/lib/apartment-rankings.ts';
import { maturePeriods } from '../src/lib/insights.ts';
import { searchApartments, type SearchEntry } from '../src/lib/apartment-search.ts';
import type { Trade } from '../src/lib/market.ts';

const entry: SearchEntry = {
  id: '11710-a', name: '헬리오시티', district: '송파구', neighborhood: '가락동', lot: '913',
};

test('단지 이름, 띄어쓰기, 지역명과 지번을 검색하고 이름이 정확한 단지를 우선한다', () => {
  const entries = [
    { ...entry, id: '11710-b', name: '가락헬리오시티' },
    { ...entry, id: '11710-c', name: '헬리오시티팰리스', lot: '913-1' },
    entry,
  ];
  assert.deepEqual(searchApartments(entries, '헬리오 시티')?.map(({ id }) => id), ['11710-a', '11710-c', '11710-b']);
  assert.deepEqual(searchApartments(entries, '서울 송파구 헬리오시티아파트 실거래가')?.map(({ id }) => id), ['11710-a', '11710-c', '11710-b']);
  assert.deepEqual(searchApartments(entries, '가락동 913-1')?.map(({ id }) => id), ['11710-c']);
  assert.equal(searchApartments(entries, '서울시 아파트 실거래가'), null);
  assert.equal(searchApartments(entries, '서울 아파트 실거래'), null);
  assert.equal(searchApartments(entries, '서울 매매아파트'), null);
});

test('지번 913은 169-13이나 913-1과 섞이지 않고 번지 표기와 산 지번을 허용한다', () => {
  const entries = [
    { ...entry, id: '11710-b', name: '주성파크빌', lot: '169-13' },
    { ...entry, id: '11710-c', name: '비교 단지 913-1', lot: '913-1' },
    { ...entry, id: '11710-d', name: '현대14차', lot: '산12-3' },
    entry,
  ];
  assert.deepEqual(searchApartments(entries, '송파구 가락동 913'), [entry]);
  assert.deepEqual(searchApartments(entries, '가락동 913번지'), [entry]);
  assert.deepEqual(searchApartments(entries, '가락동 169 - 13'), [entries[0]]);
  assert.deepEqual(searchApartments(entries, '가락동 산 12-3'), [entries[2]]);
  assert.deepEqual(searchApartments(entries, '송파구 현대 14'), [entries[2]]);
});

const trade: Trade = {
  apartmentId: '11710-a', name: '헬리오시티', neighborhood: '가락동', lot: '913', area: '84',
  date: '2026-09-03', price: 84000, floor: 5, type: 'brokered', cancelled: false,
};

test('단지 3.3㎡당 가격은 면적대별 중위값, 거래량은 유효 계약 건수로 계산한다', () => {
  const trades = [
    trade, { ...trade, price: 92400 }, { ...trade, price: 75600, date: '2025-11-03' },
    { ...trade, price: 990000, cancelled: true },
    { ...trade, price: 990000, date: '2025-10-01' },
    { ...trade, apartmentId: '11710-b', price: 990000 },
    { ...trade, apartmentId: '11710-b', area: '59' },
  ];
  const rankings = rankApartments(trades, maturePeriods('2026-12-11'));
  assert.deepEqual(rankings.bands[0].unitPrice.map(({ id, value, sample, rank }) => [id, value, sample, rank]), [
    ['11710-a', 3300, 3, 1],
  ]);
  assert.equal(rankings.bands[1].unitPrice.length, 0);
  assert.deepEqual(rankings.volume.map(({ id, value, rank }) => [id, value, rank]), [
    ['11710-a', 2, 1], ['11710-b', 2, 1],
  ]);
});

test('단지별 가격 상승·하락은 두 기간에 세 건 이상인 같은 면적으로 계산한다', () => {
  const groups = [
    ['11710-a', '84', 92400], ['11710-b', '84', 67200],
    ['11710-c', '84.6', 140000],
  ] as const;
  const trades = groups.flatMap(([apartmentId, area, price]) => [
    ...Array.from({ length: 3 }, () => ({ ...trade, apartmentId, area, price })),
    ...Array.from({ length: 3 }, () => ({ ...trade, apartmentId, area: apartmentId === '11710-c' ? '84.7' : area, date: '2026-07-03' })),
  ]);
  const [band84] = rankApartments(trades, maturePeriods('2026-12-11')).bands;
  assert.deepEqual(band84.risers.map(({ id, value }) => [id, value]), [['11710-a', 10]]);
  assert.deepEqual(band84.fallers.map(({ id, value }) => [id, value]), [['11710-b', -20]]);
});
