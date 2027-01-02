
/* ==================== 展示 ==================== */

/* ---------- 进度条 ---------- */
const upBar = $('#upBar'), upMore = $('#upMore');
let upV = .64;
const syncUp = () => {
  const pct = Math.round(upV * 100), done = pct >= 100;
  upBar.style.setProperty('--v', upV); upBar.setAttribute('aria-valuenow', pct);
  $('#upPct').textContent = pct + '%';
  $('#upLabel').textContent = done ? '照片已全部上传' : '正在上传照片';
  $('#upNote').textContent = done ? '24 张全部完成' : '24 张里的第 ' + Math.min(24, Math.floor(upV * 24) + 1) + ' 张';
  upMore.textContent = done ? '重来' : '加 12%';
};
upMore.addEventListener('click', () => { upV = upV >= 1 ? .16 : Math.min(1, +(upV + .12).toFixed(2)); syncUp(); });
syncUp();

/* ---------- 数字方块：按“截止时刻”算剩余时间，不会越走越偏 ---------- */
const countNums = { h: $('#count [data-u="h"]'), m: $('#count [data-u="m"]'), s: $('#count [data-u="s"]') };
let countEnd = 0;
function renderCount() {
  countEnd = Date.now() + (stress ? 128 * 3600 + 4 * 60 + 9 : 2 * 3600 + 14 * 60 + 37) * 1000;
  tickCount();
}
function tickCount() {
  const left = Math.round((countEnd - Date.now()) / 1000);
  if (left <= 0) { renderCount(); return; }
  const two = n => String(n).padStart(2, '0');
  countNums.h.textContent = two(Math.floor(left / 3600)); countNums.m.textContent = two(Math.floor(left % 3600 / 60)); countNums.s.textContent = two(left % 60);
}
renderCount(); setInterval(tickCount, 1000);

/* ---------- 分页：位置固定 7 格，窄屏改成“第 3 / 12 页” ---------- */
const mqNarrow = matchMedia('(max-width: 520px)');
function pageList(page, pages) {
  const seq = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i);
  if (pages <= 7) return seq(1, pages);
  if (page <= 4) return seq(1, 5).concat('…', pages);
  if (page >= pages - 3) return [1, '…'].concat(seq(pages - 4, pages));
  return [1, '…', page - 1, page, page + 1, '…', pages];
}
function buildPager(box, page, pages, go) {
  box.textContent = '';
  const add = (key, label, target, o) => {
    const b = el('button'); b.type = 'button'; b.dataset.k = key; b.setAttribute('aria-label', label);
    if (o.icon) b.appendChild(icon(o.icon)); else b.textContent = fmt(target);
    if (o.current) b.setAttribute('aria-current', 'page');
    if (o.off) b.setAttribute('aria-disabled', 'true');
    b.addEventListener('click', () => {
      if (o.off) return;
      go(target);   /* 会重画一遍；重画后把焦点放回同一个位置 */
      const again = box.querySelector('[data-k="' + key + '"]') || box.querySelector('[aria-current="page"]');
      if (again) again.focus();
    });
    box.appendChild(b);
  };
  add('prev', '上一页', page - 1, { icon: 'chevron-left', off: page <= 1 });
  if (mqNarrow.matches) box.appendChild(el('span', null, '第 ' + fmt(page) + ' 页，共 ' + fmt(pages) + ' 页'));
  else pageList(page, pages).forEach(p => {
    if (p === '…') { const s = el('span', null, '…'); s.setAttribute('aria-hidden', 'true'); box.appendChild(s); }
    else add('p' + p, '第 ' + p + ' 页', p, { current: p === page });
  });
  add('next', '下一页', page + 1, { icon: 'chevron-right', off: page >= pages });
}
let demoPage = 1;
function renderPagerDemo() {
  const pages = stress ? 1284 : 12; demoPage = Math.min(demoPage, pages);
  buildPager($('#pagerDemo'), demoPage, pages, p => { demoPage = p; renderPagerDemo(); });
}
renderPagerDemo();

