import { createCanvas, GlobalFonts } from '@napi-rs/canvas';
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { resolve } from 'node:path';
import { pageDate } from '../src/lib/search.ts';
import { seoulDay } from '../src/lib/market.ts';

type Manifest = Record<string, { hash: string; date: string }>;
const site = (process.env.APT_SITE_URL ?? 'https://apt.seorilabs.com').replace(/\/$/, '');
const live = process.env.APT_LIVE === '1';
const xml = (root: string, content: string) =>
  `<?xml version="1.0" encoding="UTF-8"?>\n<${root} xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${content}</${root}>\n`;

async function previous(): Promise<Manifest> {
  if (!live || site !== 'https://apt.seorilabs.com') return {};
  const r = await fetch(site + '/search-dates.json', {
    signal: AbortSignal.timeout(20000),
    redirect: 'error',
  });
  if (r.status === 404) return {};
  if (!r.ok) throw Error('사이트맵 변경 기록을 읽을 수 없습니다.');
  return (await r.json()) as Manifest;
}

function cards() {
  const font = 'node_modules/pretendard/dist/web/static/woff/Pretendard-Bold.woff';
  if (!GlobalFonts.registerFromPath(font, 'Seoul')) throw Error('공유 이미지 글꼴 누락');
  const canvas = createCanvas(720, 378);
  const ctx = canvas.getContext('2d');
  return (title: string) => {
    ctx.fillStyle = '#112940';
    ctx.fillRect(0, 0, 720, 378);
    ctx.fillStyle = '#91ebd4';
    ctx.fillRect(40, 40, 6, 24);
    ctx.font = '23px Seoul';
    ctx.fillText('서울 아파트 차트', 60, 61);
    ctx.fillStyle = '#fff';
    ctx.font = '40px Seoul';
    let line = '',
      y = 143;
    for (const word of title.split(/\s+/)) {
      const char = line ? ' ' + word : word;
      if (line && ctx.measureText(line + char).width > 632) {
        if (y >= 243) {
          line += '…';
          break;
        }
        ctx.fillText(line, 40, y, 640);
        y += 53;
        line = word;
      } else line += char;
    }
    ctx.fillText(line, 40, y, 640);
    ctx.fillStyle = '#a6bbd0';
    ctx.font = '21px Seoul';
    ctx.fillText(site.slice(new URL(site).protocol.length + 2), 40, 333, 460);
    for (let i = 0; i < 6; i++) {
      const h = [18, 32, 26, 54, 45, 70][i];
      ctx.fillStyle = i === 5 ? '#91ebd4' : '#3b698c';
      ctx.fillRect(540 + i * 24, 334 - h, 15, h);
    }
    return canvas.toBuffer('image/jpeg', 72);
  };
}

export async function searchAssets() {
  const old = await previous();
  const manifest: Manifest = {};
  const today = seoulDay(new Date());
  const render = cards();
  const groups = new Map<string, string[]>();
  const files = readdirSync('dist', {
    recursive: true,
    withFileTypes: true,
  }).filter((f) => f.name === 'index.html');
  for (const f of files) {
    const html = readFileSync(resolve(f.parentPath, f.name), 'utf8');
    const url = html.match(/<link rel="canonical" href="([^"]+)"/)?.[1];
    const title = html.match(/<title>(.*?)<\/title>/s)?.[1];
    if (!url?.startsWith(site + '/') || !title) throw Error('대표 주소 또는 제목 누락 ' + f.parentPath);
    const name = title
      .split(' | 서울 아파트 차트')[0]
      .replaceAll('&amp;', '&')
      .replaceAll('&#39;', "'")
      .replaceAll('&quot;', '"')
      .replaceAll('&lt;', '<')
      .replaceAll('&gt;', '>');
    writeFileSync(resolve(f.parentPath, 'share.jpg'), render(name));
    if (!live || html.includes('name="robots" content="noindex')) continue;
    const path = url.slice(site.length);
    const main = html.match(/<main[^>]*>([\s\S]*)<\/main>/)?.[1];
    if (!main || manifest[path]) throw Error('본문 누락 또는 중복 URL ' + path);
    const hash = createHash('sha256')
      .update(title + main.replace(/<script\b[^>]*src="[^"]+"[^>]*><\/script>/g, ''))
      .digest('hex')
      .slice(0, 24);
    const date = pageDate(old[path], hash, today);
    manifest[path] = { hash, date };
    const group =
      path.startsWith('/apt/') && path.split('/').length === 5 ? 'areas' : path.split('/')[1] || 'home';
    if (!groups.has(group)) groups.set(group, []);
    groups.get(group)!.push(`<url><loc>${url}</loc><lastmod>${date}</lastmod></url>`);
  }
  const maps = [];
  for (const [group, rows] of groups) {
    const file = 'sitemap-' + group + '.xml';
    writeFileSync('dist/' + file, xml('urlset', rows.sort().join('\n')));
    maps.push(`<sitemap><loc>${site}/${file}</loc></sitemap>`);
  }
  writeFileSync('dist/sitemap.xml', xml('sitemapindex', maps.sort().join('\n')));
  if (live) writeFileSync('dist/search-dates.json', JSON.stringify(manifest));
}
