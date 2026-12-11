import assert from 'node:assert/strict';
import { test } from 'node:test';
import { rankDistricts, rankDistrictActivity } from '../src/lib/rankings.ts';

test('표시하는 수치가 같으면 공동 순위로 처리하고 비교할 수 없는 구는 순위에 넣지 않는다', () => {
  const ranked = rankDistricts([
    { code: '11710', value: 5.04 }, { code: '11680', value: 5.01 },
    { code: '11650', value: -2.4 }, { code: '11110', value: null },
  ], 1);
  assert.deepEqual(ranked, [
    { code: '11680', value: 5, rank: 1 }, { code: '11710', value: 5, rank: 1 },
    { code: '11650', value: -2.4, rank: 3 },
  ]);
});

test('거래량 순위는 직전 기간 순위와의 이동 및 비교 자료가 없는 구를 표시한다', () => {
  const activity = rankDistrictActivity([
    { code: '11710', recent: 450, prior: 550 }, { code: '11680', recent: 850, prior: 400 },
    { code: '11650', recent: 700, prior: 0 }, { code: '11110', recent: 0, prior: 100 },
  ]);
  assert.deepEqual(activity.map(({ code, rank, movement }) => [code, rank, movement]), [
    ['11680', 1, 1], ['11650', 2, null], ['11710', 3, -2], ['11110', 4, -1],
  ]);
});
