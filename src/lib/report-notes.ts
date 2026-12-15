import { formatPrice, type Trade } from './market.ts';
import { marketStats } from './search.ts';

type NoteTrade = Pick<Trade, 'apartmentId' | 'name' | 'area' | 'date' | 'price' | 'type'>;
export type NoteMonth = ReturnType<typeof noteMonth>;

// 한 단지에서 같은 날 이만큼 이상 계약된 매매는 한꺼번에 계약된 거래로 보고 따로 센다.
export const BULK_DAY = 50;
function withoutBulk(rows: readonly NoteTrade[]) {
  const days = Map.groupBy(rows, (r) => r.apartmentId + '|' + r.date);
  return rows.filter((r) => days.get(r.apartmentId + '|' + r.date)!.length < BULK_DAY);
}

// 월간 리포트 해설의 {자리표시}를 같은 빌드의 거래 자료로 채운다. 숫자를 손으로 적지 않아 해설과 표가 어긋나지 않는다.
export function noteMonth(rows: readonly NoteTrade[], prevRows: readonly NoteTrade[]) {
  return { rows, prevRows, byApt: Map.groupBy(rows, (r) => r.apartmentId), rest: withoutBulk(rows).length, restPrev: withoutBulk(prevRows).length };
}

const count = (value: number) => value.toLocaleString('ko-KR');
const won = (value: number | null) => (value === null ? null : formatPrice(Math.round(value)) + '원');
const inDistrict = (rows: readonly NoteTrade[], code: string) => rows.filter((r) => r.apartmentId.startsWith(code + '-'));
function change(now: number, before: number) {
  if (!before) return null;
  const diff = now - before;
  if (!diff) return '같습니다.';
  return `${count(Math.abs(diff))}건(${((Math.abs(diff) * 100) / before).toFixed(1)}%) ${diff > 0 ? '늘었습니다.' : '줄었습니다.'}`;
}

const band84 = (rows: readonly NoteTrade[]) => marketStats(rows.filter((r) => Math.floor(Number(r.area)) === 84));
const bandPrice = (rows: readonly NoteTrade[]) => {
  const band = band84(rows);
  return band.count >= 3 ? won(band.price) : null;
};
const districtFields: Record<string, (rows: readonly NoteTrade[], prev: readonly NoteTrade[]) => string | null> = {
  count: (rows) => count(rows.length),
  prev: (_, prev) => count(prev.length),
  band: bandPrice,
  move: (rows, prev) => (rows.length === prev.length ? null : rows.length > prev.length ? '늘었습니다' : '줄었습니다'),
};
const apartmentFields: Record<string, (rows: readonly NoteTrade[]) => string | null> = {
  name: (rows) => rows[0].name,
  count: (rows) => count(rows.length),
  direct: (rows) => count(rows.filter((r) => r.type === 'direct').length),
  directText: (rows) => {
    const direct = rows.filter((r) => r.type === 'direct').length;
    return direct === rows.length ? '모두 직거래입니다' : `직거래가 ${count(direct)}건입니다`;
  },
  day: (rows) => {
    if (new Set(rows.map((r) => r.date)).size !== 1) return null;
    const [, month, day] = rows[0].date.split('-').map(Number);
    return `${month}월 ${day}일`;
  },
  area: (rows) => {
    const areas = rows.map((r) => Math.floor(Number(r.area)));
    const [low, high] = [Math.min(...areas), Math.max(...areas)];
    return low === high ? `${low}㎡` : `${low}~${high}㎡`;
  },
  median: (rows) => won(marketStats(rows).price),
};

function resolve(token: string, m: NoteMonth): string | null {
  const [kind, key = '', field = ''] = token.split(':');
  switch (kind) {
    case 'count': return count(m.rows.length);
    case 'prev': return count(m.prevRows.length);
    case 'median': return won(marketStats(m.rows).price);
    case 'change': return change(m.rows.length, m.prevRows.length);
    case 'band': return bandPrice(m.rows);
    case 'prevBand': return bandPrice(m.prevRows);
    case 'bandCount': return count(band84(m.rows).count);
    case 'bulkRest': return count(m.rest);
    case 'bulkRestPrev': return count(m.restPrev);
    case 'bulkChange': return change(m.rest, m.restPrev);
    case 'gu':
      if (field in districtFields) return districtFields[field](inDistrict(m.rows, key), inDistrict(m.prevRows, key));
      break;
    case 'apt':
      if (field in apartmentFields) {
        const rows = m.byApt.get(key);
        return rows ? apartmentFields[field](rows) : null;
      }
  }
  throw new Error(`알 수 없는 해설 자리표시: {${token}}`);
}

