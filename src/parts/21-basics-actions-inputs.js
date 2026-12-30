
/* ==================== 基础 ==================== */

/* ---------- 颜色：当场读出色值、算出对比度 ---------- */
const probe = el('span');
probe.style.cssText = 'position:absolute;width:0;height:0;overflow:hidden;visibility:hidden';
document.body.appendChild(probe);
function rgbOf(token) {
  probe.style.color = 'var(' + token + ')';
  const m = getComputedStyle(probe).color.match(/[\d.]+/g).map(Number);
  return { r: m[0], g: m[1], b: m[2] };
}
const lin = c => { c /= 255; return c <= .04045 ? c / 12.92 : Math.pow((c + .055) / 1.055, 2.4); };
const lum = c => .2126 * lin(c.r) + .7152 * lin(c.g) + .0722 * lin(c.b);
const contrast = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + .05) / (Math.min(x, y) + .05); };
const hexOf = c => '#' + [c.r, c.g, c.b].map(v => Math.round(v).toString(16).padStart(2, '0')).join('').toUpperCase();

const SWATCHES = [
  ['--canvas', '画布'], ['--surface', '卡片与控件'], ['--fill', '灰色填充'], ['--fill-2', '更深的灰'],
  ['--ink', '主要文字'], ['--ink-2', '次要文字'], ['--accent', '强调蓝'], ['--accent-ink', '蓝色文字'],
  ['--accent-tint', '浅蓝底'], ['--success', '成功'], ['--warning-ink', '警告'], ['--danger', '危险']
];
/* [前景, 背景, 样例文字, 用在哪, 最低要求, 样例画法] */
const PAIRS = [
  ['--ink', '--canvas', '正文', '页面上的主要文字', 4.5],
  ['--ink', '--surface', '正文', '卡片里的主要文字', 4.5],
  ['--ink-2', '--canvas', '次要文字', '说明、时间、表头', 4.5],
  ['--ink-2', '--surface', '次要文字', '卡片里的说明', 4.5],
  ['--ink-on-fill', '--fill', '灰底文字', '分段控件、灰色徽标', 4.5],
  ['--accent-ink', '--surface', '蓝色文字', '链接、文字按钮', 4.5],
  ['--accent-ink', '--accent-tint', '选中项', '导航当前项、选中的标签', 4.5],
  ['--on-accent', '--accent', '主按钮', '蓝色按钮上的白字', 4.5],
  ['--on-danger', '--danger', '危险按钮', '红色按钮上的白字', 4.5],
  ['--success-ink', '--success-tint', '已启用', '成功状态', 4.5],
  ['--warning-ink', '--warning-tint', '待审核', '警告状态', 4.5],
  ['--danger-ink', '--danger-tint', '已停用', '错误状态', 4.5],
  ['--on-inverse', '--inverse', '提示条', '提示条、工具提示', 4.5],
  ['--knob', '--success', '开关（开）', '圆钮和绿色轨道。图形只要求 3:1', 3, 'dot'],
  ['--knob', '--track-off', '开关（关）', '圆钮和灰色轨道。图形只要求 3:1', 3, 'dot'],
  ['--edge', '--surface', '勾选框边线', '没选中时的圆圈。图形只要求 3:1', 3, 'ring']
];
/* 类别色：图标块、分区底、圆点。[编号, 名字, 图标, 圆点数] */
[[1, '玫红', 'calendar', 5], [2, '蓝', 'folder', 3], [3, '绿', 'chart', 4], [4, '橙', 'upload', 2], [5, '青', 'sliders', 5], [6, '紫', 'bell', 3]].forEach(([n, name, ic, dots]) => {
  const zone = el('div', 'cat-zone'), head = el('div', 'cat-head'), tile = el('span', 'cat-tile'), row = el('div', 'cat-row'), box = el('span', 'cat-dots');
  zone.dataset.cat = n; tile.appendChild(icon(ic)); head.appendChild(tile); head.appendChild(el('span', null, name)); head.appendChild(el('i', 'num', String(n)));
  for (let k = 0; k < dots; k++) box.appendChild(el('i'));
  box.setAttribute('aria-hidden', 'true'); row.appendChild(el('span', null, '示例')); row.appendChild(box);
  zone.appendChild(head); zone.appendChild(row); $('#cats').appendChild(zone);
});
function refreshColors() {
  const sw = $('#swatches'); sw.textContent = '';
  SWATCHES.forEach(([token, name]) => {
    const box = el('div', 'swatch'), chip = el('i'), text = el('div');
    chip.style.background = 'var(' + token + ')';
    text.appendChild(el('b', null, name)); text.appendChild(el('span', null, hexOf(rgbOf(token))));
    box.appendChild(chip); box.appendChild(text); sw.appendChild(box);
  });
  const body = $('#pairs tbody'); body.textContent = '';
  PAIRS.forEach(([fg, bg, sample, use, min, kind]) => {
    const tr = el('tr'), c1 = el('td'), wrap = el('div', 'pair'), chip = el('span', 'pair-sample');
    chip.style.background = 'var(' + bg + ')'; chip.style.color = 'var(' + fg + ')';
    if (kind) { const g = el('i', kind === 'ring' ? 'is-ring' : null); chip.appendChild(g); chip.setAttribute('aria-hidden', 'true'); wrap.appendChild(chip); wrap.appendChild(el('span', null, sample)); }
    else { chip.textContent = sample; wrap.appendChild(chip); }
    c1.appendChild(wrap);
    const ratio = contrast(rgbOf(fg), rgbOf(bg)), ok = ratio >= min;
    const c3 = el('td'), v = el('span', 'verdict ' + (ok ? 'ok' : 'bad'));
    v.appendChild(icon(ok ? 'check' : 'x')); v.appendChild(document.createTextNode(ok ? '达标' : '不达标'));
    c3.appendChild(document.createTextNode(ratio.toFixed(2) + ' : 1　')); c3.appendChild(v);
    tr.appendChild(c1); tr.appendChild(el('td', null, use)); tr.appendChild(c3); body.appendChild(tr);
  });
}
refreshColors();

