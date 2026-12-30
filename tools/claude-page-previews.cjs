// 把展示页里每个组件的样子抄成 Claude“设计系统”页面上的静态预览。由 tools/claude-page.cjs 调用，不单独运行。
//
// 做法：用浏览器打开 showcase.html，找到每个组件的示例，必要时先点开（菜单、提示条这类），
// 把当时的结构原样抄下来，配上用到的图标和照片，写成 components/<名字>/preview.html。
// 预览里没有交互脚本：样子是真的，点了之后的行为要看展示页。
// 抄完再把每个预览单独打开一遍：量高度、查报错、查会不会横向撑破，并在浅色、深色下拍成图，
// 放在 dist/claude-page/local/shots/ 里供人看。
const fs = require('fs');
const path = require('path');
const g = require('./claude-page.cjs');

const PAD = 24;                    // 预览四周的留白，就是 --s-6
const WIDE = 928;                  // 展示页在 1280 宽的窗口里，宽的那种示例有多宽
const REF = 560;                   // 没指定宽度的预览，量高度时按这么宽来排
const NARROW = 320;                // 没指定宽度的预览，再按这么窄排一遍，查会不会横向撑破
const ORIGIN = 'http://ds.local';  // 本地检查时用的假网址，文件实际从硬盘上取

/* 每个组件怎么抄。没写的按默认：找到展示页里同名的那一格，原样抄下示例。
     before  抄之前先在展示页里做的动作
     remove  抄下来之后拿掉的东西：只为演示而放的按钮和说明
     take    不抄示例那一格，改抄这个元素（浮层的本体在页面末尾）
     width   预览按多宽排版。不写就跟着卡片的宽度走；展示页里宽的那种示例自动按宽的排
     script  预览里带的一小段脚本 */
const RECIPES = {
  Slider: { script: `var s = document.getElementById('slider'), o = document.getElementById('sliderOut');\ns.addEventListener('input', function () { s.style.setProperty('--p', s.value + '%'); o.textContent = s.value + '%'; });` },
  Upload: {
    remove: ['.row:has(#dropDemo)'],
    before: async page => {   // 依次得到：已完成、太大、不是图片、上传到一半
      for (const wait of [2700, 200, 200]) { await page.click('#dropDemo'); await page.waitForTimeout(wait); }
      await page.setInputFiles('#dropInput', { name: '山间小路.jpg', mimeType: 'image/jpeg', buffer: Buffer.alloc(2516582) });
      await page.waitForTimeout(800);
    },
  },
  Stepper: { remove: ['.caption'] },
  Progress: { remove: ['#upMore'] },
  SignInForm: { remove: ['form .caption'] },
  Pagination: { width: 420 },   // 页码多时一行放不下；展示页里是脚本把它收成“第几页”，静态预览做不到，所以固定宽度
  Table: { kind: 'table' },
  TopNav: { before: async page => { await page.click('#navProd'); await page.waitForTimeout(700); } },
  Steps: { remove: ['.row:has(#stepPrev)'] },
  GlassTabBar: { remove: ['.note-pill'] },
  Menu: { before: async page => { await page.click('#menuBtn'); await page.waitForTimeout(700); } },
  Dialog: { kind: 'stage', take: '#dialog' },
  Sheet: { kind: 'stage', take: '#sheet', width: 390 },
  CommandPalette: { remove: ['.row:has(#cmdkOpen)'] },
  Toast: { kind: 'toast' },
  Tooltip: { kind: 'tooltip' },
};

/* 预览自己的样式：只负责把示例摆出来，对应展示页里 .spec-demo 那几条。数值只用令牌 */
const baseCss = g.part('02-base.css');
const ruleOf = sel => {
  const m = baseCss.match(new RegExp('^' + sel.replace(/[.]/g, '\\.') + ' \\{[^}]*\\}', 'm'));
  if (!m) g.fail(`src/parts/02-base.css 里没找到 ${sel} 这条样式，预览要用它。`);
  return m[0].replace(/\s*\n\s*/g, ' ');
};
const CSS = {
  pv: `.pv { display: flex; flex-wrap: wrap; align-items: center; gap: var(--s-4) var(--s-5); min-width: 0; padding: var(--s-6); }
.pv.col { flex-direction: column; flex-wrap: nowrap; align-items: stretch; }
.pv.top { align-items: flex-start; }`,
  row: ruleOf('.row'), caption: ruleOf('.caption'), 'sample-tag': ruleOf('.sample-tag'),
  state: `.pv.col.states { gap: var(--s-8); }
.pv-state { display: flex; flex-direction: column; gap: var(--s-3); min-width: 0; }
.pv-label { font-size: var(--t-small); line-height: var(--t-small-lh); font-weight: var(--w-bold); }`,
  stage: `.pv-stage { display: grid; justify-items: center; padding: var(--s-12) var(--s-4); background: var(--scrim); }
.pv-stage.is-phone { padding: var(--s-24) 0 0; }
.pv-stage > dialog.is-open { position: static; margin: 0; }
.pv-stage > dialog.is-open > .modal, .pv-stage > dialog.is-open > .sheet { max-height: none; }`,
  toast: `.pv.center { justify-content: center; }
.pv > .toasts { position: static; padding: 0; }`,
  icons: `.pv-icons { display: grid; grid-template-columns: repeat(auto-fill, minmax(var(--s-24), 1fr)); gap: var(--s-5) var(--s-2); padding: var(--s-6); }
.pv-icon { display: grid; justify-items: center; gap: var(--s-2); min-width: 0; font-size: var(--t-caption); line-height: var(--t-caption-lh); color: var(--ink-2); text-align: center; }
.pv-icon .icon { font-size: var(--icon-lg); color: var(--ink); }`,
};

