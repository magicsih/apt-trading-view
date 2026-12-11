import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildCatalog, summarize, validateSnapshot, type Trade } from '../src/lib/market.ts';
import { fixtureSnapshot } from '../src/lib/fixture.ts';
import { createSeoulClient, fetchYear, normalizeRow, refreshSnapshot, parsePage, type FetchPage } from '../src/lib/seoul.ts';

const at = '2026-12-11T01:00:00.000Z';
const base: Trade = {
  apartmentId: '11710-100', name: '검수 아파트', neighborhood: '가락동', lot: '1', area: '84.95',
  date: '2026-10-13', price: 160000, floor: 8, type: 'brokered', cancelled: false,
};
const row = {
  CGG_CD: '11710', RCPT_YR: '2026', STDG_CD: '10700', STDG_NM: '가락동', LOTNO_SE: '1',
  MNO: '0001', SNO: '0000', BLDG_NM: '검수 아파트', BLDG_USG: '아파트', RGHT_SE: '',
  CTRT_DAY: '20261013', THING_AMT: '160,000', ARCH_AREA: ' 84.9500 ', FLR: 8, DCLR_SE: '중개거래', RTRCN_DAY: '',
};
const page = (rows: unknown[], total = rows.length) => ({ tbLnOpendataRtmsV: { RESULT: { CODE: 'INFO-000' }, list_total_count: total, row: rows } });

test('유효 거래로 월별 가격을 계산하고 빈 달을 보존한다', () => {
  const trades = [base, { ...base }, { ...base, price: 160003 },
    { ...base, price: 200000, area: '84.96' }, { ...base, price: 500000, cancelled: true }];
  const summary = summarize(trades.filter((trade) => trade.area === '84.95'), '2026-12', 3);
  assert.deepEqual(summary.map(({ month, median, count }) => [month, median, count]), [
    ['2026-10', 160000, 3], ['2026-11', null, 0], ['2026-12', null, 0],
  ]);
  assert.equal(summary[0].high, 160003);
  assert.equal(summarize([base, { ...base, price: 160001 }], '2026-10', 1)[0].median, 160000.5);
});

test('같은 이름이라도 지번과 법정동이 다르면 별도 단지다', () => {
  const first = normalizeRow(row, '11710')!.trade!;
  const second = normalizeRow({ ...row, STDG_CD: '11000', STDG_NM: '잠실동' }, '11710')!.trade!;
  assert.notEqual(first.apartmentId, second.apartmentId);
  assert.equal(normalizeRow({ ...row, MNO: 1, SNO: 0 }, '11710')!.trade!.apartmentId, first.apartmentId);
  const snapshot = fixtureSnapshot(at);
  snapshot.partitions = [{ district: '11710', month: '2026-10', rows: [first, second], fetchedAt: at, unmatched: 0 }];
  assert.equal(buildCatalog(snapshot).apartments.length, 2);
  assert.throws(() => validateSnapshot(snapshot, true), /실데이터/);
});

test('서울시 필드에서 아파트 매매와 해제를 확인하고 비대상·누락을 구분한다', () => {
  const trade = normalizeRow(row, '11710')!.trade!;
  assert.deepEqual({ ...trade, apartmentId: base.apartmentId }, base);
  assert.equal(normalizeRow({ ...row, BLDG_USG: '오피스텔' }, '11710'), null);
  assert.equal(normalizeRow({ ...row, RGHT_SE: '분양권' }, '11710'), null);
  assert.equal(normalizeRow({ ...row, RTRCN_DAY: '20261020' }, '11710')!.trade!.cancelled, true);
  assert.equal(normalizeRow({ ...row, BLDG_NM: '' }, '11710')!.trade, null);
  assert.throws(() => normalizeRow({ ...row, CTRT_DAY: '20261050' }, '11710'), /계약일/);
  assert.throws(() => parsePage({ RESULT: { CODE: 'INFO-100' } }, '11710', '2026'), /INFO-100/);
  assert.throws(() => parsePage(page([row]), '11740', '2026'), /자치구/);
});

test('모든 페이지를 수집하고 같은 값의 계약을 각각 보존한다', async () => {
  const part = { district: '11710' as const, month: '2026-10', fetchedAt: at, rows: [] as Trade[], unmatched: 0 };
  const partitions = new Map([['11710:2026-10', part]]);
  const fetchPage: FetchPage = async (_district, _year, start) => page(start === 1 ? Array(1000).fill(row) : [row], 1001);
  await fetchYear(fetchPage, '11710', '2026', partitions);
  assert.equal(part.rows.length, 1001);
  await assert.rejects(fetchYear(async () => page([row], 1001), '11710', '2026', partitions), /건수/);
});

test('갱신 실패는 이전에 검증한 스냅숏을 건드리지 않는다', async () => {
  const old = { ...fixtureSnapshot(at), kind: 'live' as const };
  const unchanged = structuredClone(old);
  await assert.rejects(refreshSnapshot(async () => { throw new Error('조회 실패'); }, old, 'recent', at), /조회 실패/);
  assert.deepEqual(old, unchanged);
  old.partitions.pop();
  assert.throws(() => validateSnapshot(old, true), /누락/);
});

test('공식 서버 경로에서 API 오류가 나도 자격증명이나 원본 요청을 노출하지 않는다', async () => {
  const key = 'test-secret';
  const client = createSeoulClient(key, async (input) => {
    assert.equal(new URL(String(input)).host, 'openapi.seoul.go.kr:8088');
    const url = new URL(String(input));
    assert.equal(url.pathname, `/${key}/json/tbLnOpendataRtmsV/1/5/2026/11710`);
    return new Response(null, { status: 403 });
  });
  await assert.rejects(client('11710', '2026', 1, 5), (error: Error) => /통신 실패/.test(error.message) && !error.message.includes(key));
});