/* ---------- 表格：正常 / 空 / 1 条 / 1000 条 / 加载中 / 出错 ---------- */
const PEOPLE6 = [
  { name: '林夏', mail: 'lin.xia@example.com', role: '所有者', status: ['已启用', 'success'], days: 0, tint: 1 },
  { name: '周予安', mail: 'zhou.yuan@example.com', role: '管理员', status: ['已启用', 'success'], days: 1, tint: 2 },
  { name: '韩知宇', mail: 'han.zhiyu@example.com', role: '成员', status: ['已邀请', ''], days: null, tint: 3 },
  { name: '沈青禾', mail: 'shen.qinghe@example.com', role: '成员', status: ['待审核', 'warning'], days: 3, tint: 4 },
  { name: '许嘉木', mail: 'xu.jiamu@example.com', role: '成员', status: ['已启用', 'success'], days: 12, tint: 5 },
  { name: '陈一诺', mail: 'chen.yinuo@example.com', role: '访客', status: ['已停用', 'danger'], days: 64, tint: 1 }
];
const LONG_ROW = { name: '亚历山德拉·康斯坦丁诺波利斯-冯·霍恩海姆', mail: 'alexandra.konstantinopolis.von.hohenheim@a-very-long-company-name.example.com', role: '外部协作者（只能查看和评论）', status: ['待审核（已等待 12 天）', 'warning'], days: 1284, tint: 2 };
const SURNAMES = '林周韩沈许陈顾叶苏唐江宋'.split(''), GIVEN = ['夏', '予安', '知宇', '青禾', '嘉木', '一诺', '星辰', '清和', '南乔', '景行', '念慈', '书言'];
const ROLES = ['管理员', '成员', '成员', '访客'], STATUSES = [['已启用', 'success'], ['已启用', 'success'], ['已邀请', ''], ['待审核', 'warning'], ['已停用', 'danger']];
const MANY = Array.from({ length: 1000 }, (_, i) => i < 6 ? PEOPLE6[i] : {
  name: SURNAMES[i % 12] + GIVEN[(i * 5 + 3) % 12], mail: 'user' + String(i + 1).padStart(4, '0') + '@example.com',
  role: ROLES[(i * 3) % 4], status: STATUSES[(i * 7 + 2) % 5], days: STATUSES[(i * 7 + 2) % 5][0] === '已邀请' ? null : (i * 37) % 91, tint: 1 + i % 5
});
const PAGE_SIZE = 6;
const tableBody = $('#tableBody'), tableFoot = $('#tableFoot'), tableStatus = $('#tableStatus');
let tState = 'normal', tPage = 1, tSort = { key: null, dir: 1 };
const daysText = d => d == null ? '还没加入' : d === 0 ? '今天' : d === 1 ? '昨天' : fmt(d) + ' 天前';

