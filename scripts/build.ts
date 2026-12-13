import {searchAssets} from "./search-assets.ts";
import { spawnSync } from 'node:child_process';
import { readdirSync, statSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const check = spawnSync(process.execPath, [resolve('node_modules/astro/bin/astro.mjs'), 'build'], { stdio: 'inherit' });
if (check.error) throw check.error;
if (check.status !== 0) process.exit(check.status ?? 1);

await searchAssets();
const files = readdirSync('dist', { recursive: true, withFileTypes: true }).filter((file) => file.isFile());
let bytes = 0;
for (const file of files) {
  bytes += statSync(resolve(file.parentPath, file.name)).size;
}
if(bytes > 990_000_000) throw new Error('GitHub Pages 공개 용량 초과');
writeFileSync('dist/_headers', [
  '/*',
  '  X-Content-Type-Options: nosniff',
  ...(process.env.APT_LIVE === '1'
    ? ['', '/search-index.json', '  X-Robots-Tag: noindex', '', '/insights/budget-data.json', '  X-Robots-Tag: noindex']
    : ['  X-Robots-Tag: noindex, nofollow']),
  '',
].join('\n'));