/* ---------- 动效：四条曲线，点一下来回各跑一次 ---------- */
$$('[data-play]').forEach(b => b.addEventListener('click', () => {
  const lane = $('.spring-lane', b.closest('.spring'));
  lane.style.setProperty('--run', (lane.clientWidth - 44) + 'px');
  lane.dataset.on = lane.dataset.on === 'true' ? 'false' : 'true';
}));

/* ==================== 操作 ==================== */

/* ---------- 会变形的按钮：文字 → 转圈 → 对勾 → 文字 ---------- */
function runAsync(btn, ms, onDone) {
  if (btn.dataset.state !== 'idle') return false;
  btn.dataset.state = 'loading'; btn.setAttribute('aria-busy', 'true');
  setTimeout(() => {
    btn.dataset.state = 'done'; btn.removeAttribute('aria-busy');
    if (onDone) onDone();
    setTimeout(() => { btn.dataset.state = 'idle'; }, 1400);
  }, ms);
  return true;
}
const publishStatus = $('#publishStatus');
$('#publishBtn').addEventListener('click', e => {
  if (runAsync(e.currentTarget, 1200, () => { publishStatus.textContent = '已发布'; })) publishStatus.textContent = '正在发布…';
});

/* ---------- 角标、收藏、复制 ---------- */
const bellBtn = $('#bellBtn'), bellBadge = $('#bellBadge');
let unread = true;
function syncBell() {
  bellBadge.classList.toggle('is-gone', !unread);
  bellBtn.setAttribute('aria-label', unread ? '通知，' + bellBadge.textContent + ' 条未读' : '通知，没有未读');
  bellBtn.dataset.tip = unread ? '点一下标为已读' : '点一下恢复未读（演示）';
}
bellBtn.addEventListener('click', () => { unread = !unread; syncBell(); });

