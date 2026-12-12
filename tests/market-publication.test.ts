import assert from 'node:assert/strict';
import { test } from 'node:test';
import { deploymentDecision, readPublishedMarket } from '../src/lib/market-publication.ts';

const source = 'a'.repeat(40);
const digest = 'b'.repeat(64);

test('예약은 현재 공개 코드와 일치하고 자료 또는 집계가 달라졌을 때만 배포한다', () => {
  assert.equal(deploymentDecision(true, null, source, digest), 'waiting-for-code-release');
  assert.equal(deploymentDecision(true, { sourceSha: 'c'.repeat(40), digest }, source, digest), 'waiting-for-code-release');
  assert.equal(deploymentDecision(true, { sourceSha: source, digest }, source, digest), 'unchanged');
  assert.equal(deploymentDecision(true, { sourceSha: source, digest: 'd'.repeat(64) }, source, digest), 'publish');
  assert.equal(deploymentDecision(false, null, source, digest), 'publish');
});

test('공개 상태 확인은 응답이 없거나 잘못된 경우 자동 배포에 사용할 수 없다', async () => {
  const site = 'https://apt.seorilabs.com/';
  assert.equal(await readPublishedMarket(site, '1.2', async () => new Response(null, { status: 404 })), null);
  await assert.rejects(readPublishedMarket(site, '1.2', async () => Response.json({ sourceSha: source })), /형식 오류/);
  assert.deepEqual(await readPublishedMarket(site, '1.2', async (input) => {
    assert.equal(String(input), 'https://apt.seorilabs.com/market-status.json?run=1.2');
    return Response.json({ sourceSha: source, digest });
  }), { sourceSha: source, digest });
});
