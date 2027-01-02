// 展示页的功能自测：用一个真的浏览器把 showcase.html 上的组件逐个点一遍。
// 用法：node tools/test-showcase.cjs            （默认测仓库根目录的 showcase.html）
//       RM=1 node tools/test-showcase.cjs       （模拟系统打开了“减弱动态效果”）
//       DARK=1 node tools/test-showcase.cjs     （模拟系统是深色模式）
// 需要 Playwright 和它带的 Chromium。只测了 Chromium 内核，Safari 和 Firefox 不在这里面。
const { chromium } = require('playwright');
const path = require('path');
const file = 'file://' + path.resolve(process.argv[2] || path.join(__dirname, '..', 'showcase.html'));
const results = [];
const check = (name, ok, detail) => { results.push({ name, ok: !!ok, detail: ok ? '' : (detail === undefined ? '' : JSON.stringify(detail)) }); };

(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, reducedMotion: process.env.RM ? 'reduce' : 'no-preference', colorScheme: process.env.DARK ? 'dark' : 'light' });
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write']).catch(() => {});
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push('pageerror: ' + e));
  page.on('console', m => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
  await page.goto(file);
  await page.waitForTimeout(300);
  const ev = (fn, arg) => page.evaluate(fn, arg);
  const attr = (sel, a) => page.getAttribute(sel, a);
  const activeId = () => ev(() => { const a = document.activeElement; return a ? (a.id || a.className || a.tagName) : null; });
  const toastText = () => ev(() => Array.from(document.querySelectorAll('#toasts .toast.is-open > span')).map(n => n.textContent));
  const overflow = () => ev(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

  // A 主题
  await page.click('#segTheme [data-value="dark"]');
  check('A1 点“深色”后 html 带 data-theme=dark', await attr('html', 'data-theme') === 'dark');
  check('A2 下面的外观单选同步为深色', await ev(() => document.querySelector('#themes input[value="dark"]').checked));
  check('A3 深色下对比度表没有“不达标”', await ev(() => document.querySelectorAll('#pairs .verdict.bad').length) === 0, await ev(() => Array.from(document.querySelectorAll('#pairs tr')).filter(r => r.querySelector('.verdict.bad')).map(r => r.textContent)));
  check('A4 深色下画布变深', await ev(() => getComputedStyle(document.body).backgroundColor) === 'rgb(28, 28, 30)', await ev(() => getComputedStyle(document.body).backgroundColor));
  await page.check('#themes input[value="auto"]', { force: true });
  check('A5 选“自动”后去掉 data-theme', await attr('html', 'data-theme') === null);
  check('A6 顶部分段同步为自动', await attr('#segTheme [data-value="auto"]', 'aria-checked') === 'true');
  check('A7 浅色下对比度表没有“不达标”', await ev(() => document.querySelectorAll('#pairs .verdict.bad').length) === 0);
  check('A8 对比度表 16 行', await ev(() => document.querySelectorAll('#pairs tbody tr').length) === 16);

  // B 减弱动效
  await page.check('#optMotion', { force: true });
  check('B1 开关打开后 data-motion=reduce（系统本来就要求减弱时，开关一开始就是开的）', await attr('html', 'data-motion') === 'reduce' || (!!process.env.RM && await ev(() => document.querySelector('#optMotion').checked)));
  check('B2 弹簧时长变成 0.01ms', (await ev(() => getComputedStyle(document.documentElement).getPropertyValue('--dur-control').trim())) === '.01ms', await ev(() => getComputedStyle(document.documentElement).getPropertyValue('--dur-control')));
  await page.uncheck('#optMotion', { force: true });
  check('B3 关掉后 data-motion=full', await attr('html', 'data-motion') === 'full');
  check('B4 支持 linear() 时用的是真弹簧', /linear\(/.test(await ev(() => getComputedStyle(document.documentElement).getPropertyValue('--spring-control'))));

  // D 发布按钮
  const w0 = await ev(() => document.querySelector('#publishBtn').offsetWidth);
  await page.click('#publishBtn');
  check('D1 点击后进入 loading', await attr('#publishBtn', 'data-state') === 'loading');
  check('D2 loading 时宽度不变', await ev(() => document.querySelector('#publishBtn').offsetWidth) === w0);
  await page.waitForTimeout(1350);
  check('D3 之后变成 done', await attr('#publishBtn', 'data-state') === 'done');
  check('D4 读屏状态写了“已发布”', await ev(() => document.querySelector('#publishStatus').textContent) === '已发布');
  await page.waitForTimeout(1550);
  check('D5 最后回到 idle', await attr('#publishBtn', 'data-state') === 'idle');

  // E 角标 / 收藏
  await page.click('#bellBtn');
  check('E1 角标消失且名字更新', (await attr('#bellBtn', 'aria-label')) === '通知，没有未读' && await ev(() => document.querySelector('#bellBadge').classList.contains('is-gone')));
  await page.click('#likeBtn');
  check('E2 收藏 aria-pressed=true', await attr('#likeBtn', 'aria-pressed') === 'true');
  await page.click('#copyBtn'); await page.waitForTimeout(250);
  check('E3 复制成功：图标变成对勾、读屏状态写“已复制”，不再弹提示条', await ev(() => document.querySelector('#copyBtn use').getAttribute('href') === '#i-check' && document.querySelector('#copyStatus').textContent === '已复制') && !(await toastText()).some(t => /复制/.test(t)), await toastText());

  // F 步进器
  for (let i = 0; i < 7; i++) await page.click('#stepper [data-step="1"]');   // 3 → 10
  check('F1 加到 10 封顶', await ev(() => document.querySelector('.stepper-val').textContent) === '10');
  check('F2 到头后“增加”标为不可用，焦点还在它上面', await attr('#stepper [data-step="1"]', 'aria-disabled') === 'true' && await ev(() => document.activeElement === document.querySelector('#stepper [data-step="1"]')));

  // G 滑块
  await page.focus('#slider'); await page.keyboard.press('ArrowRight');
  check('G1 方向键调滑块，读数跟着变', await ev(() => document.querySelector('#sliderOut').textContent) === '68%');

  // H 标签
  await page.click('#tags .tag-x >> nth=0'); await page.waitForTimeout(300);
  check('H1 移除一个标签后剩 2 个', await ev(() => document.querySelectorAll('#tags .tag').length) === 2);
  check('H2 移除后焦点落在相邻的移除按钮上', await ev(() => document.activeElement.classList.contains('tag-x')));
  await page.click('#tags .tag-add');
  check('H3 添加后变 3 个', await ev(() => document.querySelectorAll('#tags .tag').length) === 3);

  // I 输入框校验
  await page.fill('#fEmail', 'abc'); await page.focus('#fName');
  check('I1 邮箱格式不对：离开后报错', await attr('#fEmail', 'aria-invalid') === 'true' && await ev(() => document.querySelector('#fEmailMsg').classList.contains('is-error')));
  await page.fill('#fEmail', 'a@example.com');
  check('I2 改对后报错立刻消失', await attr('#fEmail', 'aria-invalid') === null);
  await page.fill('#fName', 'lumen-studio');
  check('I3 用户名换掉后报错消失', await attr('#fName', 'aria-invalid') === null);
  await page.fill('#searchIn', '林');
  check('I4 搜索框有字时出现清除按钮', await ev(() => !document.querySelector('#searchClear').hidden));
  await page.click('#searchClear');
  check('I5 清除后输入框为空且重新获得焦点', await ev(() => document.querySelector('#searchIn').value === '' && document.activeElement.id === 'searchIn'));

  // J 验证码
  await page.click('#otp .otp-box >> nth=0');
  await page.keyboard.type('592047', { delay: 20 });
  check('J1 逐位输入正确验证码 → 通过', await attr('#otp', 'data-state') === 'ok', await ev(() => Array.from(document.querySelectorAll('.otp-box')).map(b => b.value)));
  await page.keyboard.press('Backspace');
  check('J2 退格后状态复位', await attr('#otp', 'data-state') === null);
  await page.keyboard.type('1');
  check('J3 输错 → 报错', await attr('#otp', 'data-state') === 'error' && await ev(() => document.querySelector('#otpMsg').classList.contains('is-error')));
  for (let i = 0; i < 6; i++) await page.keyboard.press('Backspace');
  check('J4 连续退格清空并回到第一格', await ev(() => Array.from(document.querySelectorAll('.otp-box')).every(b => !b.value) && document.activeElement === document.querySelector('.otp-box')));
  await ev(() => { const b = document.querySelector('.otp-box'); const dt = new DataTransfer(); dt.setData('text', '59 20-47'); b.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true })); });
  check('J5 整段粘贴（带空格和横线）→ 通过', await attr('#otp', 'data-state') === 'ok', await ev(() => Array.from(document.querySelectorAll('.otp-box')).map(b => b.value)));
  await page.click('#otp .otp-box >> nth=2'); await page.keyboard.type('a');
  check('J6 字母被拒收', await ev(() => document.querySelectorAll('.otp-box')[2].value) === '2');

  // K 上传演示
  await page.click('#dropDemo'); await page.click('#dropDemo'); await page.click('#dropDemo');
  check('K1 指标卡一排不超过 3 张，每张一个主数字', await ev(() => { const box = document.querySelector('#kpis'), c = Array.from(box.children), extra = [1, 2, 3].map(() => box.appendChild(c[0].cloneNode(true))), rows = {}; Array.from(box.children).forEach(x => { const t = Math.round(x.getBoundingClientRect().top); rows[t] = (rows[t] || 0) + 1; }); extra.forEach(x => x.remove()); return c.length > 0 && Object.values(rows).every(n => n <= 3) && c.every(x => x.querySelectorAll('.kpi-value').length === 1); }));
  check('K2 太大 / 类型不对的两个直接报错', await ev(() => Array.from(document.querySelectorAll('#files .file')).map(f => f.dataset.state).slice(1).join()) === 'error,error');
  await page.waitForTimeout(2400);
  check('K3 第一个走完进度后标为完成', await ev(() => document.querySelector('#files .file').dataset.state) === 'done', await ev(() => document.querySelector('#files .file').textContent));

  // L 日历
  const title0 = await ev(() => document.querySelector('#calTitle').textContent);
  await page.focus('#calBody [tabindex="0"]');
  const d0 = await ev(() => document.activeElement.getAttribute('aria-label'));
  await page.keyboard.press('ArrowLeft');
  const d1 = await ev(() => document.activeElement.getAttribute('aria-label'));
  check('L1 左方向键把焦点移到前一天', d0 !== d1 && await ev(() => document.activeElement.classList.contains('cal-day')), [d0, d1]);
  await page.keyboard.press('PageDown');
  check('L2 PageDown 翻到下个月且焦点仍在日期上', (await ev(() => document.querySelector('#calTitle').textContent)) !== title0 && await ev(() => document.activeElement.classList.contains('cal-day')));
  await page.keyboard.press('Enter');
  check('L3 回车选中当前日期', await ev(() => document.activeElement.getAttribute('aria-pressed')) === 'true');
  check('L4 只有一个日期在 Tab 顺序里', await ev(() => document.querySelectorAll('#calBody [tabindex="0"]').length) === 1);
  await page.click('#calPrev');
  check('L5 点“上个月”回到原月份', (await ev(() => document.querySelector('#calTitle').textContent)) === title0);

  // M 表单
  await page.click('#signSubmit');
  check('M1 空表单提交：邮箱、密码两处报错', await ev(() => document.querySelectorAll('#signForm [aria-invalid="true"]').length) === 2);
  check('M2 焦点落到第一处错误（邮箱）', (await activeId()) === 'sEmail');
  await page.waitForTimeout(450);
  check('M2b 出错的输入框获得焦点时仍有蓝色焦点圈，标签保持红色', await ev(() => { const i = document.querySelector('#sEmail'); const sh = getComputedStyle(i).boxShadow, lab = getComputedStyle(i.parentElement.querySelector('.field-label')).color; const probe = document.createElement('i'); document.body.appendChild(probe); probe.style.color = 'var(--accent-ink)'; const blue = getComputedStyle(probe).color.replace(/[^\d,]/g, ''); probe.style.color = 'var(--danger-ink)'; const red = getComputedStyle(probe).color; probe.remove(); return sh.replace(/[^\d,.]/g, '').includes(blue) && lab === red; }), await ev(() => getComputedStyle(document.querySelector('#sEmail')).boxShadow));
  check('M3 登录模式下“称呼”一行不可聚焦', await ev(() => document.querySelector('#signNameWrap > div').inert === true));
  await page.click('#segSign [data-value="up"]');
  check('M4 切到注册：多出一行并可用', await ev(() => document.querySelector('#signNameWrap').classList.contains('is-open') && document.querySelector('#signNameWrap > div').inert === false));
  check('M5 切换后旧报错清掉', await ev(() => document.querySelectorAll('#signForm [aria-invalid="true"]').length) === 0);
  await page.click('#signSubmit');
  check('M6 注册模式空提交：三处报错', await ev(() => document.querySelectorAll('#signForm [aria-invalid="true"]').length) === 3);
  await page.fill('#sName', '小林'); await page.fill('#sEmail', 'lin@example.com'); await page.fill('#sPass', '1234567');
  await page.click('#signSubmit');
  check('M7 密码 7 位：只剩密码报错，并说明现在几位', await ev(() => document.querySelectorAll('#signForm [aria-invalid="true"]').length === 1 && /现在是 7 位/.test(document.querySelector('#sPassMsg').textContent)));
  await page.fill('#sPass', '12345678');
  await page.click('#sPassToggle');
  check('M8 点眼睛后密码明文显示', await attr('#sPass', 'type') === 'text' && await attr('#sPassToggle', 'aria-pressed') === 'true');
  await page.click('#signSubmit');
  check('M9 校验通过后按钮进入 loading', await attr('#signSubmit', 'data-state') === 'loading');
  await page.waitForTimeout(1300);
  check('M10 完成后有提示条', (await toastText()).some(t => /校验通过/.test(t)), await toastText());
  await page.waitForTimeout(1500);

  // O 表格
  const state = v => page.click('#dataChips [data-value="' + v + '"]');
  await state('empty');
  check('O1 空状态有标题和下一步按钮', await ev(() => { const s = document.querySelector('#tableBody .state'); return !!s && /还没有成员/.test(s.textContent) && !!s.querySelector('button') && document.querySelector('#tableFoot').hidden; }));
  await state('loading');
  check('O2 加载中：骨架屏 + aria-busy', await ev(() => document.querySelector('#tableBody').getAttribute('aria-busy') === 'true' && document.querySelectorAll('#tableBody .skel').length > 10));
  await state('error');
  check('O3 出错：说明发生了什么 + 重试', await ev(() => /没加载出来/.test(document.querySelector('#tableBody').textContent)));
  await page.click('#tableBody .state button');
  check('O4 点重试进入加载中', await ev(() => document.querySelector('#tableBody').getAttribute('aria-busy')) === 'true');
  await page.waitForTimeout(1300);
  check('O5 加载完回到正常 6 行，标签也切回“正常”', await ev(() => document.querySelectorAll('#tableBody tbody tr').length === 6 && document.querySelector('#dataChips [data-value="normal"]').getAttribute('aria-pressed') === 'true'));
  await state('one');
  check('O6 只有 1 条：不显示排序和分页', await ev(() => document.querySelectorAll('#tableBody tbody tr').length === 1 && !document.querySelector('#tableBody .th-sort') && document.querySelector('#tablePager').hidden));
  await state('many');
  check('O7 1000 条：共 167 页', await ev(() => /共 1,000 人/.test(document.querySelector('#tableCount').textContent) && /167/.test(document.querySelector('#tablePager').textContent)));
  await page.click('#tablePager [data-k="next"]');
  check('O8 下一页：第 7–12 人，焦点留在“下一页”', await ev(() => /第 7–12 人/.test(document.querySelector('#tableCount').textContent) && document.activeElement.dataset.k === 'next'), await ev(() => document.querySelector('#tableCount').textContent));
  await page.click('#tableBody .th-sort[data-key="days"]');
  check('O9 排序：表头带 aria-sort，回到第 1 页，焦点留在表头按钮', await ev(() => { const b = document.querySelector('#tableBody .th-sort[data-key="days"]'); return b.parentElement.getAttribute('aria-sort') === 'ascending' && document.activeElement === b && /第 1–6 人/.test(document.querySelector('#tableCount').textContent); }));
  check('O10 升序后第一行是“今天”', await ev(() => document.querySelector('#tableBody tbody tr td:last-child').textContent) === '今天');
  await state('normal');

  // P 分页示例
  await page.click('#pagerDemo [data-k="p5"]');
  check('P1 点第 5 页：当前页是 5，焦点在它上面', await ev(() => { const c = document.querySelector('#pagerDemo [aria-current="page"]'); return c.textContent === '5' && document.activeElement === c; }));
  check('P2 中间位置的形状是 1 … 4 5 6 … 12', await ev(() => Array.from(document.querySelectorAll('#pagerDemo > *')).map(n => n.textContent).join(' ')) === ' 1 … 4 5 6 … 12 ', await ev(() => Array.from(document.querySelectorAll('#pagerDemo > *')).map(n => n.textContent).join(' ')));

  // Q 手风琴
  await page.click('#accb2');
  check('Q1 展开第二项时第一项收起', await attr('#accb1', 'aria-expanded') === 'false' && await attr('#accb2', 'aria-expanded') === 'true');
  check('Q2 收起的内容对读屏和键盘隐藏', await ev(() => document.querySelector('#acc1').inert === true && document.querySelector('#acc2').inert === false));

  // K 指标卡和业务卡
  check('K1 指标卡不超过 3 张，每张一个主数字', await ev(() => { const c = Array.from(document.querySelectorAll('#kpis .kpi')); return c.length > 0 && c.length <= 3 && c.every(x => x.querySelectorAll('.kpi-value').length === 1); }));
  check('K2 点阵的蓝点数 = 主数字', await ev(() => { const c = document.querySelector('#kpis .kpi'); return c.querySelectorAll('circle.is-focus').length === Number(c.querySelector('.kpi-value').textContent); }));
  check('K3 细柱：0 不画柱，负数画在零线下，高度和数值成比例', await ev(() => { const b = Array.from(document.querySelectorAll('#kpis [data-v]')), pos = b.filter(r => Number(r.dataset.v) > 0), neg = b.filter(r => Number(r.dataset.v) < 0), y = r => Number(r.getAttribute('y')), h = r => Number(r.getAttribute('height')), zero = y(neg[0]); return b.length === 12 && neg.length === 2 && neg.every(r => y(r) === zero) && pos.every(r => Math.abs(y(r) + h(r) - zero) < .01) && b.every(r => Math.abs(h(r) / Math.abs(Number(r.dataset.v)) - h(b[0]) / Math.abs(Number(b[0].dataset.v))) < .01); }));
  check('K4 超过 100% 的进度条没有截断，有超出段和刻度', await ev(() => { const f = document.querySelector('#kpis .is-over'), a = document.querySelectorAll('#kpis .kpi')[2].querySelector('.is-focus'); return !!document.querySelector('#kpis .mini-mark') && Math.abs(Number(f.getAttribute('width')) / Number(a.getAttribute('width')) - .12) < .001; }));
  check('K5 每张小图都有读屏说明', await ev(() => Array.from(document.querySelectorAll('#kpis .mini')).every(s => s.getAttribute('role') === 'img' && s.getAttribute('aria-label').length > 5)));
  check('K6 业务卡的日期在同一条线上', await ev(() => { const t = Array.from(document.querySelectorAll('#bizs time')).map(n => Math.round(n.getBoundingClientRect().bottom)); return t.length === 3 && new Set(t).size === 1; }));

  check('K7 小图的边界：空数组、全 0、全负、除不尽、点太多、0%、100.1%、负进度', await ev(() => {
    const { miniDots, miniBars, miniProgress } = document.querySelector('#kpis').mini;
    const n = (s, q) => s.querySelectorAll(q).length, num = s => Array.from(s.querySelectorAll('rect, circle')).every(r => Array.from(r.attributes).every(a => !/NaN|Infinity/.test(a.value)) && Number(r.getAttribute('width') || 0) >= 0);
    const all = [miniDots([0, 0], 0, 'x'), miniBars([0, 0], 0, 'x'), miniBars([-1, -2], 0, 'x'), miniProgress(0, 'x'), miniProgress(100.1, 'x'), miniProgress(-12, 'x')];
    return [miniDots([], 0, 'x'), miniBars([], 0, 'x')].every(x => x.textContent === '暂无数据') && all.every(num)
      && n(all[0], 'circle') === 0 && n(all[1], '[data-v]') === 0 && n(all[2], '[data-v]') === 2 && Number(all[3].querySelector('.is-focus').getAttribute('width')) === 0 && n(all[4], '.is-over') === 1 && n(all[5], '[data-v]') === 1
      && n(miniDots([1, -2], 0, 'x'), '[data-v]') === 2 && n(miniDots([1.2], 0, 'x'), '[data-v]') === 1 && n(miniDots([1000], 0, 'x'), '[data-v]') === 1 && n(miniDots([20, 40], 0, 'x', 10), 'circle') === 6;
  }));
  check('K8 侧栏当前项的数量是灰色', await ev(() => { const b = document.querySelector('#sidenav [aria-current]'), s = document.createElement('span'), p = document.createElement('i'); s.className = 'n'; s.textContent = '12'; p.style.color = 'var(--ink-on-fill)'; b.append(s, p); const ok = getComputedStyle(s).color === getComputedStyle(p).color; s.remove(); p.remove(); return ok; }));

  // R 图表
  const box = await page.locator('#chartSvg').boundingBox();
  await page.locator('#chartSvg').scrollIntoViewIfNeeded();
  const b2 = await page.locator('#chartSvg').boundingBox();
  await page.mouse.move(b2.x + b2.width / 2, b2.y + b2.height / 2);
  check('R1 鼠标移上去出现读数气泡', await ev(() => document.querySelector('#chartTip').classList.contains('is-open') && /\d/.test(document.querySelector('#chartTip b').textContent)));
  check('R1b 气泡紧挨着十字线（不是停在角落）', await ev(() => { const t = document.querySelector('#chartTip').getBoundingClientRect(), l = document.querySelector('#chartSvg g[visibility] line, #chartSvg .chart-cross').getBoundingClientRect(); const gap = Math.min(Math.abs(t.left - l.left), Math.abs(t.right - l.left)); return gap <= 18; }), await ev(() => { const t = document.querySelector('#chartTip').getBoundingClientRect(), l = document.querySelector('#chartSvg g[visibility] line, #chartSvg .chart-cross').getBoundingClientRect(); return [t.left, t.right, l.left]; }));
  check('R2 气泡没有跑出图表卡', await ev(() => { const t = document.querySelector('#chartTip').getBoundingClientRect(), c = document.querySelector('#chartCard').getBoundingClientRect(); return t.left >= c.left && t.right <= c.right; }));
  await page.mouse.move(5, 5);
  await page.focus('#chartSvg'); await page.keyboard.press('ArrowLeft'); await page.keyboard.press('ArrowLeft');
  check('R3 键盘方向键能逐天读数（读屏区有内容）', /次浏览/.test(await ev(() => document.querySelector('#chartLive').textContent)), await ev(() => document.querySelector('#chartLive').textContent));
  check('R4 图表卡高度包住了图', await ev(() => { const s = document.querySelector('#chartSvg').getBoundingClientRect(), c = document.querySelector('#chartCard').getBoundingClientRect(); return s.bottom <= c.bottom; }));
  check('R5 合计数字 = 30 天之和', await ev(() => { const rows = Array.from(document.querySelectorAll('#chartTable tbody tr')); const sum = rows.reduce((a, r) => a + Number(r.lastChild.textContent.replace(/,/g, '')), 0); return rows.length === 30 && sum === Number(document.querySelector('#statValue').textContent.replace(/,/g, '')); }));
  await page.click('#segChart [data-value="table"]');
  check('R6 切到“表”：表格出现、图隐藏', await ev(() => !document.querySelector('#chartTable').hidden && document.querySelector('#chart').hidden));
  await page.click('#segChart [data-value="chart"]');
  check('R7 切回“图”：重新画出折线', await ev(() => !!document.querySelector('#chartSvg .chart-line')));

  // S 看大图
  await page.click('#gallery .shot >> nth=1'); await page.waitForTimeout(450);
  check('S1 点小图打开大图（丘陵）', await ev(() => document.querySelector('#lightbox').open && document.querySelector('#lbName').textContent === '丘陵' && document.querySelector('#lbImg').classList.contains('ph-hills') && document.querySelector('#lbPos').textContent === '第 2 张，共 6 张'));
  check('S1b 大图是真实照片（内嵌的 JPEG，880×660）', await ev(() => new Promise(done => {
    const m = /url\("(data:image\/jpeg;base64,[^"]+)"\)/.exec(getComputedStyle(document.querySelector('#lbImg')).backgroundImage); if (!m) return done(false);
    const im = new Image(); im.onload = () => done(im.naturalWidth === 880 && im.naturalHeight === 660); im.onerror = () => done(false); im.src = m[1];
  })));
  await page.keyboard.press('ArrowRight');
  check('S2 右方向键切到下一张（雪山）', await ev(() => document.querySelector('#lbName').textContent) === '雪山');
  await page.keyboard.press('Escape'); await page.waitForTimeout(350);
  check('S3 Esc 关闭，焦点回到原来的小图', await ev(() => !document.querySelector('#lightbox').open && document.activeElement === document.querySelectorAll('#gallery .shot')[1]));

  // T 轮播
  await page.click('#carNext'); await page.waitForTimeout(900);
  check('T1 下一张：第 2 个圆点亮起，“上一张”可用', await ev(() => document.querySelectorAll('#carDots i')[1].classList.contains('is-on') && document.querySelector('#carPrev').getAttribute('aria-disabled') === 'false'));

  // U 顶部导航
  await page.click('#navProd');
  check('U1 点“产品”：面板打开，焦点进入第一项', await ev(() => document.querySelector('#navPanel').classList.contains('is-open') && document.activeElement === document.querySelector('#navPanel a') && document.querySelector('#navProd').getAttribute('aria-expanded') === 'true'));
  await page.keyboard.press('Escape');
  check('U1b 面板里的图标在灰色方块正中', await ev(() => { const t = document.querySelector('#navPanel .icon-tile').getBoundingClientRect(), i = document.querySelector('#navPanel .icon-tile .icon').getBoundingClientRect(); return Math.abs((t.left + t.width / 2) - (i.left + i.width / 2)) < 1.5 && Math.abs((t.top + t.height / 2) - (i.top + i.height / 2)) < 1.5 && i.width >= 16; }));
  check('U2 Esc 收起，焦点回到“产品”', await ev(() => !document.querySelector('#navPanel').classList.contains('is-open') && document.activeElement.id === 'navProd'));
  await page.click('#navProd'); await page.mouse.click(5, 300);
  check('U3 点面板外面也会收起', await ev(() => !document.querySelector('#navPanel').classList.contains('is-open')));

  // V 步骤条 / 侧边导航
  await page.click('#stepNext');
  check('V1 下一步：第 3 步成为当前，按钮标为不可用', await ev(() => document.querySelectorAll('#steps .step')[2].getAttribute('aria-current') === 'step' && document.querySelector('#stepNext').getAttribute('aria-disabled') === 'true'));
  await page.click('#sidenav button >> nth=0');
  check('V2 侧边导航：当前项跟着点击走', await ev(() => document.querySelectorAll('#sidenav [aria-current="page"]').length === 1 && document.querySelector('#sidenav button').getAttribute('aria-current') === 'page'));

  // W 玻璃标签栏
  await page.click('#dock .dock-tab >> nth=1');
  check('W1 点“收藏”：镜片滑到第 2 格', await ev(() => document.querySelector('#dock .dock-tabs').style.getPropertyValue('--i') === '1' && document.querySelectorAll('#dock .dock-tab')[1].getAttribute('aria-current') === 'page'));
  await page.click('#dock .dock-search-open');
  check('W2 点放大镜：进入搜索，输入框获得焦点', await ev(() => document.querySelector('#dock').dataset.mode === 'search' && document.activeElement === document.querySelector('#dock .dock-search input')));
  await page.keyboard.type('京都大阪');
  check('W2b 变形过程中立刻打中文，字的顺序不乱', await ev(() => document.querySelector('#dock .dock-search input').value) === '京都大阪', await ev(() => document.querySelector('#dock .dock-search input').value));
  check('W2c 收成的圆里显示当前标签（收藏）的图标', await ev(() => document.querySelector('#dock .dock-back use').getAttribute('href')) === '#i-heart');
  await page.waitForTimeout(700);
  check('W3 展开后标签栏收成约 58px 的圆', await ev(() => Math.round(document.querySelector('#dock .dock-tabs').getBoundingClientRect().width)) <= 60, await ev(() => document.querySelector('#dock .dock-tabs').getBoundingClientRect().width));
  await page.keyboard.press('Escape');
  check('W4 Esc 收回，焦点回到放大镜', await ev(() => document.querySelector('#dock').dataset.mode === 'tabs' && document.activeElement === document.querySelector('#dock .dock-search-open')));

  // X 菜单 → 确认对话框
  await page.click('#menuBtn');
  check('X1 菜单打开，焦点在第一项', await ev(() => document.querySelector('#menu').classList.contains('is-open') && document.activeElement === document.querySelector('#menu [role="menuitem"]')));
  await page.keyboard.press('ArrowUp');
  check('X2 上方向键循环到最后一项（删除）', await ev(() => document.activeElement.dataset.act) === 'delete');
  await page.keyboard.press('Enter'); await page.waitForTimeout(450);
  check('X3 选“删除”：菜单关闭、确认框打开，焦点在“取消”上', await ev(() => !document.querySelector('#menu').classList.contains('is-open') && document.querySelector('#dialog').open && document.activeElement.textContent === '取消'));
  await page.keyboard.press('Escape'); await page.waitForTimeout(350);
  check('X4 Esc 关闭确认框，焦点回到“更多操作”', await ev(() => !document.querySelector('#dialog').open && document.activeElement.id === 'menuBtn'));
  await page.click('#menuBtn'); await page.keyboard.press('Escape');
  check('X5 菜单里按 Esc：关闭并把焦点还给按钮', await ev(() => !document.querySelector('#menu').classList.contains('is-open') && document.activeElement.id === 'menuBtn'));

  // Y 对话框
  await page.click('#dialogBtn'); await page.waitForTimeout(400);
  await page.keyboard.press('Tab'); await page.keyboard.press('Tab'); await page.keyboard.press('Tab');
  check('Y1 Tab 键被关在对话框里', await ev(() => document.querySelector('#dialog').contains(document.activeElement)), await activeId());
  await page.click('#dialogConfirm'); await page.waitForTimeout(450);
  check('Y2 确认后关闭并出现带“撤销”的提示条', await ev(() => !document.querySelector('#dialog').open && !!document.querySelector('#toasts .toast-action')));
  await page.click('#toasts .toast-action'); await page.waitForTimeout(250);
  check('Y3 点撤销后给出结果', (await toastText()).some(t => /恢复/.test(t)), await toastText());
  await page.click('#dialogBtn'); await page.waitForTimeout(400);
  await page.mouse.click(8, 8); await page.waitForTimeout(350);
  check('Y4 点遮罩关闭', await ev(() => !document.querySelector('#dialog').open));

  // Z 分享面板
  await page.click('#sheetBtn'); await page.waitForTimeout(400);
  check('Z1 打开后焦点在邮箱输入框', (await activeId()) === 'shEmail');
  await page.keyboard.type('nope'); await page.keyboard.press('Enter');
  check('Z2 邮箱不对：就地报错', await attr('#shEmail', 'aria-invalid') === 'true');
  await page.fill('#shEmail', 'new.person@example.com'); await page.keyboard.press('Enter');
  check('Z3 邮箱正确：名单多一行，并说明是演示', await ev(() => document.querySelectorAll('#people li').length === 3 && /演示/.test(document.querySelector('#shMsg').textContent)));
  await page.click('#sheet [data-close]'); await page.waitForTimeout(350);
  check('Z4 关闭后焦点回到“分享项目”', (await activeId()) === 'sheetBtn');

  // AA 命令面板
  await page.fill('#cmdkInput', '深色');
  check('AA1 输入“深色”只剩 1 条，并显示分类', await ev(() => document.querySelectorAll('#cmdkList .cmdk-opt').length === 1 && !!document.querySelector('#cmdkList .cat')));
  await page.press('#cmdkInput', 'Enter');
  check('AA2 回车执行：切到深色', await attr('html', 'data-theme') === 'dark');
  await page.fill('#cmdkInput', 'zzzz');
  check('AA3 搜不到：给出空状态说明', await ev(() => !document.querySelector('#cmdkEmpty').hidden && document.querySelector('#cmdkList').hidden));
  await page.press('#cmdkInput', 'Escape');
  check('AA4 Esc 清空输入', await ev(() => document.querySelector('#cmdkInput').value) === '');
  await page.press('#cmdkInput', 'ArrowDown'); await page.press('#cmdkInput', 'ArrowDown');
  check('AA5 方向键移动选中项并更新 aria-activedescendant', await attr('#cmdkInput', 'aria-activedescendant') === 'cmdk-o2' && await ev(() => document.querySelector('#cmdk-o2').getAttribute('aria-selected')) === 'true');
  await page.click('#segTheme [data-value="auto"]');
  await page.focus('#toastBtn');
  await page.keyboard.press('Control+k'); await page.waitForTimeout(400);
  check('AA6 Ctrl+K 以浮层打开，焦点在输入框', await ev(() => document.querySelector('#cmdkLayer').open && document.querySelector('#cmdkLayer').contains(document.querySelector('#cmdk')) && document.activeElement.id === 'cmdkInput'));
  await page.keyboard.type('提示'); await page.keyboard.press('Enter'); await page.waitForTimeout(500);
  check('AA7 在浮层里执行命令：浮层关闭、面板回到原位、提示条出现', await ev(() => !document.querySelector('#cmdkLayer').open && document.querySelector('#cmdkHome').contains(document.querySelector('#cmdk'))) && (await toastText()).some(t => /命令面板/.test(t)), await toastText());
  check('AA8 关闭后焦点回到打开前的按钮', (await activeId()) === 'toastBtn', await activeId());
  await page.click('#cmdkOpen'); await page.waitForTimeout(400);
  await page.keyboard.press('Escape'); await page.waitForTimeout(350);
  check('AA9 Esc 关闭浮层，焦点回到“以浮层打开”', await ev(() => !document.querySelector('#cmdkLayer').open) && (await activeId()) === 'cmdkOpen', await activeId());

  // AB 工具提示
  await page.locator('[data-tip="复制链接"]').scrollIntoViewIfNeeded();
  await page.hover('[data-tip="复制链接"]'); await page.waitForTimeout(500);
  check('AB1 鼠标停留后出现工具提示', await ev(() => document.querySelector('#tip').classList.contains('is-open') && document.querySelector('#tip').textContent === '复制链接'));
  await page.mouse.move(5, 5); await page.waitForTimeout(200);
  check('AB2 移开后消失', await ev(() => !document.querySelector('#tip').classList.contains('is-open')));
  await page.focus('[data-tip^="这是一条比较长的提示"]'); await page.keyboard.press('Shift+Tab'); await page.keyboard.press('Tab'); await page.waitForTimeout(100);
  check('AB3 键盘聚焦也出现，且不超出屏幕', await ev(() => { const t = document.querySelector('#tip'), r = t.getBoundingClientRect(); return t.classList.contains('is-open') && r.left >= 0 && r.right <= innerWidth; }));

  // C 最坏情况数据（先把“最近活跃”改成降序，超长那一行才会排在最前）
  await page.click('#tableBody .th-sort[data-key="days"]');
  await page.check('#optStress', { force: true }); await page.waitForTimeout(300);
  check('C1 最坏情况：文字换成超长版本', await ev(() => document.querySelector('#publishBtn .btn-label').textContent.length > 10));
  check('C2 最坏情况下没有横向溢出（1280）', (await overflow()) <= 0, await overflow());
  check('C3 表格第一行是超长名字，分页 1,284 页', await ev(() => /亚历山德拉/.test(document.querySelector('#tableBody tbody tr').textContent) && /1,284/.test(document.querySelector('#pagerDemo').textContent)));
  check('C4 图表数字放大后纵轴换成“万”', await ev(() => /万/.test(document.querySelector('#chartSvg').textContent)));
  await page.setViewportSize({ width: 320, height: 700 }); await page.waitForTimeout(400);
  check('C5a 窗口变窄后，藏起来的图表气泡回到原位', await ev(() => document.querySelector('#chartTip').style.transform) === '', await ev(() => document.querySelector('#chartTip').style.transform));
  check('C5 最坏情况 + 320 宽：没有横向溢出', (await overflow()) <= 0, await overflow());
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.uncheck('#optStress', { force: true });
  check('C6 关掉后文字换回', await ev(() => document.querySelector('#publishBtn .btn-label').textContent) === '发布');

  // AE 手机上的设置面板
  await page.setViewportSize({ width: 390, height: 800 }); await page.waitForTimeout(300);
  await page.evaluate(() => scrollTo(0, 0));
  await page.click('#settingsToggle');
  check('AE1 手机上点右上角按钮：设置面板打开', await ev(() => document.querySelector('#settings').classList.contains('is-open') && document.querySelector('#settingsToggle').getAttribute('aria-expanded') === 'true'));
  await page.keyboard.press('Escape');
  check('AE2 Esc 关闭设置面板', await ev(() => !document.querySelector('#settings').classList.contains('is-open')));
  check('AE2b 手机上成员表放不下：右边渐隐提示还有内容，并且键盘能聚焦去滑', await ev(() => { const w = document.querySelector('#tableBody .table-wrap'); return w.classList.contains('can-scroll') && w.tabIndex === 0 && w.getAttribute('role') === 'region' && w.style.getPropertyValue('--fade-r') === '24px' && w.style.getPropertyValue('--fade-l') === '0px'; }));
  await ev(() => { document.querySelector('#tableBody .table-wrap').scrollLeft = 9999; }); await page.waitForTimeout(150);
  check('AE2c 滑到最右：右边不再渐隐，左边渐隐', await ev(() => { const w = document.querySelector('#tableBody .table-wrap'); return w.style.getPropertyValue('--fade-r') === '0px' && w.style.getPropertyValue('--fade-l') === '24px'; }));
  await page.click('#sheetBtn'); await page.waitForTimeout(600);
  check('AE2d 手机上的底部面板完整贴在屏幕底边，没有被切掉', await ev(() => { const r = document.querySelector('#sheet .sheet').getBoundingClientRect(); return Math.abs(r.bottom - innerHeight) < 1 && r.top > 0; }), await ev(() => { const r = document.querySelector('#sheet .sheet').getBoundingClientRect(); return [r.top, r.bottom, innerHeight]; }));
  await page.keyboard.press('Escape'); await page.waitForTimeout(350);
  check('AE3 窄屏分页变成“第 x 页，共 y 页”', await ev(() => /第 \d+ 页，共 12 页/.test(document.querySelector('#pagerDemo').textContent)), await ev(() => document.querySelector('#pagerDemo').textContent));
  await page.click('#navMenu');
  check('AE4 手机上导航菜单按钮能打开面板', await ev(() => document.querySelector('#navPanel').classList.contains('is-open')));
  await page.keyboard.press('Escape');
  await page.setViewportSize({ width: 1280, height: 900 });

  // AG 键盘焦点可见
  await page.addStyleTag({ content: '*, *::before, *::after { transition: none !important; }' });   // 读最终样式，不读过渡中间值
  const ringless = await ev(() => {
    const bad = [];
    document.querySelectorAll('button, a[href], input, [tabindex="0"]').forEach(n => {
      if (n.closest('dialog') || n.closest('[inert]') || n.offsetParent === null || getComputedStyle(n).visibility === 'hidden') return;
      n.focus({ preventScroll: true });
      if (document.activeElement !== n) return;
      const cs = getComputedStyle(n);
      const own = cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) >= 2;
      const shadow = /rgb/.test(cs.boxShadow) && /2px/.test(cs.boxShadow);
      let sib = false;   // 自绘的勾选框、开关、上传区：焦点圈画在相邻元素上
      const s = n.nextElementSibling; if (s) { const c2 = getComputedStyle(s); sib = c2.outlineStyle !== 'none' && parseFloat(c2.outlineWidth) >= 2; }
      const within = !!n.closest('.search, .cmdk') && /2px/.test(getComputedStyle(n.closest('.search, .cmdk')).boxShadow);
      const thumb = n.matches('.slider');
      if (!(own || shadow || sib || within || thumb)) bad.push((n.id || n.className || n.tagName) + '');
    });
    return bad;
  });
  check('AG1 用程序逐个聚焦：每个可聚焦元素都有可见焦点样式', ringless.length === 0, ringless.slice(0, 12));

  // AH 极端尺寸
  check('AH0 桌面宽度下成员表不需要滑动，也就不占一个 Tab 停靠点', await ev(() => { const w = document.querySelector('#tableBody .table-wrap'); return !w.classList.contains('can-scroll') && !w.hasAttribute('tabindex'); }));
  await page.setViewportSize({ width: 320, height: 568 }); await page.waitForTimeout(300);
  await page.focus('[data-tip^="这是一条比较长的提示"]'); await page.keyboard.press('Shift+Tab'); await page.keyboard.press('Tab'); await page.waitForTimeout(150);
  check('AH1 320 宽：长提示自动换行，不伸出屏幕', await ev(() => { const t = document.querySelector('#tip'), r = t.getBoundingClientRect(); return t.classList.contains('is-open') && r.left >= 0 && r.right <= innerWidth && r.height > 30; }), await ev(() => { const r = document.querySelector('#tip').getBoundingClientRect(); return [r.left, r.right, r.height, innerWidth]; }));
  await page.setViewportSize({ width: 740, height: 360 }); await page.waitForTimeout(300);
  await page.click('#sheetBtn'); await page.waitForTimeout(600);
  check('AH2 横屏矮窗口（360 高）：分享面板整个在屏幕内', await ev(() => { const r = document.querySelector('#sheet .sheet').getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight + 0.5; }), await ev(() => { const r = document.querySelector('#sheet .sheet').getBoundingClientRect(); return [r.top, r.bottom, innerHeight]; }));
  await page.keyboard.press('Escape'); await page.waitForTimeout(350);
  await page.click('#gallery .shot >> nth=0'); await page.waitForTimeout(500);
  check('AH3 横屏矮窗口：大图整个在屏幕内', await ev(() => { const r = document.querySelector('#lightbox .lightbox').getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight + 0.5; }), await ev(() => { const r = document.querySelector('#lightbox .lightbox').getBoundingClientRect(); return [r.top, r.bottom, innerHeight]; }));
  await page.keyboard.press('Escape'); await page.waitForTimeout(350);
  await page.click('#dialogBtn'); await page.waitForTimeout(500);
  check('AH4 横屏矮窗口：确认框整个在屏幕内', await ev(() => { const r = document.querySelector('#dialog .modal').getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight + 0.5; }));
  await page.keyboard.press('Escape'); await page.waitForTimeout(350);
  await page.keyboard.press('Control+k'); await page.waitForTimeout(500);
  check('AH5 横屏矮窗口：命令面板整个在屏幕内', await ev(() => { const r = document.querySelector('#cmdkLayer .cmdk').getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight + 0.5; }), await ev(() => { const r = document.querySelector('#cmdkLayer .cmdk').getBoundingClientRect(); return [r.top, r.bottom, innerHeight]; }));
  await page.keyboard.press('Escape'); await page.waitForTimeout(350);
  await page.setViewportSize({ width: 1280, height: 900 });

  // AI 5 个视频里采纳的规则
  await page.click('#dataChips [data-value="normal"]'); await page.waitForTimeout(200);
  check('AI1 徽标只给例外：正常数据下 6 行里只有 2 个徽标（待审核、已停用），其余是普通文字', await ev(() => { const b = document.querySelector('#tableBody'); return b.querySelectorAll('.pill').length === 2 && b.querySelectorAll('.status-plain').length === 4; }), await ev(() => [document.querySelectorAll('#tableBody .pill').length, document.querySelectorAll('#tableBody .status-plain').length]));
  check('AI2 页面文字里没有“·”“|”这类分隔符号，按钮里没有箭头', await ev(() => { const t = document.querySelector('main').innerText + document.querySelector('.topbar').innerText; return !/ [·•|｜] /.test(t) && !Array.from(document.querySelectorAll('button')).some(b => /[→›»]/.test(b.textContent) || b.querySelector('use[href="#i-arrow-right"]')); }));
  await page.click('#segSign [data-value="in"]'); await page.waitForTimeout(150);
  check('AI3 登录卡标题直接写“登录”，没有寒暄', await ev(() => document.querySelector('#signTitle').textContent === '登录' && !document.querySelector('#signSub')));
  await page.click('#dialogBtn'); await page.waitForTimeout(450);
  await page.keyboard.press('Control+k'); await page.waitForTimeout(350);
  check('AI4 弹窗不叠弹窗：确认框开着时按 Ctrl+K 不会再叠一层命令面板', await ev(() => document.querySelector('#dialog').open && !document.querySelector('#cmdkLayer').open));
  await page.keyboard.press('Escape'); await page.waitForTimeout(350);
  await page.evaluate(() => document.querySelectorAll('#toasts .toast').forEach(t => t.remove()));
  await page.check('#optStress', { force: true }); await page.waitForTimeout(200);
  const onToast = (await toastText()).some(t => /最坏情况/.test(t));
  await page.evaluate(() => document.querySelectorAll('#toasts .toast').forEach(t => t.remove()));
  await page.uncheck('#optStress', { force: true }); await page.waitForTimeout(200);
  check('AI5 看得出来的事不弹提示：换成最坏情况时提示一次，换回来不提示', onToast && (await toastText()).length === 0, await toastText());
  await page.click('#dataChips [data-value="error"]'); await page.waitForTimeout(200);
  check('AI6 出错说明写清原因，按钮写动作（重新加载）', await ev(() => /网络连接中断/.test(document.querySelector('#tableBody').textContent) && document.querySelector('#tableBody .state .btn').textContent === '重新加载'));
  await page.click('#dataChips [data-value="normal"]');
  await page.setViewportSize({ width: 390, height: 800 }); await page.waitForTimeout(300);
  await page.evaluate(() => scrollTo(0, 0));
  await page.click('#settingsToggle'); await page.waitForTimeout(400);
  const before = await ev(() => document.querySelector('#optStress').checked);
  await page.click('#settings label.settings-row >> nth=1 >> span >> nth=-1'); await page.waitForTimeout(200);
  check('AI7 整行都能点：手机上点设置行的文字也能拨动开关', before === false && await ev(() => document.querySelector('#optStress').checked) === true);
  await page.uncheck('#optStress', { force: true });
  await page.keyboard.press('Escape'); await page.setViewportSize({ width: 1280, height: 900 }); await page.waitForTimeout(200);
  check('AI8 滚动区用细滚动条', await ev(() => getComputedStyle(document.querySelector('.cmdk-list')).scrollbarWidth === 'thin'));

  check('ZZ 全程没有脚本报错', errors.length === 0, errors);

  const failed = results.filter(r => !r.ok);
  results.forEach(r => console.log((r.ok ? 'PASS ' : 'FAIL ') + r.name + (r.detail ? '  → ' + r.detail : '')));
  console.log('\n' + (results.length - failed.length) + ' / ' + results.length + ' passed');
  await browser.close();
  process.exit(failed.length ? 1 : 0);
})().catch(e => { console.error('TEST CRASHED', e); process.exit(2); });