$('#likeBtn').addEventListener('click', e => {
  const b = e.currentTarget; b.setAttribute('aria-pressed', b.getAttribute('aria-pressed') === 'true' ? 'false' : 'true');
});

$('#copyBtn').addEventListener('click', async e => {
  const b = e.currentTarget, use = $('use', b), say = $('#copyStatus');   /* 先存下来：等剪贴板返回之后 e.currentTarget 就是空的了 */
  let ok = false;
  try { await navigator.clipboard.writeText($('#copySrc').textContent); ok = true; } catch (err) {}
  /* 复制成功：图标变成对勾就够了，不再弹提示条；只有失败（屏幕上看不出来）才说一声 */
  if (ok) {
    use.setAttribute('href', '#i-check'); b.dataset.tip = '已复制'; say.textContent = '已复制';
    setTimeout(() => { use.setAttribute('href', '#i-copy'); b.dataset.tip = '复制'; say.textContent = ''; }, 1600);
  } else toast('没能自动复制，请手动选中后复制');
});

/* ---------- 步进器 ---------- */
const stepper = $('#stepper'), stepperVal = $('.stepper-val', stepper), stepperBtns = $$('[data-step]', stepper);
let qty = 3;
const syncStepper = () => {
  stepperVal.textContent = qty;
  stepperBtns.forEach(b => { const d = +b.dataset.step; b.setAttribute('aria-disabled', (d < 0 && qty <= 0) || (d > 0 && qty >= 10) ? 'true' : 'false'); });
};
stepperBtns.forEach(b => b.addEventListener('click', () => { qty = Math.max(0, Math.min(10, qty + +b.dataset.step)); syncStepper(); }));
syncStepper();

/* ---------- 滑块 ---------- */
const slider = $('#slider'), sliderOut = $('#sliderOut');
const syncSlider = () => { slider.style.setProperty('--p', slider.value + '%'); sliderOut.textContent = slider.value + '%'; };
slider.addEventListener('input', syncSlider); syncSlider();

/* ---------- 标签：可选中的、可移除的 ---------- */
$$('#chips .chip').forEach(c => c.addEventListener('click', () => c.setAttribute('aria-pressed', c.getAttribute('aria-pressed') === 'true' ? 'false' : 'true')));

const tagsBox = $('#tags');
const TAGS_NORMAL = ['设计系统', '动效', '玻璃'];
const TAGS_STRESS = ['一个特别特别长、长到一行肯定放不下、所以需要被截断显示的标签名字', '设计系统', '动效', '玻璃', '无障碍', '深色模式', '响应式', '图表', '表单', '国际化', '性能', '可维护性'];
const TAG_POOL = ['排版', '无障碍', '深色模式', '图表', '表单'];
let tags = TAGS_NORMAL.slice();
function renderTags(reset) {
  if (reset) tags = (stress ? TAGS_STRESS : TAGS_NORMAL).slice();
  tagsBox.textContent = '';
  tags.forEach(name => {
    const t = el('span', 'tag'), x = el('button', 'tag-x');
    t.appendChild(el('span', null, name));
    x.type = 'button'; x.setAttribute('aria-label', '移除 ' + name); x.appendChild(icon('x'));
    x.addEventListener('click', () => {
      const at = tags.indexOf(name); t.classList.add('is-leaving');
      setTimeout(() => {
        tags.splice(tags.indexOf(name), 1); renderTags();
        const xs = $$('.tag-x', tagsBox); (xs[Math.min(at, xs.length - 1)] || $('.tag-add', tagsBox) || tagsBox).focus();
      }, reduced() ? 0 : 150);
    });
    t.appendChild(x); tagsBox.appendChild(t);
  });
  const next = TAG_POOL.find(n => !tags.includes(n));
  if (next) {
    const add = el('button', 'tag-add'); add.type = 'button';
    add.appendChild(icon('plus')); add.appendChild(document.createTextNode('添加'));
    add.addEventListener('click', () => {
      tags.push(next); renderTags();
      const again = $('.tag-add', tagsBox), xs = $$('.tag-x', tagsBox); (again || xs[xs.length - 1]).focus();
    });
    tagsBox.appendChild(add);
  }
}
renderTags();

