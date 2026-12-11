import type { APIRoute } from 'astro';
import { catalog, isPublic } from '../lib/catalog.ts';

export const GET: APIRoute = ({ site }) => {
  const paths = isPublic ? ['/', '/insights/', '/insights/budget/', ...new Set(catalog.apartments.map(({ district }) => `/seoul/${district}/`)),
    ...catalog.apartments.map(({ id }) => `/apt/${id}/`)] : [];
  return new Response(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${paths.map((path) =>
    `<url><loc>${new URL(path, site)}</loc></url>`).join('\n')}</urlset>\n`, { headers: { 'Content-Type': 'application/xml; charset=utf-8' } });
};
