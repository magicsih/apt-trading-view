import { feeDue, seoul } from '../scripts/housing-sources.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import { dateText, statusOf, amount, rentRecord, billMatches } from '../src/lib/housing.ts';
test('공고별 날짜, 최고금액, 미발표와 접수 경계', () => {
  assert.equal(dateText('20261201'), '2026-12-01');
  assert.equal(amount('112,000'), 112000);
  assert.equal(amount('-'), null);
  assert.equal(
    statusOf({ start: '2026-12-01', end: '2026-12-03', announcement: '' }, '2026-12-03'),
    '접수 중',
  );
});
test('전세와 월세의 금액을 분리하고 지번 없는 거래를 건너뛴다', () => {
  const row = {
    BLDG_USG: '아파트',
    BLDG_NM: '예시',
    STDG_CD: '10200',
    STDG_NM: '예시동',
    MNO: '0001',
    SNO: '0000',
    LOTNO_SE: '1',
    RENT_AREA: 84.8,
    CTRT_DAY: '20260909',
    GRFE: '12000',
    RTFE: '70',
    RENT_SE: '월세',
  };
  assert.equal(rentRecord(row, '11710')?.rent, 70);
  assert.equal(rentRecord({ ...row, MNO: '' }, '11710'), null);
});

test('공용관리비는 구와 동 안에서 지번과 단지명이 모두 명확해야 연결', () => {
  const address = { name: '개봉건영', lot: '47-1', neighborhood: '개봉동' };
  assert.ok(billMatches({ ...address, lot: '47-1번지' }, '건영아파트', '47-1'));
  assert.ok(billMatches({ ...address, lot: '서울 구로구 개봉2동 47-1' }, '건영', '47-1'));
  assert.ok(!billMatches({ ...address, lot: '관리사무소' }, '건영', '47-1'));
  assert.ok(!billMatches({ ...address, lot: '47-10' }, '건영', '47-1'));
  assert.ok(!billMatches({ ...address, lot: '47-1' }, '건영2차', '47-1'));
  assert.ok(!billMatches({ ...address, lot: '오류동 47-1' }, '건영', '47-1'));
});

test('관리비 통신 실패는 다음 날, 미공개는 7일 뒤 재조회한다', () => {
  assert.equal(feeDue('2026-12-12', '2026-12-12', true), false);
  assert.equal(feeDue('2026-12-13', '2026-12-12', true), true);
  assert.equal(feeDue('2026-12-13', '2026-12-12', false), false);
  assert.equal(feeDue('2026-12-19', '2026-12-12', false), true);
});

test('서울시 신규 연도 0건 응답은 본문과 최상위 모두 허용한다', async (t) => {
  const original = process.env.APT_RENT_PRICE_API_KEY;
  process.env.APT_RENT_PRICE_API_KEY = 'fixture';
  t.after(() => {
    if (original === undefined) delete process.env.APT_RENT_PRICE_API_KEY;
    else process.env.APT_RENT_PRICE_API_KEY = original;
  });
  const empty = { RESULT: { CODE: 'INFO-200' } };
  const reply = t.mock.method(globalThis, 'fetch', async () => Response.json({ rent: empty }));
  assert.deepEqual(await seoul('rent'), []);
  reply.mock.mockImplementation(async () => Response.json(empty));
  assert.deepEqual(await seoul('rent'), []);
});
