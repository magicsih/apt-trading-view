import test from 'node:test';
import assert from 'node:assert/strict';
import { dateText, statusOf, amount, rentRecord } from '../src/lib/housing.ts';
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