/* ==================== 输入 ==================== */

/* 把提示文字、报错状态一次设好。text 为空就把提示收起来 */
function setMsg(msgEl, text, isError, input) {
  $('span', msgEl).textContent = text; msgEl.classList.toggle('is-error', !!isError); msgEl.hidden = !text;
  if (input) { if (isError) input.setAttribute('aria-invalid', 'true'); else input.removeAttribute('aria-invalid'); }
}

/* ---------- 输入框：离开时检查，改对了立刻消掉报错 ---------- */
const fEmail = $('#fEmail'), fEmailMsg = $('#fEmailMsg');
fEmail.addEventListener('blur', () => {
  const v = fEmail.value.trim();
  if (!v) setMsg(fEmailMsg, '填好后点别处，会检查格式。', false, fEmail);
  else if (!isEmail(v)) setMsg(fEmailMsg, EMAIL_HELP, true, fEmail);
  else setMsg(fEmailMsg, '格式没问题。', false, fEmail);
});
fEmail.addEventListener('input', () => {
  if (fEmail.getAttribute('aria-invalid') === 'true' && isEmail(fEmail.value.trim())) setMsg(fEmailMsg, '格式没问题。', false, fEmail);
});
const fName = $('#fName'), fNameMsg = $('#fNameMsg');
fName.addEventListener('input', () => {
  const v = fName.value.trim();
  if (!v) setMsg(fNameMsg, '用户名不能为空。', true, fName);
  else if (v.toLowerCase() === 'lumen') setMsg(fNameMsg, '这个名字已被占用，换一个试试，比如 lumen-studio。', true, fName);
  else setMsg(fNameMsg, '这个名字可以用。', false, fName);
});

/* ---------- 搜索框 ---------- */
const searchIn = $('#searchIn'), searchClear = $('#searchClear');
const clearSearch = () => { searchIn.value = ''; searchClear.hidden = true; };
searchIn.addEventListener('input', () => { searchClear.hidden = !searchIn.value; });
searchClear.addEventListener('click', () => { clearSearch(); searchIn.focus(); });
searchIn.addEventListener('keydown', e => { if (e.key === 'Escape' && searchIn.value) { e.stopPropagation(); clearSearch(); } });

/* ---------- 验证码：自动跳格、整段粘贴、退格回退 ---------- */
const otp = $('#otp'), otpBoxes = $$('.otp-box', otp), otpMsg = $('#otpMsg');
const OTP_HINT = '验证码已发到你的手机。';
function otpCheck() {
  const code = otpBoxes.map(b => b.value).join('');
  if (code.length < otpBoxes.length) { if (otp.dataset.state) { delete otp.dataset.state; setMsg(otpMsg, OTP_HINT, false); } return; }
  if (code === '592047') { otp.dataset.state = 'ok'; setMsg(otpMsg, '验证通过。', false); return; }
  otp.dataset.state = 'error'; setMsg(otpMsg, '验证码不对。检查一下数字，或者重新获取。', true);
  if (!reduced()) { otp.classList.remove('is-shaking'); void otp.offsetWidth; otp.classList.add('is-shaking'); }
}
function otpFill(from, digits) {
  const n = Math.min(digits.length, otpBoxes.length - from);
  for (let k = 0; k < n; k++) otpBoxes[from + k].value = digits[k];
  otpBoxes[Math.min(from + n, otpBoxes.length - 1)].focus();
  otpCheck();
}
otpBoxes.forEach((b, i) => {
  b.addEventListener('focus', () => b.select());
  b.addEventListener('beforeinput', e => {
    if (e.inputType !== 'insertText' || !e.data) return;
    e.preventDefault();
    const d = e.data.replace(/\D/g, ''); if (d) otpFill(i, d);
  });
  b.addEventListener('input', () => {   /* 兜底：短信自动填充、输入法 */
    const d = b.value.replace(/\D/g, '');
    if (d.length > 1) otpFill(i, d); else { b.value = d; if (d && i < otpBoxes.length - 1) otpBoxes[i + 1].focus(); otpCheck(); }
  });
  b.addEventListener('paste', e => {
    e.preventDefault();
    const d = (e.clipboardData.getData('text') || '').replace(/\D/g, '');
    if (d) otpFill(d.length >= otpBoxes.length ? 0 : i, d);
  });
  b.addEventListener('keydown', e => {
    if (e.key === 'Backspace') {
      e.preventDefault();
      if (b.value) b.value = ''; else if (i > 0) { otpBoxes[i - 1].value = ''; otpBoxes[i - 1].focus(); }
      otpCheck();
    } else if (e.key === 'ArrowLeft' && i > 0) { e.preventDefault(); otpBoxes[i - 1].focus(); }
    else if (e.key === 'ArrowRight' && i < otpBoxes.length - 1) { e.preventDefault(); otpBoxes[i + 1].focus(); }
  });
});

