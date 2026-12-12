import type { ArchiveStore } from './archive.ts';

type Release = { id: number; draft: boolean; tag_name: string };
type Asset = { id: number; name: string; state: string };
const tagPrefix = 'apt-market-';
const observationName = /^observation\.(\d{4}-\d{2}-\d{2})\.(\d+)\.\d+\.\d+\.json$/;
const snapshotKey = /^market\/v1\/versions\/(\d{4}-\d{2})\/([a-f0-9]{64})\.json\.gz$/;

export function githubReleases(repository: string, token: string, request: typeof fetch = fetch) {
  if (!/^[\w.-]+\/[\w.-]+$/.test(repository) || !token) throw new Error('GitHub 저장소와 보관 권한이 필요합니다.');
  const path = `/repos/${repository}/releases`;
  const api = 'https://api.github.com';
  const headers = { Authorization: `Bearer ${token}`, 'X-GitHub-Api-Version': '2026-03-10' };
  async function send(url: string, options: RequestInit = {}) {
    let response: Response;
    try {
      response = await request(url, { redirect: 'error', ...options, signal: AbortSignal.timeout(45_000),
        headers: { ...headers, Accept: 'application/vnd.github+json', ...options.headers } });
    } catch {
      throw new Error('GitHub 자료 보관 요청 실패');
    }
    if (!response.ok && !(options.redirect === 'manual' && response.status === 302)) {
      throw new Error(`GitHub 자료 보관 HTTP ${response.status}`);
    }
    return response;
  }

  async function list<T>(endpoint: string) {
    const items: T[] = [];
    for (let page = 1; ; page++) {
      const response = await send(`${api}${endpoint}?per_page=100&page=${page}`);
      const batch = await response.json() as T[];
      items.push(...batch);
      if (batch.length < 100) return items;
    }
  }

  let releases: Release[] | undefined;
  const assets = new Map<number, Asset[]>();
  return {
    async releases() { return releases ??= await list<Release>(path); },
    async create(tag: string) {
      const response = await send(`${api}${path}`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tag_name: tag, name: tag, draft: true }),
      });
      const release = await response.json() as Release;
      releases?.push(release);
      return release;
    },
    async assets(release: Release) {
      if (!assets.has(release.id)) assets.set(release.id, await list<Asset>(`${path}/${release.id}/assets`));
      return assets.get(release.id)!;
    },
    async download(asset: Asset) {
      const response = await send(`${api}${path}/assets/${asset.id}`, {
        headers: { Accept: 'application/octet-stream' }, redirect: 'manual',
      });
      if (response.status !== 302) return new Uint8Array(await response.arrayBuffer());
      const destination = new URL(response.headers.get('Location') ?? '', api);
      if (destination.protocol !== 'https:' || !destination.hostname.endsWith('.githubusercontent.com')) {
        throw new Error('GitHub 자료 다운로드 주소 형식 오류');
      }
      const file = await request(destination, { redirect: 'error', signal: AbortSignal.timeout(45_000) }).catch(() => null);
      if (!file?.ok) throw new Error('GitHub 자료 다운로드 실패');
      return new Uint8Array(await file.arrayBuffer());
    },
    async upload(release: Release, name: string, data: Uint8Array) {
      const response = await send(`https://uploads.github.com${path}/${release.id}/assets?name=${encodeURIComponent(name)}`, {
        method: 'POST', headers: { 'Content-Type': name.endsWith('.gz') ? 'application/gzip' : 'application/json' },
        body: new Uint8Array(data),
      });
      const asset = await response.json() as Asset;
      if (asset.state !== 'uploaded' || asset.name !== name) throw new Error('GitHub 자료 저장 응답 검사 실패');
      assets.get(release.id)?.push(asset);
    },
  };
}

export async function readDraftEvidence(api: ReturnType<typeof githubReleases>, name: string) {
  const archives = (await api.releases()).filter(({ draft, tag_name }) => draft && tag_name === 'development-evidence');
  if (archives.length > 1) throw new Error('개발 검수 보관소가 여러 개 있습니다.');
  if (!archives.length) return null;
  const asset = (await api.assets(archives[0])).find((item) => item.state === 'uploaded' && item.name === name);
  return asset ? await api.download(asset) : null;
}

export function githubMarketStore(api: ReturnType<typeof githubReleases>, execution: string): ArchiveStore {
  if (!/^\d+\.\d+$/.test(execution)) throw new Error('GitHub Actions 실행 번호가 필요합니다.');
  async function monthRelease(month: string, create = false) {
    const tag = `${tagPrefix}${month}`;
    const matches = (await api.releases()).filter(({ tag_name }) => tag_name === tag);
    if (matches.length > 1 || (matches.length && !matches[0].draft)) throw new Error(`월별 초안 보관소 검사 실패 (${month})`);
    return matches[0] ?? (create ? await api.create(tag) : null);
  }
  async function keyParts(key: string, create = false) {
    const match = snapshotKey.exec(key);
    if (!match) throw new Error('스냅숏 보관 키 형식 오류');
    return { release: await monthRelease(match[1], create), prefix: `snapshot.${match[2]}.` };
  }
  return {
    async getObservation(day) {
      const releases = day ? [await monthRelease(day.slice(0, 7))].filter((release) => release !== null)
        : (await api.releases()).filter(({ draft, tag_name }) => draft && /^apt-market-\d{4}-\d{2}$/.test(tag_name))
          .sort((a, b) => b.tag_name.localeCompare(a.tag_name));
      for (const release of releases) {
        const month = release.tag_name.slice(tagPrefix.length);
        const newest = (await api.assets(release)).flatMap((asset) => {
          const match = observationName.exec(asset.name);
          return asset.state === 'uploaded' && match && match[1].startsWith(month) && (!day || match[1] === day)
            ? [{ asset, at: Number(match[2]) }] : [];
        }).sort((a, b) => b.at - a.at || b.asset.id - a.asset.id)[0];
        if (newest) return api.download(newest.asset);
      }
      return null;
    },
    async getSnapshot(key) {
      const { release, prefix } = await keyParts(key);
      if (!release) return null;
      const match = (await api.assets(release)).find(({ state, name }) => state === 'uploaded' && name.startsWith(prefix) && name.endsWith('.json.gz'));
      return match ? api.download(match) : null;
    },
    async saveSnapshot(key, body) {
      const { release, prefix } = await keyParts(key, true);
      await api.upload(release!, `${prefix}${execution}.json.gz`, body);
    },
    async saveObservation(record) {
      const release = await monthRelease(record.day.slice(0, 7), true);
      const name = `observation.${record.day}.${Date.parse(record.checkedAt)}.${execution}.json`;
      await api.upload(release!, name, Buffer.from(JSON.stringify(record)));
    },
  };
}