function tableHead(withSort) {
  const thead = el('thead'), tr = el('tr');
  [['成员', 'name'], ['角色'], ['状态'], ['最近活跃', 'days', 'is-num']].forEach(([label, key, cls]) => {
    const th = el('th', cls || null); th.scope = 'col';
    if (key && withSort) {
      const b = el('button', 'th-sort', label); b.type = 'button'; b.dataset.key = key; b.appendChild(icon('sort'));
      if (tSort.key === key) { b.dataset.dir = tSort.dir; th.setAttribute('aria-sort', tSort.dir > 0 ? 'ascending' : 'descending'); }
      b.addEventListener('click', () => {
        tSort = { key, dir: tSort.key === key ? -tSort.dir : 1 }; tPage = 1; renderTable();
        const again = $('.th-sort[data-key="' + key + '"]', tableBody); if (again) again.focus();
      });
      th.appendChild(b);
    } else th.textContent = label;
    tr.appendChild(th);
  });
  thead.appendChild(tr); return thead;
}
function stateBlock(iconName, danger, title, text, btnLabel, onClick) {
  const box = el('div', 'state'), tile = el('span', 'icon-tile' + (danger ? ' is-danger' : '')), b = el('button', 'btn btn-fill btn-md', btnLabel);
  tile.appendChild(icon(iconName)); b.type = 'button'; b.addEventListener('click', onClick);
  box.appendChild(tile); box.appendChild(el('h4', null, title)); box.appendChild(el('p', null, text)); box.appendChild(b);
  return box;
}
function renderTable() {
  tableBody.textContent = ''; tableBody.removeAttribute('aria-busy');
  tableFoot.hidden = true;
  if (tState === 'empty') {
    tableBody.appendChild(stateBlock('users', false, '还没有成员', '邀请同事加入后，他们会出现在这里。', '邀请成员', e => openDialog($('#sheet'), e.currentTarget)));
    tableStatus.textContent = '还没有成员'; return;
  }
  if (tState === 'error') {
    tableBody.appendChild(stateBlock('alert', true, '成员列表没加载出来', '网络连接中断了。你的数据没有丢。', '重新加载', () => setTableState('loading', true)));
    tableStatus.textContent = '成员列表加载失败'; return;
  }
  const wrap = el('div', 'table-wrap'), table = el('table', 'table'), tbody = el('tbody');
  if (tState === 'loading') {
    tableBody.setAttribute('aria-busy', 'true');
    table.appendChild(tableHead(false));
    [128, 96, 144, 112, 136, 104].forEach(w => {
      const tr = el('tr'), who = el('span', 'who');
      const bone = (width, cls) => { const s = el('span', 'skel' + (cls ? ' ' + cls : '')); if (width) s.style.width = width + 'px'; return s; };
      who.appendChild(bone(0, 'is-round')); who.appendChild(bone(w));
      [who, bone(48), bone(64), bone(56)].forEach((n, k) => { const td = el('td', k === 3 ? 'is-num' : null); if (k === 3) n.style.marginLeft = 'auto'; td.appendChild(n); tr.appendChild(td); });
      tbody.appendChild(tr);
    });
    table.appendChild(tbody); wrap.appendChild(table); tableBody.appendChild(wrap); watchScrollArea(wrap);
    tableStatus.textContent = '正在加载成员…'; return;
  }
  const base = tState === 'one' ? [stress ? LONG_ROW : PEOPLE6[0]] : (stress ? [LONG_ROW] : []).concat(tState === 'many' ? MANY : PEOPLE6);
  const rows = base.slice();
  if (tSort.key === 'name') rows.sort((a, b) => a.name.localeCompare(b.name, 'zh-CN') * tSort.dir);
  if (tSort.key === 'days') rows.sort((a, b) => a.days == null ? 1 : b.days == null ? -1 : (a.days - b.days) * tSort.dir);
  const pages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE)); tPage = Math.min(tPage, pages);
  const from = (tPage - 1) * PAGE_SIZE, shown = rows.slice(from, from + PAGE_SIZE);
  table.appendChild(tableHead(rows.length > 1));
  shown.forEach(p => {
    const tr = el('tr'), who = el('div', 'who'), av = el('i', 'avatar', p.name[0]), text = el('div', 'who-text');
    av.dataset.tint = p.tint; av.setAttribute('aria-hidden', 'true');
    text.appendChild(el('span', 'who-name', p.name)); text.appendChild(el('span', 'who-mail', p.mail));
    who.appendChild(av); who.appendChild(text);
    /* 徽标只给例外：待审核、已停用。正常的“已启用”“已邀请”就是普通文字。 */
    const loud = p.status[1] === 'warning' || p.status[1] === 'danger';
    const pill = el('span', loud ? 'pill pill-' + p.status[1] : 'status-plain'); if (loud) pill.appendChild(el('span', null, p.status[0])); else pill.textContent = p.status[0];
    [who, document.createTextNode(p.role), pill, document.createTextNode(daysText(p.days))].forEach((n, k) => { const td = el('td', k === 3 ? 'is-num' : null); td.appendChild(n); tr.appendChild(td); });
    tbody.appendChild(tr);
  });
  table.appendChild(tbody); wrap.appendChild(table); tableBody.appendChild(wrap); watchScrollArea(wrap);
  tableFoot.hidden = false;
  const countText = pages > 1 ? '第 ' + fmt(from + 1) + '–' + fmt(from + shown.length) + ' 人，共 ' + fmt(rows.length) + ' 人' : '共 ' + fmt(rows.length) + ' 人';
  $('#tableCount').textContent = countText; tableStatus.textContent = countText;
  const pager = $('#tablePager'); pager.textContent = ''; pager.hidden = pages <= 1;
  if (pages > 1) buildPager(pager, tPage, pages, p => { tPage = p; renderTable(); });
}
const dataChips = $$('#dataChips .chip');
let loadTimer = 0;
function setTableState(v, thenNormal) {
  clearTimeout(loadTimer);
  tState = v; tPage = 1;
  dataChips.forEach(c => c.setAttribute('aria-pressed', c.dataset.value === v ? 'true' : 'false'));
  renderTable();
  if (thenNormal) loadTimer = setTimeout(() => setTableState('normal'), 1100);   /* “重试”：转一会儿再回到正常 */
}
dataChips.forEach(c => c.addEventListener('click', () => setTableState(c.dataset.value)));
$('#inviteBtn').addEventListener('click', e => openDialog($('#sheet'), e.currentTarget));
mqNarrow.addEventListener('change', () => { renderTable(); renderPagerDemo(); });
renderTable();

