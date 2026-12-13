import { setTimeout as pause } from 'node:timers/promises';
import { normalize, type Bid } from '../src/lib/onbid.ts';

type Row = Record<string, string | number | null>;
async function query(result: boolean, params: Record<string, string>) {
  const method = result ? 'CltrBidRsltList2' : 'RlstCltrList2';
  const service = result ? 'OnbidCltrBidRsltListSrvc2' : 'OnbidRlstListSrvc2';
  const key = process.env['DATA_GO_KR_' + method + '_AUTH']?.trim();
  if (!key) throw Error('온비드 인증키 누락');
  const rows: Row[] = [];
  let total = -1;
  for (let page = 1; page <= 100; page++) {
    const q = new URLSearchParams({
      serviceKey: decodeURIComponent(key),
      pageNo: String(page),
      numOfRows: '500',
      resultType: 'json',
      prptDivCd: '0007,0005,0010,0002,0003,0006,0008,0011,0013',
      dspsMthodCd: '0001',
      lctnSdnm: '서울특별시',
      cltrUsgSclsCtgrNm: '아파트',
      ...params,
    });
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const response = await fetch(
          'https://apis.data.go.kr/B010003/' + service + '/get' + method + '?' + q,
          { redirect: 'error', signal: AbortSignal.timeout(45000) },
        );
        if (!response.ok) throw Error();
        const data = await response.json();
        if (page === 1 && (data.header?.resultCode ?? data.result?.resultCode) === '03') return [];
        const body = data.body;
        const items = body?.items?.item ?? body?.items;
        const count = Number(body?.totalCount);
        if (
          data.header?.resultCode !== '00' ||
          !Array.isArray(items) ||
          !Number.isSafeInteger(count) ||
          (total !== -1 && total !== count) ||
          Number(body.pageNo) !== page ||
          items.length !== Math.min(count - rows.length, Number(body.numOfRows))
        )
          throw Error();
        total = count;
        rows.push(...items);
        if (rows.length === count) return rows;
        break;
      } catch {
        if (attempt === 2) throw Error('온비드 페이지 검증 실패 ' + method + ' ' + page);
        await pause(1000 * (attempt + 1));
      }
    }
  }
  throw Error('온비드 페이지 수 초과');
}

export function convert(rows: Row[], result: boolean) {
  const bids = rows.map((r) => normalize(r, result));
  if (bids.some((b) => !b)) throw Error('온비드 응답 범위 확인 필요');
  const checked = bids as Bid[];
  if (new Set(checked.map((b) => b.id + ':' + b.key)).size !== checked.length)
    throw Error('온비드 중복 회차');
  return checked;
}
export async function openBids() {
  const rows = await query(false, { pvctTrgtYn: 'N' });
  if (!rows.length) throw Error('온비드 목록 없음');
  return convert(rows, false);
}
export async function results(day: string, old: Bid[], full: boolean) {
  const year = Number(day.slice(0, 4));
  const first = full || !old.length ? 2002 : year - 1;
  const rows: Bid[] = [];
  for (let y = first; y <= year; y++) {
    const batch = convert(
      await query(true, {
        cltrTypeCd: '0001',
        opbdDtStart: y + '0101',
        opbdDtEnd: y === year ? day.replaceAll('-', '') : y + '1231',
      }),
      true,
    );
    if (!batch.length && ((y > 2002 && y < year) || old.some((b) => b.end.startsWith(String(y)))))
      throw Error('개찰 기록 누락 ' + y);
    rows.push(...batch);
  }
  if (!rows.length) throw Error('개찰 기록 없음');
  return [...old.filter((b) => Number(b.end.slice(0, 4)) < first), ...rows];
}
