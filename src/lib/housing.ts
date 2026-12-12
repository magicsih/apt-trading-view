import { normalizeRow } from './seoul.ts';
import { validDay, type District } from './market.ts';
export type Row = Record<string, string | number | null>;
export function dateText(value: unknown) {
  const s = String(value ?? '').replace(/^(\d{4})(\d{2})(\d{2})$/, '$1-$2-$3');
  return validDay(s) ? s : '';
}
export function amount(value: unknown) {
  const s = String(value ?? '')
    .replaceAll(',', '')
    .trim();
  return /^\d+(\.\d+)?$/.test(s) ? Number(s) : null;
}
export function statusOf(item: { start: string; end: string; announcement: string }, day: string) {
  if (item.announcement && day >= item.announcement) return '발표일 경과';
  if (item.end && day > item.end) return '마감';
  if (!item.start || !item.end) return '일정 확인';
  return item.start > day ? '접수 예정' : '접수 중';
}
export function rentRecord(row: Row, district: District) {
  const deposit = amount(row.GRFE),
    rent = amount(row.RTFE);
  if (deposit === null || rent === null || !['전세', '월세'].includes(String(row.RENT_SE))) return null;
  const trade = normalizeRow(
    { ...row, ARCH_AREA: row.RENT_AREA, THING_AMT: deposit || rent },
    district,
  )?.trade;
  if (!trade) return null;
  const { apartmentId: id, name, neighborhood, lot, date, area, floor } = trade;
  return {
    id,
    name,
    neighborhood,
    lot,
    date,
    area,
    floor,
    district,
    deposit,
    rent,
    kind: String(row.RENT_SE),
    renewal: String(row.NEW_UPDT_YN ?? ''),
  };
}
export type Lease = NonNullable<ReturnType<typeof rentRecord>>;
export type Notice = {
  id: string;
  manage: string;
  name: string;
  address: string;
  kind: string;
  start: string;
  end: string;
  announcement: string;
  posted: string;
  url: string;
  count: number;
  models: Row[];
  rates: Row[];
  scores: Row[];
};
export type Cost = {
  code: string;
  month: string;
  district: string;
  neighborhood: string;
  lot: string;
  name: string;
  heat: string;
  units: number;
  area: number;
  items: Record<string, number>;
  total: number;
};
export type FeeArchive = {
  costs: Cost[];
  attempts: Record<string, string>;
  failed?: string[];
};
export const compactName = (name: string) =>
  name
    .normalize('NFKC')
    .replace(/[^가-힣a-zA-Z0-9]/g, '')
    .replace(/아파트$/, '')
    .toLowerCase();

// 구·법정동이 일치하는 후보에서만 사용한다. 행정동 숫자와 지번 접미사만 허용한다.
export function billMatches(c: Pick<Cost, 'neighborhood' | 'lot' | 'name'>, name: string, lot: string) {
  const parts = c.lot.trim().split(/\s+/);
  const number = parts.pop()?.replace(/번지$/, '');
  if (!number || !/^\d+(-\d+)?$/.test(number) || number !== lot) return false;
  if (parts.length && parts.at(-1)?.replace(/\d+동$/, '동') !== c.neighborhood) return false;
  const base = compactName(name);
  const prefix = c.neighborhood.replace(/동$/, '');
  return [base, prefix + base, c.neighborhood + base].includes(compactName(c.name));
}