/* 在展示页里执行：把要抄的元素复制一份，清理干净，交回 HTML 和它用到的图标、照片、样式名 */
function snap(o) {
  let spec = null, demo = null;
  if (o.title) {
    spec = [...document.querySelectorAll('.spec')].find(s => { const h = s.querySelector('.spec-info h3'); return h && h.textContent.trim() === o.title; });
    if (!spec) return { error: '展示页里没有“' + o.title + '”这一格。' };
    demo = spec.querySelector('.spec-demo');
  }
  const src = o.take ? document.querySelector(o.take) : demo;
  if (!src) return { error: '展示页里没找到 ' + (o.take || '示例') + '。' };
  const box = document.createElement('div'), copy = src.cloneNode(true);
  if (o.take) box.appendChild(copy); else while (copy.firstChild) box.appendChild(copy.firstChild);
  for (const sel of o.remove || []) {
    const hit = box.querySelectorAll(sel);
    if (!hit.length) return { error: '想拿掉 ' + sel + '，但示例里没有它。' };
    hit.forEach(n => n.remove());
  }
  box.querySelectorAll('*').forEach(n => { for (const a of ['data-stress', 'data-demo', 'autofocus']) n.removeAttribute(a); });
  box.querySelectorAll('a[href^="#"]').forEach(a => a.setAttribute('href', '#'));
  // 输入框当前的状态只记在浏览器里，要写回成属性才抄得走
  box.querySelectorAll('input').forEach(n => {
    if (n.type === 'checkbox' || n.type === 'radio') n.toggleAttribute('checked', n.checked);
    else if (n.type === 'file' || n.type === 'password' || !n.value) n.removeAttribute('value');
    else n.setAttribute('value', n.value);
  });
  box.querySelectorAll('textarea').forEach(n => { n.textContent = n.value; });
  if (o.suffix) {   // 同一个东西抄几份时，给编号加后缀，免得重复
    const ids = new Set([...box.querySelectorAll('[id]')].map(n => n.id));
    box.querySelectorAll('[id]').forEach(n => { n.id += o.suffix; });
    for (const a of ['for', 'aria-controls', 'aria-labelledby', 'aria-describedby', 'aria-owns', 'aria-activedescendant'])
      box.querySelectorAll('[' + a + ']').forEach(n => n.setAttribute(a, n.getAttribute(a).split(/\s+/).map(t => ids.has(t) ? t + o.suffix : t).join(' ')));
  }
  if (o.open) { copy.setAttribute('open', ''); copy.classList.add('is-open'); }
  const icons = new Set(), photos = new Set(), classes = new Set();
  box.querySelectorAll('use').forEach(u => { const h = u.getAttribute('href') || ''; if (h.startsWith('#i-')) icons.add(h.slice(3)); });
  box.querySelectorAll('[class]').forEach(n => n.classList.forEach(c => { classes.add(c); if (c.startsWith('ph-')) photos.add(c.slice(3)); }));
  return {
    html: box.innerHTML.trim(), icons: [...icons], photos: [...photos], classes: [...classes], hasForm: !!box.querySelector('form'),
    layout: demo ? [...demo.classList].filter(c => c === 'col' || c === 'top') : [], wide: !!(spec && spec.classList.contains('wide')),
  };
}

