import { createHash } from 'node:crypto';
import { median } from './insights.ts';
export const areaDetail = (count: number) => count >= 10;
// 공개 페이지는 색인에서 빼도 링크는 따라가게 한다.
export const robots = (isPublic: boolean, noindex: boolean) =>
  !isPublic ? 'noindex, nofollow' : noindex ? 'noindex' : null;
export function marketStats(rows: readonly { price: number }[]) {
  return {
    count: rows.length,
    price: rows.length ? median(rows.map((r) => r.price).sort((a, b) => a - b)) : null,
  };
}
export function pageDate(prev: { hash: string; date: string } | undefined, hash: string, day: string) {
  return prev?.hash === hash && /^\d{4}-\d{2}-\d{2}$/.test(prev.date) && prev.date <= day ? prev.date : day;
}
// 자료를 다시 확인한 시각은 내용 변경이 아니므로 Checked 컴포넌트가 만든 표시를 빼고 비교한다.
export const contentHash = (title: string, main: string) =>
  createHash('sha256')
    .update(
      title +
        main
          .replace(/<script\b[^>]*src="[^"]+"[^>]*><\/script>/g, '')
          .replace(/<time data-checked\b[^>]*>[^<]*<\/time>/g, ''),
    )
    .digest('hex')
    .slice(0, 24);
