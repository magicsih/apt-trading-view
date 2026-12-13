import { createHash } from 'node:crypto';
import { gzipSync, gunzipSync } from 'node:zlib';
import { mkdir, writeFile } from 'node:fs/promises';
import { seoulDay } from '../src/lib/market.ts';
import { statusOf, type Notice } from '../src/lib/housing.ts';
import { type githubReleases } from '../src/lib/github-archive.ts';
import { openBids, results } from './onbid.ts';
import { koreaTime, upcoming } from '../src/lib/onbid.ts';
import { fees, leases, notices } from './housing-sources.ts';

const hash = (data: Uint8Array | string) => createHash('sha256').update(data).digest('hex');
type Entry = { asset: string; checkedAt: string; digest: string };
type Index = Record<string, Entry>;
export async function housingArchive(
  api: ReturnType<typeof githubReleases>,
  execution: string,
  mode: string,
  night: boolean,
) {
  const now = new Date().toISOString(),
    day = seoulDay(now);
  const tag = 'apt-housing-' + day.slice(0, 7);
  const months = (await api.releases())
    .filter((r) => r.draft && /^apt-housing-\d{4}-\d\d$/.test(r.tag_name))
    .sort((a, b) => b.tag_name.localeCompare(a.tag_name));
  let index: Index = {};
  for (const release of months) {
    const last = (await api.assets(release))
      .filter((a) => a.state === 'uploaded' && a.name.startsWith('sources.'))
      .sort((a, b) => b.id - a.id)[0];
    if (last) {
      index = JSON.parse(Buffer.from(await api.download(last)).toString());
      break;
    }
  }
  let current = months.find((r) => r.tag_name === tag);
  if (!current && mode !== 'deploy') current = await api.create(tag);
  await mkdir('.data', { recursive: true });
  let calendar: string[] = [];
  for (const source of ['notices', 'leases', 'fees', 'openBids', 'bidResults']) {
    const prior = index[source];
    let buffer: Uint8Array | undefined;
    if (prior) {
      const release = months.find((r) => r.tag_name === 'apt-housing-' + prior.asset.slice(0, 7));
      const asset =
        release && (await api.assets(release)).find((a) => a.name === prior.asset && a.state === 'uploaded');
      if (!asset) throw Error('기존 자료 확인 실패 ' + source);
      buffer = await api.download(asset);
      if (hash(buffer) !== prior.digest) throw Error('자료 지문 불일치 ' + source);
    }
    const read = () => (buffer ? JSON.parse(gunzipSync(buffer).toString()) : undefined);
    if (mode !== 'deploy' && (night || source === 'notices' || source === 'openBids' || !prior)) {
      try {
        const next =
          source === 'openBids'
            ? await openBids()
            : source === 'bidResults'
              ? await results(day, read() ?? [], mode === 'full')
              : source === 'leases'
                ? await leases(day)
                : source === 'fees'
                  ? await fees(day, read() ?? { costs: [], attempts: {} })
                  : await notices(
                      day,
                      read() ?? [],
                      mode === 'full' || (night && new Date(day).getUTCDay() === 0),
                    );
        const packed = gzipSync(JSON.stringify(next));
        const digest = hash(packed);
        const asset =
          prior?.digest === digest
            ? prior.asset
            : day.slice(0, 7) + '.' + source + '.' + execution + '.json.gz';
        if (asset !== prior?.asset) await api.upload(current!, asset, packed);
        index[source] = { asset, digest, checkedAt: now };
        buffer = packed;
      } catch {
        console.warn('::warning::' + source + ' 갱신 실패, 마지막 검증 자료 사용');
      }
    }
    if (!buffer) continue;
    if (source === 'notices') calendar = read().map((item: Notice) => statusOf(item, day));
    if (source === 'openBids') {
      const stamp = koreaTime(now);
      calendar.push(day, ...upcoming(read(), stamp).map((b) => b.key + (b.start > stamp ? '예정' : '진행')));
    }
    await writeFile('.data/' + source + '.gz', buffer);
  }
  if (current && mode !== 'deploy')
    await api.upload(current, 'sources.' + execution + '.json', Buffer.from(JSON.stringify(index)));
  if (!index.leases || !index.fees || !index.notices || !index.openBids || !index.bidResults)
    throw Error('최초 주거 자료 수집 미완료');
  const sources = Object.fromEntries(
    Object.entries(index).map(([name, { checkedAt, digest }]) => [name, { checkedAt, digest }]),
  );
  await writeFile('.data/housing-status.json', JSON.stringify({ day, sources, generatedAt: now }));
  return { sources, digest: hash(JSON.stringify([Object.values(index).map((s) => s.digest), calendar])) };
}
