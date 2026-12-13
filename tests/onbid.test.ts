import test from 'node:test';
import assert from 'node:assert/strict';
import { normalize, upcoming, outcome, pct, type Bid } from '../src/lib/onbid.ts';
const row = {
  cltrMngNo: '2026-12345-001',
  pbctCdtnNo: 123,
  cltrUsgSclsCtgrNm: '아파트',
  dspsMthodNm: '매각',
  onbidCltrNm: '서울특별시 송파구 가락동 913 헬리오시티 제101동 제2층 제203호',
  cltrBidBgngDt: '202612101000',
  cltrBidEndDt: '202612142000',
  pbctStatNm: '입찰준비중',
  apslEvlAmt: 1000000000,
  lowstBidPrcIndctCont: '950000000',
  bldSqms: 84.95,
};
test('공매 호수 제거, 지분은 비교 제외, 가격은 원 단위', () => {
  const item = normalize(row, false)!;
  assert.ok(!item.name.includes('203호'));
  assert.equal(item.minimum, 950000000);
  assert.equal(normalize({ ...row, onbidCltrNm: row.onbidCltrNm + ' 지분매각' }, false)?.limited, true);
  assert.equal(normalize({ ...row, batcBidYn: 'Y' }, false)?.limited, true);
  assert.equal(normalize({ ...row, dspsMthodNm: '임대' }, false), null);
});
test('마감 회차 제외 및 차기 최저가 중복 노출 방지', () => {
  const a = normalize(row, false)!;
  const later: Bid = { ...a, key: '2', start: '202612151000', end: '202612182000', minimum: 500000000 };
  assert.equal(upcoming([later, a], '202612121000')[0].minimum, a.minimum);
  assert.equal(upcoming([a, later], '202612142000')[0].key, '2');
  assert.equal(upcoming([a], '202612142000').length, 0);
});
test('낙찰률에서 미확정과 취소는 제외', () => {
  const a = normalize(row, false)!;
  assert.deepEqual(outcome(['낙찰', '유찰', '수의계약가능', '취소'].map((status) => ({ ...a, status }))), {
    sold: 1,
    failed: 1,
    rate: 50,
  });
  assert.equal(pct(1, 0), null);
});

import { matchingApartments } from '../src/lib/onbid.ts';
import type { Apartment } from '../src/lib/market.ts';
test('같은 지번의 괄호·공백 표기만 통합하고 다른 단지명과 면적은 제외', () => {
  const a = { name: '길음(푸르지오)', latest: '2026-10-03', areas: [{ area: '84.97' }] } as Apartment;
  assert.equal(matchingApartments([a, { ...a, name: '길음 푸르지오' }], 84.97).length, 2);
  assert.equal(matchingApartments([a, { ...a, name: '다른 단지' }], 84.97).length, 0);
  assert.equal(matchingApartments([a], 84.91).length, 0);
});

import { pendingBids } from '../src/lib/onbid.ts';
import { convert, openBids, results } from '../scripts/onbid.ts';
test('후속 회차에서도 취소와 중지, 마감을 제외한다', () => {
  const bid = normalize(row, false)!;
  const schedule = ['취소', '입찰중지', '입찰마감', '입찰준비중'].map((status) => ({ ...bid, status }));
  assert.deepEqual(pendingBids(schedule, '202612111000'), [bid]);
  assert.throws(() => convert([row, row], false), /중복/);
  assert.throws(() => convert([row, { ...row, cltrBidEndDt: null }], false), /범위/);
});
test('빈 목록과 과거 연도 누락은 기존 자료를 유지하고 2002년 빈 결과는 허용한다', async (t) => {
  for (const key of ['DATA_GO_KR_RlstCltrList2_AUTH', 'DATA_GO_KR_CltrBidRsltList2_AUTH']) {
    const original = process.env[key];
    process.env[key] = 'fixture';
    t.after(() => {
      if (original === undefined) delete process.env[key];
      else process.env[key] = original;
    });
  }
  const empty = { resultCode: '03' };
  const reply = t.mock.method(globalThis, 'fetch', async () => Response.json({ result: empty }));
  await assert.rejects(openBids(), /목록 없음/);
  reply.mock.mockImplementation(async () => Response.json({ header: empty }));
  await assert.rejects(openBids(), /목록 없음/);
  await assert.rejects(results('2026-12-13', [], true), /개찰 기록 누락 2003/);
  assert.equal(reply.mock.callCount(), 4);
});
