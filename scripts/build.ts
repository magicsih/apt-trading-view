import { spawnSync } from 'node:child_process';
import { readdirSync, statSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const check = spawnSync(process.execPath, [resolve('node_modules/astro/bin/astro.mjs'), 'build'], { stdio: 'inherit' });
if (check.error) throw check.error;
if (check.status !== 0) process.exit(check.status ?? 1);

const files = readdirSync('dist', { recursive: true, withFileTypes: true }).filter((file) => file.isFile());
if (files.length + 1 > 20_000) throw new Error('Cloudflare Pages Free 파일 수 한도 초과');
for (const file of files) {
  if (statSync(resolve(file.parentPath, file.name)).size > 25 * 1024 * 1024) throw new Error(`정적 파일 크기 한도 초과: ${file.name}`);
}
writeFileSync('dist/_headers', [
  '/*',
  '  X-Content-Type-Options: nosniff',
  ...(process.env.APT_LIVE === '1'
    ? ['', '/search-index.json', '  X-Robots-Tag: noindex', '', '/insights/budget-data.json', '  X-Robots-Tag: noindex']
    : ['  X-Robots-Tag: noindex, nofollow']),
  '',
].join('\n'));
