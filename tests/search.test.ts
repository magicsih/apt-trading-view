import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { areaDetail, contentHash, marketStats, pageDate, robots } from '../src/lib/search.ts';
test('면적별 계약이 10건 이상인 경우만 상세 페이지 생성', () => {
  assert.equal(areaDetail(9), false);
  assert.equal(areaDetail(10), true);
});
test('색인에서 뺀 공개 페이지는 링크를 계속 따라가게 하고, 비공개 빌드는 모두 막는다', () => {
  assert.equal(robots(true, false), null);
  assert.equal(robots(true, true), 'noindex');
  assert.equal(robots(false, false), 'noindex, nofollow');
  assert.equal(robots(false, true), 'noindex, nofollow');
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
test('수집 시각만 달라진 본문은 수정으로 보지 않는다', () => {
  const page = (day: string, price = '1억원', status = '접수 중') =>
    `<p>${status}</p><small>서울시 전월세 · <time data-checked>${day}</time> 확인</small><b>${price}</b>`;
  const before = contentHash('단지', page('2026-12-15'));
  assert.equal(contentHash('단지', page('2026-12-16')), before);
  assert.notEqual(contentHash('단지', page('2026-12-16', '2억원')), before);
  assert.notEqual(contentHash('단지', page('2026-12-16', '1억원', '마감')), before);
  assert.notEqual(contentHash('다른 단지', page('2026-12-15')), before);
});
test('속성이 있는 수집 시각도 제외하고 계약일은 남긴다', () => {
  const stamp = (at: string) => `목록 <time data-checked datetime="${at}:00+09:00">${at.replace('T', ' ')}</time>`;
  assert.equal(contentHash('공매', stamp('2026-12-15T07:36')), contentHash('공매', stamp('2026-12-16T22:33')));
  assert.notEqual(
    contentHash('단지', '<time datetime="2026-12-01">2026-12-01</time>'),
    contentHash('단지', '<time datetime="2026-12-02">2026-12-02</time>'),
  );
});
test('수집 시각이 없는 본문은 이전 공개본과 같은 해시를 쓴다', () => {
  const main = '<h1>전용 84.95㎡</h1><script type="module" src="/_astro/a.js"></script><script>1</script>';
  const published = createHash('sha256')
    .update('제목' + '<h1>전용 84.95㎡</h1><script>1</script>')
    .digest('hex')
    .slice(0, 24);
  assert.equal(contentHash('제목', main), published);
});