/* ---------- 上传（演示：只读文件名和大小，什么都不会发出去） ---------- */
const drop = $('#drop'), dropInput = $('#dropInput'), filesList = $('#files');
const MAX_BYTES = 20 * 1048576;
const sizeText = n => n >= 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB';
function addFile(name, size, type) {
  const li = el('li', 'file'), tile = el('span', 'icon-tile'), meta = el('span', 'file-meta'), rm = el('button', 'iconbtn iconbtn-sm iconbtn-plain');
  const isImage = /^image\//.test(type), tooBig = size > MAX_BYTES;
  let timer = 0;
  tile.appendChild(icon(isImage ? 'image' : 'file'));
  rm.type = 'button'; rm.setAttribute('aria-label', '移除 ' + name); rm.appendChild(icon('x'));
  rm.addEventListener('click', () => { clearInterval(timer); const nxt = li.nextElementSibling || li.previousElementSibling; li.remove(); ((nxt && $('button', nxt)) || $('#dropDemo')).focus(); });
  li.appendChild(tile); li.appendChild(el('span', 'file-name', name)); li.appendChild(meta); li.appendChild(rm);
  const say = (state, iconName, text, pct) => {
    li.dataset.state = state; meta.textContent = '';
    if (iconName) meta.appendChild(icon(iconName));
    meta.appendChild(el('span', null, sizeText(size))); meta.appendChild(el('span', null, text));
    if (pct != null) { const p = el('span', null, pct + '%'); p.setAttribute('aria-hidden', 'true'); meta.appendChild(p); }
  };
  if (!isImage) say('error', 'alert', '不是图片，没有上传');
  else if (tooBig) say('error', 'alert', '超过 20 MB，没有上传');
  else {
    const bar = el('div', 'bar'); bar.appendChild(el('i'));
    bar.setAttribute('role', 'progressbar'); bar.setAttribute('aria-label', name + ' 的上传进度'); bar.setAttribute('aria-valuemin', '0'); bar.setAttribute('aria-valuemax', '100');
    li.appendChild(bar);
    const stepsV = [18, 40, 62, 85, 100]; let k = 0;
    const tick = () => {
      const v = stepsV[k++]; bar.style.setProperty('--v', v / 100); bar.setAttribute('aria-valuenow', v);
      if (v < 100) say('uploading', null, '上传中（演示）', v);
      else { clearInterval(timer); setTimeout(() => { if (!li.isConnected) return; bar.remove(); say('done', 'check', '已完成（演示）'); }, 420); }
    };
    say('uploading', null, '上传中（演示）', 0);
    timer = setInterval(tick, 320);
  }
  filesList.appendChild(li);
  while (filesList.children.length > 4) filesList.firstElementChild.remove();   /* 只留最近 4 个 */
}
const takeFiles = list => Array.from(list).slice(0, 4).forEach(f => addFile(f.name, f.size, f.type));
['dragenter', 'dragover'].forEach(t => drop.addEventListener(t, e => { e.preventDefault(); drop.classList.add('is-over'); }));
drop.addEventListener('dragleave', e => { if (!drop.contains(e.relatedTarget)) drop.classList.remove('is-over'); });
drop.addEventListener('drop', e => { e.preventDefault(); drop.classList.remove('is-over'); takeFiles(e.dataTransfer.files); });
dropInput.addEventListener('change', () => { takeFiles(dropInput.files); dropInput.value = ''; });
const DEMO_FILES = [
  ['海边日落.png', 1258291, 'image/png', '2026 年第四季度华东大区渠道活动现场照片（最终版）（修改 3）（真的最终版）.png'],
  ['全景长图.png', 27682406, 'image/png', '一张特别大的全景长图，文件名也特别长，用来检查会不会把这一行撑破.png'],
  ['合同扫描件.pdf', 327680, 'application/pdf', '不是图片的文件：合同扫描件（含附件一至附件七）.pdf']
];
let demoFileAt = 0;
$('#dropDemo').addEventListener('click', () => { const f = DEMO_FILES[demoFileAt++ % DEMO_FILES.length]; addFile(stress ? f[3] : f[0], f[1], f[2]); });

