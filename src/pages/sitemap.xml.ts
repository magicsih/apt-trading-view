import { properties } from '../lib/auction-data.ts';
import { directory, listings } from '../lib/housing-data.ts';
import type { APIRoute } from 'astro';
import { sitePath } from '../lib/site-path.ts';
import { isPublic } from '../lib/catalog.ts';

export const GET: APIRoute = ({ site }) => {
  const paths: `/${string}`[] = isPublic
    ? [
        '/',
        '/auctions/',
        ...properties.map(({ item }) => `/auctions/${item.id}/` as const),
        '/subscriptions/',
        '/insights/housing/',
        ...listings.map((n) => `/subscriptions/${n.id}/` as const),
        '/insights/',
        '/insights/budget/',
        '/insights/apartments/',
        ...new Set(directory.map(({ district }) => `/seoul/${district}/` as const)),
        ...directory.map(({ id }) => `/apt/${id}/` as const),
      ]
    : [];
  return new Response(
    `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${paths
      .map((path) => `<url><loc>${new URL(sitePath(path), site)}</loc></url>`)
      .join('\n')}</urlset>\n`,
    { headers: { 'Content-Type': 'application/xml; charset=utf-8' } },
  );
};
