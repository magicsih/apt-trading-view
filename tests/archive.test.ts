import assert from 'node:assert/strict';
import { test } from 'node:test';
import { archiveSnapshot, readObservation, snapshotDigest, type ArchiveStore, type Observation } from '../src/lib/archive.ts';
import { fixtureSnapshot } from '../src/lib/fixture.ts';

function live(at = '2026-12-11T13:30:00.000Z') {
  return { ...fixtureSnapshot(at), kind: 'live' as const };
}

function memoryStore() {
  const objects = new Map<string, Uint8Array>();
  const records = new Map<string, Observation>();
  const store: ArchiveStore = {
    async getObservation(day) {
      const record = day ? records.get(day) : [...records.values()].sort((a, b) => b.checkedAt.localeCompare(a.checkedAt))[0];
      return record ? Buffer.from(JSON.stringify(record)) : null;
    },
    async getSnapshot(key) { return objects.get(key) ?? null; },
    async saveSnapshot(key, body) { objects.set(key, body); },
    async saveObservation(record) { records.set(record.day, record); },
  };
  return { store, objects, records };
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

test('같은 데이터는 확인 기록만 추가하고 월 전환 시 해당 월에 자료를 남긴다', async () => {
  const { store, objects, records } = memoryStore();
  const first = await archiveSnapshot(store, live());
  const second = await archiveSnapshot(store, live('2026-12-12T13:30:00.000Z'));
  assert.equal(first.dataKey, second.dataKey);
  assert.equal(records.has('2026-12-12'), true);
  assert.equal(objects.size, 1);
  const next = await archiveSnapshot(store, live('2027-01-12T13:30:00.000Z'));
  assert.notEqual(next.dataKey, second.dataKey);
  assert.equal(objects.has(first.dataKey), true);
  assert.equal(objects.has(next.dataKey), true);
});

test('보관 도중 실패하면 마지막으로 확인한 자료는 이전 관측일을 가리킨다', async () => {
  const { store } = memoryStore();
  const first = await archiveSnapshot(store, live());
  await assert.rejects(archiveSnapshot({ ...store, async saveObservation() { throw new Error('관측 기록 저장 실패'); } },
    live('2026-12-12T13:30:00.000Z')), /저장 실패/);
  assert.deepEqual(await readObservation(store), first);
  await assert.rejects(archiveSnapshot(store, live('2026-12-10T13:30:00.000Z')), /이전/);
});
