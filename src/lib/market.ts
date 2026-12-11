export const DISTRICTS = {
  '11110': '종로구', '11140': '중구', '11170': '용산구', '11200': '성동구', '11215': '광진구',
  '11230': '동대문구', '11260': '중랑구', '11290': '성북구', '11305': '강북구', '11320': '도봉구',
  '11350': '노원구', '11380': '은평구', '11410': '서대문구', '11440': '마포구', '11470': '양천구',
  '11500': '강서구', '11530': '구로구', '11545': '금천구', '11560': '영등포구', '11590': '동작구',
  '11620': '관악구', '11650': '서초구', '11680': '강남구', '11710': '송파구', '11740': '강동구',
} as const;
export type District = keyof typeof DISTRICTS;
export const districtCodes = Object.keys(DISTRICTS) as District[];
export const RANGES = { '1y': 12, '3y': 36, '5y': 60 } as const;
export type Range = keyof typeof RANGES;
export const SOURCE_LINK = 'https://data.seoul.go.kr/dataList/OA-21275/A/1/datasetView.do';
export const TRADE_TYPES = { brokered: '중개거래', direct: '직거래', unknown: '미공개' } as const;

export type Trade = {
  apartmentId: string;
  name: string;
  neighborhood: string;
  lot: string;
  area: string;
  date: string;
  price: number;
  floor: number | null;
  type: keyof typeof TRADE_TYPES;
  cancelled: boolean;
};
export type Partition = { district: District; month: string; fetchedAt: string; unmatched: number; rows: Trade[] };
export type Snapshot = { version: 1; kind: 'live' | 'fixture'; collectedAt: string; partitions: Partition[] };
export type PublicTrade = Pick<Trade, 'date' | 'price' | 'floor' | 'type'>;
export type Apartment = {
  id: string; district: District; name: string; neighborhood: string; lot: string;
  areas: { area: string; trades: PublicTrade[] }[];
  defaultArea: string;
  latest: string;
  count: number;
};

export const partitionKey = (district: District, month: string) => `${district}:${month}`;

export function seoulDay(date: string | Date) {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Seoul' }).format(new Date(date));
}

export function monthsEnding(month: string, count: number) {
  const [year, number] = month.split('-').map(Number);
  return Array.from({ length: count }, (_, index) =>
    new Date(Date.UTC(year, number - count + index, 1)).toISOString().slice(0, 7));
}

export function expectedPartitions(month: string) {
  return monthsEnding(month, 60).flatMap((month) => districtCodes.map((district) => ({ district, month })));
}

export function canonicalArea(value: string) {
  const [whole, decimals = ''] = value.trim().split('.');
  if (!/^\d+(?:\.\d{1,8})?$/.test(value.trim()) || Number(value) <= 0) return null;
  const fraction = decimals.replace(/0+$/, '');
  return fraction ? `${Number(whole)}.${fraction}` : String(Number(whole));
}

export function validDay(day: string) {
  const time = Date.parse(day);
  return /^\d{4}-\d{2}-\d{2}$/.test(day) && Number.isFinite(time) && new Date(time).toISOString().startsWith(day);
}

export function formatPrice(price: number) {
  const hundredMillions = Math.floor(price / 10000);
  const remainder = price % 10000;
  if (!hundredMillions) return `${price.toLocaleString('ko-KR')}만`;
  return remainder ? `${hundredMillions}억 ${remainder.toLocaleString('ko-KR')}만` : `${hundredMillions}억`;
}

