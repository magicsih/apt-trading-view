import { createHash } from 'node:crypto';
import {
  canonicalArea, districtCodes, expectedPartitions, monthsEnding, partitionKey, seoulDay,
  validDay, validateSnapshot, type District, type Partition, type Snapshot, type Trade,
} from './market.ts';

const origin = 'http://openapi.seoul.go.kr:8088';
const service = 'tbLnOpendataRtmsV';
const pageSize = 1000;
export function refreshMode(at: string, force = false) {
  const dayOfWeek = new Date(`${seoulDay(at)}T00:00:00Z`).getUTCDay();
  return force || dayOfWeek === 0 ? 'full' : 'recent';
}
type Row = Record<string, unknown>;
export type FetchPage = (district: District, year: string, start: number, end: number) => Promise<unknown>;
const str = (value: unknown) => typeof value === 'string' || typeof value === 'number' ? String(value).trim() : '';

export function createSeoulClient(key: string, request: typeof fetch = fetch): FetchPage {
  if (!key) throw new Error('서울시 OpenAPI 인증키가 비어 있습니다.');
  return async (district, year, start, end) => {
    const path = [key, 'json', service, start, end, year, district].map(encodeURIComponent).join('/');
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const response = await request(`${origin}/${path}`, { redirect: 'error', signal: AbortSignal.timeout(25000) });
        if (response.ok) return await response.json();
        if (response.status < 500 && response.status !== 429) break;
      } catch {
        // URL과 원본 오류에는 인증키가 포함될 수 있다.
      }
      if (attempt < 2) await new Promise((resolve) => setTimeout(resolve, 600 * (2 ** attempt)));
    }
    throw new Error(`서울시 API 통신 실패 (${district}, ${year}, ${start}행)`);
  };
}

export function parsePage(value: unknown, district: District, year: string) {
  const response = value as {
    RESULT?: { CODE?: string };
    tbLnOpendataRtmsV?: { RESULT?: { CODE?: string }; list_total_count?: number; row?: Row[] };
  } | null;
  const body = response?.tbLnOpendataRtmsV;
  const status = body?.RESULT?.CODE ?? response?.RESULT?.CODE;
  if (status === 'INFO-200') return { total: 0, rows: [] };
  if (status !== 'INFO-000' || !Array.isArray(body?.row) || !Number.isSafeInteger(body.list_total_count) || body.list_total_count! < 0) {
    const code = status && /^(?:INFO|ERROR)-\d{3}$/.test(status) ? ` ${status}` : '';
    throw new Error(`서울시 API 응답 오류${code} (${district}, ${year})`);
  }
  const rows = body.row;
  if (rows.some((row) => !row || str(row.CGG_CD) !== district || str(row.RCPT_YR) !== year)) {
    throw new Error(`요청한 자치구·접수연도와 응답이 다릅니다 (${district}, ${year})`);
  }
  return { total: body.list_total_count!, rows };
}

export function normalizeRow(row: Row, district: District): { date: string; trade: Trade | null } | null {
  if (str(row.BLDG_USG) !== '아파트' || !['', '-'].includes(str(row.RGHT_SE))) return null;
  const compactDay = str(row.CTRT_DAY);
  const date = `${compactDay.slice(0, 4)}-${compactDay.slice(4, 6)}-${compactDay.slice(6)}`;
  if (!validDay(date)) throw new Error(`아파트 계약일 값 오류 (${district})`);
  const name = str(row.BLDG_NM).normalize('NFC').replace(/\s+/g, ' ');
  const neighborhood = str(row.STDG_NM);
  const neighborhoodCode = str(row.STDG_CD);
  const lotType = str(row.LOTNO_SE);
  const main = str(row.MNO);
  const sub = str(row.SNO);
  if (!name || !neighborhood || !/^\d{5}$/.test(neighborhoodCode) || !/^[123]$/.test(lotType) ||
      !/^\d+$/.test(main) || !/^\d+$/.test(sub) || Number(main) === 0) return { date, trade: null };

  const area = canonicalArea(str(row.ARCH_AREA));
  const price = Number(str(row.THING_AMT).replaceAll(',', ''));
  const floorValue = str(row.FLR);
  const floor = ['', '-'].includes(floorValue) ? null : Number(floorValue);
  if (!area || !Number.isSafeInteger(price) || price <= 0 || (floor !== null && !Number.isInteger(floor))) {
    throw new Error(`아파트 가격·면적·층 값 오류 (${district}, ${date})`);
  }
  const lot = `${lotType === '2' ? '산 ' : ''}${Number(main)}${Number(sub) ? `-${Number(sub)}` : ''}`;
  const digest = createHash('sha256').update(JSON.stringify([district, neighborhoodCode, lotType, Number(main), Number(sub), name]))
    .digest('hex').slice(0, 20);
  const type = str(row.DCLR_SE) === '중개거래' ? 'brokered' : str(row.DCLR_SE) === '직거래' ? 'direct' : 'unknown';
  return {
    date,
    trade: {
      apartmentId: `${district}-${digest}`, name, neighborhood, lot, area, date, price, floor, type,
      cancelled: !['', '-', '00000000'].includes(str(row.RTRCN_DAY)),
    },
  };
}