/* ---------- 手风琴：一次只开一项 ---------- */
const accBtns = $$('#acc .acc-btn');
const setAcc = (b, open) => { b.setAttribute('aria-expanded', open ? 'true' : 'false'); b.nextElementSibling.inert = !open; };
accBtns.forEach(b => {
  setAcc(b, b.getAttribute('aria-expanded') === 'true');
  b.addEventListener('click', () => { const open = b.getAttribute('aria-expanded') !== 'true'; accBtns.forEach(o => setAcc(o, false)); setAcc(b, open); });
});

/* ---------- 指标卡里的小图：点阵、细柱、进度条。0、负数、超过 100% 都照实画 ---------- */
const sv = (tag, attrs) => { const n = document.createElementNS(SVG, tag); for (const k in attrs) n.setAttribute(k, attrs[k]); return n; };
function miniSvg(w, h, label) { return sv('svg', { class: 'mini', viewBox: `0 0 ${w} ${h}`, preserveAspectRatio: 'xMinYMax meet', role: 'img', 'aria-label': label }); }
const noData = () => el('p', 'kpi-note', '暂无数据');
function miniDots(vals, from, label, per = 1) {   // 一个点代表 per，0 就是空着。有负数、除不尽、点太多时改用细柱，不吞数
  if (!vals.length) return noData();
  if (vals.some(v => v < 0 || v % per || v / per > 6)) return miniBars(vals, from, label);
  const svg = miniSvg(vals.length * 14 - 6, 48, label);
  vals.forEach((v, i) => { for (let n = 0; n < v / per; n++) svg.appendChild(sv('circle', { cx: i * 14 + 4, cy: 45 - n * 8, r: 3, class: i >= from ? 'is-focus' : '' })); });
  return svg;
}
function miniBars(vals, from, label) {   // 从零线画起，正数向上，负数向下，0 不画柱
  if (!vals.length) return noData();
  const svg = miniSvg(vals.length * 14 - 6, 48, label), max = Math.max(0, ...vals), min = Math.min(0, ...vals), k = 48 / ((max - min) || 1), zero = max * k;
  vals.forEach((v, i) => { if (v) svg.appendChild(sv('rect', { x: i * 14 + 1, y: v > 0 ? zero - v * k : zero, width: 6, height: Math.abs(v) * k, 'data-v': v, class: i >= from ? 'is-focus' : '' })); });
  svg.appendChild(sv('rect', { x: 0, y: zero - .5, width: vals.length * 14 - 6, height: 1 }));
  return svg;
}
function miniProgress(pct, label) {   // 超过 100% 时整条按实际的数缩放，100% 处留刻度。负数改用细柱
  if (pct == null) return noData();
  if (pct < 0) return miniBars([pct], 0, label);
  const svg = miniSvg(190, 48, label), full = Math.max(100, pct), x = v => v / full * 190;
  svg.setAttribute('preserveAspectRatio', 'none');   // 横向铺满卡片
  svg.appendChild(sv('rect', { x: 0, y: 28, width: 190, height: 12 }));
  svg.appendChild(sv('rect', { x: 0, y: 28, width: x(Math.min(pct, 100)), height: 12, class: 'is-focus' }));
  if (pct > 100) {
    svg.appendChild(sv('rect', { x: x(100), y: 28, width: x(pct) - x(100), height: 12, class: 'is-over' }));
    [20, 41].forEach(y => svg.appendChild(sv('rect', { x: x(100) - 1, y, width: 2, height: 7, class: 'mini-mark' })));   // 刻度在条的上下两侧，不盖住数据
  }
  return svg;
}
function renderKpis() {
  const box = $('#kpis'), k = stress ? 1284 : 1; box.textContent = '';
  const add = (name, value, note, svg, pill) => {
    const card = el('article', 'card kpi'), head = el('div', 'kpi-head');
    head.appendChild(el('h4', 'kpi-name', name));
    if (pill) { const p = el('span', 'pill pill-danger'); p.appendChild(el('span', '', pill)); head.appendChild(p); }
    card.appendChild(head); card.appendChild(el('p', 'kpi-value', value)); card.appendChild(el('p', 'kpi-note', note)); card.appendChild(svg); box.appendChild(card);
  };
  const docs = [2, 4, 3, 5, 1, 0, 2, 3, 5, 4, 6, 3, 1, 2], week = docs.slice(7).reduce((a, b) => a + b, 0);
  add('近 7 天新增单据', fmt(week * k), `图为近 14 天，每点 ${fmt(k)} 单，蓝色是近 7 天`, miniDots(docs.map(v => v * k), 7, `近 14 天每天新增单据，近 7 天共 ${fmt(week * k)} 单，有一天是 0`, k));
  const net = [12, 18, 0, -6, 9, 15, 21, 14, 0, -11, 8, 17, 24, 19], last = net[net.length - 1];
  add('昨日净入账', fmt(last * k) + ' 万', '图为近 14 天，蓝色是昨日，线下是负数', miniBars(net, net.length - 1, `近 14 天每天净入账，昨日 ${fmt(last * k)} 万，其中 2 天为负，2 天为 0`));
  const pct = 112;
  add('12 月预算使用率', pct + '%', `预算 ${fmt(5000 * k)}，已用 ${fmt(5600 * k)}`, miniProgress(pct, `12 月预算用了 ${pct}%，超出 ${pct - 100}%`), `超出 ${pct - 100}%`);
}
renderKpis();
$('#kpis').mini = { miniDots, miniBars, miniProgress };   // 给自测用：拿边界数据试画

