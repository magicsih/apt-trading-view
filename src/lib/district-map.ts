import { DISTRICTS, districtCodes } from './market.ts';

export const scales = {
  price: {
    title: '매매 중위가', colors: ['#fff2bf','#fed47c','#ff9c53','#de5032','#9e2137'],
    labels: ['7억 미만','7억~10억 미만','10억~15억 미만','15억~20억 미만','20억 이상'],
  },
  count: {
    title: '거래량', colors: ['#def5df','#a8e3bf','#60c0a1','#208476','#07534e'],
    labels: ['200건 미만','200~399건','400~599건','600~799건','800건 이상'],
  },
  change: {
    title: '가격 변동률', colors: ['#2456ac','#96c4fc','#ffffff','#ffba79','#ba460d'],
    labels: ['−5% 이하','−5% 초과 ~ −1%','±1% 미만','+1% ~ +5% 미만','+5% 이상'],
  },
};
export type Metric = keyof typeof scales;
export function mapIndex(metric: Metric, value: number | null) {
  if (value === null) return -1;
  if (metric === 'change') return value <= -5 ? 0 : value <= -1 ? 1 : value < 1 ? 2 : value < 5 ? 3 : 4;
  const cuts = metric === 'price' ? [70000,100000,150000,200000] : [200,400,600,800];
  return cuts.filter(cut => value >= cut).length;
}
export function validateShapes(shapes: {code:string; name:string; d:string}[]) {
  const byCode = new Map(shapes.map(s => [s.code,s]));
  if (shapes.length !== districtCodes.length || districtCodes.some(code =>
    byCode.get(code)?.name !== DISTRICTS[code] || !byCode.get(code)?.d)) {
    throw Error('서울 25개 자치구 경계와 집계 코드가 일치하지 않습니다.');
  }
}
