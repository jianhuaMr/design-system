#!/usr/bin/env node
// 设计系统的自动检查。不需要安装任何东西，有 Node 就能跑。
//
//   node tools/check.mjs                   检查这个仓库自己：令牌、对比度、展示页、接入用的那一段
//   node tools/check.mjs <文件或文件夹>…    检查别的项目里的界面文件（html、css、jsx、tsx、vue 等）
//   node tools/check.mjs --selftest        检查这个工具自己还灵不灵
//   node tools/check.mjs --design <路径>   指定 DESIGN.md 的位置（默认自己找）
//   node tools/check.mjs --show-ignored    把标了 lint-ignore 而放行的地方也列出来
//
// 机器只能查出一部分问题：写死的颜色、紫色、表情符号、去掉的焦点框这一类。
// “这一屏有没有重心”“文案是不是人话”这类判断，仍然要按 REVIEW.md 人工看。
//
// 方括号里的编号（如 [A1]）对应 DESIGN.md 第 10 节的反模式编号。
// [底线] 是无障碍这类硬性要求，[令牌] 是数值走样，[接入] 是贴进 CLAUDE.md 的那一段两处不一致。
//
// 故意保留的例外：在那一行写上 lint-ignore 和原因；一整段用 lint-ignore-start 和
// lint-ignore-end 包起来（CSS 里写在 /* */ 注释中，HTML 里写在 <!-- --> 注释中）。
import { readFileSync, existsSync, statSync, readdirSync } from 'node:fs';
import { join, dirname, extname, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const TOKENS_RE = /\/\* tokens:start[\s\S]*?tokens:end \*\//;

/* ============================== 小工具 ============================== */

const blank = s => s.replace(/[^\n]/g, ' ');
const blankRange = (s, a, b) => s.slice(0, a) + blank(s.slice(a, b)) + s.slice(b);
const norm = v => v.replace(/\s+/g, ' ').trim();
const squash = v => v.replace(/\s+/g, '').toLowerCase();

function parseColor(s) {
  s = s.trim();
  let m = s.match(/^#([0-9a-f]{3,8})$/i);
  if (m) {
    let h = m[1];
    if (h.length === 3 || h.length === 4) h = [...h].map(c => c + c).join('');
    if (h.length !== 6 && h.length !== 8) return null;
    const n = i => parseInt(h.slice(i, i + 2), 16);
    return { r: n(0), g: n(2), b: n(4), a: h.length === 8 ? n(6) / 255 : 1 };
  }
  m = s.match(/^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)(?:[\s,/]+([\d.]+%?))?\s*\)$/i);
  if (m) return { r: +m[1], g: +m[2], b: +m[3], a: m[4] === undefined ? 1 : m[4].endsWith('%') ? parseFloat(m[4]) / 100 : +m[4] };
  return null;
}
const lin = c => { c /= 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
const lum = ({ r, g, b }) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
const contrast = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
const floor1 = c => (Math.floor(c * 10 + 1e-9) / 10).toFixed(1) + ':1';
function hue({ r, g, b }) {
  r /= 255; g /= 255; b /= 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn, l = (mx + mn) / 2;
  let h = 0;
  if (d) { h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; h *= 60; if (h < 0) h += 360; }
  return { h, l, sl: d ? d / (1 - Math.abs(2 * l - 1)) : 0, sv: mx ? d / mx : 0, v: mx };
}
// 紫色系（含 Tailwind 的 indigo、violet、purple、fuchsia）
const isPurple = c => { const { h, sl, l } = hue(c); return c.a > 0.3 && h >= 235 && h <= 320 && sl >= 0.35 && l >= 0.2 && l <= 0.9; };
// 霓虹：又亮又饱和的绿、青、品红
// 类别色第 6 种是紫，只许出现在令牌块里这几个名字下（DESIGN.md 第 2.5 节）；类别图标块的底是同色过渡
const PURPLE_OK = /^--(?:cat|tint)-6(?:-(?:face|soft|ink))?$/, FACE = /^--cat-[1-6]-face$/;
const isNeon = c => { const { h, sv, v } = hue(c); return c.a > 0.3 && sv >= 0.85 && v >= 0.95 && ((h >= 75 && h <= 200) || (h >= 280 && h <= 335)); };

/* ============================== 读 CSS ============================== */

/** 把一段 CSS 拆成规则。返回 [{ sel, at: [外层的 @规则], decls: [{ prop, value, offset }], offset }] */
function parseCss(text, baseOffset = 0) {
  const src = text.replace(/\/\*[\s\S]*?\*\//g, blank);
  const rules = [], stack = [];
  let start = 0, paren = 0, quote = null;
  const pushDecl = (a, b) => {
    const top = stack[stack.length - 1];
    if (!top || top.type !== 'rule') return;
    const raw = src.slice(a, b), i = raw.indexOf(':');
    if (i < 0) return;
    const prop = raw.slice(0, i).trim().toLowerCase();
    if (!prop || /[\s{}]/.test(prop)) return;
    top.decls.push({ prop, value: norm(raw.slice(i + 1)), offset: baseOffset + a + (raw.length - raw.trimStart().length) });
  };
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (quote) { if (c === '\\') i++; else if (c === quote) quote = null; continue; }
    if (c === '"' || c === "'") { quote = c; continue; }
    if (c === '(') { paren++; continue; }
    if (c === ')') { if (paren) paren--; continue; }
    if (paren) continue;
    if (c === '{') {
      const prelude = norm(src.slice(start, i));
      if (/^@(media|supports|layer|container|document|scope|starting-style|(-webkit-)?keyframes)\b/.test(prelude)) stack.push({ type: 'at', prelude });
      else {
        const parents = stack.filter(s => s.type === 'rule').map(s => s.sel);
        const r = { type: 'rule', sel: parents.concat(prelude).join(' '), at: stack.filter(s => s.type === 'at').map(s => s.prelude), decls: [], offset: baseOffset + start };
        stack.push(r); rules.push(r);
      }
      start = i + 1;
    } else if (c === ';' || c === '}') {
      pushDecl(start, i);
      if (c === '}') stack.pop();
      start = i + 1;
    }
  }
  return rules;
}

/* ============================== 令牌检查 ============================== */

function readTokens(block) {
  const rules = parseCss(block);
  const pick = (selRe, atRe) => rules.filter(r => selRe.test(r.sel) && (atRe ? r.at.length === 1 && atRe.test(r.at[0]) : r.at.length === 0));
  const toMap = rs => { const o = {}; rs.forEach(r => r.decls.forEach(d => { if (d.prop.startsWith('--')) o[d.prop] = d.value; })); return o; };
  const base = toMap(pick(/^:root$/));
  const modern = toMap(pick(/^:root$/, /^@supports \(transition-timing-function/));
  const light = toMap(pick(/^:root, ?\[data-theme="light"\]$/));
  const darkAuto = toMap(pick(/^:root:not\(\[data-theme="light"\]\)$/, /prefers-color-scheme: ?dark/));
  const darkManual = toMap(pick(/^\[data-theme="dark"\]$/));
  const names = new Set();
  rules.forEach(r => r.decls.forEach(d => { if (d.prop.startsWith('--')) names.add(d.prop); }));
  return { base: { ...base, ...modern }, light, darkAuto, darkManual, names, rules };
}

/** 检查 DESIGN.md 自身。返回 { errors: [文字], notes: [文字], tokens } */
function checkDesign(md, extraDocs = []) {
  const errors = [], notes = [];
  const m = md.match(TOKENS_RE);
  if (!m) return { errors: ['[令牌] DESIGN.md 里没找到令牌块（应以 “/* tokens:start” 开头、以 “tokens:end */” 结尾）'], notes, tokens: null };
  const t = readTokens(m[0]);
  const L = k => t.light[k] ?? t.base[k], D = k => t.darkManual[k] ?? L(k);
  if (t.names.size < 100 || !Object.keys(t.light).length || !Object.keys(t.darkManual).length) errors.push(`[令牌] 令牌块不完整：只读到 ${t.names.size} 个令牌`);
  else notes.push(`令牌块完整，共 ${t.names.size} 个令牌`);

  // 两段深色必须一模一样
  const ka = Object.keys(t.darkAuto), kb = Object.keys(t.darkManual);
  const diff = [...new Set(ka.concat(kb))].filter(k => t.darkAuto[k] !== t.darkManual[k]);
  if (!ka.length) errors.push('[令牌] 没找到“跟随系统的深色”那一段');
  else if (diff.length) errors.push(`[令牌] 两段深色取值不一样：${diff.slice(0, 6).join('、')}${diff.length > 6 ? ' 等 ' + diff.length + ' 个' : ''}。两段必须完全相同`);
  else notes.push(`两段深色取值完全相同（${ka.length} 个）`);
  const orphan = kb.filter(k => L(k) === undefined);
  if (orphan.length) errors.push(`[令牌] 这些令牌只在深色里有，浅色里没有：${orphan.join('、')}`);

  // 正文：去掉代码块，逐行看表格
  const prose = md.replace(/```[\s\S]*?```/g, blank);
  const VALUE = /^(#[0-9A-Fa-f]{3,8}|rgba?\([^)]*\)|-?\d*\.?\d+(px|ms|s)|同左)$/;
  let pairs = 0, cells = 0;
  prose.split('\n').forEach((line, i) => {
    if (!/^\s*\|/.test(line) || /^\s*\|[\s:|-]+\|\s*$/.test(line)) return;
    const row = line.trim().replace(/^\||\|$/g, '').split('|').map(c => c.trim());
    const where = `DESIGN.md 第 ${i + 1} 行`;
    const toks = row.filter(c => /^(`--[a-z][a-z0-9-]*`\s*)+$/.test(c)).flatMap(c => c.match(/--[a-z][a-z0-9-]*/g));
    if (!toks.length) return;
    const unknown = toks.filter(k => !t.names.has(k));
    if (unknown.length) { errors.push(`[令牌] ${where}：令牌块里没有 ${unknown.join('、')}`); return; }
    const ratios = row.filter(c => /^\d+(\.\d+)?:1$/.test(c));
    if (ratios.length === 3 && toks.length === 2) {            // 对比度表：前景、背景、要求、浅色、深色
      const need = parseFloat(ratios[0]);
      [['浅色', L, ratios[1]], ['深色', D, ratios[2]]].forEach(([label, get, stated]) => {
        const fg = parseColor(get(toks[0]) || ''), bg = parseColor(get(toks[1]) || '');
        if (!fg || !bg || fg.a < 1 || bg.a < 1) { errors.push(`[令牌] ${where}：${toks[0]} 配 ${toks[1]} 不是纯色，算不了对比度`); return; }
        const c = contrast(fg, bg);
        if (c < need) errors.push(`[令牌] ${where}：${label}下 ${toks[0]} 配 ${toks[1]} 的对比度是 ${c.toFixed(2)}:1，低于要求的 ${ratios[0]}`);
        else if (floor1(c) !== stated) errors.push(`[令牌] ${where}：${label}下 ${toks[0]} 配 ${toks[1]} 实际是 ${floor1(c)}，表里写的是 ${stated}`);
      });
      pairs++; return;
    }
    const vals = row.filter(c => VALUE.test(c));
    if (!vals.length) return;
    const same = (a, b) => a !== undefined && squash(a) === squash(b);
    if (toks.length === 1 && vals.length === 2) {               // 颜色表：令牌、浅色、深色
      const k = toks[0];
      if (!same(L(k), vals[0])) errors.push(`[令牌] ${where}：${k} 的浅色取值，表里是 ${vals[0]}，令牌块里是 ${L(k)}`);
      if (vals[1] === '同左') { if (t.darkManual[k] !== undefined && !same(t.darkManual[k], L(k))) errors.push(`[令牌] ${where}：${k} 表里写“同左”，但令牌块里深色是 ${t.darkManual[k]}`); }
      else if (!same(t.darkManual[k], vals[1])) errors.push(`[令牌] ${where}：${k} 的深色取值，表里是 ${vals[1]}，令牌块里是 ${t.darkManual[k]}`);
      cells += 2;
    } else if (toks.length === vals.length) {                   // 其他表：几个令牌对几个取值
      toks.forEach((k, j) => { if (!same(L(k), vals[j])) errors.push(`[令牌] ${where}：${k} 表里是 ${vals[j]}，令牌块里是 ${L(k)}`); cells++; });
    } else errors.push(`[令牌] ${where}：这一行有 ${toks.length} 个令牌、${vals.length} 个取值，对不上`);
  });
  if (pairs < 20) errors.push(`[令牌] 对比度表只读到 ${pairs} 组配对（应不少于 20 组）`);
  else if (!errors.some(e => /对比度/.test(e))) notes.push(`对比度：${pairs} 组配对，浅色和深色都达标，和表里写的一致`);
  if (cells && !errors.some(e => /表里/.test(e))) notes.push(`正文表格里的 ${cells} 个取值和令牌块一致`);

  // 正文里提到的令牌都要存在；“`--令牌` 12px”这种写法顺便核对取值
  let mentions = 0;
  [['DESIGN.md', prose]].concat(extraDocs.map(([n, s]) => [n, s.replace(/```[\s\S]*?```/g, blank)])).forEach(([name, text]) => {
    text.split('\n').forEach((line, i) => {
      for (const c of line.matchAll(/`([^`]+)`(\s*-?\d*\.?\d+(?:px|ms))?/g)) {
        const exact = /^--[a-z][a-z0-9-]*$/.test(c[1]);
        const found = exact ? [c[1]] : [...c[1].matchAll(/var\(\s*(--[a-z][a-z0-9-]*)/g)].map(x => x[1]);
        found.forEach(k => { mentions++; if (!t.names.has(k)) errors.push(`[令牌] ${name} 第 ${i + 1} 行提到了 ${k}，令牌块里没有`); });
        if (exact && c[2] && !/^\s*\|/.test(line) && t.names.has(c[1]) && squash(L(c[1]) || '') !== squash(c[2])) errors.push(`[令牌] ${name} 第 ${i + 1} 行：${c[1]} 写的是 ${c[2].trim()}，令牌块里是 ${L(c[1])}`);
      }
    });
  });
  if (mentions && !errors.some(e => /提到了/.test(e))) notes.push(`文档里提到的令牌都存在（${mentions} 处）`);

  // 令牌块里的颜色本身不能犯禁
  for (const r of t.rules) for (const d of r.decls) for (const lit of colorLiterals(d.value)) {
    if (isPurple(lit.color) && !PURPLE_OK.test(d.prop)) errors.push(`[A1] 令牌块里的 ${d.prop} 是紫色（${lit.text}）`);
    else if (isNeon(lit.color)) errors.push(`[A1] 令牌块里的 ${d.prop} 是霓虹色（${lit.text}）`);
  }
  return { errors, notes, tokens: t, block: m[0] };
}

/* ============================== 界面文件检查 ============================== */

const stripUrls = v => v.replace(/url\((?:[^)"']|"[^"]*"|'[^']*')*\)/gi, 'url()');
function colorLiterals(value) {
  const out = [];
  for (const m of stripUrls(value).matchAll(/#[0-9a-f]{3,8}\b|\brgba?\([^()]*\)/gi)) { const color = parseColor(m[0]); if (color) out.push({ text: m[0], color }); }
  return out;
}
const OTHER_COLOR_FN = /\b(?:hsla?|hwb|lab|lch|oklab|oklch)\([^()]*\)/i;
const COLOR_PROPS = /^(color|background(-color|-image)?|border(-(top|right|bottom|left|inline|block)(-(start|end))?)?(-color)?|outline(-color)?|fill|stroke|box-shadow|text-shadow|caret-color|accent-color|text-decoration(-color)?|column-rule(-color)?|stop-color|flood-color)$/;
const NAMED = /\b(white|black|red|blue|green|purple|violet|indigo|orange|yellow|pink|cyan|magenta|teal|gray|grey|silver|navy|gold|crimson|tomato|coral|salmon|lime|aqua|fuchsia|maroon|olive|beige|ivory|lavender|orchid|plum|turquoise|hotpink|deeppink|dodgerblue|royalblue|slateblue|rebeccapurple|whitesmoke|gainsboro|lightgr[ae]y|darkgr[ae]y|dimgr[ae]y)\b/i;
const NAMED_PURPLE = /^(purple|violet|indigo|magenta|fuchsia|lavender|orchid|plum|slateblue|rebeccapurple)$/i;
const LAYOUT_PROPS = /^(width|height|min-width|min-height|max-width|max-height|top|left|right|bottom|inset|margin|margin-.+|padding|padding-.+)$/;
const TIMING = /^(ease|ease-in|ease-out|ease-in-out|linear|step-start|step-end|allow-discrete|normal|initial|inherit|unset|none)$/;

const splitTop = (s, sep = ',') => { const out = []; let depth = 0, cur = ''; for (const c of s) { if (c === '(') depth++; else if (c === ')') depth--; if (c === sep && depth === 0) { out.push(cur); cur = ''; } else cur += c; } out.push(cur); return out.map(x => x.trim()).filter(Boolean); };
function gradients(value) {
  const out = [], v = stripUrls(value), re = /\b(repeating-)?(?:linear|radial|conic)-gradient\(/gi;
  let m;
  while ((m = re.exec(v))) {
    let i = re.lastIndex, depth = 1;
    for (; i < v.length && depth; i++) { if (v[i] === '(') depth++; else if (v[i] === ')') depth--; }
    const args = splitTop(v.slice(re.lastIndex, i - 1));
    if (args.length && /^(to\s|from\s|in\s|at\s|circle|ellipse|closest|farthest|-?[\d.]+(deg|turn|rad|grad)\b)/i.test(args[0])) args.shift();
    const stops = args.map(a => { const first = splitTop(a, ' ')[0] || ''; return { color: squash(first), pos: squash(a.slice(first.length)) }; });
    out.push({ repeating: !!m[1], stops, body: v.slice(re.lastIndex, i - 1) });
  }
  return out;
}

function checkDecl(d, rule, add, st) {
  const { prop, value } = d, low = value.toLowerCase(), noUrl = stripUrls(value), isMask = /mask/.test(prop);
  if (prop.startsWith('--')) st.defs.add(prop);
  for (const r of noUrl.matchAll(/var\(\s*(--[\w-]+)\s*(,)?/g)) st.refs.push({ name: r[1], offset: d.offset, fallback: !!r[2] });

  // 颜色
  for (const lit of colorLiterals(value)) {
    if (isPurple(lit.color)) { if (!(d.inTokens && PURPLE_OK.test(prop))) add('A1', 'error', d.offset, `紫色 ${lit.text}：改用令牌里的颜色`); }
    else if (isNeon(lit.color)) add('A1', 'error', d.offset, `霓虹色 ${lit.text}：改用令牌里的颜色`);
    if (d.inTokens) continue;
    if (isMask && /^#(000|fff|000000|ffffff)$/i.test(lit.text)) continue;
    add('G1', 'error', d.offset, `颜色写死了（${lit.text}）：改用令牌，比如 var(--ink)`);
  }
  if (!d.inTokens) {
    if (OTHER_COLOR_FN.test(noUrl)) add('G1', 'error', d.offset, '颜色写死了：改用令牌');
    if (COLOR_PROPS.test(prop) && !isMask) {
      const nm = noUrl.replace(/var\([^)]*\)/g, '').match(NAMED);
      if (nm) add(NAMED_PURPLE.test(nm[1]) ? 'A1' : 'G1', 'error', d.offset, `用了颜色名 ${nm[1]}：改用令牌`);
    }
  }
  // 渐变
  for (const g of gradients(value)) {
    if (g.repeating) { add('A9', 'error', d.offset, '重复渐变做的纹理背景：换成纯色'); continue; }
    if (isMask) continue;
    const colors = new Set(g.stops.map(s => s.color).filter(c => c && c !== 'transparent'));
    const hardSplit = g.stops.length === 2 && g.stops[0].pos && g.stops[0].pos === g.stops[1].pos;
    if (colors.size >= 2 && !hardSplit && !(d.inTokens && FACE.test(prop))) add('A2', 'error', d.offset, '两种以上颜色的渐变：换成纯色');
    if (/(?<![\d.])[12]px\b/.test(g.body)) st.thinGradient = d.offset;
  }
  if (/^(-webkit-)?background-clip$/.test(prop) && /\btext\b/.test(low)) add('A2', 'error', d.offset, '渐变文字：换成纯色文字');
  if (prop === 'text-shadow' && !/^(none|inherit|initial|unset)$/.test(low)) add('A3', 'error', d.offset, '文字发光或投影：去掉');
  if (/^(-webkit-)?backdrop-filter$/.test(prop) && low !== 'none' && !/glass/i.test(rule.sel)) add('A4', 'error', d.offset, '玻璃效果只给浮在内容上方的导航（.glass）：这里换成实色');
  if (prop === 'background-size') st.hasBgSize = true;
  // 侧边彩条
  if (/^border-(left|right|inline-start|inline-end)(-width)?$/.test(prop)) {
    const w = low.match(/(?<![\w.-])(\d*\.?\d+)px/);
    if (w && +w[1] >= 2 && !/\b(none|transparent)\b/.test(low)) add('A8', 'error', d.offset, '侧边彩色竖条：改用标题、图标或徽标表达');
  }
  if (prop === 'box-shadow' && /inset\s+-?[2-9]px\s+0(px)?\s+0(px)?(\s+0(px)?)?\s+\S/.test(low)) add('A8', 'error', d.offset, '用阴影画的侧边竖条：改用标题、图标或徽标表达');
  // 字
  if (!d.inTokens) {
    if (prop === 'font-size' && (/\d(px|rem|pt)\b/.test(low) || (/^\d*\.?\d+em$/.test(low) && low !== '1em'))) add('G1', 'error', d.offset, `字号写死了（${value}）：改用 var(--t-body) 这类令牌`);
    if (prop === 'font' && /\d(px|rem|pt)\b/.test(low) && !/var\(/.test(low)) add('G1', 'error', d.offset, '字号写死了：改用令牌');
    if (prop === 'font-family' && !/var\(/.test(low) && !/^(inherit|initial|unset)$/.test(low)) add(rule.sel.startsWith('@font-face') ? 'G4' : 'G1', 'error', d.offset, rule.sel.startsWith('@font-face') ? '下载网络字体：正文用系统字体 var(--font)' : '字体写死了：改用 var(--font)');
  }
  if (prop === 'font-weight' && /^(bold|bolder|[7-9]\d\d|1000)$/.test(low)) add('G3', 'error', d.offset, `字重 ${value}：只用 400、500、600`);
  if (prop === 'font' && /(?<![\w.-])(bold|[7-9]00)(?![\w.-])/.test(low)) add('G3', 'error', d.offset, '字重过粗：只用 400、500、600');
  if (prop === 'font-style' && /\b(italic|oblique)\b/.test(low)) add('G3', 'error', d.offset, '斜体：不用');
  if (prop === 'text-transform' && low === 'uppercase') add('G3', 'error', d.offset, '全大写的小标签：不用');
  // 动效
  if (prop === 'transition' || prop === 'transition-property') {
    if (!/^(none|inherit|initial|unset)$/.test(low)) st.motionAt = st.motionAt < 0 ? d.offset : st.motionAt;
    for (const item of splitTop(low)) {
      const words = splitTop(item, ' ');
      const props = prop === 'transition-property' ? words : words.filter(w => /^[a-z-]+$/.test(w) && !TIMING.test(w));
      if (props.includes('all')) add('F3', 'error', d.offset, 'transition: all：写明要变的属性');
      else if (prop === 'transition' && !props.length && !words.every(w => /^var\(/.test(w)) && !/^(none|inherit|initial|unset)$/.test(item)) add('F3', 'error', d.offset, 'transition 没写属性，等于 all：写明要变的属性');
      const layout = props.find(p => LAYOUT_PROPS.test(p));
      if (layout) add('F8', 'warn', d.offset, `用动画改 ${layout}：只有手风琴和小形变可以，其他改用 transform`);
    }
  }
  if ((prop === 'animation' || prop === 'animation-name') && !/^(none|inherit|initial|unset)$/.test(low)) st.motionAt = st.motionAt < 0 ? d.offset : st.motionAt;
  if (/scale(3d)?\(\s*0(\.0+)?\s*([,)])/.test(low)) add('F4', 'error', d.offset, '从 0 开始放大：改成从 0.96（小东西 0.6）加透明度开始');
  // 其他
  if (prop === 'outline' && /^(none|0|0px)\b/.test(low)) st.outlineNone = st.outlineNone ?? d.offset;
  if (prop === 'z-index' && /^\d+$/.test(low) && +low >= 100) add('G8', 'error', d.offset, `层级写成 ${value}：按 DESIGN.md 第 6 节的排号，最大是 50`);
}

const EMOJI = /(?![©®™‼⁉\u2194-\u2199\u21A9\u21AA])\p{Extended_Pictographic}/u;
const DECOR = /[✦✧★☆◆◇❖✪✩✶✷✸✹❋❊※▸▹►▻]/;
const FILLER_ZH = /赋能|助力|一站式|无缝|极致|颠覆|打造|焕新|解锁|全方位|轻松搞定|开启[^，。！？\s]{0,8}之旅|新篇章/;
const FILLER_EN = /\b(?:seamless(?:ly)?|effortless(?:ly)?|supercharg(?:e|es|ed|ing)|elevat(?:e|es|ed|ing)|unlock(?:s|ed|ing)?|game[- ]chang(?:ing|er)|cutting[- ]edge|revolutionary|next[- ]gen(?:eration)?)\b/i;
const GREET = /早上好|上午好|中午好|下午好|晚上好|欢迎回来|\bwelcome back\b|\bgood (?:morning|afternoon|evening)\b/i;
const VAGUE = /出错了|未知错误|something went wrong|an error (?:has )?occurr?ed|\boops\b/i;
const CJK = /[\u4e00-\u9fff]/;

/** 看一段给人读的文字。where：'text'（标签之间的字、属性值）或 'string'（脚本里的字符串）；noSep：不查分隔符（网页标题） */
function checkText(s, offset, add, where, noSep = false) {
  if (!s.trim()) return;
  let m;
  if ((m = s.match(EMOJI))) add('E1', 'error', offset + m.index, `表情符号 ${m[0]}：换成线条图标，或者删掉`);
  if ((m = s.match(DECOR))) add('C7', 'error', offset + m.index, `装饰符号 ${m[0]}：删掉`);
  const sep = noSep ? null : where === 'text'
    ? s.match(/(?:^|\s)[·•|](?=\s|$)/) || s.match(/\S\s+\/\s+\S/)
    : /^\s+[|/]\s+$|^\s*[·•]\s*$/.test(s) ? { index: 0 } : s.match(/\s[·•]\s/) || (CJK.test(s) && !/calc\(/.test(s) ? s.match(/\S\s[|/]\s\S/) : null);
  if (sep) add('C7', 'error', offset + sep.index, '用间隔号、竖线或斜线串信息：拆成分开的小段，靠间距分开');
  if ((m = s.match(FILLER_ZH)) || ((where === 'text' || /\s/.test(s)) && (m = s.match(FILLER_EN)))) add('C2', 'error', offset + m.index, `空话“${m[0]}”：删掉，或者换成具体事实`);
  if ((m = s.match(GREET))) add('C4', 'error', offset + m.index, `寒暄“${m[0]}”：标题直接写最有用的那句`);
  if ((m = s.match(VAGUE))) add('C6', 'error', offset + m.index, `报错太笼统（“${m[0]}”）：写清出了什么事、接下来能做什么`);
}

const TW_COLORS = 'slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose';
const TW_PREFIX = 'bg|text|from|via|to|border|ring|shadow|fill|stroke|decoration|outline|divide|accent|caret|placeholder';
const TW_RULES = [
  [new RegExp(`(?<![\\w-])(?:${TW_PREFIX})-(?:indigo|violet|purple|fuchsia)-(?:50|[1-9]00|950)\\b`), 'A1', 'error', m => `Tailwind 的紫色系 ${m}：改用令牌里的颜色`],
  [new RegExp(`(?<![\\w-])(?:${TW_PREFIX})-(?:${TW_COLORS})-(?:50|[1-9]00|950)\\b`), 'G2', 'error', m => `Tailwind 自带的颜色 ${m}：把令牌写进主题，用令牌的名字`],
  [/(?<![\w-])(?:bg-gradient-to-(?:t|tr|r|br|b|bl|l|tl)|bg-linear-to-\w+|bg-radial|bg-conic)\b/, 'A2', 'error', m => `渐变背景 ${m}：换成纯色`],
  [/(?<![\w-])bg-clip-text\b/, 'A2', 'error', () => '渐变文字：换成纯色文字'],
  [/(?<![\w-])transition-all\b/, 'F3', 'error', () => 'transition-all：写明要变的属性'],
  [/(?<![\w-])font-(?:bold|extrabold|black)\b/, 'G3', 'error', m => `字重 ${m}：只用 400、500、600`],
  [/(?<![\w-])shadow-(?:sm|md|lg|xl|2xl|inner)(?![\w-])/, 'G2', 'error', m => `Tailwind 默认阴影 ${m}：改用令牌里的三级阴影`],
  [/(?<![\w-])animate-bounce\b/, 'F2', 'error', () => '跳动的装饰动效：去掉'],
  [/(?<![\w-])animate-ping\b/, 'D4', 'warn', () => '一直跳的圆点：只有真的实时才放'],
  [/\bdata-aos\s*=|\bAOS\.init\(|\bScrollReveal\(|\bwhileInView\s*=|\bScrollTrigger\b/, 'F1', 'error', () => '滚动时淡入：内容直接放在那里'],
  [/\b(?:i-|icon-|lucide-|#)?(?:sparkles?|magic-?wand|wand-?sparkles)\b|\b(?:Sparkles?|Wand2|WandSparkles|MagicWand)(?:Icon)?\b/, 'D5', 'error', () => '闪光或魔法棒图标：直接写这个功能做什么'],
];

const attr = (attrs, name) => {
  const m = attrs.match(new RegExp(`(?:^|\\s)${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|\\{([^}]*)\\}|([^\\s>]+))`, 'i'));
  if (m) return m[1] ?? m[2] ?? m[3] ?? m[4] ?? '';
  return new RegExp(`(?:^|\\s)${name}(?=\\s|/|$)`, 'i').test(attrs) ? '' : null;
};
function* scanTags(markup, names) {
  const re = new RegExp(`<(${names})\\b`, 'g');
  let m;
  while ((m = re.exec(markup))) {
    let i = re.lastIndex, q = null, depth = 0;
    const limit = Math.min(markup.length, i + 6000);
    for (; i < limit; i++) {
      const c = markup[i];
      if (q) { if (c === q) q = null; continue; }
      if (c === '"' || c === "'" || c === '`') q = c;
      else if (c === '{') depth++;
      else if (c === '}') depth = Math.max(0, depth - 1);
      else if (c === '>' && depth === 0) break;
    }
    if (i >= limit) continue;
    yield { name: m[1], attrs: markup.slice(re.lastIndex, i), start: m.index, end: i + 1 };
    re.lastIndex = i + 1;
  }
}
const innerOf = (markup, t) => { const close = markup.slice(t.end).search(new RegExp(`</${t.name}\\s*>`, 'i')); return close < 0 ? null : markup.slice(t.end, t.end + close); };
const textOf = inner => inner.replace(/<svg[\s\S]*?<\/svg>/gi, '').replace(/<[^>]*>/g, '').replace(/&nbsp;|&#160;/g, ' ').trim();

const kindOf = name => { const e = extname(name).toLowerCase(); return ['.css', '.scss', '.less', '.pcss'].includes(e) ? 'css' : ['.html', '.htm', '.vue', '.svelte', '.astro'].includes(e) ? 'markup' : ['.js', '.jsx', '.ts', '.tsx', '.mjs', '.cjs'].includes(e) ? 'code' : null; };

/** 检查一个文件。返回 { findings, ignored, defs, refs, motionAt, reduced } */
function lintFile(name, text, kind = kindOf(name)) {
  const st = { defs: new Set(), refs: [], motionAt: -1, outlineNone: undefined, hasBgSize: false, thinGradient: undefined };
  const findings = [];
  const ignoredList = [];
  const ign = [];
  for (const m of text.matchAll(/lint-ignore-start[\s\S]*?lint-ignore-end/g)) ign.push([m.index, m.index + m[0].length]);
  for (const m of text.matchAll(/^.*lint-ignore(?!-start|-end).*$/gm)) ign.push([m.index, m.index + m[0].length]);
  const add = (id, level, offset, msg) => { (ign.some(([a, b]) => offset >= a && offset < b) ? ignoredList : findings).push({ id, level, offset, msg }); };
  const tokenRanges = [...text.matchAll(new RegExp(TOKENS_RE, 'g'))].map(m => [m.index, m.index + m[0].length]);

  let css = [], js = [], markup = '';
  if (kind === 'css') css = [{ text, offset: 0 }];
  else if (kind === 'markup') {
    markup = text;
    for (const m of text.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi)) { const off = m.index + m[0].indexOf('>') + 1; css.push({ text: m[1], offset: off }); markup = blankRange(markup, off, off + m[1].length); }
    for (const m of text.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)) { const off = m.index + m[0].indexOf('>') + 1; js.push({ text: m[1], offset: off }); markup = blankRange(markup, off, off + m[1].length); }
    markup = markup.replace(/<!--[\s\S]*?-->/g, blank);
  } else { js = [{ text, offset: 0 }]; markup = text.replace(/\/\*[\s\S]*?\*\//g, blank).replace(/(^|[\s;{}(),])\/\/[^\n]*/g, (m, p) => p + blank(m.slice(p.length))); }

  // —— 样式 ——
  const allCss = css.map(c => c.text).join('\n');
  for (const chunk of css) {
    if (/@import\s+(?:url\()?["']?[^"');]*(?:fonts\.googleapis|fonts\.gstatic|typekit|fonts\.bunny|fontshare)/i.test(chunk.text)) add('G4', 'error', chunk.offset + chunk.text.search(/@import/), '下载网络字体：正文用系统字体 var(--font)');
    for (const rule of parseCss(chunk.text, chunk.offset)) {
      st.hasBgSize = false; st.thinGradient = undefined;
      if (rule.sel.startsWith('@font-face')) add('G4', 'error', rule.offset, '下载网络字体：正文用系统字体 var(--font)');
      for (const d of rule.decls) { d.inTokens = tokenRanges.some(([a, b]) => d.offset >= a && d.offset < b); checkDecl(d, rule, add, st); }
      if (st.hasBgSize && st.thinGradient !== undefined) add('A9', 'error', st.thinGradient, '用渐变画的网格或点阵背景：换成纯色');
    }
  }
  if (st.outlineNone !== undefined && !/:focus-visible/.test(allCss)) add('G6', 'error', st.outlineNone, '去掉了焦点框，又没有 :focus-visible 的替代样式');

  // —— 标签 ——
  if (markup) {
    const isDoc = /<html\b/i.test(markup);
    for (const t of scanTags(markup, 'img|Image|button|input|textarea|select|div|span|li|td|tr|p|section|html|meta|link|a|svg|path|circle|rect|line|polyline|polygon|ellipse|g|stop|text|use')) {
      const n = t.name.toLowerCase(), a = t.attrs, spread = /\{\s*\.\.\./.test(a);
      const style = attr(a, 'style');
      if (style && !style.includes('{')) {       // 行内样式
        const rule = { sel: '[style]', at: [], decls: [] };
        splitTop(style.replace(/\(([^()]*)\)/g, m => m.replace(/;/g, '\u0000')), ';').forEach(p => { const i = p.indexOf(':'); if (i > 0) rule.decls.push({ prop: p.slice(0, i).trim().toLowerCase(), value: norm(p.slice(i + 1).replace(/\u0000/g, ';')), offset: t.start }); });
        rule.decls.forEach(d => checkDecl(d, rule, add, st));
      }
      for (const c of ['fill', 'stroke', 'color', 'bgcolor', 'stop-color', 'stopColor', 'flood-color', 'floodColor']) { const v = attr(a, c); const col = v && parseColor(v); if (col) add(isPurple(col) ? 'A1' : 'G1', 'error', t.start, `${isPurple(col) ? '紫色' : '颜色写死了'}（${c}="${v}"）：改用令牌，比如 currentColor 或 var(--ink)`); }
      const tabindex = attr(a, 'tabindex'); if (tabindex && /^[1-9]/.test(tabindex)) add('底线', 'error', t.start, 'tabindex 大于 0 会打乱键盘顺序：去掉');
      if (n === 'img' || t.name === 'Image') { if (attr(a, 'alt') === null && !spread && attr(a, 'aria-hidden') === null && attr(a, 'role') !== 'presentation') add('底线', 'error', t.start, '图片没有替代文字：加 alt（纯装饰的写 alt=""）'); }
      else if (n === 'html') { if (attr(a, 'lang') === null) add('底线', 'error', t.start, '<html> 没写语言：加 lang="zh-CN"'); }
      else if (n === 'meta') { if (/viewport/i.test(attr(a, 'name') || '') && /user-scalable\s*=\s*(no|0)|maximum-scale\s*=\s*1(\.0+)?(?!\d|\.)/i.test(attr(a, 'content') || '')) add('E15', 'error', t.start, '禁止了缩放页面：去掉 user-scalable 和 maximum-scale'); }
      else if (n === 'link') { if (/fonts\.googleapis|fonts\.gstatic|typekit|fonts\.bunny|fontshare|rsms\.me\/inter/i.test(attr(a, 'href') || '')) add('G4', 'error', t.start, '下载网络字体：正文用系统字体 var(--font)'); }
      else if (['input', 'textarea', 'select'].includes(n)) {
        const type = (attr(a, 'type') || 'text').toLowerCase(), id = attr(a, 'id');
        if (['hidden', 'submit', 'button', 'reset', 'image'].includes(type) || spread) continue;
        const before = markup.slice(0, t.start);
        const labelled = attr(a, 'aria-label') !== null || attr(a, 'aria-labelledby') !== null || attr(a, 'title') !== null
          || before.lastIndexOf('<label') > before.lastIndexOf('</label')
          || (id !== null && (/[{}$]/.test(id) || new RegExp(`(?:for|htmlFor)\\s*=\\s*["'{]\\s*["']?${id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}["'}]`).test(markup)));
        if (!labelled) add('E6', 'error', t.start, '输入框没有标签：加一个一直看得见的标签，不要只靠占位文字');
      } else if (n === 'button' || (/^(a|span|div)$/.test(n) && /\b(btn|button)\b/i.test(attr(a, 'class') ?? attr(a, 'className') ?? ''))) {
        const inner = innerOf(markup, t); if (inner === null) continue;
        const txt = textOf(inner);
        if (n === 'button' && !txt && !spread && attr(a, 'aria-label') === null && attr(a, 'aria-labelledby') === null && attr(a, 'title') === null && !/\balt\s*=\s*["'][^"']+|aria-label/.test(inner)) add('底线', 'error', t.start, '只有图标的按钮没有名字：加 aria-label');
        if (/[→➜➔➝⟶»›]|&rarr;|&#8594;|&#x2192;|(?:^|\s)->(?:\s|$)/.test(txt)) add('C7', 'error', t.start, '按钮里有箭头：去掉');
        if (/^(确定|确认|提交|好的|好|是|否|点击这里|点这里|ok|okay|submit|confirm|yes|no|click here)$/i.test(txt)) add('C3', 'error', t.start, `按钮只写了“${txt}”：写要做的动作，比如“删除项目”`);
        else if (/^(开始使用|立即开始|立即体验|马上体验|了解更多|查看更多|get started|start now|try now|try it now|learn more|read more)$/i.test(txt)) add('C3', 'warn', t.start, `按钮文字太泛（“${txt}”）：写清点了之后会发生什么，比如“创建账户”“查看定价”`);
      } else if (/^(div|span|li|td|tr|p|section)$/.test(n)) {
        const h = attr(a, 'onclick') ?? attr(a, 'onClick');
        if (h !== null && attr(a, 'role') === null && !/stopPropagation|preventDefault|\.focus\(/.test(h)) add('底线', 'warn', t.start, `点击事件挂在 <${n}> 上：确认键盘也能做到同样的事，能改成 <button> 就改`);
      }
    }
    if (isDoc && !/<meta\b[^>]*name\s*=\s*["']viewport/i.test(markup)) add('底线', 'error', markup.search(/<html\b/i), '没有 viewport 设置，手机上会缩得很小');
    // 标签之间的字、给人读的属性
    if (kind === 'markup') {
      for (const m of markup.matchAll(/>([^<>]+)</g)) checkText(m[1], m.index + 1, add, 'text', /<title\b[^<>]*$/i.test(markup.slice(Math.max(0, m.index - 200), m.index)));
      for (const m of markup.matchAll(/\b(?:aria-label|title|placeholder|alt|data-tip)\s*=\s*"([^"]*)"/g)) checkText(m[1], m.index, add, 'text');
    } else for (const m of markup.matchAll(/<(span|p|div|a|button|h[1-6]|li|td|th|label|strong|em|small|b|i|dt|dd|figcaption|caption|summary|legend|option)\b[^<>]*>([^<>{}]+)<\/\1>/g)) checkText(m[2], m.index + m[0].indexOf('>') + 1, add, 'text');
    // Tailwind 等写在类名里的东西
    const classy = markup;
    for (const [re, id, level, msg] of TW_RULES) for (const m of classy.matchAll(new RegExp(re, 'g'))) { if (id === 'G2' && /indigo|violet|purple|fuchsia/.test(m[0])) continue; add(id, level, m.index, msg(m[0])); }
    for (const m of classy.matchAll(/class(?:Name)?\s*=\s*(?:"([^"]*)"|'([^']*)'|\{\s*[`"']([^`"']*)[`"']\s*\})/g)) {
      const c = m[1] ?? m[2] ?? m[3] ?? '';
      if (/(?<![\w-])uppercase(?![\w-])/.test(c)) add('G3', 'error', m.index, '全大写的小标签：不用');
      if (/(?<![\w-])italic(?![\w-])/.test(c)) add('G3', 'error', m.index, '斜体：不用');
      if (/(?<![\w:-])shadow(?![\w-])/.test(c)) add('G2', 'error', m.index, 'Tailwind 默认阴影 shadow：改用令牌里的三级阴影');
    }
    const blurs = [...classy.matchAll(/(?<![\w-])backdrop-blur(?:-\w+)?\b/g)];
    if (blurs.length > 2) add('A4', 'error', blurs[2].index, `玻璃效果用了 ${blurs.length} 处：一屏最多两处，只给浮在内容上方的导航`);
    if (/(?<![\w-])(?:transition(?:-\w+)?|animate-\w+)(?=["'`\s])|<motion\.|\banimate\s*=\s*\{/.test(classy) && st.motionAt < 0) st.motionAt = classy.search(/(?<![\w-])(?:transition(?:-\w+)?|animate-\w+)(?=["'`\s])|<motion\.|\banimate\s*=\s*\{/);
  }

  // —— 脚本里的字符串 ——
  for (const chunk of js) {
    const src = chunk.text.replace(/\/\*[\s\S]*?\*\//g, blank).replace(/(^|[\s;{}(),])\/\/[^\n]*/g, (m, p) => p + blank(m.slice(p.length)));
    for (const m of src.matchAll(/(["'`])((?:\\.|(?!\1)[^\\\n])*)\1/g)) {
      checkText(m[2], chunk.offset + m.index + 1, add, 'string');
      for (const r of m[2].matchAll(/var\(\s*(--[\w-]+)\s*(,)?/g)) st.refs.push({ name: r[1], offset: chunk.offset + m.index, fallback: !!r[2] });
      for (const r of m[2].matchAll(/(?:^|[\s;"'])(--[a-z][\w-]*)\s*:/gi)) st.defs.add(r[1]);
      if (kind !== 'markup' && !/(?:fill|stroke|color|Color)\s*=\s*$/.test(src.slice(Math.max(0, m.index - 16), m.index))) for (const c of colorLiterals(m[2])) { if (/^#/.test(c.text) && c.text.length < 7) continue; if (isPurple(c.color)) add('A1', 'error', chunk.offset + m.index, `紫色 ${c.text}：改用令牌里的颜色`); else add('G1', 'warn', chunk.offset + m.index, `脚本里写死了颜色 ${c.text}：尽量读令牌`); }
    }
    for (const m of src.matchAll(/setProperty\(\s*["'`](--[\w-]+)/g)) st.defs.add(m[1]);
    for (const m of src.matchAll(/getPropertyValue\(\s*["'`](--[\w-]+)/g)) st.refs.push({ name: m[1], offset: chunk.offset + m.index, fallback: false });
  }

  const reduced = /prefers-reduced-motion|motion-reduce:|motion-safe:|useReducedMotion|data-motion/.test(text);
  return { name, text, findings, ignored: ignoredList.length, ignoredList, defs: st.defs, refs: st.refs, motionAt: st.motionAt, reduced };
}

/** 检查一批文件，返回每个文件的结果（跨文件的检查也在这里做） */
function lintFiles(files, tokens) {
  const results = files.map(([name, text]) => lintFile(name, text)).filter(Boolean);
  const defs = new Set(tokens ? tokens.names : []);
  results.forEach(r => r.defs.forEach(d => defs.add(d)));
  const families = new Set([...(tokens ? tokens.names : [])].map(k => k.split('-').slice(0, 3).join('-')));
  const ignoredAt = (r, offset) => [...r.text.matchAll(/lint-ignore-start[\s\S]*?lint-ignore-end/g)].some(m => offset >= m.index && offset < m.index + m[0].length);
  for (const r of results) {
    const seen = new Set();
    for (const ref of r.refs) {
      if (defs.has(ref.name) || ref.fallback || seen.has(ref.name) || /-$/.test(ref.name) || ignoredAt(r, ref.offset)) continue;
      seen.add(ref.name);
      const ours = families.has(ref.name.split('-').slice(0, 3).join('-'));
      r.findings.push({ id: '令牌', level: ours || !tokens ? 'error' : 'warn', offset: ref.offset, msg: ours ? `用了不存在的令牌 ${ref.name}：检查名字有没有写错` : `没找到 ${ref.name} 的定义（可能在没检查的文件里）` });
    }
  }
  const motion = results.find(r => r.motionAt >= 0);
  if (motion && !results.some(r => r.reduced)) motion.findings.push({ id: 'F6', level: 'error', offset: motion.motionAt, msg: '有动效，但没有“减弱动效”的替代：加上 prefers-reduced-motion 的处理' });
  for (const r of results) {
    const lineOf = offsetToLine(r.text), seen = new Set();
    r.findings = r.findings.map(f => ({ ...f, line: lineOf(f.offset) })).filter(f => { const k = f.id + ':' + f.line + ':' + f.msg; if (seen.has(k)) return false; seen.add(k); return true; });
    r.findings = r.findings.filter(f => f.level === 'error' || !r.findings.some(o => o.level === 'error' && o.id === f.id && o.line === f.line)).sort((a, b) => a.line - b.line);
  }
  return results;
}
function offsetToLine(text) {
  const starts = [0];
  for (let i = text.indexOf('\n'); i >= 0; i = text.indexOf('\n', i + 1)) starts.push(i + 1);
  return off => { let lo = 0, hi = starts.length - 1; while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (starts[mid] <= off) lo = mid; else hi = mid - 1; } return lo + 1; };
}

/* ============================== 自测 ============================== */

const BAD = [
  ['A1', 'a.css', '.a { color: #8B5CF6; }'],
  ['A1', 'a.css', '.a { color: #39FF14; }'],
  ['A1', 'a.jsx', 'const A = () => <div className="bg-purple-500 p-4">内容</div>;'],
  ['A2', 'a.css', '.a { background: linear-gradient(135deg, var(--accent), var(--tint-2)); }'],
  ['A2', 'a.css', '.a { -webkit-background-clip: text; }'],
  ['A1', 'a.css', '.a { --cat-6: #7443E0; }'],
  ['A2', 'a.css', '.a { --cat-1-face: linear-gradient(180deg, var(--accent), var(--tint-2)); }'],
  ['A2', 'a.jsx', 'const A = () => <div className="bg-gradient-to-r p-4">内容</div>;'],
  ['A3', 'a.css', '.a { text-shadow: 0 0 12px var(--accent); }'],
  ['A4', 'a.css', '.card { backdrop-filter: blur(12px); }'],
  ['A8', 'a.css', '.a { border-left: 4px solid var(--accent); }'],
  ['A9', 'a.css', '.a { background-image: radial-gradient(var(--line) 1px, transparent 1px); background-size: 16px 16px; }'],
  ['C2', 'a.html', '<p>一站式解决方案</p>'],
  ['C2', 'a.html', '<p>A seamless experience</p>'],
  ['C3', 'a.html', '<button type="button">确定</button>'],
  ['C3', 'a.html', '<a class="btn btn-primary" href="/signup">开始使用</a>'],
  ['C4', 'a.html', '<h1>早上好，小林</h1>'],
  ['C6', 'a.html', '<p>出错了，请重试</p>'],
  ['C7', 'a.html', '<p>设计 · 开发 · 上线</p>'],
  ['C7', 'a.html', '<p>首页 | 关于</p>'],
  ['C7', 'a.html', '<button type="button">开始使用 →</button>'],
  ['C7', 'a.html', '<p>✦ 新功能</p>'],
  ['C7', 'a.js', "const s = list.join(' · ');"],
  ['C7', 'a.js', "const s = list.join(' | ');"],
  ['C7', 'a.tsx', 'const A = () => <span>首页 | 关于</span>;'],
  ['A1', 'a.tsx', 'const A = () => <svg><stop offset="1" stopColor="#8b5cf6" /></svg>;'],
  ['G1', 'a.tsx', 'const A = () => <svg><path fill="#5b9dff" d="M0 0" /></svg>;'],
  ['G2', 'a.jsx', 'const A = () => <div className="rounded shadow p-4">内容</div>;'],
  ['D4', 'a.jsx', 'const A = () => <span className="animate-ping size-2" />;'],
  ['D5', 'a.html', '<svg class="icon" aria-hidden="true"><use href="#i-sparkles"/></svg>'],
  ['E1', 'a.html', '<span>🚀</span>'],
  ['E6', 'a.html', '<input type="text" placeholder="邮箱">'],
  ['E15', 'a.html', '<meta name="viewport" content="width=device-width, user-scalable=no">'],
  ['F1', 'a.html', '<div data-aos="fade-up">内容</div>'],
  ['F2', 'a.jsx', 'const A = () => <span className="animate-bounce" />;'],
  ['F3', 'a.css', '.a { transition: all .3s; }'],
  ['F3', 'a.css', '.a { transition: .3s ease; }'],
  ['F3', 'a.jsx', 'const A = () => <div className="transition-all" />;'],
  ['F4', 'a.css', '.a { transform: scale(0); }'],
  ['F6', 'a.css', '.a { transition: opacity .2s linear; }'],
  ['F8', 'a.css', '.a { transition: width .3s ease; }'],
  ['G1', 'a.css', '.a { color: #333; }'],
  ['G1', 'a.css', '.a { background: white; }'],
  ['G1', 'a.css', '.a { font-size: 14px; }'],
  ['G1', 'a.css', '.a { font-family: Inter, sans-serif; }'],
  ['G1', 'a.html', '<p style="color:#ff0000">文字</p>'],
  ['G2', 'a.jsx', 'const A = () => <p className="text-gray-600">文字</p>;'],
  ['G2', 'a.jsx', 'const A = () => <div className="shadow-lg">内容</div>;'],
  ['G3', 'a.css', '.a { font-weight: 700; }'],
  ['G3', 'a.css', '.a { font-style: italic; }'],
  ['G3', 'a.css', '.a { text-transform: uppercase; }'],
  ['G3', 'a.jsx', 'const A = () => <p className="uppercase tracking-widest">标签</p>;'],
  ['G4', 'a.css', '@font-face { font-family: X; src: url(x.woff2); }'],
  ['G4', 'a.html', '<link href="https://fonts.googleapis.com/css2?family=Inter" rel="stylesheet">'],
  ['G6', 'a.css', '.a:focus { outline: none; }'],
  ['G8', 'a.css', '.a { z-index: 9999; }'],
  ['底线', 'a.html', '<img src="a.jpg">'],
  ['底线', 'a.html', '<button type="button"><svg class="icon"><use href="#i-x"/></svg></button>'],
  ['底线', 'a.html', '<div onclick="go()">去看看</div>'],
  ['底线', 'a.html', '<html><head><title>页面</title></head><body></body></html>'],
  ['令牌', 'a.css', '.a { color: var(--acent); }'],
];
const GOOD = [
  ['a.html', `<!doctype html><html lang="zh-CN"><head><meta name="viewport" content="width=device-width, initial-scale=1"><title>页面</title><style>
/* tokens:start */ :root { --ink: #1D1D1F; --accent: #0071E3; --hover: rgba(0, 0, 0, .05); --fill-2: #E2E2E6; --dur-fast: 120ms; --t-body: 15px; --w-bold: 600; } /* tokens:end */
@media (prefers-reduced-motion: reduce) { .btn { transition: none; } }
.btn { color: var(--ink); font-size: var(--t-body); font-weight: var(--w-bold); transition: opacity var(--dur-fast) linear; }
.btn:hover { background-image: linear-gradient(var(--hover), var(--hover)); }
.track { background: linear-gradient(to right, var(--accent) var(--p, 0%), var(--fill-2) var(--p, 0%)); }
.wrap { mask-image: linear-gradient(to right, transparent, black 16px); }
.btn:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.bad { color: #8B5CF6; /* lint-ignore：自测用，故意保留 */ }
</style></head><body><h1>项目</h1><button class="btn" type="button">新建项目</button><button type="button" aria-label="关闭"><svg class="icon" aria-hidden="true"><use href="#i-x"/></svg></button>
<img src="a.jpg" alt="海岸"><label for="e">邮箱</label><input id="e" type="email"><label><input type="checkbox"> 记住我</label>
<script>const t = '已保存'; const u = '共 ' + n + ' 人';</script></body></html>`],
  ['a.jsx', 'export const A = ({ label, ...rest }) => <button className="btn bg-accent text-on-accent shadow-raise motion-reduce:transition-none transition-opacity" {...rest}>{label}</button>;'],
  ['a.tsx', `type P = { onReply?: (text: string) => Message | Promise<Message | void> | void; items: Map<string, A> | null };
const KEYS = { "/": "Slash", "|": "Pipe" };
// 卡片上有一层很淡的 shadow，这句注释不该报警
const key = chips.map((c) => c.id).join("|");
export const B = ({ box, input }: P) => <div ref={box} onClick={() => input.current?.focus()}><p>甲 ↔ 乙</p></div>;`],
  ['b.html', '<!doctype html><html lang="zh-CN"><head><meta name="viewport" content="width=device-width, initial-scale=1"><title>成员 | 设计系统</title></head><body><p>正文</p></body></html>'],
];

/* ============================== 接入用的那一段 ============================== */

// setup/cloud-setup.sh 里写进个人说明的那一段，必须和 setup/CLAUDE-snippet.md 里“要贴的那一段”一字不差。
// 脚本由 Claude 提交给云端环境，那边每行最多收 200 字节，总共最多 100 行。
const BLOCK_RE = /<!-- 设计系统：开始 -->[\s\S]*?<!-- 设计系统：结束 -->/;
function checkSetup(snippet, script) {
  const errors = [], a = snippet.match(BLOCK_RE), b = script.match(BLOCK_RE), lines = script.replace(/\n$/, '').split('\n');
  if (!a) errors.push('[接入] setup/CLAUDE-snippet.md 里没找到从“设计系统：开始”到“设计系统：结束”的那一段');
  if (!b) errors.push('[接入] setup/cloud-setup.sh 里没找到从“设计系统：开始”到“设计系统：结束”的那一段');
  if (a && b && a[0] !== b[0]) errors.push('[接入] setup/cloud-setup.sh 里的那一段和 setup/CLAUDE-snippet.md 里的不一样：两处要一字不差');
  const long = lines.findIndex(l => Buffer.byteLength(l) > 200);
  if (long >= 0) errors.push(`[接入] setup/cloud-setup.sh 第 ${long + 1} 行超过 200 字节，云端环境不收：拆成两行`);
  if (lines.length > 100) errors.push(`[接入] setup/cloud-setup.sh 有 ${lines.length} 行，超过云端环境的 100 行上限`);
  return errors;
}

function selftest(designMd) {
  let ok = true;
  const fail = msg => { ok = false; console.log('  没过  ' + msg); };
  const fakeTokens = { names: new Set(['--ink', '--accent', '--tint-2', '--line', '--hover', '--fill-2', '--dur-fast', '--t-body', '--w-bold']) };
  for (const [id, name, src] of BAD) {
    const hit = lintFiles([[name, src]], fakeTokens)[0].findings.some(f => f.id === id);
    if (!hit) fail(`规则 [${id}] 没有报警：${src}`);
  }
  for (const [name, src] of GOOD) {
    const r = lintFiles([[name, src]], fakeTokens)[0];
    if (r.findings.length) fail(`合格的例子被误报：${name}：${r.findings.map(f => `[${f.id}] ${f.msg}`).join('；')}`);
    if (name === 'a.html' && r.ignored !== 2) fail(`lint-ignore 应该挡下 2 条，实际 ${r.ignored} 条`);
  }
  console.log(`  ${ok ? '通过' : '没过'}  ${BAD.length} 个反例逐个报警，${GOOD.length} 个合格的例子没有误报`);
  const blk = '<!-- 设计系统：开始 -->\n规定\n<!-- 设计系统：结束 -->';
  const setupOk = checkSetup(blk, blk).length === 0 && checkSetup(blk, blk.replace('规定', '规 定')).length === 1 && checkSetup(blk, blk + '\n' + '字'.repeat(70)).length === 1 && checkSetup(blk, '没有那一段').length === 1;
  if (!setupOk) fail('接入用的那一段：两处不一致、单行过长、整段丢失，应该各报一条');
  else console.log('  通过  接入用的那一段：两处不一致、单行过长、整段丢失，都能发现');
  if (designMd) {
    const base = checkDesign(designMd);
    if (base.errors.length) fail('原样的 DESIGN.md 就有错误，先运行 node tools/check.mjs 看看');
    const rep = (a, b) => { if (!designMd.includes(a)) throw new Error('自测要改的那一段在 DESIGN.md 里找不到：' + a); return designMd.replace(a, b); };
    const lastDark = designMd.lastIndexOf('--canvas: #1C1C1E');
    const mutations = [
      ['两段深色不一样', designMd.slice(0, lastDark) + designMd.slice(lastDark).replace('--canvas: #1C1C1E', '--canvas: #1C1C1F'), /两段深色/],
      ['对比度不够', rep('--ink-2: #6E6E73', '--ink-2: #A0A0A5'), /低于要求/],
      ['表格和令牌块不一致', rep('| `--canvas` | #F7F7F8 |', '| `--canvas` | #F7F7F9 |'), /表里是/],
      ['提到了不存在的令牌', rep('## 1 方向', '## 1 方向\n\n见 `--no-such-token`。'), /令牌块里没有/],
      ['令牌块的结尾记号丢了', rep('/* tokens:end */', '/* end */'), /没找到令牌块/],
      ['令牌里混进了紫色', rep('--accent: #0071E3', '--accent: #7C3AED'), /紫色/],
    ];
    let caught = 0;
    for (const [what, md, re] of mutations) { if (checkDesign(md).errors.some(e => re.test(e))) caught++; else fail(`故意改坏（${what}）之后没有发现`); }
    console.log(`  ${caught === mutations.length ? '通过' : '没过'}  把 DESIGN.md 故意改坏 ${mutations.length} 种，发现了 ${caught} 种`);
  } else console.log('  跳过  没找到 DESIGN.md，令牌部分的自测没做');
  return ok;
}

/* ============================== 入口 ============================== */

function walk(p, out = []) {
  const s = statSync(p);
  if (s.isDirectory()) { for (const f of readdirSync(p)) { if (/^(node_modules|\.git|dist|build|out|coverage|vendor|\.next|\.nuxt|\.svelte-kit|\.cache)$/.test(f)) continue; walk(join(p, f), out); } }
  else if (kindOf(p) && !/\.min\.(js|css)$|\.d\.ts$/.test(p) && s.size < 4e6) out.push(p);
  return out;
}

async function main() {
  const args = process.argv.slice(2);
  if (args.includes('--help') || args.includes('-h')) { console.log(readFileSync(fileURLToPath(import.meta.url), 'utf8').split('\n').slice(1, 17).map(l => l.replace(/^\/\/ ?/, '')).join('\n')); return 0; }
  const di = args.indexOf('--design');
  const designArg = di >= 0 ? args.splice(di, 2)[1] : null;
  const selftestOnly = args.includes('--selftest'), showIgnored = args.includes('--show-ignored');
  const targets = args.filter(a => !a.startsWith('--'));
  const designPath = [designArg, join(here, '..', 'DESIGN.md'), join(here, 'DESIGN.md'), resolve('DESIGN.md'), resolve('design', 'DESIGN.md'), resolve('docs', 'DESIGN.md')].filter(Boolean).find(p => existsSync(p));
  const repoMode = !targets.length && existsSync(join(here, 'build.mjs')) && existsSync(join(here, '..', 'src', 'parts'));
  const designMd = designPath ? readFileSync(designPath, 'utf8') : null;
  let errors = 0, warns = 0;

  if (selftestOnly) { console.log('检查工具自测'); const ok = selftest(designMd); console.log(ok ? '\n结果：通过。检查工具是灵的。' : '\n结果：没过。检查工具本身有问题，先修它。'); return ok ? 0 : 1; }
  if (!targets.length && !repoMode) { console.error('用法：node check.mjs <文件或文件夹>…   （加 --help 看全部用法）'); return 2; }

  console.log('设计系统检查\n');
  let tokens = null;
  if (designMd) {
    const root = dirname(designPath);
    const docs = repoMode ? ['REVIEW.md', 'README.md', 'CLAUDE.md', join('setup', 'CLAUDE-snippet.md')].filter(f => existsSync(join(root, f))).map(f => [f, readFileSync(join(root, f), 'utf8')]) : [];
    const d = checkDesign(designMd, docs);
    tokens = d.tokens;
    console.log(`一、令牌（${relative(process.cwd(), designPath) || 'DESIGN.md'}）`);
    d.notes.forEach(n => console.log('  通过  ' + n));
    d.errors.forEach(e => console.log('  错误  ' + e));
    errors += d.errors.length;
    if (repoMode && d.block) {
      console.log('\n二、展示页');
      const showPath = join(here, '..', 'showcase.html');
      if (!existsSync(showPath)) { console.log('  错误  还没有 showcase.html：运行 node tools/build.mjs'); errors++; }
      else {
        const show = readFileSync(showPath, 'utf8'), sm = show.match(TOKENS_RE);
        if (!sm || sm[0] !== d.block) { console.log('  错误  [令牌] 展示页里的令牌和 DESIGN.md 不一样：运行 node tools/build.mjs 重新生成'); errors++; }
        else console.log('  通过  展示页里的令牌和 DESIGN.md 完全相同');
        const { render } = await import(pathToFileURL(join(here, 'build.mjs')).href);
        if (render().html !== show) { console.log('  错误  showcase.html 不是最新的（或者被手改过）：运行 node tools/build.mjs 重新生成'); errors++; }
        else console.log('  通过  showcase.html 是最新的：和用 src/ 加 DESIGN.md 生成的结果一字不差');
        targets.push(showPath);
      }
    }
  } else console.log('没找到 DESIGN.md，令牌部分跳过（可以用 --design 指定位置）。');

  if (repoMode) {
    console.log('\n三、接入用的那一段');
    const sp = join(here, '..', 'setup', 'CLAUDE-snippet.md'), cp = join(here, '..', 'setup', 'cloud-setup.sh');
    const missing = [sp, cp].filter(f => !existsSync(f));
    const errs = missing.length ? missing.map(f => `[接入] 找不到 ${relative(join(here, '..'), f)}`) : checkSetup(readFileSync(sp, 'utf8'), readFileSync(cp, 'utf8'));
    errs.forEach(e => console.log('  错误  ' + e));
    errors += errs.length;
    if (!errs.length) console.log('  通过  setup/cloud-setup.sh 里的那一段和 setup/CLAUDE-snippet.md 里的一字不差，行数和每行长度都在云端环境的上限内');
  }

  const files = targets.flatMap(t => { if (!existsSync(t)) { console.log(`  错误  找不到 ${t}`); errors++; return []; } return walk(resolve(t)); });
  if (files.length) {
    console.log(`\n${repoMode ? '四' : designMd ? '二' : '一'}、界面文件（${files.length} 个）`);
    const results = lintFiles(files.map(f => [f, readFileSync(f, 'utf8')]), tokens);
    for (const r of results) {
      const rel = relative(process.cwd(), r.name) || r.name, lines = r.text.split('\n');
      const e = r.findings.filter(f => f.level === 'error').length, w = r.findings.length - e;
      errors += e; warns += w;
      const kept = r.ignored ? `（另有 ${r.ignored} 处标了 lint-ignore，是故意保留的）` : '';
      const listIgnored = () => { if (!showIgnored) return; const lineOf = offsetToLine(r.text); r.ignoredList.forEach(f => console.log(`        放行 [${f.id}] 第 ${lineOf(f.offset)} 行：${f.msg}`)); };
      if (!r.findings.length) { if (results.length <= 30 || r.ignored) console.log(`  通过  ${rel}${kept}`); listIgnored(); continue; }
      console.log(`  ${e ? '错误' : '提醒'}  ${rel}：${e ? e + ' 处错误' : ''}${e && w ? '，' : ''}${w ? w + ' 处提醒' : ''}${kept}`);
      for (const f of r.findings.slice(0, 60)) {
        const src = (lines[f.line - 1] || '').trim();
        console.log(`        ${f.level === 'error' ? '错误' : '提醒'} [${f.id}] 第 ${f.line} 行：${f.msg}${src.length <= 110 ? '\n              ' + src : ''}`);
      }
      if (r.findings.length > 60) console.log(`        ……还有 ${r.findings.length - 60} 处没列出来`);
      listIgnored();
    }
    if (results.length > 30) console.log(`  其余 ${results.filter(r => !r.findings.length && !r.ignored).length} 个文件通过`);
  }

  console.log('');
  if (errors) console.log(`结果：没过，${errors} 处错误${warns ? '，' + warns + ' 处提醒' : ''}。改完再跑一遍。`);
  else console.log(`结果：通过${warns ? '，有 ' + warns + ' 处提醒需要看一眼' : ''}。\n机器只能查出一部分问题，其余按 REVIEW.md 人工检查。`);
  return errors ? 1 : 0;
}

main().then(code => process.exit(code), e => { console.error('检查工具自己出错了：' + (e && e.stack || e)); process.exit(2); });
