import { median } from './insights.ts';
export const areaDetail = (count: number) => count >= 10;
export function marketStats(rows: readonly { price: number }[]) {
  return {
    count: rows.length,
    price: rows.length ? median(rows.map((r) => r.price).sort((a, b) => a - b)) : null,
  };
}
export function pageDate(prev: { hash: string; date: string } | undefined, hash: string, day: string) {
  return prev?.hash === hash && /^\d{4}-\d{2}-\d{2}$/.test(prev.date) && prev.date <= day ? prev.date : day;
}