// 문단은 문장 배열이다. 값을 채울 수 없는 문장은 빼고, 문장이 남지 않은 문단도 뺀다.
export function renderNote(paragraphs: readonly (readonly string[])[], m: NoteMonth) {
  return paragraphs.flatMap((sentences) => {
    const kept = sentences.flatMap((sentence) => {
      let missing = false;
      const text = sentence.replace(/\{([^}]*)\}/g, (_, token: string) => {
        const value = resolve(token, m);
        if (value === null) missing = true;
        return value ?? '';
      });
      return missing ? [] : [text];
    });
    return kept.length ? [kept.join(' ')] : [];
  });
}

// 월간 리포트 해설 원고. 숫자는 자리표시로 쓰고, 신고 자료로 확인되는 사실만 적는다.
const SEIJIUM = '11260-2a4d129d4b16ad1c3e5c';
const HANGANG = '11590-5c7947cd8345b906f396';
const SANGBONG = '11260-5b4c0a006449d3ba64b6';
const SONGPA = '11710-92be90ddfd2bfe1ada69';
const MIGA = '11380-0d40e6996839265a5799';
const EDGAR = '11230-f108ded45430499db368';
const bulk = (prev: string) =>
  `한 단지에서 같은 날 계약된 매매가 ${BULK_DAY}건 이상인 경우를 빼면 이번 달 매매는 {bulkRest}건이고, 같은 기준으로 센 ${prev}({bulkRestPrev}건)보다 {bulkChange}`;
export const reportNotes: Record<string, readonly (readonly string[])[]> = {
  '2026-07': [
    [
      '중랑구 거래는 6월 {gu:11260:prev}건에서 {gu:11260:count}건으로 {gu:11260:move}.',
      `이 가운데 {apt:${SEIJIUM}:count}건은 {apt:${SEIJIUM}:name}에서 {apt:${SEIJIUM}:day} 하루에 계약된 전용 {apt:${SEIJIUM}:area} 매매이고, {apt:${SEIJIUM}:directText}.`,
    ],
    [`동작구 {apt:${HANGANG}:name}에서도 {apt:${HANGANG}:day} 하루에 계약된 전용 {apt:${HANGANG}:area} 매매 {apt:${HANGANG}:count}건이 신고됐고, {apt:${HANGANG}:directText}.`],
    [
      bulk('6월'),
      '전용 84㎡대 {bandCount}건의 중위가는 {band}이고, 6월은 {prevBand}이었습니다.',
    ],
  ],
  '2026-08': [
    [
      '중랑구 거래는 7월 {gu:11260:prev}건에서 {gu:11260:count}건으로 {gu:11260:move}.',
      '7월 숫자에는 세이지움태릉입구역 한 단지에서 같은 날 계약된 매매가 많이 들어 있었습니다.',
      `8월에는 {apt:${SANGBONG}:name}에서 {apt:${SANGBONG}:day} 하루에 계약된 전용 {apt:${SANGBONG}:area} 매매 {apt:${SANGBONG}:count}건이 신고됐고, {apt:${SANGBONG}:directText}.`,
    ],
    ['노원구 거래는 7월 {gu:11350:prev}건에서 {gu:11350:count}건으로 {gu:11350:move}.'],
    [
      bulk('7월'),
      '전용 84㎡대 {bandCount}건의 중위가는 {band}이고, 7월은 {prevBand}이었습니다.',
    ],
  ],
  '2026-09': [
    [
      '송파구 거래는 8월 {gu:11710:prev}건에서 {gu:11710:count}건으로 {gu:11710:move}.',
      `이 가운데 {apt:${SONGPA}:count}건은 {apt:${SONGPA}:name}에서 {apt:${SONGPA}:day} 하루에 계약된 전용 {apt:${SONGPA}:area} 매매이고, {apt:${SONGPA}:directText}.`,
    ],
    [`은평구 {apt:${MIGA}:name}에서도 {apt:${MIGA}:day} 하루에 계약된 전용 {apt:${MIGA}:area} 매매 {apt:${MIGA}:count}건이 신고됐고, {apt:${MIGA}:directText}.`],
    [
      bulk('8월'),
      '전용 84㎡대 {bandCount}건의 중위가는 {band}이고, 8월은 {prevBand}이었습니다.',
    ],
  ],
  '2026-10': [
    [
      '동대문구 거래는 9월 {gu:11230:prev}건에서 {gu:11230:count}건으로 {gu:11230:move}.',
      `이 가운데 {apt:${EDGAR}:count}건은 {apt:${EDGAR}:name}에서 {apt:${EDGAR}:day} 하루에 계약된 전용 {apt:${EDGAR}:area} 매매이고, {apt:${EDGAR}:directText}.`,
      `{apt:${EDGAR}:name} 거래의 중위가는 {apt:${EDGAR}:median}입니다.`,
    ],
    [
      bulk('9월'),
      '전용 84㎡대 {bandCount}건의 중위가는 {band}이고, 9월은 {prevBand}이었습니다.',
    ],
  ],
};
