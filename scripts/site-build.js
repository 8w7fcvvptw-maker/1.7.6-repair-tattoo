import { readFileSync, writeFileSync, mkdirSync, readdirSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export function productionUrl(value) {
  if (!value) return null;
  const url = new URL(value);
  if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash || url.pathname !== '/' ||
      url.hostname === 'localhost' || !url.hostname.includes('.') || /PLACEHOLDER|example\.(com|org|net)/i.test(value)) throw new Error('Укажите подтверждённый production origin https://domain без пути, query или credentials.');
  return url.origin;
}

export function renderSeo(html, origin, production) {
  html = html.replace(/\s*<link rel="canonical"[^>]*>/g, '')
    .replace(/\s*<meta (?:property="og:(?:url|image)"|name="twitter:image")[^>]*>/g, '')
    .replace(/\s*<meta name="robots"[^>]*>/g, '');
  const image = origin ? `${origin}/images/og-image.png` : null;
  const metas = ['<meta name="robots" content="' + (production ? 'index, follow' : 'noindex, nofollow') + '">'];
  if (origin) metas.push(`<link rel="canonical" href="${origin}/">`, `<meta property="og:url" content="${origin}/">`,
    `<meta property="og:image" content="${image}">`, `<meta name="twitter:image" content="${image}">`);
  html = html.replace('</head>', `  ${metas.join('\n  ')}\n</head>`);
  return html.replace(/(<script type="application\/ld\+json">)([\s\S]*?)(<\/script>)/, (_, open, json, close) => {
    const schema = JSON.parse(json);
    delete schema.url; delete schema.image;
    if (origin) { schema.url = `${origin}/`; schema.image = image; }
    return open + '\n' + JSON.stringify(schema, null, 2) + '\n' + close;
  });
}

function copy(source, destination) {
  mkdirSync(destination, { recursive: true });
  for (const entry of readdirSync(source, { withFileTypes: true })) {
    const from = join(source, entry.name), to = join(destination, entry.name);
    if (entry.isDirectory()) copy(from, to);
    else if (entry.isFile()) writeFileSync(to, readFileSync(from));
  }
}

export function build(root, { production = false, siteUrl } = {}) {
  const config = JSON.parse(readFileSync(join(root, 'site.config.json'), 'utf8'));
  const origin = productionUrl(siteUrl || config.productionUrl);
  const privacy = readFileSync(join(root, 'privacy.html'), 'utf8');
  if (production && !origin) throw new Error('Production заблокирован: подтвердите SITE_URL или site.config.json productionUrl.');
  if (production && /PLACEHOLDER|\[НЕ ЗАПОЛНЕНО\]/.test(privacy)) throw new Error('Production заблокирован: владелец должен заполнить и проверить документы о данных.');
  const out = join(root, 'dist');
  mkdirSync(out, { recursive: true });
  for (const item of ['css', 'js', 'images', 'videos']) copy(join(root, item), join(out, item));
  writeFileSync(join(out, 'privacy.html'), privacy);
  writeFileSync(join(out, 'index.html'), renderSeo(readFileSync(join(root, 'index.html'), 'utf8'), origin, production));
  writeFileSync(join(out, 'robots.txt'), `User-agent: *\n${production ? 'Allow: /' : 'Disallow: /'}\n${production ? `Sitemap: ${origin}/sitemap.xml\n` : ''}`);
  writeFileSync(join(out, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${production ? `\n  <url><loc>${origin}/</loc></url>\n` : ''}</urlset>\n`);
  return { origin, production, out };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = join(dirname(fileURLToPath(import.meta.url)), '..');
  const production = process.argv.includes('--production') || process.env.VERCEL_ENV === 'production';
  try { console.log('[site]', build(root, { production, siteUrl: process.env.SITE_URL })); }
  catch (error) { console.error('[site]', error.message); process.exitCode = 1; }
}
