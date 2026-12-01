import { build } from './site-build.js';
try {
  const result = build(process.cwd(), { production: process.argv.includes('--production'), siteUrl: process.env.SITE_URL });
  console.log(`[build] ${result.production ? 'Production' : 'Preview (noindex)'}: ${result.outputs.join(', ')}`);
  console.log(result.origin ? `[build] Origin: ${result.origin}` : '[build] Awaiting confirmed Timeweb HTTPS origin.');
} catch (error) { console.error('[build]', error.message); process.exitCode = 1; }
