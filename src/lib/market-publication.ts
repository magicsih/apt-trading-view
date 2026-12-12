type PublishedMarket = { sourceSha: string; digest: string };

export function deploymentDecision(scheduled: boolean, published: PublishedMarket | null, sourceSha: string, digest: string) {
  if (!scheduled) return 'publish';
  if (published?.sourceSha !== sourceSha) return 'waiting-for-code-release';
  return published.digest === digest ? 'unchanged' : 'publish';
}

export async function readPublishedMarket(site: string, execution: string, request: typeof fetch = fetch) {
  const url = new URL(`${site.replace(/\/$/, '')}/market-status.json`);
  if (url.protocol !== 'https:') throw new Error('공개 데이터 상태 확인에는 HTTPS가 필요합니다.');
  url.searchParams.set('run', execution);
  const response = await request(url, { redirect: 'error', signal: AbortSignal.timeout(20_000) });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`공개 데이터 상태 HTTP ${response.status}`);
  const data = await response.json() as PublishedMarket;
  if (!/^[a-f0-9]{40}$/.test(data?.sourceSha) || !/^[a-f0-9]{64}$/.test(data?.digest)) {
    throw new Error('공개 데이터 상태 파일 형식 오류');
  }
  return data;
}
