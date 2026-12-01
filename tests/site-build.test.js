import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync, writeFileSync, existsSync, mkdirSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { productionUrl, renderSeo, build } from '../scripts/site-build.js';
const root = fileURLToPath(new URL('../', import.meta.url));
const html = readFileSync(join(root, 'index.html'), 'utf8');
function copyFixture(from, to) {
  mkdirSync(to, { recursive: true });
  for (const entry of readdirSync(from, { withFileTypes: true })) {
    const source = join(from, entry.name), target = join(to, entry.name);
    if (entry.isDirectory()) copyFixture(source, target);
    else writeFileSync(target, readFileSync(source));
  }
}
function fixture() {
  const folder = mkdtempSync(join(tmpdir(), 'anji-static-'));
  for (const name of ['index.html', 'privacy.html', 'site.config.json']) writeFileSync(join(folder, name), readFileSync(join(root, name)));
  for (const name of ['css', 'js', 'images', 'videos', 'fonts']) copyFixture(join(root, name), join(folder, name));
  writeFileSync(join(folder, '.env'), 'PRIVATE_FIXTURE_ONLY=true');
  return folder;
}
test('preview never fabricates a deployment origin', () => {
  const preview = renderSeo(html, null, false);
  assert.match(preview, /noindex, nofollow/);
  assert.doesNotMatch(preview, /PLACEHOLDER_URL|rel="canonical"|property="og:url"/);
  const schema = JSON.parse(preview.match(/application\/ld\+json">([\s\S]*?)<\/script>/)[1]);
  assert.equal(schema.address, undefined); assert.equal(schema.openingHoursSpecification, undefined);
});
test('confirmed origin populates metadata and indexable artifacts consistently', () => {
  const folder = fixture();
  const result = build(folder, { production: true, siteUrl: 'https://tattoo.test' });
  for (const out of result.outputs) {
    const page = readFileSync(join(out, 'index.html'), 'utf8');
    assert.match(page, /href="https:\/\/tattoo.test\/"/);
    assert.match(page, /content="https:\/\/tattoo.test\/images\/og-image.png"/);
    assert.match(page, /"url": "https:\/\/tattoo.test\/"/);
    assert.match(readFileSync(join(out, 'robots.txt'), 'utf8'), /Sitemap: https:\/\/tattoo.test\/sitemap.xml/);
    assert.match(readFileSync(join(out, 'sitemap.xml'), 'utf8'), /<loc>https:\/\/tattoo.test\/<\/loc>/);
    for (const excluded of ['.env', 'api', 'package.json', 'site.config.json', 'js/booking.js', 'images/work-1.svg']) assert.equal(existsSync(join(out, excluded)), false, excluded);
  }
  writeFileSync(join(result.outputs[1], 'stale.txt'), 'stale');
  const preview = build(folder);
  assert.equal(existsSync(join(preview.outputs[1], 'stale.txt')), false);
  assert.match(readFileSync(join(preview.out, 'robots.txt'), 'utf8'), /Disallow: \//);
  assert.doesNotMatch(readFileSync(join(preview.out, 'sitemap.xml'), 'utf8'), /<loc>/);
});
test('invalid URLs and unknown production origins fail before output', () => {
  assert.equal(productionUrl(null), null);
  for (const value of ['http://tattoo.test', 'https://localhost', 'https://example.com', 'https://user:secret@tattoo.test', 'https://tattoo.test/path', 'https://tattoo.test/?q=x', 'https://anji-tattoo.vercel.app', 'https://tattoo.test/\"><script>']) assert.throws(() => productionUrl(value));
  assert.throws(() => build(root, { production: true }), /SITE_URL/);
});
test('booking is static VK only, obsolete content is absent', () => {
  const privacy = readFileSync(join(root, 'privacy.html'), 'utf8');
  const js = readFileSync(join(root, 'js/main.js'), 'utf8');
  assert.doesNotMatch(html + privacy + js, /<form\b|t\.me\/|telegram|\/api\/send|initBooking|Лётчика|openingHoursSpecification|10%|fonts\.googleapis/i);
  const links = [...html.matchAll(/<a\b[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/g)];
  const booking = links.filter(([tag]) => /(?:Запись в VK|Обсудить|Написать мастеру|Сообщения сообщества)/.test(tag));
  assert.ok(booking.length >= 8);
  for (const [, href] of booking) assert.equal(href, 'https://vk.com/im?sel=-238183715');
  assert.match(html, /href="https:\/\/vk.com\/anjelika_tattoo_vrn"/);
  assert.match(privacy, /не является завершённой политикой/);
});
