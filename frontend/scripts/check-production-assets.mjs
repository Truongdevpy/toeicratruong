import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { JSDOM } from 'jsdom';

const dist = new URL('../dist/', import.meta.url);
const read = file => readFileSync(new URL(file, dist));
const manifest = JSON.parse(read('.vite/manifest.json'));

function staticImports(entry, visited = new Set()) {
  if (visited.has(entry)) return visited;
  assert.ok(manifest[entry], `Thiếu entry ${entry}`);
  visited.add(entry);
  for (const dependency of manifest[entry].imports ?? []) staticImports(dependency, visited);
  return visited;
}

const entryFiles = new Set([...staticImports('index.html')].map(key => manifest[key].file));
const deferred = new Set(manifest['index.html'].dynamicImports);
const adminEntry = Object.keys(manifest).find(key => manifest[key].name === 'admin');
for (const page of ['AdminPage', 'ArenaGamePage', 'StatisticsPage', 'AITutorPage', 'MockTestsPage']) {
  const key = page === 'AdminPage' ? adminEntry : `src/pages/${page}.tsx`;
  assert.ok(key && deferred.has(key), `${page} cần có điểm tải theo route trong bản build`);
  assert.ok(!entryFiles.has(manifest[key].file), `${page} bị tải cùng entry của học viên`);
}
assert.ok(![...entryFiles].some(file => /\/admin[-.]/.test(file)), 'Chunk Admin nằm trong dependency tải ban đầu');

const jsFiles = [...new Set(Object.values(manifest).map(chunk => chunk.file))].filter(file => file.endsWith('.js'));
for (const group of ['react-vendor', 'charts', 'icons', 'admin-panels']) {
  assert.ok(jsFiles.some(file => file.startsWith(`assets/${group}-`)), `Thiếu chunk ${group}`);
}
const largest = jsFiles.map(file => [file, statSync(new URL(file, dist)).size]).sort((a, b) => b[1] - a[1])[0];
assert.ok(largest[1] <= 500_000, `Chunk ${largest[0]} vượt 500 kB (${largest[1]} byte)`);
const initialBytes = [...entryFiles].filter(file => file.endsWith('.js')).map(read);

const html = read('index.html').toString('utf8');
assert.match(html, /<html lang="vi"(?:\s|>)/);
assert.match(html, /name="description" content="[^"]+"/);
assert.match(html, /name="theme-color" content="#FAF8F4"/);
assert.match(html, /name="twitter:card" content="summary_large_image"/);
for (const property of ['title', 'description', 'type', 'image']) {
  assert.ok(html.includes(`property="og:${property}"`), `Thiếu og:${property}`);
}
const image = new URL(html.match(/property="og:image" content="([^"]+)"/)?.[1]);
assert.equal(image.protocol, 'https:');
assert.equal(read(image.pathname.slice(1)).readUInt16BE(0), 0xffd8, 'OG image phải là JPEG hợp lệ');
assert.match(read('favicon.svg').toString('utf8'), /<svg\b/);

const robots = read('robots.txt').toString('utf8');
assert.ok(robots.split(/\r?\n/).includes('Disallow: /api'));
assert.ok(robots.includes('Allow: /chuan-dau-ra-toeic'));
assert.ok(robots.includes(`Sitemap: ${image.origin}/sitemap.xml`));
const sitemap = read('sitemap.xml').toString('utf8');
const guides = new Map([
  ['/chuan-dau-ra-toeic', /Chuẩn đầu ra TOEIC/],
  ['/thi-thu-toeic-online', /Thi thử TOEIC online/],
  ['/kiem-tra-trinh-do-toeic', /Kiểm tra trình độ TOEIC online/],
]);
for (const path of ['/', ...guides.keys(), '/practice/dictation', '/leaderboard', '/community', '/terms', '/privacy', '/refund-policy']) {
  assert.ok(sitemap.includes(`<loc>${image.origin}${path}</loc>`));
}
assert.doesNotMatch(sitemap, /<loc>https?:\/\/[^<]+\/(?:admin|profile|api|vip|mock-tests)(?:\/|<)/);

const home = new JSDOM(html).window.document;
assert.match(home.querySelector('h1')?.textContent ?? '', /Luyện thi TOEIC theo mục tiêu/);
const schema = JSON.parse(home.getElementById('seo-jsonld').textContent);
assert.deepEqual(schema['@graph'].map(item => item['@type']), ['EducationalOrganization', 'WebSite', 'WebApplication']);
assert.equal(schema['@graph'][1].url, `${image.origin}/`);
for (const [, url] of sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)) {
  const path = new URL(url).pathname;
  const page = path === '/' ? home : new JSDOM(read(`seo-pages/${path.slice(1).replaceAll('/', '-')}.html`).toString('utf8')).window.document;
  assert.equal(page.querySelectorAll('link[rel="canonical"]').length, 1, path);
  assert.equal(page.querySelector('link[rel="canonical"]').href, url, path);
  assert.equal(page.querySelector('meta[property="og:url"]').content, url, path);
  assert.equal(page.querySelector('meta[name="robots"]').content, 'index,follow,max-image-preview:large', path);
  if (guides.has(path)) {
    assert.ok(home.querySelector(`a[href="${path}"]`), `Trang chủ thiếu liên kết đến ${path}`);
    assert.equal(page.querySelectorAll('h1').length, 1, path);
    assert.match(page.querySelector('h1').textContent, guides.get(path));
    assert.ok(page.querySelector('article a[href="/"]'), `Trang ${path} thiếu liên kết về trang chủ`);
  }
}
const fallback = new JSDOM(read('seo-pages/spa.html').toString('utf8')).window.document;
assert.equal(fallback.querySelector('meta[name="robots"]').content, 'noindex,follow');
assert.equal(fallback.querySelector('link[rel="canonical"]'), null);

console.log(`Entry JS ${(initialBytes.reduce((n, file) => n + file.length, 0) / 1000).toFixed(1)} kB, gzip ${(initialBytes.reduce((n, file) => n + gzipSync(file, { level: 9 }).length, 0) / 1000).toFixed(1)} kB`);
console.log(`Chunk lớn nhất ${largest[0]} (${(largest[1] / 1000).toFixed(1)} kB). Route lazy và SEO đạt.`);
