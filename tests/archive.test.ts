import assert from 'node:assert/strict';
import { test } from 'node:test';
import { archiveSnapshot, readObservation, snapshotDigest, type ArchiveStore } from '../src/lib/archive.ts';
import { fixtureSnapshot } from '../src/lib/fixture.ts';
import { r2Archive } from '../src/lib/r2-archive.ts';

function live(at = '2026-12-11T13:30:00.000Z') {
  return { ...fixtureSnapshot(at), kind: 'live' as const };
}

function memoryStore() {
  const objects = new Map<string, Uint8Array>();
  const store: ArchiveStore = { async get(key) { return objects.get(key) ?? null; }, async put(key, body) { objects.set(key, body); } };
  return { store, objects };
}

test('순서·수집 시각을 바꿔도 같은 거래이며 해제나 중복 건수는 해시가 달라진다', () => {
  const first = live();
  const same = live('2026-12-12T13:30:00.000Z');
  same.partitions.reverse();
  for (const part of same.partitions) part.rows.reverse();
  assert.equal(snapshotDigest(first), snapshotDigest(same));
  same.partitions[0].rows[0].cancelled = true;
  assert.notEqual(snapshotDigest(first), snapshotDigest(same));
});

test('R2는 관측 키를 인코딩하고 인증 실패를 자료 없음으로 처리하지 않는다', async () => {
  const key = 'market/v1/days/검증 #1.json';
  const store = r2Archive('a'.repeat(32), 'market-data', 'test-token', async (raw, options) => {
    const url = new URL(String(raw));
    assert.equal(url.hostname, 'api.cloudflare.com');
    assert.equal(url.pathname, '/client/v4/accounts/' + 'a'.repeat(32) + '/r2/buckets/market-data/objects/market/v1/days/' + encodeURIComponent('검증 #1.json'));
    assert.equal(options?.redirect, 'error');
    assert.equal(new Headers(options?.headers).get('Authorization'), 'Bearer test-token');
    return options?.method === 'GET' ? new Response(null, { status: 403 }) : Response.json({ success: true });
  });
  await assert.rejects(store.get(key), /HTTP 403/);
  await store.put(key, Buffer.from('{}'));
});

test('같은 데이터는 확인 기록만 추가하고 월 전환 시 해당 월에 자료를 남긴다', async () => {
  const { store, objects } = memoryStore();
  const first = await archiveSnapshot(store, live());
  const second = await archiveSnapshot(store, live('2026-12-12T13:30:00.000Z'));
  assert.equal(first.dataKey, second.dataKey);
  assert.equal(objects.has('market/v1/days/2026-12-12.json'), true);
  assert.equal([...objects.keys()].filter((key) => key.endsWith('.gz')).length, 2);
  const next = await archiveSnapshot(store, live('2027-01-12T13:30:00.000Z'));
  assert.notEqual(next.dataKey, second.dataKey);
  assert.equal(objects.has('market/v1/months/2026-12.json.gz'), true);
  assert.equal(objects.has('market/v1/months/2027-01.json.gz'), true);
});

test('보관 도중 실패하면 마지막으로 확인한 자료는 이전 관측일을 가리킨다', async () => {
  const { store } = memoryStore();
  const first = await archiveSnapshot(store, live());
  await assert.rejects(archiveSnapshot({ ...store, async put(key, value) {
    if (key.endsWith('2026-12-12.json')) throw new Error('관측 기록 저장 실패');
    return store.put(key, value);
  } }, live('2026-12-12T13:30:00.000Z')), /저장 실패/);
  assert.deepEqual(await readObservation(store), first);
  await assert.rejects(archiveSnapshot(store, live('2026-12-10T13:30:00.000Z')), /이전/);
});