/* 把抄来的一块或几块拼成一个预览文件 */
function page(c, o) {
  const icons = [...new Set(o.parts.flatMap(p => p.icons))], photos = [...new Set(o.parts.flatMap(p => p.photos))];
  const classes = new Set(o.parts.flatMap(p => p.classes));
  const unknown = icons.filter(n => !g.symbols[n]);
  if (unknown.length) g.fail(`${c.name} 用到了图标表里没有的图标：${unknown.join('、')}`);
  const css = [...(o.css || [CSS.pv]), ...['row', 'caption', 'sample-tag'].filter(k => classes.has(k) || (o.uses || []).includes(k)).map(k => CSS[k]),
    ...photos.map(n => `.ph-${n} { background-image: url("${o.photoUrl(n + '.jpg')}"); }`)];
  const scripts = [o.script, o.parts.some(p => p.hasForm) ? `document.addEventListener('submit', function (e) { e.preventDefault(); });` : ''].filter(Boolean);
  const sprite = icons.length ? `<svg width="0" height="0" style="position:absolute" aria-hidden="true" focusable="false">\n${icons.map(n => `<symbol id="i-${n}" viewBox="${g.symbols[n].viewBox}">${g.symbols[n].inner}</symbol>`).join('\n')}\n</svg>\n` : '';
  const text = `<!-- @dsCard group="${c.group}" height=200${o.width ? ' width=' + o.width : ''} subtitle="${c.zh}（静态示意）" -->
<!doctype html>
<html>
<head><meta charset="utf-8"><title>${c.name} — preview</title>
<style>
${css.join('\n')}
</style>
</head>
<body>
${sprite}${o.body}
${scripts.length ? `<script>\n${scripts.join('\n')}\n</script>\n` : ''}</body>
</html>
`;
  if (/<(iframe|object|embed|noscript)\b/i.test(text)) g.fail(`${c.name} 的预览里有页面不收的标签（iframe、object、embed、noscript）。`);
  if (Buffer.byteLength(text) > 256 * 1024) g.fail(`${c.name} 的预览超过了 256 KB。`);
  return { text, width: o.width || 0 };
}

