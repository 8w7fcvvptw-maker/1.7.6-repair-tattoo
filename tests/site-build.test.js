import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,mkdtempSync,mkdirSync,writeFileSync,existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {productionUrl,renderSeo,build} from '../scripts/site-build.js';
const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
test('preview has no fabricated URLs and remains noindex',()=>{
  const preview=renderSeo(html,null,false);assert.match(preview,/noindex, nofollow/);assert.ok(!preview.includes('PLACEHOLDER_URL'));assert.ok(!preview.includes('rel="canonical"'));assert.doesNotThrow(()=>JSON.parse(preview.match(/application\/ld\+json">([\s\S]*?)<\/script>/)[1]));
});
test('confirmed domain consistently populates canonical, OG and JSON-LD',()=>{
  const result=renderSeo(html,'https://tattoo.test',true);assert.match(result,/href="https:\/\/tattoo.test\/"/);assert.match(result,/content="https:\/\/tattoo.test\/images\/og-image.png"/);assert.match(result,/index, follow/);assert.ok(!result.includes('noindex'));
});
test('invalid, insecure or placeholder production URLs fail closed',()=>{
  assert.equal(productionUrl(null),null);
  for(const url of ['http://tattoo.test','https://localhost','https://example.com','https://user:secret@tattoo.test','https://tattoo.test/path','https://tattoo.test/?q=x']) assert.throws(()=>productionUrl(url));
});
test('production build cannot proceed without confirmed domain or completed privacy',()=>{
  const folder=fileURLToPath(new URL('../',import.meta.url));
  assert.throws(()=>build(folder,{production:true}),/SITE_URL/);
  assert.throws(()=>build(folder,{production:true,siteUrl:'https://tattoo.test'}),/документы/);
});

test('production and preview artifacts agree, private source files are excluded',()=>{
  const folder=mkdtempSync(join(tmpdir(),'anji-p0-'));
  for(const dir of ['css','js','images','videos']) mkdirSync(join(folder,dir));
  writeFileSync(join(folder,'site.config.json'),JSON.stringify({productionUrl:'https://tattoo.test'}));
  writeFileSync(join(folder,'privacy.html'),'Fixture with completed content');
  writeFileSync(join(folder,'index.html'),html);
  writeFileSync(join(folder,'.env'),'PRIVATE_FIXTURE_ONLY=true');
  const prod=build(folder,{production:true});
  assert.equal(existsSync(join(prod.out,'.env')),false);
  assert.match(readFileSync(join(prod.out,'robots.txt'),'utf8'),/Sitemap: https:\/\/tattoo.test\/sitemap.xml/);
  assert.match(readFileSync(join(prod.out,'sitemap.xml'),'utf8'),/<loc>https:\/\/tattoo.test\/<\/loc>/);
  const preview=build(folder);
  assert.match(readFileSync(join(preview.out,'robots.txt'),'utf8'),/Disallow: \//);
  assert.ok(!readFileSync(join(preview.out,'sitemap.xml'),'utf8').includes('<loc>'));
  assert.match(readFileSync(join(preview.out,'index.html'),'utf8'),/noindex, nofollow/);
});
