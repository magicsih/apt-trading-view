import type { ArchiveStore } from './archive.ts';

export function r2Archive(account: string, bucket: string, token: string, request: typeof fetch = fetch): ArchiveStore {
  if (!/^[a-f0-9]{32}$/i.test(account) || !/^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/.test(bucket) || !token) {
    throw new Error('R2 계정 ID, 버킷 이름과 보관용 토큰이 필요합니다.');
  }
  const base = `https://api.cloudflare.com/client/v4/accounts/${account}/r2/buckets/${bucket}/objects/`;
  async function object(method: 'GET' | 'PUT', key: string, body?: Uint8Array) {
    const headers = new Headers({ Authorization: `Bearer ${token}` });
    if (body) headers.set('Content-Type', key.endsWith('.json.gz') ? 'application/gzip' : 'application/json');
    const options = { method, headers, body: body && new Uint8Array(body), redirect: 'error' as const, signal: AbortSignal.timeout(45_000) };
    let response: Response;
    try {
      const path = key.split('/').map(encodeURIComponent).join('/');
      response = await request(`${base}${path}`, options);
    } catch {
      throw new Error(`R2 ${method} 요청 실패 (${key})`);
    }
    if (!response.ok && !(method === 'GET' && response.status === 404)) {
      throw new Error(`R2 ${method} HTTP ${response.status} (${key})`);
    }
    return response;
  }
  return {
    async get(key) {
      const response = await object('GET', key);
      return response.status === 404 ? null : new Uint8Array(await response.arrayBuffer());
    },
    async put(key, body) {
      const response = await object('PUT', key, body);
      const result = await response.json().catch(() => null);
      if (result?.success !== true) throw new Error(`R2 저장 응답 검사 실패 (${key})`);
    },
  };
}
