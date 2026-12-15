import assert from 'node:assert/strict';
import { test } from 'node:test';
import { noteMonth, renderNote, reportNotes } from '../src/lib/report-notes.ts';
import { type Trade } from '../src/lib/market.ts';

const t: Trade = { apartmentId: '11230-a', name: '가단지', neighborhood: '휘경동', lot: '1', area: '84.91', date: '2026-10-08', price: 100000, floor: 5, type: 'brokered', cancelled: false };
const bulk = Array.from({ length: 4 }, (_, i) => ({ ...t, apartmentId: '11230-new', name: '새단지', area: i ? '16.5' : '36.2', price: 24000 + i * 100, type: 'direct' as const }));
const rows = [...bulk, { ...t, apartmentId: '11710-b', name: '나단지', area: '84.2', price: 300000 }, { ...t, area: '84.5', price: 120000 }, { ...t, area: '84.1', price: 110000 }, { ...t, price: 130000 }];
const prevRows = [{ ...t, date: '2026-09-03' }, { ...t, apartmentId: '11710-b', date: '2026-09-10' }];
const month = noteMonth(rows, prevRows);

test('자리표시는 같은 달 자료의 건수, 중위가와 단지 거래로 채운다', () => {
  assert.deepEqual(renderNote([
    ['서울 매매는 {count}건으로 전월보다 {change}', '전체 중위가는 {median}입니다.'],
    ['{apt:11230-new:name}은 {apt:11230-new:day} 하루에 {apt:11230-new:count}건, 전용 {apt:11230-new:area}가 모두 직거래({apt:11230-new:direct}건)였습니다.'],
    ['동대문구는 {gu:11230:prev}건에서 {gu:11230:count}건으로 {gu:11230:move}.', '송파구는 {gu:11710:prev}건에서 {gu:11710:count}건으로 {gu:11710:move}.'],
  ], month), [
    '서울 매매는 8건으로 전월보다 6건(300.0%) 늘었습니다. 전체 중위가는 6억 7,150만원입니다.',
    '새단지은 10월 8일 하루에 4건, 전용 16~36㎡가 모두 직거래(4건)였습니다.',
    '동대문구는 1건에서 7건으로 늘었습니다.',
  ]);
});

test('한 단지에서 같은 날 50건 이상 계약된 매매만 빼고 이번 달과 전월을 같은 기준으로 센다', () => {
  const day = (n: number, apartmentId: string, date: string) => Array.from({ length: n }, () => ({ ...t, apartmentId, date }));
  const now = [...day(50, '11230-new', '2026-10-08'), ...day(49, '11230-near', '2026-10-09'), ...day(3, '11230-new', '2026-10-20'), ...day(10, '11230-a', '2026-10-10')];
  const before = [...day(60, '11710-old', '2026-09-18'), ...day(40, '11710-b', '2026-09-02')];
  assert.deepEqual(renderNote([['{bulkRest}건, 전월 {bulkRestPrev}건, {bulkChange}']], noteMonth(now, before)), ['62건, 전월 40건, 22건(55.0%) 늘었습니다.']);
});

test('서울 전체 84㎡대 중위가는 이번 달과 전월을 따로 채우고, 3건 미만이면 문장을 뺀다', () => {
  assert.deepEqual(renderNote([['84㎡대 {bandCount}건의 중위가는 {band}입니다.', '전월은 {prevBand}이었습니다.']], month), ['84㎡대 4건의 중위가는 12억 5,000만원입니다.']);
});

test('표본이 부족하거나 자료에 없는 값이 들어간 문장은 빼고, 남은 문장이 없으면 문단도 뺀다', () => {
  assert.deepEqual(renderNote([
    ['동대문구 84㎡대 중위가는 {gu:11230:band}입니다.', '송파구 84㎡대는 {gu:11710:band}입니다.'],
    ['{apt:11999-none:name} 거래는 {apt:11999-none:count}건입니다.'],
    ['{apt:11710-b:name}은 {apt:11710-b:day}에 거래됐습니다.'],
  ], month), ['동대문구 84㎡대 중위가는 12억원입니다.', '나단지은 10월 8일에 거래됐습니다.']);
  const spread = noteMonth([...rows, { ...t, apartmentId: '11710-b', date: '2026-10-20' }], prevRows);
  assert.deepEqual(renderNote([['{apt:11710-b:name}은 {apt:11710-b:day} 하루에 거래됐습니다.']], spread), []);
});

test('직거래 문구는 전부 직거래일 때만 "모두"라고 쓴다', () => {
  const mixed = noteMonth([...bulk, { ...bulk[0], type: 'brokered' }], []);
  assert.deepEqual(renderNote([['{apt:11230-new:directText}.']], month), ['모두 직거래입니다.']);
  assert.deepEqual(renderNote([['{apt:11230-new:directText}.']], mixed), ['직거래가 4건입니다.']);
});

test('알 수 없는 자리표시는 빌드를 멈춘다', () => {
  assert.throws(() => renderNote([['{total}건']], month), /알 수 없는 해설 자리표시/);
  assert.throws(() => renderNote([['{gu:11230:average}']], month), /알 수 없는 해설 자리표시/);
});

test('월별 원고의 자리표시는 모두 알려진 형식이다', () => {
  for (const [month, paragraphs] of Object.entries(reportNotes)) {
    assert.match(month, /^\d{4}-\d{2}$/);
    assert.doesNotThrow(() => renderNote(paragraphs, noteMonth([], [])), month);
  }
});