export async function fetchYear(fetchPage: FetchPage, district: District, year: string, partitions: Map<string, Partition>) {
  let total = 0;
  for (let start = 1; start === 1 || start <= total; start += pageSize) {
    const page = parsePage(await fetchPage(district, year, start, start + pageSize - 1), district, year);
    if (start === 1) total = page.total;
    if (page.total !== total || page.rows.length !== Math.min(pageSize, total - start + 1)) {
      throw new Error(`서울시 API 페이지 건수가 일치하지 않습니다 (${district}, ${year}, ${start}행)`);
    }
    for (const row of page.rows) {
      const result = normalizeRow(row, district);
      if (!result) continue;
      const part = partitions.get(partitionKey(district, result.date.slice(0, 7)));
      if (!part) continue;
      if (result.trade) part.rows.push(result.trade);
      else part.unmatched++;
    }
  }
}

export async function refreshSnapshot(fetchPage: FetchPage, prior: Snapshot | null, mode: 'full' | 'recent', at: string) {
  const currentMonth = seoulDay(at).slice(0, 7);
  const expected = expectedPartitions(currentMonth);
  const old = new Map<string, Partition>();
  if (mode === 'recent' && prior) {
    validateSnapshot(prior, true);
    for (const part of prior.partitions) old.set(partitionKey(part.district, part.month), part);
  }
  const firstMonth = monthsEnding(currentMonth, 3)[0];
  const next = new Map<string, Partition>();
  const updating = new Map<string, Partition>();
  for (const { district, month } of expected) {
    const key = partitionKey(district, month);
    const unchanged = month < firstMonth ? old.get(key) : undefined;
    const part = unchanged ?? { district, month, fetchedAt: at, unmatched: 0, rows: [] };
    next.set(key, part);
    if (!unchanged) updating.set(key, part);
  }
  // 접수연도로 조회하므로 각 구의 첫 대상 계약연도부터 현재 접수연도까지 읽는다.
  const firstUpdate = new Map<District, string>();
  for (const { district, month } of updating.values()) {
    if (!firstUpdate.has(district)) firstUpdate.set(district, month);
  }
  const jobs = districtCodes.flatMap((district) => {
    const start = Number(firstUpdate.get(district)!.slice(0, 4));
    const end = Number(currentMonth.slice(0, 4));
    return Array.from({ length: end - start + 1 }, (_, index) => ({ district, year: String(start + index) }));
  });
  for (let index = 0; index < jobs.length; index += 4) {
    const results = await Promise.allSettled(jobs.slice(index, index + 4)
      .map(({ district, year }) => fetchYear(fetchPage, district, year, updating)));
    const failure = results.find((result) => result.status === 'rejected');
    if (failure) throw failure.reason;
  }
  const snapshot: Snapshot = { version: 1, kind: 'live', collectedAt: at, partitions: [...next.values()] };
  validateSnapshot(snapshot, true);
  return snapshot;
}
