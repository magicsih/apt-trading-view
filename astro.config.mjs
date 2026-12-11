import { defineConfig } from 'astro/config';

export default defineConfig({
  site: 'https://apt.seorilabs.com',
  trailingSlash: 'always',
  output: 'static',
  build: { format: 'directory' },
});
