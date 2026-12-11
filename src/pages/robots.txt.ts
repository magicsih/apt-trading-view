import type { APIRoute } from 'astro';
import { sitePath } from '../lib/site-path.ts';
import { isPublic } from '../lib/catalog.ts';

export const GET: APIRoute = ({ site }) => new Response(isPublic
  ? `User-agent: *\nAllow: /\nSitemap: ${new URL(sitePath('/sitemap.xml'), site)}\n`
  : 'User-agent: *\nDisallow: /\n', { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