/* ---------- 图表卡：一条线、一个纵轴、可悬停、可键盘、可换成表格 ---------- */
/* 60 天的示例数据，由固定算法生成，所以每次打开都一样。前 30 天只用来算“比前 30 天” */
const SERIES = (() => {
  let s = 20261230; const rnd = () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296;
  return Array.from({ length: 60 }, (_, i) => Math.round(5200 + i * 38 + [260, 420, 380, 300, 120, -900, -1200][i % 7] + (rnd() - .5) * 900));
})();
const chartBox = $('#chart'), chartSvg = $('#chartSvg'), chartTip = $('#chartTip'), chartLive = $('#chartLive'), chartTable = $('#chartTable');
const dayAt = i => new Date(today.getFullYear(), today.getMonth(), today.getDate() - 30 + i);   /* 最后一天是昨天 */
const dayText = d => (d.getMonth() + 1) + '月' + d.getDate() + '日';
let chartG = null, chartIdx = -1, chartW = 0;
function chartValues() { const k = stress ? 1284 : 1; return { cur: SERIES.slice(30).map(v => v * k), prev: SERIES.slice(0, 30).map(v => v * k) }; }
function renderChart() {
  chartTip.classList.remove('is-open'); chartTip.style.transform = '';   // 隐藏着的气泡也占位置：重画时归零，免得窗口变窄后把页面撑宽
  const { cur, prev } = chartValues(), sum = a => a.reduce((x, y) => x + y, 0);
  const total = sum(cur), change = (total - sum(prev)) / sum(prev), delta = $('#statDelta'), dText = $('span', delta);
  $('#statValue').textContent = fmt(total);
  delta.classList.toggle('is-down', change < 0);
  dText.textContent = ''; dText.appendChild(el('span', 'sr-only', change < 0 ? '下降' : '上升')); dText.appendChild(document.createTextNode(Math.abs(change * 100).toFixed(1) + '%'));
  const tb = $('tbody', chartTable); tb.textContent = '';
  cur.forEach((v, i) => { const tr = el('tr'), d = dayAt(i); tr.appendChild(el('td', null, dayText(d) + ' 周' + WEEK[d.getDay()])); tr.appendChild(el('td', null, fmt(v))); tb.appendChild(tr); });

  const W = Math.round(chartSvg.getBoundingClientRect().width);
  if (!W) return;                       /* 正在看表格时不画，切回来再画 */
  chartW = W;
  const H = W < 420 ? 190 : 230, top = 12, bottom = 28, right = 12;
  const peak = Math.max.apply(null, cur), pow = Math.pow(10, Math.floor(Math.log10(peak))), f = peak / pow;
  const yMax = (f <= 1 ? 1 : f <= 2 ? 2 : f <= 4 ? 4 : f <= 8 ? 8 : 10) * pow;
  const unit = yMax >= 1e9 ? [1e8, '亿'] : yMax >= 1e5 ? [1e4, '万'] : [1, ''];
  const yLabel = v => unit[0] === 1 ? fmt(v) : String(+(v / unit[0]).toFixed(2)) + unit[1];
  const ticks = [0, 1, 2, 3, 4].map(k => yMax * k / 4);
  const textW = t => Array.from(t).reduce((w, ch) => w + (ch.charCodeAt(0) < 256 ? 7.2 : 12.6), 0);   /* 12px 字的大致宽度 */
  const left = Math.ceil(Math.max.apply(null, ticks.map(t => textW(yLabel(t))))) + 10;
  const pw = W - left - right, ph = H - top - bottom, n = cur.length;
  const X = i => left + pw * i / (n - 1), Y = v => top + ph * (1 - v / yMax);
  chartSvg.textContent = ''; chartSvg.setAttribute('viewBox', '0 0 ' + W + ' ' + H);
  chartSvg.style.height = H + 'px';   /* 高度写死成像素：只靠宽高比的话，外层卡片会把高度算小 */
  ticks.forEach((t, k) => {
    chartSvg.appendChild(sv('line', { class: k ? 'chart-grid' : 'chart-axis', x1: left, x2: W - right, y1: Y(t), y2: Y(t) }));
    const lab = sv('text', { x: left - 8, y: Y(t) + 4, 'text-anchor': 'end' }); lab.textContent = yLabel(t); chartSvg.appendChild(lab);
  });
  const marks = W < 420 ? [0, 14, 29] : [0, 7, 14, 22, 29];
  marks.forEach((i, k) => {
    const lab = sv('text', { x: X(i), y: H - 7, 'text-anchor': k === 0 ? 'start' : k === marks.length - 1 ? 'end' : 'middle' });
    lab.textContent = dayText(dayAt(i)); chartSvg.appendChild(lab);
  });
  const pts = cur.map((v, i) => X(i).toFixed(1) + ',' + Y(v).toFixed(1)).join(' L');
  chartSvg.appendChild(sv('path', { class: 'chart-area', d: 'M' + pts + ' L' + X(n - 1).toFixed(1) + ',' + Y(0) + ' L' + X(0).toFixed(1) + ',' + Y(0) + ' Z' }));
  chartSvg.appendChild(sv('path', { class: 'chart-line', d: 'M' + pts }));
  chartSvg.appendChild(sv('circle', { class: 'chart-dot', cx: X(n - 1), cy: Y(cur[n - 1]), r: 4 }));
  const cross = sv('g', { visibility: 'hidden' });
  cross.appendChild(sv('line', { class: 'chart-cross', y1: top, y2: top + ph })); cross.appendChild(sv('circle', { class: 'chart-dot', r: 5 }));
  chartSvg.appendChild(cross);
  chartG = { cur, X, Y, left, pw, n, cross };
  const hi = cur.indexOf(peak), low = Math.min.apply(null, cur), lo = cur.indexOf(low);
  chartSvg.setAttribute('aria-label', '折线图：最近 30 天的页面浏览量，合计 ' + fmt(total) + '。最高是 ' + dayText(dayAt(hi)) + ' 的 ' + fmt(peak) + '，最低是 ' + dayText(dayAt(lo)) + ' 的 ' + fmt(low) + '。按左右方向键可以逐天查看。');
  if (chartIdx >= 0) chartPoint(chartIdx, false); else chartTip.classList.remove('is-open');
}
function chartPoint(i, announce) {
  if (!chartG) return;
  if (i < 0) { chartIdx = -1; chartG.cross.setAttribute('visibility', 'hidden'); chartTip.classList.remove('is-open'); return; }
  i = Math.max(0, Math.min(chartG.n - 1, i)); chartIdx = i;
  const x = chartG.X(i), y = chartG.Y(chartG.cur[i]), d = dayAt(i), line = chartG.cross.firstChild, dot = chartG.cross.lastChild;
  line.setAttribute('x1', x); line.setAttribute('x2', x); dot.setAttribute('cx', x); dot.setAttribute('cy', y);
  chartG.cross.setAttribute('visibility', 'visible');
  $('b', chartTip).textContent = fmt(chartG.cur[i]); $('span', chartTip).textContent = dayText(d) + ' 周' + WEEK[d.getDay()];
  const tw = chartTip.offsetWidth, th = chartTip.offsetHeight, br = chartBox.getBoundingClientRect(), sr = chartSvg.getBoundingClientRect(), ox = sr.left - br.left, oy = sr.top - br.top;
  const tx = x + 14 + tw > chartW ? x - 14 - tw : x + 14, ty = Math.max(0, y - th - 10);
  chartTip.style.transform = 'translate(' + Math.round(ox + Math.max(0, tx)) + 'px,' + Math.round(oy + ty) + 'px)';
  chartTip.classList.add('is-open');
  if (announce) chartLive.textContent = dayText(d) + '，' + fmt(chartG.cur[i]) + ' 次浏览';
}
const chartAt = e => { const r = chartSvg.getBoundingClientRect(); return Math.round((e.clientX - r.left - chartG.left) / chartG.pw * (chartG.n - 1)); };
chartSvg.addEventListener('pointermove', e => { if (chartG) chartPoint(chartAt(e), false); });
chartSvg.addEventListener('pointerdown', e => { if (chartG) chartPoint(chartAt(e), false); });
chartSvg.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse' && document.activeElement !== chartSvg) chartPoint(-1); });
chartSvg.addEventListener('focus', () => { if (chartIdx < 0 && chartSvg.matches(':focus-visible')) chartPoint(chartG ? chartG.n - 1 : -1, true); });
chartSvg.addEventListener('blur', () => chartPoint(-1));
chartSvg.addEventListener('keydown', e => {
  if (!chartG) return;
  const cur = chartIdx < 0 ? chartG.n - 1 : chartIdx; let n = null;
  if (e.key === 'ArrowLeft') n = cur - 1; else if (e.key === 'ArrowRight') n = cur + 1;
  else if (e.key === 'Home') n = 0; else if (e.key === 'End') n = chartG.n - 1;
  else if (e.key === 'Escape' && chartIdx >= 0) { e.stopPropagation(); chartPoint(-1); return; }
  if (n != null) { e.preventDefault(); chartPoint(n, true); }
});
document.addEventListener('pointerdown', e => { if (chartIdx >= 0 && !e.target.closest('#chart')) chartPoint(-1); });
initSeg($('#segChart'), v => { const asTable = v === 'table'; chartBox.hidden = asTable; chartTable.hidden = !asTable; if (!asTable) { chartIdx = -1; renderChart(); } });
if ('ResizeObserver' in window) {
  let raf = 0;
  new ResizeObserver(() => { cancelAnimationFrame(raf); raf = requestAnimationFrame(() => { const w = Math.round(chartSvg.getBoundingClientRect().width); if (w && w !== chartW) { chartIdx = -1; renderChart(); } }); }).observe(chartBox);
}
renderChart();