/* ---------- 日历：周一开头，方向键移动，翻页键换月 ---------- */
const calBody = $('#calBody'), calTitle = $('#calTitle'), calOut = $('#calOut');
const WEEK = ['日', '一', '二', '三', '四', '五', '六'];
const today = new Date(); today.setHours(0, 0, 0, 0);
let calView = new Date(today.getFullYear(), today.getMonth(), 1), calSel = new Date(today), calFocus = new Date(today);
const sameDay = (a, b) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
function renderCal(focus) {
  const y = calView.getFullYear(), m = calView.getMonth();
  const lead = (new Date(y, m, 1).getDay() + 6) % 7, days = new Date(y, m + 1, 0).getDate();
  if (calFocus.getFullYear() !== y || calFocus.getMonth() !== m) calFocus = new Date(y, m, Math.min(calFocus.getDate(), days));
  calTitle.textContent = y + '年' + (m + 1) + '月';
  calBody.textContent = '';
  let tr = el('tr');
  for (let i = 0; i < lead; i++) tr.appendChild(el('td'));
  for (let d = 1; d <= days; d++) {
    const date = new Date(y, m, d), td = el('td'), b = el('button', 'cal-day', String(d)), isToday = sameDay(date, today);
    b.type = 'button'; b.dataset.d = d; b.tabIndex = sameDay(date, calFocus) ? 0 : -1;
    b.setAttribute('aria-label', y + '年' + (m + 1) + '月' + d + '日，星期' + WEEK[date.getDay()] + (isToday ? '，今天' : ''));
    b.setAttribute('aria-pressed', sameDay(date, calSel) ? 'true' : 'false');
    if (isToday) b.setAttribute('aria-current', 'date');
    td.appendChild(b); tr.appendChild(td);
    if ((lead + d) % 7 === 0) { calBody.appendChild(tr); tr = el('tr'); }
  }
  if (tr.children.length) { while (tr.children.length < 7) tr.appendChild(el('td')); calBody.appendChild(tr); }
  calOut.textContent = '已选：' + calSel.getFullYear() + '年' + (calSel.getMonth() + 1) + '月' + calSel.getDate() + '日，星期' + WEEK[calSel.getDay()];
  if (focus) { const b = $('[tabindex="0"]', calBody); if (b) b.focus(); }
}
calBody.addEventListener('click', e => {
  const b = e.target.closest('.cal-day'); if (!b) return;
  calSel = new Date(calView.getFullYear(), calView.getMonth(), +b.dataset.d); calFocus = new Date(calSel); renderCal(true);
});
calBody.addEventListener('keydown', e => {
  const b = e.target.closest('.cal-day'); if (!b) return;
  const d = new Date(calView.getFullYear(), calView.getMonth(), +b.dataset.d), wd = (d.getDay() + 6) % 7;
  const add = k => new Date(d.getFullYear(), d.getMonth(), d.getDate() + k);
  let n = null;
  if (e.key === 'ArrowLeft') n = add(-1); else if (e.key === 'ArrowRight') n = add(1);
  else if (e.key === 'ArrowUp') n = add(-7); else if (e.key === 'ArrowDown') n = add(7);
  else if (e.key === 'Home') n = add(-wd); else if (e.key === 'End') n = add(6 - wd);
  else if (e.key === 'PageUp' || e.key === 'PageDown') {
    const t = new Date(d.getFullYear(), d.getMonth() + (e.key === 'PageUp' ? -1 : 1), 1);
    n = new Date(t.getFullYear(), t.getMonth(), Math.min(d.getDate(), new Date(t.getFullYear(), t.getMonth() + 1, 0).getDate()));
  }
  if (!n) return;
  e.preventDefault(); calFocus = n; calView = new Date(n.getFullYear(), n.getMonth(), 1); renderCal(true);
});
$('#calPrev').addEventListener('click', () => { calView = new Date(calView.getFullYear(), calView.getMonth() - 1, 1); renderCal(); });
$('#calNext').addEventListener('click', () => { calView = new Date(calView.getFullYear(), calView.getMonth() + 1, 1); renderCal(); });
renderCal();

