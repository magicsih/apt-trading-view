import {housingArchive} from './housing-archive.ts';
import { appendFile, mkdir, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { gunzipSync } from 'node:zlib';
import { archiveSnapshot, readObservation, readSnapshot, snapshotDigest, type ArchiveStore, type Observation } from '../src/lib/archive.ts';
import { githubMarketStore, githubReleases, readDraftEvidence } from '../src/lib/github-archive.ts';
import { maturePeriods, observationChanges } from '../src/lib/insights.ts';
import { seoulDay, validateSnapshot, type Snapshot } from '../src/lib/market.ts';
import { deploymentDecision, readPublishedMarket } from '../src/lib/market-publication.ts';
import { createSeoulClient, refreshMode, refreshSnapshot } from '../src/lib/seoul.ts';

async function weeklyComparison(store: ArchiveStore, current: Observation, snapshot: Snapshot) {
  const date = new Date(Date.parse(current.day) - 7 * 86_400_000).toISOString().slice(0, 10);
  const older = await readObservation(store, date);
  const changes = older && older.digest !== current.digest
    ? observationChanges((await readSnapshot(store, older)).snapshot, snapshot) : [];
  return { currentDay: current.day, previousDay: older?.day ?? null, changes };
}

function viewDigest(digest: string, week: Awaited<ReturnType<typeof weeklyComparison>>) {
  const fields = [digest, maturePeriods(week.currentDay).recent[2], Boolean(week.previousDay), week.changes];
  return createHash('sha256').update(JSON.stringify(fields)).digest('hex');
}

async function output(name: string, value: string) {
  if (process.env.GITHUB_OUTPUT) await appendFile(process.env.GITHUB_OUTPUT, `${name}=${value}\n`);
}

async function approvedSnapshot(api: ReturnType<typeof githubReleases>, sourceSha: string) {
  const data = await readDraftEvidence(api, `market.${sourceSha}.json.gz`);
  if (!data) return null;
  const snapshot = JSON.parse(gunzipSync(data).toString('utf8')) as Snapshot;
  validateSnapshot(snapshot, true);
  return { snapshot, data };
}

try {
  const sourceSha = process.env.GITHUB_SHA ?? '';
  const mode = process.env.APT_PAGES_MODE;
  if (!/^[a-f0-9]{40}$/.test(sourceSha) || !mode || !['deploy', 'refresh', 'full', 'scheduled'].includes(mode)) {
    throw new Error('GitHub Pages 후보와 실행 모드가 필요합니다.');
  }
  const execution = `${process.env.GITHUB_RUN_ID}.${process.env.GITHUB_RUN_ATTEMPT}`;
  const api = githubReleases(process.env.GITHUB_REPOSITORY ?? '', process.env.GH_TOKEN ?? '');
  const store = githubMarketStore(api, execution);
  const last = await readObservation(store);
  let current = last;
  let latest = last ? await readSnapshot(store, last) : await approvedSnapshot(api, sourceSha);
  const night=!process.env.APT_CRON || process.env.APT_CRON==='30 13 * * *';
  if (mode !== 'deploy' && night) {
    try {
    const now = new Date().toISOString();
    const snapshot = await refreshSnapshot(createSeoulClient(process.env.APT_TRADE_PRICE_API_KEY ?? ''),
      latest?.snapshot ?? null, refreshMode(now, mode === 'full'), now);
    current = await archiveSnapshot(store, snapshot);
    latest = await readSnapshot(store, current);
    } catch(error) {
      if (!last) throw error;
      current=last;
      console.warn('::warning::매매 갱신 실패, 마지막 검증 자료 사용');
    }
  }
  if (!latest) throw new Error('공개에 사용할 승인된 초기 스냅숏 또는 수집 기록이 없습니다.');

  const week = current ? await weeklyComparison(store, current, latest.snapshot)
    : { currentDay: seoulDay(latest.snapshot.collectedAt), previousDay: null, changes: [] };
  const housing=await housingArchive(api,execution,mode,night);
  const saleDigest=viewDigest(current?.digest ?? snapshotDigest(latest.snapshot), week);
  const digest=createHash('sha256').update(saleDigest+housing.digest).digest('hex');
  const published = mode === 'scheduled' ? await readPublishedMarket(process.env.APT_SITE_URL ?? '', execution) : null;
  const decision = deploymentDecision(mode === 'scheduled', published, sourceSha, digest);
  const marker = { sourceSha, digest, sources:{...housing.sources,sales:{digest:saleDigest,checkedAt:current?.checkedAt??latest.snapshot.collectedAt}}, collectedAt: latest.snapshot.collectedAt, checkedAt: current?.checkedAt ?? latest.snapshot.collectedAt };
  await output('publish', String(decision === 'publish'));
  console.log(JSON.stringify({ ...marker, changed: current?.digest !== last?.digest, decision }));
  if (decision === 'publish') {
    await mkdir('.data', { recursive: true });
    await writeFile('.data/market.json.gz', latest.data);
    await writeFile('.data/observations.json', JSON.stringify({ snapshotCollectedAt: latest.snapshot.collectedAt, ...week }));
    await writeFile('.data/market-status.json', JSON.stringify(marker));
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : '실거래 보관 작업 실패');
  process.exitCode = 1;
}
