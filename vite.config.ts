import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv } from 'vite';
import type { Plugin } from 'vite';

function socialMetadata(canonical: URL | null): Plugin {
  return {
    name: 'spriteforge-social-metadata',
    transformIndexHtml: {
      order: 'pre',
      handler(html) {
        if (!canonical) return;
        const image = new URL('social-card.png', canonical).href;
        return {
          html: html.replaceAll('content="/social-card.png"', `content="${image}"`),
          tags: [
            { tag: 'link', attrs: { rel: 'canonical', href: canonical.href }, injectTo: 'head' },
            { tag: 'meta', attrs: { property: 'og:url', content: canonical.href }, injectTo: 'head' },
          ],
        };
      },
    },
  };
}

export default defineConfig(({ mode }) => {
  const siteUrl = (loadEnv(mode, '.', 'VITE_').VITE_SITE_URL ?? '').trim();
  const canonical = siteUrl ? new URL(siteUrl) : null;
  if (canonical) {
    if (canonical.protocol !== 'https:' || canonical.search || canonical.hash || canonical.username || canonical.password) {
      throw new Error('VITE_SITE_URL must be a public HTTPS URL without credentials, a query, or a fragment.');
    }
    if (!canonical.pathname.endsWith('/')) canonical.pathname += '/';
  }
  return {
    base: canonical?.pathname ?? '/',
    plugins: [react(), tailwindcss(), socialMetadata(canonical)],
  };
});