/* ---------- 表单组合：登录 / 注册 ---------- */
const signNameWrap = $('#signNameWrap'), signInner = signNameWrap.firstElementChild;
const sName = $('#sName'), sEmail = $('#sEmail'), sPass = $('#sPass');
const SIGN_FIELDS = [
  [sName, $('#sNameMsg'), v => v.trim() ? '' : '请告诉我们怎么称呼你。'],
  [sEmail, $('#sEmailMsg'), v => !v.trim() ? '请填写邮箱。' : isEmail(v.trim()) ? '' : EMAIL_HELP],
  [sPass, $('#sPassMsg'), v => !v ? '请填写密码。' : v.length < 8 ? '密码至少 8 位，现在是 ' + v.length + ' 位。' : '']
];
let signMode = 'in';
signInner.inert = true;
initSeg($('#segSign'), v => {
  signMode = v; const up = v === 'up';
  $('#signTitle').textContent = up ? '创建账户' : '登录';
  $('#signSubmitLabel').textContent = up ? '创建账户' : '登录';
  signNameWrap.classList.toggle('is-open', up); signInner.inert = !up;
  $('#sForgot').hidden = up;
  SIGN_FIELDS.forEach(([input, msg]) => setMsg(msg, '', false, input));
});
SIGN_FIELDS.forEach(([input, msg, rule]) => input.addEventListener('input', () => {
  if (input.getAttribute('aria-invalid') === 'true' && !rule(input.value)) setMsg(msg, '', false, input);
}));
$('#signForm').addEventListener('submit', e => {
  e.preventDefault();
  let firstBad = null;
  SIGN_FIELDS.forEach(([input, msg, rule]) => {
    if (input === sName && signMode !== 'up') return;
    const problem = rule(input.value); setMsg(msg, problem, !!problem, input);
    if (problem && !firstBad) firstBad = input;
  });
  if (firstBad) { firstBad.focus(); return; }
  runAsync($('#signSubmit'), 1100, () => toast('演示：校验通过，没有真的提交'));
});
$('#sPassToggle').addEventListener('click', e => {
  const b = e.currentTarget, show = sPass.type === 'password';
  sPass.type = show ? 'text' : 'password'; b.setAttribute('aria-pressed', show ? 'true' : 'false');
  $('use', b).setAttribute('href', show ? '#i-eye-off' : '#i-eye');
});
