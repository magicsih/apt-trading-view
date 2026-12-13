import { DISTRICTS, districtCodes, validDay } from './market.ts';
type Row = Record<string, string | number | null>;
const positive = (n: unknown) => (Number.isFinite(Number(n)) && Number(n) > 0 ? Number(n) : null);
export const pct = (value: number, base: number) => (base > 0 ? (100 * value) / base : null);
export const dateOf = (stamp: string) =>
  stamp.slice(0, 4) + '-' + stamp.slice(4, 6) + '-' + stamp.slice(6, 8);
export function moment(stamp: string) {
  return dateOf(stamp) + ' ' + stamp.slice(8, 10) + ':' + stamp.slice(10, 12);
}
export const koreaTime = (now: string) =>
  new Date(Date.parse(now) + 9 * 3600000).toISOString().replace(/\D/g, '').slice(0, 12);
export function normalize(r: Row, result: boolean) {
  if (r.dspsMthodNm !== '매각' || r.cltrUsgSclsCtgrNm !== '아파트') return null;
  const id = String(r.cltrMngNo),
    key = String(r.pbctCdtnNo);
  const end = String(result ? r.cltrOpbdDt : r.cltrBidEndDt),
    start = result ? '' : String(r.cltrBidBgngDt);
  if (
    !/^\d[\d-]+$/.test(id) ||
    !/^\d+$/.test(key) ||
    !(result ? [end] : [start, end]).every((d) => /^\d{12}$/.test(d) && validDay(dateOf(d)))
  )
    return null;
  const text = String(r.onbidCltrNm ?? '')
    .normalize('NFKC')
    .replace(/\s+/g, ' ');
  const district =
    districtCodes.find((c) => r.lctnSggnm === DISTRICTS[c]) ??
    districtCodes.find((c) => text.includes(DISTRICTS[c] + ' '));
  const rest = district ? (text.split(DISTRICTS[district] + ' ')[1] ?? '') : '';
  const address = /^([가-힣0-9]+(?:동|가))\s+(산?\d+(?:-\d+)?)(?=\s|번지|$)/.exec(rest);
  const dong = address?.[1] ?? String(r.lctnEmdNm ?? '');
  const lot = address?.[2] ?? '';
  const title = address
    ? rest
        .slice(address[0].length)
        .trim()
        .replace(/^번지\s*/, '')
        .split(/(?:제?\d+[가-힣A-Za-z]?(?:동|층|호)|지분|외\s*\d|[,\[\]])/)[0]
        .trim()
    : '';
  const name = [
    district ? DISTRICTS[district] : '서울',
    dong,
    lot,
    title.length < 44 && !/호|층/.test(title) ? title : '',
  ]
    .filter(Boolean)
    .join(' ');
  const status = String(r.pbctStatNm ?? '');
  const fields = {
    onbidCltrno: r.onbidCltrno,
    onbidPbancNo: r.onbidPbancNo,
    pbctNo: r.pbctNo,
    pbctCdtnNo: r.pbctCdtnNo,
    cltrPrptDivCd: r.prptDivCd,
  };
  const url = Object.values(fields).every((v) => /^\d+$/.test(String(v)))
    ? 'https://www.onbid.co.kr/op/cltrpbancinf/cltrdtl/CltrDtlController/mvmnCltrDtl.do?' +
      new URLSearchParams(Object.entries(fields).map(([k, v]) => [k, String(v)]))
    : 'https://www.onbid.co.kr/';
  return {
    id,
    key,
    url,
    name,
    district,
    dong,
    lot,
    status,
    start,
    end,
    area: positive(r.bldSqms),
    appraisal: positive(r.apslEvlAmt),
    minimum: positive(r.lowstBidPrcIndctCont),
    price: status === '낙찰' ? positive(r.scfbAmt) : null,
    bidders: r.vldBddrNope != null ? Number(r.vldBddrNope) : null,
    failures: Number(r.usbdNft) || 0,
    limited: r.alcYn === 'Y' || r.batcBidYn === 'Y' || /지분|일괄|일부|상가|외\s*\d|임차권/.test(text),
    comparable: !result && r.alcYn === 'N' && r.totalamtUnpcDivNm === '총액',
  };
}
export type Bid = NonNullable<ReturnType<typeof normalize>>;
export function pendingBids(rows: Bid[], now: string) {
  return rows.filter((b) => b.end > now && !/마감|취소|중지|정지|유찰|낙찰/.test(b.status));
}
export function upcoming(rows: Bid[], now: string) {
  return [
    ...Map.groupBy(
      pendingBids(rows, now).sort((a, b) => a.end.localeCompare(b.end) || a.start.localeCompare(b.start)),
      (b) => b.id,
    ).values(),
  ].map((g) => g[0]);
}
export function outcome(rows: Bid[]) {
  const sold = rows.filter((b) => b.status === '낙찰').length,
    failed = rows.filter((b) => b.status === '유찰').length;
  return { sold, failed, rate: pct(sold, sold + failed) };
}

export function matchingApartments(options: import('./market.ts').Apartment[], area: number | null) {
  if (!area || !options.length) return [];
  const names = new Set(options.map((a) => a.name.replace(/[()\s]/g, '')));
  if (names.size !== 1) return [];
  return options
    .filter((a) => a.areas.some((x) => Math.abs(Number(x.area) - area) < 0.001))
    .sort((a, b) => b.latest.localeCompare(a.latest));
}
