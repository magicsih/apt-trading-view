import { createHash } from 'node:crypto';
import { gunzipSync, gzipSync } from 'node:zlib';
import { partitionKey, seoulDay, validDay, validateSnapshot, type Snapshot } from './market.ts';

export type ArchiveStore = {
  getObservation(day?: string): Promise<Uint8Array | null>;
  getSnapshot(key: string): Promise<Uint8Array | null>;
  saveSnapshot(key: string, body: Uint8Array): Promise<void>;
  saveObservation(record: Observation): Promise<void>;
};
export type Observation = { day: string; checkedAt: string; digest: string; dataKey: string };
const root = 'market/v1';
const versionKey = (day: string, digest: string) => `${root}/versions/${day.slice(0, 7)}/${digest}.json.gz`;
const bytes = (data: unknown) => Buffer.from(JSON.stringify(data));

export function snapshotDigest(snapshot: Snapshot) {
  const hash = createHash('sha256');
  const parts = [...snapshot.partitions].sort((a, b) => partitionKey(a.district, a.month).localeCompare(partitionKey(b.district, b.month)));
  for (const part of parts) {
    const rows = part.rows.map((trade) => JSON.stringify([trade.apartmentId, trade.name, trade.neighborhood,
      trade.lot, trade.area, trade.date, trade.price, trade.floor, trade.type, trade.cancelled])).sort();
    hash.update(JSON.stringify([part.month, part.district, part.unmatched, rows]));
  }
  return hash.digest('hex');
}

export async function readObservation(store: ArchiveStore, day?: string) {
  if (day && !validDay(day)) throw new Error('관측일 형식 오류');
  const data = await store.getObservation(day);
  if (!data) return null;
  const record = JSON.parse(Buffer.from(data).toString('utf8')) as Observation;
  if (!validDay(record.day) || (day && record.day !== day) || !Number.isFinite(Date.parse(record.checkedAt)) ||
      seoulDay(record.checkedAt) !== record.day || !/^[a-f0-9]{64}$/.test(record.digest) ||
      record.dataKey !== versionKey(record.day, record.digest)) throw new Error('보관한 관측 기록 형식 오류');
  return record;
}

export async function readSnapshot(store: ArchiveStore, record: Observation) {
  const data = await store.getSnapshot(record.dataKey);
  if (!data) throw new Error('관측 기록에 해당하는 스냅숏을 찾을 수 없습니다.');
  const snapshot = JSON.parse(gunzipSync(data).toString('utf8')) as Snapshot;
  validateSnapshot(snapshot, true);
  if (snapshotDigest(snapshot) !== record.digest) throw new Error('스냅숏 해시가 관측 기록과 다릅니다.');
  return { snapshot, data };
}

export async function archiveSnapshot(store: ArchiveStore, snapshot: Snapshot) {
  validateSnapshot(snapshot, true);
  const day = seoulDay(snapshot.collectedAt);
  const digest = snapshotDigest(snapshot);
  const record: Observation = { day, checkedAt: snapshot.collectedAt, digest, dataKey: versionKey(day, digest) };
  const latest = await readObservation(store);
  if (latest && Date.parse(latest.checkedAt) > Date.parse(record.checkedAt)) throw new Error('이전 관측일로 최신 기록을 바꿀 수 없습니다.');
  if (latest?.dataKey !== record.dataKey && !await store.getSnapshot(record.dataKey)) {
    await store.saveSnapshot(record.dataKey, gzipSync(bytes(snapshot)));
  }
  await store.saveObservation(record);
  return record;
}