/* ---------- 图片：看大图 ---------- */
const PHOTOS = [['coast', '海岸'], ['hills', '丘陵'], ['peak', '雪山'], ['path', '林间小路'], ['lake', '湖畔'], ['valley', '河谷']];
const lightbox = $('#lightbox');
let lbIdx = 0;
const lbShow = i => {
  lbIdx = (i + PHOTOS.length) % PHOTOS.length;
  $('#lbImg').className = 'photo ph-' + PHOTOS[lbIdx][0]; $('#lbImg').setAttribute('aria-label', '照片：' + PHOTOS[lbIdx][1]);
  $('#lbName').textContent = PHOTOS[lbIdx][1]; $('#lbPos').textContent = '第 ' + (lbIdx + 1) + ' 张，共 ' + PHOTOS.length + ' 张';
};
$$('#gallery .shot').forEach((b, i) => b.addEventListener('click', () => { lbShow(i); openDialog(lightbox, b); }));
$('#lbPrev').addEventListener('click', () => lbShow(lbIdx - 1));
$('#lbNext').addEventListener('click', () => lbShow(lbIdx + 1));
lightbox.addEventListener('keydown', e => { if (e.key === 'ArrowLeft') lbShow(lbIdx - 1); else if (e.key === 'ArrowRight') lbShow(lbIdx + 1); });