async function run(blobs) {
  let chromium;
  try { ({ chromium } = require('playwright')); } catch (e) { g.fail('没有装 Playwright，做不了组件预览。可以加 --no-previews 只生成其余部分。'); }
  const photoUrl = f => blobs ? (blobs['Photos/' + f] && blobs['Photos/' + f].id ? '/_blob/' + blobs['Photos/' + f].id : g.fail(`--blobs 给的文件里没有 Photos/${f} 的地址。`)) : '../../assets/Photos/' + f;
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, colorScheme: 'light', reducedMotion: 'reduce' });
  const show = await ctx.newPage();
  const open = async () => { await show.goto('file://' + path.join(g.root, 'showcase.html')); await show.evaluate(() => document.fonts.ready); await show.waitForTimeout(300); };
  const take = async o => { const r = await show.evaluate(snap, o); if (r.error) g.fail(r.error); return r; };
  const div = (cls, inner, style) => `<div class="${cls}"${style ? ` style="${style}"` : ''}>\n${inner}\n</div>`;
  const made = [];
  await open();
  let dirty = false;   // 展示页被点过之后，下一个组件开始前重新打开，免得互相影响
  for (const c of g.components) {
    const r = RECIPES[c.name] || {};
    let p;
    if (!c.spec) {   // 图标：直接把整张图标表摆出来
      const body = div('pv-icons', g.iconNames.map(n => `<span class="pv-icon"><svg class="icon" aria-hidden="true"><use href="#i-${n}"/></svg><span>${n}</span></span>`).join('\n'));
      p = page(c, { parts: [{ icons: g.iconNames, photos: [], classes: [] }], css: [CSS.icons], body, photoUrl });
    } else {
      if (dirty || r.before || r.kind) { await open(); dirty = false; }
      if (r.before) { await r.before(show); dirty = true; }
      if (r.kind === 'table') {   // 四种状态各抄一份，叠着放
        const parts = [];
        for (const [value, zh] of [['normal', '正常'], ['empty', '空'], ['loading', '加载中'], ['error', '出错']]) {
          await show.click(`#dataChips .chip[data-value="${value}"]`); await show.waitForTimeout(400);
          parts.push({ zh, sample: value === 'normal', ...await take({ take: '#tableCard', suffix: value === 'normal' ? '' : '-' + value }) });
        }
        const body = div('pv col states', parts.map(s => `<section class="pv-state">\n<p class="row"><span class="pv-label">${s.zh}</span>${s.sample ? '<span class="sample-tag">示例数据</span>' : ''}</p>\n${s.html}\n</section>`).join('\n'));
        p = page(c, { parts, css: [CSS.pv, CSS.state], uses: ['row', 'sample-tag'], body, width: WIDE + 2 * PAD, photoUrl });
        dirty = true;
      } else if (r.kind === 'stage') {   // 对话框、底部面板：按打开后的样子，摆在一块压暗的底上
        const part = await take({ take: r.take, open: true });
        p = page(c, { parts: [part], css: [CSS.stage], body: div('pv-stage' + (r.width ? ' is-phone' : ''), part.html), width: r.width, photoUrl });
      } else if (r.kind === 'toast') {
        await show.click('#toastBtn'); await show.click('#toastUndoBtn'); await show.waitForTimeout(700);
        const part = await take({ take: '#toasts' });
        if ((part.html.match(/class="toast is-open"/g) || []).length !== 2) g.fail('提示条没有按预期出现两条。');
        p = page(c, { parts: [part], css: [CSS.pv, CSS.toast], body: div('pv center', part.html), photoUrl });
        dirty = true;
      } else if (r.kind === 'tooltip') {   // 鼠标停在中间那个按钮上，把提示连同它相对按钮的位置一起抄下来
        const at = await show.evaluate(title => {
          const spec = [...document.querySelectorAll('.spec')].find(s => { const h = s.querySelector('.spec-info h3'); return h && h.textContent.trim() === title; });
          const b = spec && spec.querySelectorAll('.spec-demo [data-tip]')[1]; if (!b) return null;
          b.scrollIntoView({ block: 'center' }); const q = b.getBoundingClientRect(); return { x: q.left + q.width / 2, y: q.top + q.height / 2 };
        }, c.spec);
        if (!at) g.fail('展示页里没找到工具提示的示例按钮。');
        await show.mouse.move(at.x, at.y); await show.waitForSelector('#tip.is-open', { timeout: 5000 }); await show.waitForTimeout(300);
        const tip = await show.evaluate(title => {
          const spec = [...document.querySelectorAll('.spec')].find(s => s.querySelector('.spec-info h3').textContent.trim() === title);
          const d = spec.querySelector('.spec-demo').firstElementChild.getBoundingClientRect(), t = document.getElementById('tip'), q = t.getBoundingClientRect();
          return { text: t.textContent, left: Math.round(q.left - d.left), top: Math.round(q.top - d.top) };
        }, c.spec);
        const part = await take({ title: c.spec });
        const lift = Math.max(0, -tip.top);
        const body = div(['pv', ...part.layout].join(' '), `${part.html}\n<div class="tip is-open" role="tooltip" style="position:absolute;left:${PAD + tip.left}px;top:${PAD}px;transform:none">${tip.text}</div>`, `position:relative;padding-top:${PAD + lift}px`);
        p = page(c, { parts: [part], body, photoUrl });
        await show.mouse.move(0, 0); dirty = true;
      } else {
        const part = await take({ title: c.spec, remove: r.remove });
        p = page(c, { parts: [part], body: div(['pv', ...part.layout].join(' '), part.html), width: r.width || (part.wide ? WIDE + 2 * PAD : 0), script: r.script, photoUrl });
      }
    }
    g.write(`components/${c.name}/preview.html`, p.text);
    made.push({ name: c.name, zh: c.zh, group: c.group, width: p.width, rel: `components/${c.name}/preview.html` });
  }
  await show.close();

  /* —— 逐个打开检查 —— */
  const blobFile = blobs ? Object.fromEntries(Object.entries(blobs).map(([k, b]) => [b.id, k])) : {};
  const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.json': 'application/json' };
  const wrap = (html, theme) => html.replace('<html>', `<html data-theme="${theme}">`).replace('<head>', '<head><link rel="stylesheet" href="/local/tokens.css"><link rel="stylesheet" href="/project/components/bundle.css">');
  await ctx.route(ORIGIN + '/**', route => {
    const url = new URL(route.request().url()), p = decodeURIComponent(url.pathname);
    const file = p.startsWith('/_blob/') ? path.join(g.out, 'uploads', blobFile[p.slice(7)] || 'none')
      : p.startsWith('/project/assets/') ? path.join(g.out, 'uploads', p.slice('/project/assets/'.length)) : path.join(g.out, p);
    if (!fs.existsSync(file) || !fs.statSync(file).isFile()) return route.fulfill({ status: 404, body: 'not found' });
    const body = /\/preview\.html$/.test(p) ? wrap(fs.readFileSync(file, 'utf8'), url.searchParams.get('theme') || 'light') : fs.readFileSync(file);
    return route.fulfill({ status: 200, contentType: TYPES[path.extname(file)] || 'application/octet-stream', body });
  });
  const cover = path.join(g.proj, 'components', 'Cover', 'preview.html');
  const list = [...made];
  if (fs.existsSync(cover)) list.unshift({ name: 'Cover', zh: '封面', group: '封面', width: 960, rel: 'components/Cover/preview.html', fixed: Number((fs.readFileSync(cover, 'utf8').match(/height=(\d+)/) || [])[1]) || 288 });
  const problems = [];
  const one = await ctx.newPage();
  let cur = '';
  one.on('console', m => { if (m.type() === 'error') problems.push(`${cur}：控制台报错：${m.text()}`); });
  one.on('pageerror', e => problems.push(`${cur}：脚本出错：${e.message}`));
  one.on('response', res => { if (res.status() >= 400) problems.push(`${cur}：取不到 ${new URL(res.url()).pathname}`); });
  // 窗口故意开得很矮，这样整页的滚动高度就是内容的高度；弹出来的菜单这类超出外框的东西也算在内
  const measure = () => {
    const root = document.querySelector('.pv, .pv-stage, .pv-icons');
    return { all: document.documentElement.scrollHeight, root: root ? root.getBoundingClientRect().bottom + scrollY : 0, sw: document.documentElement.scrollWidth, vw: innerWidth };
  };
  for (const it of list) {
    cur = it.name;
    await one.setViewportSize({ width: it.width || REF, height: 40 });
    await one.goto(`${ORIGIN}/project/${it.rel}`); await one.evaluate(() => document.fonts.ready); await one.waitForTimeout(80);
    const m = await one.evaluate(measure);
    if (m.sw > m.vw) problems.push(`${it.name}：按 ${m.vw} 宽排版时横向撑破了（内容宽 ${m.sw}）。`);
    if (it.fixed) { it.height = it.fixed; continue; }
    it.height = Math.ceil(m.all > m.root + 1 ? m.all + PAD : m.root);
    if (it.height > 4000) problems.push(`${it.name}：预览高 ${it.height}，超过了页面允许的 4000。`);
    const file = path.join(g.proj, it.rel);
    fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace(/height=\d+/, 'height=' + Math.min(4000, Math.max(40, it.height))));
    if (!it.width) {
      await one.setViewportSize({ width: NARROW, height: 40 });
      await one.goto(`${ORIGIN}/project/${it.rel}`); await one.waitForTimeout(80);
      const n = await one.evaluate(measure);
      if (n.sw > n.vw) problems.push(`${it.name}：按 ${NARROW} 宽排版时横向撑破了（内容宽 ${n.sw}）。`);
    }
  }
  /* —— 拍图：每张图放几个预览，浅色、深色各一套 —— */
  const shots = path.join(g.out, 'local', 'shots');
  const sheets = []; let sheet = [], tall = 0;
  for (const it of list) { if (sheet.length && tall + it.height > 1700) { sheets.push(sheet); sheet = []; tall = 0; } sheet.push(it); tall += it.height + 60; }
  if (sheet.length) sheets.push(sheet);
  await one.setViewportSize({ width: 1040, height: 800 });
  for (const theme of ['light', 'dark']) {
    for (let i = 0; i < sheets.length; i++) {
      cur = `第 ${i + 1} 张图（${theme}）`;
      const html = `<!doctype html><meta charset="utf-8"><style>body{margin:0;padding:16px;background:${theme === 'dark' ? '#3a3a3c' : '#c7c7cc'};font:12px/20px sans-serif;color:${theme === 'dark' ? '#fff' : '#000'}}iframe{display:block;border:0;margin:0 0 20px}</style>` +
        sheets[i].map(it => `<div>${it.name}　${it.zh}　${it.width ? '宽 ' + it.width : '跟随卡片（这里按 ' + REF + '）'}，高 ${it.height}</div><iframe src="/project/${it.rel}?theme=${theme}" width="${it.width || REF}" height="${it.height}"></iframe>`).join('');
      g.writeTo(g.out, 'local/sheet.html', html);
      await one.goto(`${ORIGIN}/local/sheet.html`); await one.waitForLoadState('networkidle'); await one.waitForTimeout(250);
      fs.mkdirSync(shots, { recursive: true });
      await one.screenshot({ path: path.join(shots, `${theme}-${String(i + 1).padStart(2, '0')}.png`), fullPage: true });
    }
  }
  await browser.close();
  console.log(`预览：${made.length} 个组件。检查用的图在 dist/claude-page/local/shots/（浅色、深色各 ${sheets.length} 张）。`);
  if (!blobs) console.log('提醒：这一遍预览里的照片用的是本地路径，只适合自己看。发到页面上之前，带 --blobs 再生成一遍。');
  if (problems.length) g.fail('预览有问题：\n  ' + [...new Set(problems)].join('\n  '));
}

module.exports = { run };
