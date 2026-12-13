import { readFileSync } from 'node:fs';
import { adsEnabled } from './ads.ts';
export const advertising = adsEnabled(process.env.APT_LIVE === '1', process.env);
const seller = readFileSync('public/ads.txt', 'utf8')
  .trim()
  .match(/^google\.com, (pub-\d{16}), DIRECT, f08c47fec0942fa0$/);
if (!seller) throw Error('웹 광고 판매자 파일 형식 오류');
export const publisher = 'ca-' + seller[1];
