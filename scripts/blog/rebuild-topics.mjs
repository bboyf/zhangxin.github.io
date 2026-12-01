// 从已发布文章的 source 字段重建 topics-used.json，避免并行分支合并时冲突或丢失
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseFrontmatter } from './lib.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const POSTS = join(ROOT, 'blog', 'posts');
const OUT = join(ROOT, 'blog', 'topics-used.json');

const seen = new Set();
const out = [];

for (const file of readdirSync(POSTS).filter((f) => f.endsWith('.md')).sort()) {
  const { data } = parseFrontmatter(readFileSync(join(POSTS, file), 'utf8'));
  const url = data.source ? String(data.source) : '';
  if (url && seen.has(url)) continue;
  if (url) seen.add(url);
  out.push({
    url,
    title: String(data.title || file.replace(/\.md$/, '')),
    date: String(data.date || '').slice(0, 10)
  });
}

out.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
writeFileSync(OUT, JSON.stringify(out, null, 2) + '\n', 'utf8');
console.log(`topics-used.json 重建完成：${out.length} 条`);
