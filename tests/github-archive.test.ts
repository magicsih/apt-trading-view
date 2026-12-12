import assert from 'node:assert/strict';
import { test } from 'node:test';
import { githubReleases, githubMarketStore } from '../src/lib/github-archive.ts';

test('GitHub 보관소는 월별 초안에서 완료된 최신 관측만 읽는다', async () => {
  const request: typeof fetch = async (input, options) => {
    const url = new URL(String(input));
    assert.equal(new Headers(options?.headers).get('authorization'), 'Bearer test-token');
    if (url.pathname.endsWith('/releases')) return Response.json([
      { id: 3, draft: false, tag_name: 'apt-market-2027-01' },
      { id: 2, draft: true, tag_name: 'apt-market-2026-12' },
      { id: 1, draft: true, tag_name: 'apt-market-2026-11' },
    ]);
    if (url.pathname.endsWith('/releases/2/assets')) return Response.json([
      { id: 41, state: 'starter', name: 'observation.2026-12-12.1797070000000.10.1.json' },
      { id: 40, state: 'uploaded', name: 'observation.2026-12-11.1797000000000.9.1.json' },
    ]);
    assert.equal(url.pathname.endsWith('/releases/assets/40'), true);
    assert.equal(new Headers(options?.headers).get('accept'), 'application/octet-stream');
    return new Response('관측 기록');
  };
  const store = githubMarketStore(githubReleases('owner/repo', 'test-token', request), '10.1');
  assert.equal(Buffer.from((await store.getObservation())!).toString(), '관측 기록');
  assert.equal(await store.getObservation('2026-12-12'), null);
});

test('GitHub 보관소는 권한 오류를 빈 아카이브로 처리하지 않는다', async () => {
  const releases = githubReleases('owner/repo', 'test-token', async () => new Response(null, { status: 403 }));
  await assert.rejects(githubMarketStore(releases, '10.1').getObservation(), /HTTP 403/);
});