export function validateSnapshot(snapshot: Snapshot, requireLive = false) {
  if (snapshot.version !== 1 || !['live', 'fixture'].includes(snapshot.kind) ||
      !Number.isFinite(Date.parse(snapshot.collectedAt)) || !Array.isArray(snapshot.partitions)) {
    throw new Error('수집 스냅숏 형식이 올바르지 않습니다.');
  }
  if (requireLive && snapshot.kind !== 'live') throw new Error('공개 빌드에는 실데이터가 필요합니다.');
  const date = seoulDay(snapshot.collectedAt);
  const expected = new Set(expectedPartitions(date.slice(0, 7)).map(({district, month}) => partitionKey(district, month)));
  const present = new Set<string>();
  const districtsWithTrades = new Set<District>();
  for (const part of snapshot.partitions) {
    const key = partitionKey(part.district, part.month);
    if (!expected.has(key) || present.has(key) || !Array.isArray(part.rows) || !Number.isInteger(part.unmatched) ||
        part.unmatched < 0 || !Number.isFinite(Date.parse(part.fetchedAt)) || part.fetchedAt > snapshot.collectedAt) {
      throw new Error(`잘못된 구·월 수집 단위 ${key}`);
    }
    present.add(key);
    for (const trade of part.rows) {
      if (!new RegExp(`^${part.district}-[a-zA-Z0-9-]+$`).test(trade.apartmentId) || !trade.name || !trade.neighborhood ||
          !validDay(trade.date) || !trade.date.startsWith(part.month) || trade.date > date ||
          canonicalArea(trade.area) !== trade.area || !Number.isSafeInteger(trade.price) || trade.price <= 0 ||
          (trade.floor !== null && !Number.isInteger(trade.floor)) || !Object.hasOwn(TRADE_TYPES, trade.type) ||
          typeof trade.cancelled !== 'boolean') {
        throw new Error(`잘못된 계약 행 ${key}`);
      }
      if (!trade.cancelled) districtsWithTrades.add(part.district);
    }
  }
  if (snapshot.kind === 'live' && (present.size !== expected.size || districtsWithTrades.size !== districtCodes.length)) {
    throw new Error(`서울 실데이터 누락. 구·월 ${present.size}/${expected.size}, 유효 거래가 있는 자치구 ${districtsWithTrades.size}/${districtCodes.length}`);
  }
}

export function summarize(trades: readonly PublicTrade[], endMonth: string, monthCount: number) {
  const prices = new Map<string, number[]>();
  for (const trade of trades) {
    if ('cancelled' in trade && trade.cancelled) continue;
    const month = trade.date.slice(0, 7);
    if (!prices.has(month)) prices.set(month, []);
    prices.get(month)!.push(trade.price);
  }
  return monthsEnding(endMonth, monthCount).map((month) => {
    const values = (prices.get(month) ?? []).sort((a, b) => a - b);
    const { length: count } = values;
    const half = Math.floor(count / 2);
    const median = count ? (values[half] + values[Math.floor((count - 1) / 2)]) / 2 : null;
    return { month, median, low: values[0] ?? null, high: values.at(-1) ?? null, count };
  });
}

export function buildCatalog(snapshot: Snapshot) {
  const month = seoulDay(snapshot.collectedAt).slice(0, 7);
  const recent = monthsEnding(month, 36)[0];
  const groups = new Map<string, { district: District; trades: Trade[] }>();
  for (const part of snapshot.partitions) {
    for (const trade of part.rows) {
      if (trade.cancelled) continue;
      if (!groups.has(trade.apartmentId)) groups.set(trade.apartmentId, { district: part.district, trades: [] });
      groups.get(trade.apartmentId)!.trades.push(trade);
    }
  }
  const apartments: Apartment[] = [];
  for (const [id, { district, trades }] of groups) {
    trades.sort((a, b) => b.date.localeCompare(a.date) || b.price - a.price);
    const [{ name, neighborhood, lot, date: latest }] = trades;
    const byArea = new Map<string, PublicTrade[]>();
    for (const { area, date, price, floor, type } of trades) {
      if (!byArea.has(area)) byArea.set(area, []);
      byArea.get(area)!.push({ date, price, floor, type });
    }
    const areas = [...byArea].sort(([a], [b]) => Number(a) - Number(b))
      .map(([area, trades]) => ({ area, trades }));
    const recentCount = (index: number) => areas[index].trades.filter(({ date }) => date.slice(0, 7) >= recent).length;
    let defaultIndex = 0;
    let best = recentCount(0);
    for (let index = 1; index < areas.length; index++) {
      const count = recentCount(index);
      if (count > best) { defaultIndex = index; best = count; }
    }
    apartments.push({ id, district, name, neighborhood, lot, areas, defaultArea: areas[defaultIndex].area, latest, count: trades.length });
  }
  apartments.sort((a, b) => a.name.localeCompare(b.name, 'ko') || a.id.localeCompare(b.id));
  return { month, apartments };
}
