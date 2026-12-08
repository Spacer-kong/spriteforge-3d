import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv } from 'vite';
import type { Plugin } from 'vite';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { viteSingleFile } from 'vite-plugin-singlefile';

function offlineMarkup(): Plugin {
  const icon = encodeURIComponent(readFileSync(new URL('./public/favicon.svg', import.meta.url), 'utf8'));
  return {
    name: 'spriteforge-offline-markup',
    transformIndexHtml: {
      order: 'pre',
      handler: (html) => html
        .replace(/<meta\s+(?:property="og:image[^"]*"|name="twitter:image[^"]*")[^>]*>\s*/g, '')
        .replace('href="/favicon.svg"', `href="data:image/svg+xml,${icon}"`),
    },
  };
}

function webAnalytics(token: string): Plugin {
  return {
    name: 'spriteforge-web-analytics',
    apply: 'build',
    transformIndexHtml() {
      if (!token) return [];
      if (!/^[A-Za-z0-9_-]{1,128}$/.test(token)) throw new Error('Expected a Cloudflare Web Analytics site token.');
      return [{
        tag: 'script',
        attrs: {
          defer: true,
          src: 'https://static.cloudflareinsights.com/beacon.min.js',
          'data-cf-beacon': JSON.stringify({ token }),
        },
        injectTo: 'body',
      }];
    },
  };
}

function socialMetadata(canonical: URL | null): Plugin {
  return {
    name: 'spriteforge-social-metadata',
    transformIndexHtml: {
      order: 'pre',
      handler(html) {
        if (!canonical) return;
        const image = new URL('og-image.png', canonical).href;
        return {
          html: html.replaceAll('content="/og-image.png"', `content="${image}"`),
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
  const env = loadEnv(mode, '.', ['VITE_', 'BUILD_TARGET']);
  const isItch = env.BUILD_TARGET === 'itch';
  const isOffline = env.BUILD_TARGET === 'offline';
  const isRelative = isItch || isOffline;
  const origin = spawnSync('git', ['remote', 'get-url', 'origin'], { encoding: 'utf8' }).stdout?.trim() ?? '';
  const repository = origin.match(/^(?:https:\/\/github\.com\/|git@github\.com:)([\w.-]+\/[\w.-]+?)(?:\.git)?$/i)?.[1]
    ?? 'Spacer-kong/spriteforge-3d';
  const siteUrl = (env.VITE_SITE_URL ?? '').trim();
  const canonical = !isRelative && siteUrl ? new URL(siteUrl) : null;
  if (canonical) {
    if (canonical.protocol !== 'https:' || canonical.search || canonical.hash || canonical.username || canonical.password) {
      throw new Error('VITE_SITE_URL must be a public HTTPS URL without credentials, a query, or a fragment.');
    }
    if (!canonical.pathname.endsWith('/')) canonical.pathname += '/';
  }
  return {
    base: isRelative ? './' : '/',
    publicDir: isOffline ? false : 'public',
    build: isOffline ? { modulePreload: false } : undefined,
    define: { 'import.meta.env.VITE_FEEDBACK_REPO': JSON.stringify(repository) },
    plugins: [react(), tailwindcss(), socialMetadata(canonical),
      webAnalytics(isRelative ? '' : (env.VITE_CF_ANALYTICS_TOKEN ?? '').trim()),
      ...(isOffline ? [offlineMarkup(), viteSingleFile({ removeViteModuleLoader: true })] : [])],
  };
});
