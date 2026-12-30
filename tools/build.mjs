#!/usr/bin/env node
// 把 src/ 里的片段拼成单个文件 showcase.html。
// 用法：node tools/build.mjs
//
// 三件事：
// 1. 令牌块只有一个出处：DESIGN.md 文末的“令牌全文”。这里把它原样抄进展示页。
// 2. src/photos/ 里的照片转成内嵌数据写进样式，展示页因此仍然是不联网也能打开的单个文件。
// 3. 其余片段按下面的顺序首尾相接，不做任何改写。
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

export const root = join(dirname(fileURLToPath(import.meta.url)), '..');
export const TOKENS_RE = /\/\* tokens:start[\s\S]*?tokens:end \*\//;

/** 返回展示页的全文。出错时抛出带中文说明的 Error。 */
export function render() {
  const part = name => readFileSync(join(root, 'src', 'parts', name), 'utf8');
  const tokens = readFileSync(join(root, 'DESIGN.md'), 'utf8').match(TOKENS_RE);
  if (!tokens) throw new Error('DESIGN.md 里没找到令牌块（应以 “/* tokens:start” 开头、以 “tokens:end */” 结尾）。');

  const photoDir = join(root, 'src', 'photos');
  const photos = readdirSync(photoDir).filter(f => f.endsWith('.jpg')).sort();
  if (!photos.length) throw new Error('src/photos/ 里没有照片。');
  const photoCss = '/* 真实照片（来源见 src/photos/CREDITS.md）。由 tools/build.mjs 从 src/photos/ 生成，不要手改。 */\n' +
    photos.map(f => `.ph-${f.slice(0, -4)} { background-image: url("data:image/jpeg;base64,${readFileSync(join(photoDir, f)).toString('base64')}"); }`).join('\n') + '\n';

  const html = [
    part('00-head.html'),
    tokens[0] + '\n\n',
    part('02-base.css'), part('03-actions-inputs.css'), part('04-display.css'), part('05-nav-overlay.css'),
    photoCss,
    part('06-utilities.css'),            // 小工具类必须排在所有组件样式之后
    part('07-style-end.html'), part('08-sprite.html'),
    part('10-top-base.html'), part('11-actions-inputs.html'), part('12-display.html'), part('13-nav-overlays.html'),
    part('20-core.js'), part('21-basics-actions-inputs.js'), part('22-display.js'), part('23-nav-overlays.js'),
  ].join('');
  return { html, photos: photos.length };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  try {
    const { html, photos } = render();
    writeFileSync(join(root, 'showcase.html'), html);
    console.log(`已生成 showcase.html：${(Buffer.byteLength(html) / 1024).toFixed(0)} KB，内嵌 ${photos} 张照片。`);
  } catch (e) { console.error(e.message); process.exit(1); }
}
