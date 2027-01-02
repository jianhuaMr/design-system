// 生成 Claude 里“设计系统”页面要用的全部文件，放到 dist/claude-page/。
// 用法：node tools/claude-page.cjs                    全部生成。组件预览要用 Playwright 和它带的 Chromium
//       node tools/claude-page.cjs --no-previews      没有浏览器时：只生成令牌、样式、文档、图标
//       node tools/claude-page.cjs --blobs 文件.json   图片已经传到页面上之后再跑一遍，预览里的照片换成页面上的地址。
//                                                     文件可以直接用从页面上读下来的 project/design-system.json；
//                                                     也可以自己写：{ "Photos/coast.jpg": { "id": 上传后得到的编号, "size": 字节数 }, … }
//       再加 --new-index                              第一次建页面时用：连同页面的索引一起生成
//
// 生成的东西：
//   dist/claude-page/project/   要发到页面上的文件（令牌、样式、说明、预览）
//   dist/claude-page/uploads/   要当图片上传的文件（图标、示例照片）
//   dist/claude-page/local/     只给本地看的：每个预览在浅色、深色下的截图
//
// 数值只有一个出处：DESIGN.md 文末的令牌块。这里把它拆成那个页面认得的 tokens.json，
// 装不进去的部分（字号变量、按条件生效的覆盖）写进 components/bundle.css 的开头。
// 怎么把生成的东西发到页面上，见 CLAUDE.md 里“同步 Claude 里的设计系统页面”一节。
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const REPO = 'jianhuaMr/design-system';
const TITLE = '圆润版';
const root = path.join(__dirname, '..');
const out = path.join(root, 'dist', 'claude-page');
const proj = path.join(out, 'project');
const read = (...p) => fs.readFileSync(path.join(root, ...p), 'utf8');
const writeTo = (base, rel, data) => { const f = path.join(base, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, data); return f; };
const write = (rel, data) => writeTo(proj, rel, data);
const fail = msg => { console.error('出错：' + msg); process.exit(1); };
const argv = process.argv.slice(2);
const flag = name => argv.includes(name);
const opt = name => { const i = argv.indexOf(name); return i >= 0 ? argv[i + 1] : null; };
const git = (...a) => { try { return execFileSync('git', a, { cwd: root, stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim(); } catch (e) { return ''; } };

const design = read('DESIGN.md');
const block = (design.match(/\/\* tokens:start[\s\S]*?tokens:end \*\//) || [])[0];
if (!block) fail('DESIGN.md 里没找到令牌块。');

/* ============================== 一、读令牌块 ============================== */

// 取出某个选择器后面那一对花括号里的内容（只认最外层）
function bodyOf(src, startAt) {
  const open = src.indexOf('{', startAt); let depth = 0;
  for (let i = open; i < src.length; i++) { if (src[i] === '{') depth++; else if (src[i] === '}' && --depth === 0) return src.slice(open + 1, i); }
  fail('令牌块的花括号没配上对。');
}
// 一段声明 → [{ name, value, comment }]，注释是紧跟在这一条后面的那一句
function decls(body) {
  const list = [], re = /--([A-Za-z0-9_-]+)\s*:\s*([^;]+);[ \t]*(?:\/\*\s*([^*]*?)\s*\*\/)?/g; let m;
  while ((m = re.exec(body))) list.push({ name: m[1], value: m[2].trim(), comment: (m[3] || '').trim() });
  return list;
}
const iShared = block.indexOf(':root {');
const iLight = block.indexOf(':root, [data-theme="light"]');
const iDark = block.search(/\n\[data-theme="dark"\]\s*\{/);
if (iShared < 0 || iLight < 0 || iDark < 0) fail('令牌块里少了共用、浅色或深色中的一段。');
const shared = decls(bodyOf(block, iShared)), light = decls(bodyOf(block, iLight)), dark = decls(bodyOf(block, iDark));
const darkMap = Object.fromEntries(dark.map(d => [d.name, d.value]));
const sharedMap = Object.fromEntries(shared.map(d => [d.name, d]));

// 按条件生效的那几段，原样留给 bundle.css
const cut = (from, to) => { const a = block.indexOf(from), b = block.indexOf(to, a); if (a < 0 || b < 0) fail('令牌块里没找到这一段：' + from); return block.slice(a, b).trim(); };
const condSpring = cut('/* 浏览器支持 linear() 时', '/* 深色：系统是深色');
const condRest = cut('/* 减弱动效', '/* tokens:end */');

/* ============================== 二、从 DESIGN.md 的表格里取“用在哪” ============================== */

const cells = line => line.trim().replace(/^\||\|$/g, '').split('|').map(c => c.trim());
const tables = [];   // [{ head: [...], rows: [[...]] }]
{
  const lines = design.slice(0, design.indexOf('## 令牌全文')).split('\n');
  for (let i = 0; i < lines.length; i++) {
    if (/^\|/.test(lines[i]) && /^\|[\s:|-]+\|$/.test((lines[i + 1] || '').trim())) {
      const t = { head: cells(lines[i]), rows: [] }; i += 2;
      while (i < lines.length && /^\|/.test(lines[i])) t.rows.push(cells(lines[i++]));
      tables.push(t);
    }
  }
}
const tokOf = cell => (cell.match(/`--([A-Za-z0-9_-]+)`/g) || []).map(s => s.slice(3, -1));
const plain = s => s.replace(/\*\*/g, '').replace(/`--([A-Za-z0-9_-]+)`/g, '$1').replace(/`/g, '').trim();
const usage = {}, zhName = {};
const pairs = {};       // 前景 → [{ bg, need, light, dark }]
const typeRows = [];    // 字体表
for (const t of tables) {
  const h = t.head.join('|');
  const col = name => t.head.indexOf(name);
  if (h === '前景|背景|要求|浅色|深色|用在哪') { for (const r of t.rows) (pairs[tokOf(r[0])[0]] = pairs[tokOf(r[0])[0]] || []).push({ bg: tokOf(r[1])[0], need: r[2], light: r[3], dark: r[4] }); continue; }
  if (h === '级别|令牌|字号|行高|字重|用在哪') { for (const r of t.rows) typeRows.push({ zh: r[0], name: tokOf(r[1])[0], weight: Number((r[4].match(/\d+/) || [])[0]), use: plain(r[5]) }); continue; }
  const ti = col('令牌'); if (ti < 0) continue;
  const ui = ['用在哪', '给谁', '说明'].map(col).find(i => i >= 0), ni = ['名字', '东西'].map(col).find(i => i >= 0);
  const feel = col('手感');
  for (const r of t.rows) for (const name of tokOf(r[ti])) {
    if (ni >= 0 && r[ni]) zhName[name] = plain(r[ni]);
    let u = ui >= 0 ? plain(r[ui]) : '';
    if (feel >= 0 && u) u += '。手感：' + plain(r[feel]);
    if (u && !usage[name]) usage[name] = u;
  }
}
// 表格里没有的，补在这里。新增令牌而哪里都没写用途时，生成会停下来提醒
const EXTRA = {
  'glass': '玻璃的底色。只给浮在内容上方的导航：粘在顶部的导航条、底部标签栏、图片上的翻页按钮',
  'glass-fallback': '浏览器不支持模糊，或者用户要求“降低透明度”时，玻璃换成的实色',
  'glass-edge': '玻璃边缘那一圈细亮线',
  'glass-lens': '玻璃标签栏里当前项下面的那块亮片',
  'glass-active': '玻璃标签栏里当前项的字和图标',
  'glass-shadow': '玻璃层的阴影',
  'chart-2': '图表第 2 个系列。按 1 到 6 依次取，不跳着用', 'chart-3': '图表第 3 个系列', 'chart-4': '图表第 4 个系列',
  'chart-5': '图表第 5 个系列', 'chart-6': '图表第 6 个系列。没有第 7 种', 'chart-axis': '图表的坐标轴',
  'icon-xs': '最小一档图标：角标、标签里的小叉', 'icon-sm': '小图标：小按钮、说明文字旁边', 'icon-md': '默认图标：按钮、菜单项、输入框', 'icon-lg': '大图标：图标按钮、导航',
  'tile-sm': '类别图标块小号的边长：菜单里', 'tile-md': '类别图标块中号的边长：列表和卡片里', 'tile-lg': '类别图标块大号的边长：页面或分区的开头',
  'r-cat': '类别图标块的圆角，按边长的比例算，三档大小看起来一样圆',
  'w-regular': '正文的字重', 'w-medium': '辅助文字、注释、菜单项的字重', 'w-bold': '标题、按钮、强调的字重。最粗只到这里',
  'ease-out': '不回弹的缓动：大面板、淡入淡出',
  'spring-panel': '大面板的曲线，不回弹',
  'spring-control': '控件的曲线。这里是旧浏览器的退路，支持时由 bundle.css 换成真弹簧',
  'spring-field': '输入框和进度的曲线。这里是旧浏览器的退路，支持时由 bundle.css 换成真弹簧',
  'spring-morph': '形变的曲线。这里是旧浏览器的退路，支持时由 bundle.css 换成真弹簧',
  'spin': '转圈转一圈的时间。开了“减弱动效”时由 bundle.css 放慢',
  'pulse': '骨架屏呼吸一次、不确定进度条来回一次的时间。开了“减弱动效”时由 bundle.css 停掉',
};
const useOf = (name, comment) => {
  let u = usage[name] || EXTRA[name] || comment || '';
  if (!u && /^tint-\d(-ink)?$/.test(name)) u = zhName[name] + '。成对使用：底色配它自己的字色，只用来区分类别或人';
  if (!u) fail(`令牌 --${name} 没有写用途：在 DESIGN.md 的表格里、令牌块的注释里，或者 tools/claude-page.cjs 的 EXTRA 里补上。`);
  if (zhName[name] && !u.startsWith(zhName[name])) u = zhName[name] + '：' + u;
  if (pairs[name]) u += '。' + pairs[name].map(p => `放在 ${p.bg} 上，浅色 ${p.light}，深色 ${p.dark}（要求 ${p.need}）`).join('；');
  if (/^(dur-(control|field|morph))$/.test(name)) u += '。这里的取值是旧浏览器的退路，支持弹簧曲线时由 bundle.css 换成表里的时长';
  return u.replace(/。。/g, '。').slice(0, 990);
};

/* ============================== 三、tokens.json ============================== */

const num = v => v.replace(/(^|[\s(,])\.(\d)/g, '$10.$2');                      // .05 → 0.05
const colorVal = v => /^#[0-9a-fA-F]{3,8}$/.test(v) ? v.toLowerCase() : num(v);
const isColor = v => /^#[0-9a-fA-F]{3,8}$/.test(v) || /^rgba?\([^()]*\)$/.test(v);
const themed = (name, lightV, f) => { const d = darkMap[name]; return d === undefined || d === lightV ? f(lightV) : { light: f(lightV), dark: f(d) }; };

const color = [], shadow = [];
for (const d of [...light, sharedMap.knob]) {
  if (d.name.startsWith('e-') || d.name === 'glass-shadow') shadow.push({ name: d.name, value: themed(d.name, d.value, num), usage: useOf(d.name, d.comment) });
  else if (isColor(d.value)) color.push({ name: d.name, value: themed(d.name, d.value, colorVal), usage: useOf(d.name, d.comment) });
  else fail(`浅色那一段里的 --${d.name} 既不是颜色也不是阴影，这个工具不知道该放到哪。`);
}
const missingDark = dark.filter(d => !light.some(l => l.name === d.name));
if (missingDark.length) fail('深色那一段里有浅色没有的令牌：' + missingDark.map(d => '--' + d.name).join('、'));

const fam = (re, f = num) => shared.filter(d => re.test(d.name)).map(d => ({ name: d.name, value: f(d.value), usage: useOf(d.name, d.comment) }));
const literal = v => num(v.replace(/var\(--([a-z-]+)\)/g, (_, n) => sharedMap[n] ? sharedMap[n].value : fail('令牌里引用了不存在的 --' + n)));
const styles = typeRows.map(r => {
  const size = sharedMap[r.name], lh = sharedMap[r.name + '-lh'];
  if (!size || !lh) fail(`字体表里的 --${r.name} 在令牌块里找不到字号或行高。`);
  return { name: r.name, fontSize: size.value, lineHeight: lh.value, fontWeight: r.weight, sample: '浅色、柔和浮起、圆润 Aa 0123', usage: r.zh + '：' + r.use };
});
if (!styles.length) fail('DESIGN.md 里没找到字体表（表头是“级别、令牌、字号、行高、字重、用在哪”）。');
styles.push({ name: 't-input', fontSize: sharedMap['t-input'].value, sample: '输入框里的字', usage: '输入框里的字。' + sharedMap['t-input'].comment });

// 类别图标块的底是渐变，tokens.json 装不下，写进 bundle.css
const faces = shared.filter(d => /^cat-\d-face$/.test(d.name));
const placed = new Set(['font', 'font-mono', 'glass-filter', 'knob', ...faces.map(d => d.name), ...styles.flatMap(s => [s.name, s.name + '-lh'])]);
const families = {
  spacing: { note: '全部是 4 的倍数。关系越近，间距越小；组和组之间至少是组内的 2 倍。', tokens: fam(/^s-\d+$/) },
  radius: { note: '东西越大，圆角越大。套在里面的圆角等于外圆角减去两者之间的间距，最小 4。按钮永远是胶囊形。', tokens: fam(/^r-/) },
  size: { note: '控件高度、最小可点范围、图标的四档大小、类别图标块的三档大小。', tokens: fam(/^(h-|hit$|icon-|tile-)/) },
  weight: { note: '字重只有这三种。不用 700 以上，不用斜体。', tokens: fam(/^w-/) },
  duration: { note: '动效的时长。只动位置、大小比例和透明度；离场比入场快。开了“减弱动效”时，位移类的时长由 bundle.css 改成瞬间到位。', tokens: fam(/^(dur-|spin$|pulse$)/) },
  easing: { note: '动效的曲线。弹簧曲线装不进这里，写在 bundle.css 里，浏览器支持时自动换上。', tokens: fam(/^(ease-|spring-)/, literal) },
};
for (const f of Object.values(families)) f.tokens.forEach(t => placed.add(t.name));
const unplaced = shared.filter(d => !placed.has(d.name));
if (unplaced.length) fail('这些令牌没有归到任何一类：' + unplaced.map(d => '--' + d.name).join('、') + '。在 tools/claude-page.cjs 里给它们安排位置。');

/* ============================== 四、组件说明（src/claude-page/components.md） ============================== */

const SOURCE_OF = { 基础: 'src/parts/08-sprite.html', 操作: 'src/parts/11-actions-inputs.html', 输入: 'src/parts/11-actions-inputs.html', 展示: 'src/parts/12-display.html', 导航: 'src/parts/13-nav-overlays.html', 浮层: 'src/parts/13-nav-overlays.html' };
const components = read('src', 'claude-page', 'components.md').replace(/^<!--[\s\S]*?-->\s*/, '').split(/^## /m).slice(1).map(chunk => {
  const m = chunk.match(/^([A-Za-z][A-Za-z0-9]*)\n<!-- 名字=(\S+) 组=(\S+)(?: 展示页=(.+?))? -->\n([\s\S]*)$/);
  if (!m) fail('src/claude-page/components.md 里有一段的开头不对：' + chunk.slice(0, 40));
  if (!SOURCE_OF[m[3]]) fail(`组件 ${m[1]} 的组“${m[3]}”不认识。`);
  return { name: m[1], zh: m[2], group: m[3], spec: m[4] || null, body: m[5].trim() + '\n' };
});

const sha = git('rev-parse', '--short', 'HEAD');
const version = (design.match(/版本 ([0-9.]+)/) || [])[1] || '';
const today = new Date().toISOString().slice(0, 10);
const tokens = {
  name: TITLE, version: 1,
  meta: {
    source: 'github', repo: REPO, ref: 'main' + (sha ? '@' + sha : ''),
    paths: { tokens: ['DESIGN.md'], fonts: [], assets: ['src/parts/08-sprite.html', 'src/photos'], docs: ['DESIGN.md', 'REVIEW.md', 'src/claude-page/README.md', 'src/claude-page/components.md'] },
    components: Object.fromEntries(components.map(c => [c.name, SOURCE_OF[c.group]])),
    synced: today, designVersion: version,
  },
  color: { themes: [{ id: 'light', name: '浅色' }, { id: 'dark', name: '深色' }], tokens: color },
  type: {
    fonts: [],
    families: { sans: sharedMap.font.value, mono: sharedMap['font-mono'].value },
    groups: [{ name: '界面文字', family: 'sans', styles }],
  },
  spacing: families.spacing, radius: families.radius,
  shadow: { note: '层级只有三级：平铺（没有阴影）、浮起、悬浮。阴影都是低透明度、大模糊的中性黑；深色模式下改成靠表面变亮来分层。', tokens: shadow },
  size: families.size, weight: families.weight, duration: families.duration, easing: families.easing,
};

// 页面对取值有格式要求，这里先自己查一遍，免得发上去才发现被丢掉
{
  const names = new Set(), bad = [];
  const each = (famName, list) => list.forEach(t => {
    if (!/^[A-Za-z0-9][A-Za-z0-9_.-]{0,63}$/.test(t.name)) bad.push(`${famName}.${t.name}：名字不合规`);
    if (names.has(t.name)) bad.push(`${famName}.${t.name}：名字重复`); names.add(t.name);
    for (const v of typeof t.value === 'string' ? [t.value] : Object.values(t.value)) {
      if (/var\(|url\(|color-mix\(/.test(v)) bad.push(`${famName}.${t.name}：取值里不能有 var()、url()、color-mix()`);
      if (famName === 'color' && !isColor(v)) bad.push(`color.${t.name}：不是页面认得的颜色写法（${v}）`);
      if (famName !== 'color' && famName !== 'shadow' && (v.length > 200 || !/^[A-Za-z0-9 #%(),./+_-]+$/.test(v))) bad.push(`${famName}.${t.name}：取值超长或有页面不收的字符（${v}）`);
      if (famName === 'shadow' && v.length > 400) bad.push(`shadow.${t.name}：超过 400 个字符`);
    }
    if (!t.usage) bad.push(`${famName}.${t.name}：没有用途说明`);
  });
  for (const k of ['color', 'spacing', 'radius', 'shadow', 'size', 'weight', 'duration', 'easing']) each(k, tokens[k].tokens);
  for (const [k, v] of Object.entries(tokens.type.families)) if (v.length > 200 || /[;{}<>\\()]/.test(v)) bad.push(`type.families.${k}：字体栈超过 200 个字符或有不收的字符`);
  if (bad.length) fail('tokens.json 过不了页面的格式要求：\n  ' + bad.join('\n  '));
}

/* ============================== 五、components/bundle.css ============================== */

const part = name => read('src', 'parts', name);
const base = part('02-base.css');
const baseEnd = base.search(/\/\* =+\s*\n\s*展示页自己的版式/);
if (baseEnd < 0) fail('src/parts/02-base.css 里没找到“展示页自己的版式”这个小标题，不知道基础样式到哪里为止。');
const scrollRule = (base.match(/\/\* 组件内部的滚动区[^\n]*\n[^\n]*\{[^}]*\}\n/) || [])[0];
if (!scrollRule) fail('src/parts/02-base.css 里没找到“组件内部的滚动区”那条规则。');
const nav = part('05-nav-overlay.css');
const navEnd = nav.search(/\/\* =+\s*\n\s*“基础”一章用到的示意/);
if (navEnd < 0) fail('src/parts/05-nav-overlay.css 里没找到“基础”一章用到的示意这个小标题，不知道组件样式到哪里为止。');
const typeVars = styles.filter(s => s.lineHeight).map(s => `--${s.name}: ${s.fontSize}; --${s.name}-lh: ${s.lineHeight};`).join('\n  ');
const bridge = `/* 设计系统“${TITLE}”的组件样式。由仓库里的 tools/claude-page.cjs 生成，不要手改。
   先加载令牌（颜色、间距、圆角、阴影等都在那里），再加载这个文件。 */

/* —— 令牌里装不进 tokens.json 的部分：字号变量、主题的明暗声明、按条件生效的覆盖 —— */
:root {
  --font: var(--font-sans);
  ${typeVars}
  --t-input: ${sharedMap['t-input'].value};
  --glass-filter: ${sharedMap['glass-filter'].value};
  /* 类别图标块的底：上面放白色图标，旁边必须有名字 */
  ${faces.map(d => `--${d.name}: ${d.value};`).join('\n  ')}
}
:root, [data-theme="light"] { color-scheme: light; }
[data-theme="dark"] { color-scheme: dark; }

${condSpring}

${condRest}

`;
const bundleCss = bridge + [base.slice(0, baseEnd), scrollRule, part('03-actions-inputs.css'), part('04-display.css'), nav.slice(0, navEnd), part('06-utilities.css')].join('\n');
if (/<\/style/i.test(bundleCss)) fail('组件样式里出现了 </style，页面会把它当成样式表的结尾。');
if (/lint-ignore-start/.test(bundleCss)) fail('反面例子的样式混进了 bundle.css。');

/* ============================== 六、本地预览用的 tokens.css（页面自己会生成，这一份不发布） ============================== */

const esc = n => n.replace(/\./g, '\\.');
const first = v => typeof v === 'string' ? v : v.light;
const themedList = [...color, ...shadow];
const tokensCss = `/* ${TITLE} — 本地预览用，按页面生成 tokens.css 的排法写的。不发布。 */
:root, [data-theme="light"] {
${themedList.map(t => `  --${esc(t.name)}: ${first(t.value)};`).join('\n')}
}
[data-theme="dark"] {
${themedList.filter(t => typeof t.value !== 'string').map(t => `  --${esc(t.name)}: ${t.value.dark};`).join('\n')}
}
:root {
${['spacing', 'radius', 'size', 'weight', 'duration', 'easing'].flatMap(k => tokens[k].tokens).map(t => `  --${esc(t.name)}: ${t.value};`).join('\n')}
${Object.entries(tokens.type.families).map(([k, v]) => `  --font-${k}: ${v};`).join('\n')}
}
${styles.map(s => `.${s.name} { font-family: var(--font-sans); font-size: ${s.fontSize};${s.lineHeight ? ` line-height: ${s.lineHeight};` : ''}${s.fontWeight ? ` font-weight: ${s.fontWeight};` : ''} }`).join('\n')}
`;

/* ============================== 七、图标和照片 ============================== */

const spriteSrc = part('08-sprite.html');
const sprite = spriteSrc.slice(spriteSrc.indexOf('<svg')).trim();
const symbols = {};   // 名字 → { viewBox, inner }
{ const re = /<symbol id="i-([a-z0-9-]+)" viewBox="([^"]+)">([\s\S]*?)<\/symbol>/g; let m; while ((m = re.exec(sprite))) symbols[m[1]] = { viewBox: m[2], inner: m[3] }; }
if (!Object.keys(symbols).length) fail('src/parts/08-sprite.html 里没读到图标。');
const ICON_INK = '#8e8e93';   // 单独的图标文件用的线条颜色：在浅色和深色底上都不低于 3:1
const ICON_ZH = {
  'arrow-right': '向右', 'arrow-up-right': '右上：上涨、打开外部链接', 'check': '对勾：完成、选中', 'plus': '加号：新建、添加', 'minus': '减号', 'x': '叉：关闭、移除、清除',
  'chevron-down': '向下：展开', 'chevron-left': '向左：上一个', 'chevron-right': '向右：下一个', 'sort': '排序', 'bell': '通知', 'search': '搜索', 'home': '首页', 'heart': '收藏',
  'folder': '项目、文件夹', 'inbox': '收件箱', 'user': '一个人', 'users': '多个人、团队', 'edit': '编辑、重命名', 'copy': '复制', 'trash': '删除', 'link': '链接', 'upload': '上传', 'share': '分享',
  'file': '文件', 'image': '图片', 'sun': '浅色', 'moon': '深色', 'monitor': '跟随系统', 'more': '更多', 'sliders': '设置、筛选', 'calendar': '日历', 'info': '说明', 'alert': '提醒、出错',
  'eye': '显示', 'eye-off': '隐藏', 'list': '列表', 'board': '看板', 'timeline': '时间线', 'chart': '图表', 'refresh': '刷新、重试', 'menu': '菜单', 'play': '播放', 'lock': '锁、权限', 'mail': '邮件',
  'trend-up': '趋势', 'table': '表格',
};
const iconNames = Object.keys(symbols);
const noZh = iconNames.filter(n => !ICON_ZH[n]);
if (noZh.length) fail('这些图标还没有写中文说明（tools/claude-page.cjs 里的 ICON_ZH）：' + noZh.join('、'));
const iconFile = n => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${symbols[n].viewBox}" width="24" height="24" fill="none" stroke="${ICON_INK}" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">${symbols[n].inner}</svg>\n`;

const photoDir = path.join(root, 'src', 'photos');
const photos = fs.readdirSync(photoDir).filter(f => f.endsWith('.jpg')).sort();
const credits = {};   // 文件名 → { what, by, url }
for (const line of read('src', 'photos', 'CREDITS.md').split('\n')) {
  const m = line.match(/^\| `([a-z0-9-]+\.jpg)` \| (.+?) \| (.+?) \| (\S+) \|$/);
  if (m) credits[m[1]] = { what: m[2], by: m[3], url: m[4] };
}
const noCredit = photos.filter(f => !credits[f]);
if (noCredit.length) fail('这些照片在 src/photos/CREDITS.md 里没有来源：' + noCredit.join('、'));

/* ============================== 八、文档 ============================== */

// DESIGN.md 的每一章变成页面上的一节，原文照搬。新增了一章而这里没安排时，生成会停下来提醒
const GUIDE = [
  ['guide/00-how-to-use.md', '0 怎么用这份文件'], ['guide/01-direction.md', '1 方向'], ['guide/02-color.md', '2 颜色'], ['guide/03-type-and-copy.md', '3 字体与文案'],
  ['guide/04-spacing.md', '4 间距与尺寸'], ['guide/05-radius.md', '5 圆角'], ['guide/06-elevation.md', '6 阴影与层级'], ['guide/07-motion.md', '7 动效'],
  ['guide/08-components.md', '8 组件规范'], ['guide/09-layout.md', '9 布局规则'], ['guide/10-anti-patterns.md', '10 反模式清单'], ['guide/11-platforms.md', '11 推荐零件和平台说明'],
  ['guide/12-pitfalls.md', '附录 A 实现时踩过的坑（写给 AI）'], ['guide/13-tradeoffs.md', '附录 B 已知取舍'],
];
const GUIDE_SKIP = ['12 修改记录', '附录 C 这些规则从哪来', '令牌全文'];   // 修改记录和出处留在仓库里；令牌全文已经变成 tokens.json
const chapters = {};
{ const parts = design.split(/^## /m).slice(1); for (const p of parts) { const nl = p.indexOf('\n'); chapters[p.slice(0, nl).trim()] = p.slice(nl + 1).trim(); } }
for (const title of Object.keys(chapters)) if (!GUIDE.some(g => g[1] === title) && !GUIDE_SKIP.includes(title)) fail(`DESIGN.md 多了一章“${title}”，在 tools/claude-page.cjs 的 GUIDE 里给它安排位置，或者写进 GUIDE_SKIP。`);
for (const g of GUIDE) if (!chapters[g[1]]) fail(`DESIGN.md 里没找到“${g[1]}”这一章。`);

function writeDocs() {
  const files = [];
  const put = (rel, text) => { write(rel, text); files.push(rel); };
  put('README.md', read('src', 'claude-page', 'README.md'));
  for (const [rel, title] of GUIDE) put(rel, `# ${title}\n\n${chapters[title]}\n`);
  put('guide/14-review.md', read('REVIEW.md').replace(/^# .*$/m, '# 交付前自查清单'));
  for (const c of components) {
    const body = c.body.replace('{{sprite}}', '```html\n' + sprite + '\n```');
    put(`components/${c.name}/README.md`, `# ${c.name}\n\n${body}`);
  }
  put('assets/Icons/README.md', `# Icons\n\n自己画的一套线条图标，共 ${iconNames.length} 个：24 的网格，线宽 1.75，圆头圆角。\n\n这些文件是单色的，线条颜色写死成 \`${ICON_INK}\`，在浅色和深色底上都看得见，只适合预览和下载。做页面时不要用 \`<img>\` 引它们：把 \`components/Icon/README.md\` 里的图标表放进页面，再用 \`<svg class="icon"><use href="#i-名字"/></svg>\`，颜色才会跟着文字走。\n\n${iconNames.map(n => `- \`${n}.svg\` — ${ICON_ZH[n]}。`).join('\n')}\n`);
  put('assets/Photos/README.md', `# Photos\n\n${photos.length} 张真实照片，只在组件预览里当示例用（图片、轮播、玻璃标签栏）。来自 Unsplash，按 Unsplash 的许可使用：可以免费用在商业和非商业项目里，不强制署名。都是 880 × 660，去掉了文件里附带的拍摄信息。\n\n做正式页面时换成自己拍的，或者授权清楚的真实照片，并记下来源。不用渐变色块或画出来的图冒充照片。\n\n${photos.map(f => `- \`${f}\` — ${credits[f].what}。摄影：${credits[f].by}。原图 ${credits[f].url}`).join('\n')}\n`);
  const cover = path.join(root, 'src', 'claude-page', 'cover.html');
  if (fs.existsSync(cover)) put('components/Cover/preview.html', fs.readFileSync(cover, 'utf8'));
  return files;
}

function writeUploads() {
  const dir = path.join(out, 'uploads');
  for (const n of iconNames) writeTo(dir, `Icons/${n}.svg`, iconFile(n));
  for (const f of photos) writeTo(dir, `Photos/${f}`, fs.readFileSync(path.join(photoDir, f)));
}

// 页面的索引。只在第一次建页面时生成；以后改页面时要先读页面上现有的索引，在它上面改
function writeIndex(blobs) {
  const now = new Date().toISOString().replace(/\.\d+Z$/, 'Z');
  const group = (name, tile, files, type) => ({
    name, tile, order: files,
    files: Object.fromEntries(files.map(f => {
      const b = blobs[`${name}/${f}`]; if (!b || !b.id) fail(`--blobs 给的文件里没有 ${name}/${f} 的地址。`);
      return [f, { name: f, blob: b.id, size: b.size || fs.statSync(path.join(out, 'uploads', name, f)).size, type }];
    })),
  });
  const index = {
    v: 3, layout: 'files', createdOnFiles: { v: 1, at: now }, title: TITLE, namespace: 'Yuanrun', libraries: [], sections: {},
    groups: ['Icons', 'Photos'],
    assetGroups: { Icons: group('Icons', 's', iconNames.map(n => n + '.svg'), 'image/svg+xml'), Photos: group('Photos', 'l', photos, 'image/jpeg') },
    blobs: {}, docs: { sections: [] },
    lastChange: { by: 'Claude', at: now, via: `GitHub ${REPO}${sha ? '@' + sha : ''}`, note: `从仓库生成：设计规定 ${version}，${components.length} 个组件，${iconNames.length} 个图标` },
  };
  write('design-system.json', JSON.stringify(index, null, 1) + '\n');
}

module.exports = { root, out, proj, read, write, writeTo, fail, flag, opt, TITLE, tokens, bundleCss, tokensCss, part, components, symbols, iconNames, ICON_ZH, photos, sprite };

if (require.main === module) {
  if (git('status', '--porcelain')) console.log('提醒：工作区有没提交的改动，tokens.json 里记下的版本号是上一次提交的。');
  const blobsFile = opt('--blobs');
  let blobs = blobsFile ? JSON.parse(fs.readFileSync(path.resolve(blobsFile), 'utf8')) : null;
  if (blobs && blobs.assetGroups) blobs = Object.fromEntries(Object.entries(blobs.assetGroups).flatMap(([group, v]) => Object.entries(v.files || {}).map(([f, r]) => [`${group}/${f}`, { id: r.blob, size: r.size }])));
  if (flag('--new-index') && !blobs) fail('--new-index 要和 --blobs 一起用：索引里要写每张图在页面上的地址。');
  execFileSync('node', [path.join(__dirname, 'build.mjs')], { cwd: root, stdio: 'ignore' });   // 预览是从 showcase.html 抄的，先保证它是最新的
  fs.rmSync(out, { recursive: true, force: true });
  write('tokens.json', JSON.stringify(tokens, null, 1) + '\n');
  write('components/bundle.css', bundleCss);
  writeTo(out, 'local/tokens.css', tokensCss);
  writeUploads();
  const docs = writeDocs();
  const count = k => tokens[k].tokens.length;
  console.log(`令牌：颜色 ${count('color')}，阴影 ${count('shadow')}，间距 ${count('spacing')}，圆角 ${count('radius')}，尺寸 ${count('size')}，字重 ${count('weight')}，时长 ${count('duration')}，曲线 ${count('easing')}，文字样式 ${styles.length}`);
  console.log(`样式：components/bundle.css ${(Buffer.byteLength(bundleCss) / 1024).toFixed(0)} KB`);
  console.log(`文档：${docs.length} 个文件（其中组件说明 ${components.length} 个）`);
  console.log(`上传用：图标 ${iconNames.length} 个，照片 ${photos.length} 张`);
  const finish = () => {
    if (flag('--new-index')) { writeIndex(blobs); console.log('索引：project/design-system.json（第一次建页面用）'); }
    if (!fs.existsSync(path.join(proj, 'components', 'Cover', 'preview.html'))) console.log('提醒：还没有封面（src/claude-page/cover.html）。');
    console.log('生成在 dist/claude-page/。');
  };
  if (flag('--no-previews')) { console.log('预览：跳过了（--no-previews）。'); finish(); }
  else require('./claude-page-previews.cjs').run(blobs).then(finish, e => fail(e && e.stack || String(e)));
}
