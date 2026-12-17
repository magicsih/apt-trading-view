import { median } from './insights.ts';
import { formatPrice } from './market.ts';
import type { Lease } from './housing.ts';

// 빌드할 때 넣는 계약과 브라우저가 다시 그리는 계약이 같은 문구와 순서를 쓰도록 함께 사용한다.
export const LEASE_PAGE = 20;
type Amounts = Pick<Lease, 'deposit' | 'rent'>;
type Contract = Amounts & Pick<Lease, 'date' | 'floor' | 'renewal'>;
const middle = (values: number[]) => Math.round(median(values.sort((a, b) => a - b)));

export function leaseSummary(rows: readonly Amounts[], monthly: boolean) {
  if (!rows.length) return '조건에 맞는 계약이 없습니다.';
  return [
    `${rows.length.toLocaleString('ko-KR')}건`,
    `보증금 중위값 ${formatPrice(middle(rows.map((r) => r.deposit)))}원`,
    ...(monthly ? [`월세 중위값 ${middle(rows.map((r) => r.rent)).toLocaleString('ko-KR')}만원`] : []),
  ].join(' · ');
}

export const leaseCells = (r: Contract, monthly: boolean) => [
  r.date,
  formatPrice(r.deposit) + '원',
  ...(monthly ? [r.rent + '만원'] : []),
  String(r.floor ?? '–'),
  r.renewal || '–',
];
