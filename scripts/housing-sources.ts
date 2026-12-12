import { setTimeout as wait } from 'node:timers/promises';
import { districtCodes, monthsEnding } from '../src/lib/market.ts';
import {
  dateText,
  rentRecord,
  type Lease,
  type Notice,
  type Row,
  type Cost,
  type FeeArchive,
} from '../src/lib/housing.ts';
function auth(name: string) {
  const value = process.env[name]?.trim();
  if (!value) throw Error('인증키 설정 필요 ' + name);
  return decodeURIComponent(value);
}
async function request(url: string, budget?: { left: number }) {
  for (let attempt = 0; attempt < 3; attempt++) {
    if (budget && --budget.left < 0) throw Error('요청 예산 소진');
    try {
      const r = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(30000) });
      if (r.ok) return await r.json();
      if (r.status < 500) break;
    } catch {}
    await wait(500 * (attempt + 1));
  }
  throw Error('공공데이터 요청 실패');
}
async function parallel<T, R>(jobs: T[], work: (job: T) => Promise<R>, limit = 4) {
  const result: R[] = [];
  let pos = 0;
  const workers = await Promise.allSettled(
    Array.from({ length: limit }, async () => {
      while (pos < jobs.length) {
        const i = pos++;
        result[i] = await work(jobs[i]);
      }
    }),
  );
  for (const w of workers) if (w.status === 'rejected') throw w.reason;
  return result;
}
export async function seoul(service: string, filter = '') {
  const base =
    'http://openapi.seoul.go.kr:8088/' +
    encodeURIComponent(auth('APT_RENT_PRICE_API_KEY')) +
    '/json/' +
    service +
    '/';
  const rows: Row[] = [];
  let total = 0;
  do {
    const obj = await request(base + (rows.length + 1) + '/' + (rows.length + 1000) + '/' + filter);
    const page = obj[service];
    const status = page?.RESULT?.CODE ?? obj.RESULT?.CODE;
    if (!rows.length && status === 'INFO-200') return [];
    if (
      status !== 'INFO-000' || !page ||
      !Array.isArray(page.row) ||
      !Number.isSafeInteger(page.list_total_count)
    )
      throw Error('서울 응답 오류 ' + service);
    if (rows.length && total !== page.list_total_count) throw Error('서울 자료 변경 중');
    total = page.list_total_count;
    if (page.row.length !== Math.min(1000, total - rows.length)) throw Error('페이지 누락');
    rows.push(...page.row);
  } while (rows.length < total);
  return rows;
}
export async function leases(day: string) {
  const year = Number(day.slice(0, 4));
  const jobs = districtCodes.flatMap((district) => [year, year - 1, year - 2].map((y) => ({ district, y })));
  const groups = await parallel(jobs, async ({ district, y }) => {
    const rows = await seoul(
      'tbLnOpendataRentV',
      [y, district, ...Array(7).fill('%20'), encodeURIComponent('아파트')].join('/'),
    );
    if (!rows.length && y !== year) throw Error('접수연도 자료 누락 ' + district + ' ' + y);
    const list: Lease[] = [];
    for (const row of rows) {
      if (String(row.CGG_CD) !== district || Number(row.RCPT_YR) !== y || row.BLDG_USG !== '아파트')
        throw Error('전월세 범위 오류');
      const item = rentRecord(row, district);
      if (item) list.push(item);
    }
    return list;
  });
  const result = groups.flat();
  if (!result.length) throw Error('전월세 누락');
  return result.sort((a, b) => b.date.localeCompare(a.date) || a.id.localeCompare(b.id));
}
async function apply(method: string, conditions: Record<string, string>, results = false) {
  const svc = results ? 'ApplyhomeInfoCmpetRtSvc' : 'ApplyhomeInfoDetailSvc';
  const key = auth(
    results ? 'DATA_GOKR_ApplyhomeInfoCmpetRtSvc_AUTH' : 'DATA_GO_KR_ApplyhomeInfoDetailSvc_AUTH',
  );
  const rows: Row[] = [];
  for (let page = 1; ; page++) {
    const params = new URLSearchParams({
      ...conditions,
      page: String(page),
      perPage: '100',
      serviceKey: key,
    });
    const obj = await request('https://api.odcloud.kr/api/' + svc + '/v1/get' + method + '?' + params);
    if (
      !Array.isArray(obj.data) ||
      !Number.isSafeInteger(obj.matchCount) ||
      (!obj.data.length && obj.matchCount > rows.length)
    )
      throw Error('청약 응답 오류 ' + method);
    rows.push(...obj.data);
    if (rows.length === obj.matchCount) return rows;
    if (rows.length > obj.matchCount) throw Error('청약 건수 오류');
  }
}
export async function notices(day: string, old: Notice[], full: boolean) {
  const groups = await parallel(['APT', 'Remndr', 'OPT'], async (type) => {
    const list = await apply(type + 'LttotPblancDetail', {
      'cond[SUBSCRPT_AREA_CODE::EQ]': '100',
      'cond[RCRIT_PBLANC_DE::GTE]': '2024-01-01',
    });
    if (!list.length) throw Error('청약 목록 누락');
    return list.map((row) => ({ type, row }));
  });
  return parallel(
    groups.flat(),
    async ({ type, row }): Promise<Notice> => {
      const id = String(row.PBLANC_NO),
        manage = String(row.HOUSE_MANAGE_NO);
      if (!/^\d+$/.test(id) || !/^\d+$/.test(manage) || !row.HOUSE_NM) throw Error('청약 번호 오류');
      const prior = old.find((n) => n.id === id && n.manage === manage);
      const posted = dateText(row.RCRIT_PBLANC_DE);
      const announcement = dateText(row.PRZWNER_PRESNATN_DE);
      if (!full && prior && announcement && Date.parse(day) - Date.parse(announcement) > 30 * 86400000)
        return prior;
      const cond = { 'cond[HOUSE_MANAGE_NO::EQ]': manage, 'cond[PBLANC_NO::EQ]': id };
      const models = await apply(type + 'LttotPblancMdl', cond);
      const rates = await apply(type + 'LttotPblancCmpet', cond, true);
      if (type === 'Remndr' && !rates.length)
        rates.push(...(await apply('CancResplLttotPblancCmpet', cond, true)));
      const scores = type === 'APT' ? await apply('AptLttotPblancScore', cond, true) : [];
      return {
        id,
        manage,
        posted,
        announcement,
        name: String(row.HOUSE_NM),
        address: String(row.HSSPLY_ADRES ?? ''),
        kind: type === 'APT' ? '일반분양' : String(row.HOUSE_SECD_NM),
        start: dateText(row.RCEPT_BGNDE ?? row.SUBSCRPT_RCEPT_BGNDE ?? row.GNRL_RCEPT_BGNDE),
        end: dateText(row.RCEPT_ENDDE ?? row.SUBSCRPT_RCEPT_ENDDE ?? row.GNRL_RCEPT_ENDDE),
        url: /^https:\/\/(www\.)?applyhome\.co\.kr\//i.test(String(row.PBLANC_URL))
          ? String(row.PBLANC_URL)
          : 'https://www.applyhome.co.kr/',
        count: Number(row.TOT_SUPLY_HSHLDCO),
        models,
        rates,
        scores,
      };
    },
    3,
  );
}

