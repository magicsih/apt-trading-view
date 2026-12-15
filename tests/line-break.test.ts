import assert from 'node:assert/strict';
import { test } from 'node:test';
import { escapeHtml, keepNumbers } from '../src/lib/line-break.ts';

test('쉼표나 소수점이 든 숫자만 묶고 태그 속성은 그대로 둔다', () => {
  assert.equal(
    keepNumbers('<a href="/apt/84.71/">전용 84.71㎡</a> 2억 4,488만원, 3건'),
    '<a href="/apt/84.71/">전용 <span class="nobr">84.71</span>㎡</a> 2억 <span class="nobr">4,488</span>만원, 3건',
  );
});

test('해설 문장은 HTML로 해석되지 않게 바꾼 뒤 숫자를 묶는다', () => {
  assert.equal(keepNumbers(escapeHtml('<단지> & 1,282건')), '&lt;단지&gt; &amp; <span class="nobr">1,282</span>건');
});