/* ---------- 轮播：用浏览器自带的横向滚动和吸附，手指可以直接划 ---------- */
const carTrack = $('#carTrack'), carDots = $$('#carDots i'), carPrev = $('#carPrev'), carNext = $('#carNext');
let carIdx = 0;
const carGo = i => carTrack.scrollTo({ left: Math.max(0, Math.min(carDots.length - 1, i)) * carTrack.clientWidth, behavior: reduced() ? 'auto' : 'smooth' });
const carSync = () => {
  carIdx = Math.round(carTrack.scrollLeft / Math.max(1, carTrack.clientWidth));
  carDots.forEach((d, j) => d.classList.toggle('is-on', j === carIdx));
  carPrev.setAttribute('aria-disabled', carIdx === 0 ? 'true' : 'false'); carNext.setAttribute('aria-disabled', carIdx === carDots.length - 1 ? 'true' : 'false');
};
carTrack.addEventListener('scroll', () => requestAnimationFrame(carSync), { passive: true });
carPrev.addEventListener('click', () => carGo(carIdx - 1));
carNext.addEventListener('click', () => carGo(carIdx + 1));
carTrack.addEventListener('keydown', e => {
  if (e.key === 'ArrowLeft') { e.preventDefault(); carGo(carIdx - 1); } else if (e.key === 'ArrowRight') { e.preventDefault(); carGo(carIdx + 1); }
});
carSync();
