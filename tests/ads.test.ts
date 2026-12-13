import test from 'node:test';
import assert from 'node:assert/strict';
import { manualSlot } from '../src/lib/ads.ts';
test('운영 빌드에 승인과 광고 단위가 모두 있어야 슬롯 활성화', () => {
  const cfg = { APT_ADS_ENABLED: '1', APT_AD_SLOT_HOME: '1234567890' };
  assert.equal(manualSlot('HOME', true, cfg), '1234567890');
  assert.equal(manualSlot('HOME', false, cfg), null);
  assert.equal(manualSlot('HOME', true, { ...cfg, APT_ADS_ENABLED: '0' }), null);
  assert.equal(manualSlot('REPORT', true, cfg), null);
  assert.equal(manualSlot('HOME', true, { ...cfg, APT_AD_SLOT_HOME: 'invalid' }), null);
});
test('매매 10건 미만의 단지는 설정이 있어도 제외', () => {
  const cfg = { APT_ADS_ENABLED: '1', APT_AD_SLOT_APARTMENT: '1234567890' };
  assert.equal(manualSlot('APARTMENT', true, cfg), null);
  assert.equal(manualSlot('APARTMENT', true, cfg, 9), null);
  assert.equal(manualSlot('APARTMENT', true, cfg, 10), '1234567890');
});
