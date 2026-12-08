import { parseArgs } from 'node:util';
import {
  backfillLaunchLinks, cloudflareLogin, itchProductUrl, npmRun, pagesProject,
  pagesSite, productionEnv, publishPages,
} from './release-tools.mjs';

const { values } = parseArgs({ options: {
  itch: { type: 'string' },
  analytics: { type: 'string' },
  'no-open': { type: 'boolean' },
} });
const itch = itchProductUrl(values.itch);
if (!itch) throw new Error('Usage: npm run publish:site -- --itch "https://username.itch.io/your-pro-product"');
if (values.analytics && !/^[A-Za-z0-9_-]{1,128}$/.test(values.analytics)) {
  throw new Error('Expected a public Cloudflare Web Analytics site token.');
}

cloudflareLogin();
const site = pagesSite(pagesProject());
if (!site) throw new Error('Cloudflare Pages project not found. Run npm run deploy:site first.');
const env = productionEnv({ VITE_SITE_URL: site, VITE_PRO_CHECKOUT_URL: itch });
if (values.analytics !== undefined) env.VITE_CF_ANALYTICS_TOKEN = values.analytics;
npmRun('build', { env });
const url = await publishPages();
npmRun('smoke:live', { args: ['--url', url, '--itch', itch] });

await backfillLaunchLinks(itch, url);
npmRun('launch:hub', { args: values['no-open'] ? ['--no-open'] : [] });
console.log(`Free edition deployed to ${url}`);
