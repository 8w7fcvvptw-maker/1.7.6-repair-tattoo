import { readFileSync, writeFileSync, mkdirSync, readdirSync, rmSync, lstatSync } from 'node:fs';
import { join, resolve, sep } from 'node:path';

export function productionUrl(value) {
  if (!value) return null;
  const url = new URL(value);
  if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash || url.pathname !== '/' ||
      url.hostname === 'localhost' || !url.hostname.includes('.') || /PLACEHOLDER|example\.(com|org|net)|vercel\.app/i.test(value)) {
    throw new Error('Укажите подтверждённый HTTPS origin Timeweb или согласованного домена без пути, query или credentials.');
  }
  return url.origin;
}

export function renderSeo(html, origin, production) {
  html = html.replace(/\s*<link rel="canonical"[^>]*>/g, '')
    .replace(/\s*<meta (?:property="og:(?:url|image)"|name="twitter:image")[^>]*>/g, '')
    .replace(/\s*<meta name="robots"[^>]*>/g, '');
  const image = origin ? `${origin}/images/og-image.png` : null;
  const metas = [`<meta name="robots" content="${production ? 'index, follow' : 'noindex, nofollow'}">`];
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

export function build(root, { production = false, siteUrl } = {}) {
  root = resolve(root);
  const config = JSON.parse(readFileSync(join(root, 'site.config.json'), 'utf8'));
  const origin = productionUrl(siteUrl || config.productionUrl);
  if (production && !origin) throw new Error('Production заблокирован: задайте фактический SITE_URL или site.config.json productionUrl.');
  const index = readFileSync(join(root, 'index.html'), 'utf8');
  const privacy = readFileSync(join(root, 'privacy.html'), 'utf8');
  if (/PLACEHOLDER|\[НЕ ЗАПОЛНЕНО\]|<form\b|t\.me\/|telegram|\/api\/send/i.test(index + privacy)) throw new Error('Недопустимый устаревший контент в HTML.');
  const ctas = [...index.matchAll(/<a\b[^>]*href="([^"]+)"[^>]*>[\s\S]*?<\/a>/g)];
  for (const [tag, href] of ctas) {
    if (/class="[^"]*(?:nav__link--cta|lux-primary|about__cta(?:\s|$|")|floating-cta__btn)/.test(tag) && href !== 'https://vk.com/im?sel=-238183715') throw new Error('Кнопка записи должна вести в сообщения VK.');
  }
  // Allowlist: copy referenced local resources only, never repository configuration or credentials.
  const assets = new Set(['images/og-image.png', 'fonts/CormorantGaramond-OFL.txt', 'fonts/Inter-OFL.txt']);
  const queue = [index, privacy];
  for (let i = 0; i < queue.length; i++) {
    for (const match of queue[i].matchAll(/(?:src|href|poster|data-src)=["']((?:css|js|images|videos|fonts)\/[^"'#?]+)["']|url\(["']?((?:\.\.\/)?(?:fonts|images)\/[^)"']+)["']?\)/g)) {
      const asset = (match[1] || match[2]).replace(/^\.\.\//, '');
      if (assets.has(asset)) continue;
      if (asset.includes('..') || !resolve(root, asset).startsWith(root + sep)) throw new Error('Invalid asset path');
      assets.add(asset);
      if (/\.(css|js)$/.test(asset)) queue.push(readFileSync(join(root, asset), 'utf8'));
    }
  }
  // Read before replacing output, so a failed validation leaves the previous artifact intact.
  const files = new Map([...assets].map(asset => [asset, readFileSync(join(root, asset))]));
  files.set('index.html', renderSeo(index, origin, production));
  files.set('privacy.html', privacy);
  files.set('robots.txt', `User-agent: *\n${production ? 'Allow: /\nDisallow: /privacy.html' : 'Disallow: /'}\n${production ? `Sitemap: ${origin}/sitemap.xml\n` : ''}`);
  files.set('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${production ? `\n  <url><loc>${origin}/</loc></url>\n` : ''}</urlset>\n`);
  const outputs = ['dist', 'public'].map(name => join(root, name));
  for (const out of outputs) {
    if (!out.startsWith(root + sep) || !['dist', 'public'].includes(out.slice(root.length + 1))) throw new Error('Unexpected output directory');
    try { if (lstatSync(out).isSymbolicLink()) throw new Error('Output must not be a symlink'); } catch (error) { if (error.code !== 'ENOENT') throw error; }
    rmSync(out, { recursive: true, force: true });
    for (const [file, content] of files) {
      const target = join(out, file);
      mkdirSync(join(target, '..'), { recursive: true });
      writeFileSync(target, content);
    }
  }
  return { origin, production, out: outputs[0], outputs };
}
