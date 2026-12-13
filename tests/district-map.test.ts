import { formatPercent } from '../src/lib/insights.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mapIndex, validateShapes, scales } from '../src/lib/district-map.ts';
import shapes from '../src/lib/seoul-gu.json' with { type: 'json' };

test('구별 지도는 25개 코드와 이름이 모두 일치해야 한다', () => {
  validateShapes(shapes);
  assert.throws(() => validateShapes(shapes.slice(1)));
  assert.throws(() => validateShapes([shapes[1], ...shapes.slice(1)]));
  assert.throws(() => validateShapes([{...shapes[0], name:'중복구'}, ...shapes.slice(1)]));
});
test('자료 없음과 0을 구분하고 동률은 같은 색으로 표시한다', () => {
  for (const metric of ['price','count','change'] as const) {
    assert.equal(mapIndex(metric,null), -1);
    assert.equal(scales[metric].colors.length,5);
  }
  assert.equal(mapIndex('count',0),0);
  assert.deepEqual([-5,-1,-0.9,0,0.9,1,5].map(v=>mapIndex('change',v)),[0,1,2,2,2,3,4]);
  assert.equal(mapIndex('price',100000),2);
  assert.equal(mapIndex('price',99999),1);
});

test('표와 지도에서 반올림한 0에는 부호를 붙이지 않는다', () => {
  assert.deepEqual([-0.04, -0, 0.04, 0.12, null].map(formatPercent), ['0.0%', '0.0%', '0.0%', '+0.1%', '표본 부족']);
});
