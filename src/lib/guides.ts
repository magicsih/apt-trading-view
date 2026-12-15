import { sitePath } from './site-path.ts';

export const guides = [
  { slug: 'sales-price', title: '아파트 매매 실거래가 읽는 법', summary: '계약일과 신고 시차, 해제 거래, 직거래와 중위가를 실제 서울 거래로 설명합니다.' },
  { slug: 'rent', title: '전월세 실거래 자료 읽는 법', summary: '신고 대상, 신규 계약과 갱신 계약, 전세가율과 월세를 실제 단지의 계약으로 설명합니다.' },
  { slug: 'public-auction', title: '온비드 아파트 공매 기초', summary: '회차마다 낮아지는 최저입찰가와 낙찰가율, 입찰 전에 공고에서 확인할 점을 정리합니다.' },
  { slug: 'subscription', title: '청약 공고와 경쟁률 보는 법', summary: '주택형, 해당지역과 순위, 당첨 가점을 실제 서울 청약 결과로 읽습니다.' },
] as const;
export type GuideSlug = (typeof guides)[number]['slug'];
export const guideUrl = (slug: GuideSlug) => sitePath(`/guides/${slug}/`);
export const guideTitle = (slug: GuideSlug) => guides.find((g) => g.slug === slug)!.title;
