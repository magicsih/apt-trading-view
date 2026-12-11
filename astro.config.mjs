import { defineConfig } from 'astro/config';

const siteUrl = new URL(process.env.APT_SITE_URL ?? 'https://apt.seorilabs.com');

export default defineConfig({
  site: siteUrl.origin,
  base: siteUrl.pathname,
  trailingSlash: 'always',
  output: 'static',
  build: { format: 'directory' },
});