const categories: Record<string, string> = {
  LaborCost: '인건비',
  Taxdue: '제세공과금',
  VhcleMntncCost: '차량유지비',
  EtcCost: '기타부대비',
  OfcrkCost: '제사무비',
  ClothingCost: '피복비',
  EduTraingCost: '교육훈련비',
  CleaningCost: '청소비',
  GuardCost: '경비비',
  DisinfectionCost: '소독비',
  ElevatorMntncCost: '승강기 유지비',
  HomeNetworkMntncCost: '홈네트워크',
  RepairsCost: '수선비',
  FacilityMntncCost: '시설유지비',
  SafetyCheckUpCost: '안전점검비',
  DisasterPreventionCost: '재해예방비',
  ConsignManageFee: '위탁관리 수수료',
};
export function feeDue(day: string, previous: string | undefined, failed: boolean) {
  return !previous || Date.parse(day) - Date.parse(previous) >= (failed ? 1 : 7) * 86400000;
}

export async function fees(day: string, old: FeeArchive, limit = 250) {
  const key = auth('DATA_GO_KR_AptCmnuseManageCostService_AUTH');
  const buildings = (await seoul('OpenAptInfo')).filter(
    (r) => r.USE_YN === 'Y' && r.APT_CD && Number(r.RSDT_XUAR) > 0,
  );
  if (!buildings.length) throw Error('기본정보 없음');
  const budget = { left: 4800 };
  const months = monthsEnding(day.slice(0, 7), 15).slice(0, -2).reverse();
  const attempts = { ...old.attempts };
  const failed = new Set(old.failed ?? []);
  const completed = new Set(old.costs.map((c) => c.month + c.code));
  const jobs = months
    .flatMap((month) => buildings.map((r) => ({ month, r, id: month + r.APT_CD })))
    .filter(
      ({ id }) =>
        !completed.has(id) && feeDue(day, attempts[id], failed.has(id)),
    );
  const left = Math.max(0, limit - Object.values(attempts).filter((d) => d === day).length);
  const batch = jobs.slice(0, left);
  let errors = 0;
  const added = await parallel(
    batch,
    async ({ month, r, id }): Promise<Cost | null> => {
      const code = String(r.APT_CD);
      attempts[id] = day;
      failed.delete(id);
      const params = new URLSearchParams({
        serviceKey: key,
        kaptCode: code,
        searchDate: month.replace('-', ''),
      });
      const items: Record<string, number> = {};
      try {
        for (const [method, label] of Object.entries(categories)) {
          const obj = await request(
            'https://apis.data.go.kr/1613000/AptCmnuseManageCostServiceV3/getHsmp' +
              method +
              'InfoV3?' +
              params,
            budget,
          );
          const b = obj.response ?? obj;
          if (b.header?.resultCode === '03') return null;
          if (b.header?.resultCode !== '00') throw Error('관리비 조회 오류');
          const result = b.body?.items?.item ?? b.body?.item ?? b.body?.items ?? b.body;
          const row = Array.isArray(result) ? result[0] : result;
          if (!row?.kaptCode) return null;
          if (row.kaptCode !== code) throw Error('관리비 단지 불일치');
          const numbers = Object.entries(row)
            .filter(([k]) => !['kaptCode', 'kaptName'].includes(k))
            .map(([, v]) => v);
          if (!numbers.length || !numbers.every((v) => typeof v === 'number' && Number.isFinite(v)))
            return null;
          items[label] = (numbers as number[]).reduce((a, b) => a + b, 0);
        }
      } catch {
        failed.add(id);
        errors++;
        return null;
      }
      const total = Object.values(items).reduce((a, b) => a + b, 0);
      if (!total) return null;
      return {
        code,
        month,
        district: String(r.SGG_ADDR),
        neighborhood: String(r.EMD_ADDR),
        lot: String(r.DADDR ?? ''),
        name: String(r.APT_NM),
        heat: String(r.MN_MTHD),
        units: Number(r.TNOHSH),
        area: Number(r.RSDT_XUAR),
        items,
        total,
      };
    },
    4,
  );
  const fresh = added.filter((x) => x !== null);
  if (errors) console.warn('::warning::관리비 조회 실패 단지 ' + errors);
  if (!fresh.length && (!old.costs.length || (errors === batch.length && errors > 0)))
    throw Error('관리비 수집 실패');
  return { costs: [...old.costs, ...fresh], attempts, failed: [...failed] };
}
