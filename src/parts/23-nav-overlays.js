
/* ==================== 导航 ==================== */

/* ---------- 顶部导航：点开下拉面板，Esc / 点外面 / 焦点离开时收起 ---------- */
const navbar = $('#navbar'), navPanel = $('#navPanel'), navProd = $('#navProd'), navMenu = $('#navMenu');
let navOpener = null;
const setNav = (open, opener) => {
  navPanel.classList.toggle('is-open', open);
  [navProd, navMenu].forEach(b => b.setAttribute('aria-expanded', open && b === opener ? 'true' : 'false'));
  navOpener = open ? opener : null;
};
[navProd, navMenu].forEach(b => b.addEventListener('click', () => {
  const open = navOpener !== b; setNav(open, b);
  if (open) $('a', navPanel).focus();
}));
navPanel.addEventListener('click', e => { if (e.target.closest('a')) { const o = navOpener; setNav(false); if (o) o.focus(); } });
navbar.addEventListener('focusout', e => { if (navOpener && e.relatedTarget && !navbar.contains(e.relatedTarget)) setNav(false); });
navbar.addEventListener('keydown', e => { if (e.key === 'Escape' && navOpener) { e.stopPropagation(); const o = navOpener; setNav(false); o.focus(); } });
document.addEventListener('pointerdown', e => { if (navOpener && !e.target.closest('#navbar')) setNav(false); });

/* ---------- 侧边导航 ---------- */
$('#sidenav').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  $$('button', e.currentTarget).forEach(o => o.removeAttribute('aria-current')); b.setAttribute('aria-current', 'page');
});

/* ---------- 步骤条 ---------- */
const stepEls = $$('#steps .step'), stepPrev = $('#stepPrev'), stepNext = $('#stepNext');
let stepAt = 1;
const syncSteps = () => {
  stepEls.forEach((s, i) => {
    s.dataset.state = i < stepAt ? 'done' : i === stepAt ? 'current' : 'todo';
    if (i === stepAt) s.setAttribute('aria-current', 'step'); else s.removeAttribute('aria-current');
    $('[data-sr]', s).textContent = i < stepAt ? '（已完成）' : i === stepAt ? '（当前步骤）' : '（还没开始）';
  });
  stepPrev.setAttribute('aria-disabled', stepAt === 0 ? 'true' : 'false'); stepNext.setAttribute('aria-disabled', stepAt === stepEls.length - 1 ? 'true' : 'false');
};
stepPrev.addEventListener('click', () => { if (stepAt > 0) { stepAt--; syncSteps(); } });
stepNext.addEventListener('click', () => { if (stepAt < stepEls.length - 1) { stepAt++; syncSteps(); } });
syncSteps();

/* ---------- 玻璃标签栏：选中的“镜片”滑动；搜索展开时标签栏收成一个圆 ---------- */
const dock = $('#dock'), dockTabsBox = $('.dock-tabs', dock), dockTabs = $$('.dock-tab', dock);
const dockBack = $('.dock-back', dock), dockOpen = $('.dock-search-open', dock), dockInput = $('.dock-search input', dock), dockClose = $('.dock-search-close', dock);
dockTabs.forEach((t, i) => t.addEventListener('click', () => {
  dockTabs.forEach(o => o.removeAttribute('aria-current')); t.setAttribute('aria-current', 'page'); dockTabsBox.style.setProperty('--i', i);
}));
const setDock = search => {
  dock.dataset.mode = search ? 'search' : 'tabs';
  dockOpen.setAttribute('aria-expanded', search ? 'true' : 'false'); dockOpen.tabIndex = search ? -1 : 0;
  [dockBack, dockInput, dockClose].forEach(n => { n.tabIndex = search ? 0 : -1; });
  if (search) { const cur = dockTabs.find(t => t.getAttribute('aria-current') === 'page') || dockTabs[0]; $('use', dockBack).setAttribute('href', $('use', cur).getAttribute('href')); dockInput.focus(); }
  else { dockInput.value = ''; dockOpen.focus(); }
};
dockOpen.addEventListener('click', () => setDock(true));
dockClose.addEventListener('click', () => setDock(false));
dockBack.addEventListener('click', () => setDock(false));
dockInput.addEventListener('keydown', e => { if (e.key === 'Escape') { e.stopPropagation(); setDock(false); } });

/* ==================== 浮层 ==================== */

/* ---------- 菜单：上下键移动，Esc 关闭，焦点回到按钮 ---------- */
const menuBtn = $('#menuBtn'), menu = $('#menu'), menuItems = $$('[role="menuitem"]', menu);
const setMenu = (open, backToBtn) => {
  menu.classList.toggle('is-open', open); menuBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
  if (open) menuItems[0].focus(); else if (backToBtn) menuBtn.focus();
};
menuBtn.addEventListener('click', () => setMenu(!menu.classList.contains('is-open'), true));
menuBtn.addEventListener('keydown', e => { if (e.key === 'ArrowDown') { e.preventDefault(); setMenu(true); } });
menu.addEventListener('keydown', e => {
  const i = menuItems.indexOf(document.activeElement), n = menuItems.length;
  let to = null;
  if (e.key === 'ArrowDown') to = (i + 1) % n; else if (e.key === 'ArrowUp') to = (i - 1 + n) % n;
  else if (e.key === 'Home') to = 0; else if (e.key === 'End') to = n - 1;
  else if (e.key === 'Escape') { e.stopPropagation(); setMenu(false, true); return; }
  else if (e.key === 'Tab') { setMenu(false); return; }
  if (to != null) { e.preventDefault(); menuItems[to].focus(); }
});
menu.addEventListener('click', e => {
  const item = e.target.closest('[role="menuitem"]'); if (!item) return;
  setMenu(false, true);
  const act = item.dataset.act;
  if (act === 'delete') openDialog($('#dialog'), menuBtn);
  else if (act === 'copy') toast('已创建副本', { label: '撤销', run: () => toast('已删除副本') });
  else if (act === 'link') toast('演示：这里会把链接复制到剪贴板');
  else toast('演示：这里会进入重命名');
});
document.addEventListener('pointerdown', e => { if (menu.classList.contains('is-open') && !e.target.closest('.menu-wrap')) setMenu(false); });

/* ---------- 对话框 ---------- */
$('#dialogBtn').addEventListener('click', e => openDialog($('#dialog'), e.currentTarget));
$('#dialogConfirm').addEventListener('click', () => {
  closeDialog($('#dialog'));
  toast('已移到回收站', { label: '撤销', run: () => toast('已从回收站恢复') });
});

/* ---------- 底部面板：分享 ---------- */
const sheet = $('#sheet'), shEmail = $('#shEmail'), shMsg = $('#shMsg'), people = $('#people');
let shTint = 3;
$('#sheetBtn').addEventListener('click', e => openDialog(sheet, e.currentTarget));
$('#sheetForm').addEventListener('submit', e => {
  e.preventDefault();
  const v = shEmail.value.trim();
  if (!isEmail(v)) { setMsg(shMsg, v ? EMAIL_HELP : '请填写对方的邮箱。', true, shEmail); shEmail.focus(); return; }
  const li = el('li'), av = el('i', 'avatar', v[0].toUpperCase());
  av.dataset.tint = shTint; av.setAttribute('aria-hidden', 'true'); shTint = shTint % 5 + 1;
  li.appendChild(av); li.appendChild(el('span', null, v)); li.appendChild(el('span', null, '已邀请')); people.appendChild(li);
  while (people.children.length > 5) people.children[2].remove();   /* 演示里最多留 5 行 */
  shEmail.value = ''; setMsg(shMsg, '已邀请 ' + v + '（演示：没有真的发送）。', false, shEmail);
});
shEmail.addEventListener('input', () => { if (shEmail.getAttribute('aria-invalid') === 'true' && isEmail(shEmail.value.trim())) setMsg(shMsg, '', false, shEmail); });

/* ---------- 命令面板 ---------- */
const cmdk = $('#cmdk'), cmdkInput = $('#cmdkInput'), cmdkList = $('#cmdkList'), cmdkEmpty = $('#cmdkEmpty');
const cmdkLayer = $('#cmdkLayer'), cmdkHome = $('#cmdkHome'), cmdkEsc = $('#cmdkEsc');
const goTo = id => () => {
  const sec = $(id), h = $('h2', sec);
  sec.scrollIntoView({ behavior: reduced() ? 'auto' : 'smooth', block: 'start' });
  h.tabIndex = -1; h.focus({ preventScroll: true });
};
const COMMANDS = [
  { g: '前往', icon: 'arrow-right', label: '基础：颜色、字体、间距', k: 'base color font', run: goTo('#base') },
  { g: '前往', icon: 'arrow-right', label: '输入：输入框、验证码、上传', k: 'input form upload', run: goTo('#inputs') },
  { g: '前往', icon: 'arrow-right', label: '展示：表格、图表、图片', k: 'table chart image', run: goTo('#display') },
  { g: '前往', icon: 'arrow-right', label: '浮层：菜单、对话框', k: 'menu dialog overlay', run: goTo('#overlays') },
  { g: '外观', icon: 'sun', label: '切换到浅色', k: 'light theme', run: () => setTheme('light') },
  { g: '外观', icon: 'moon', label: '切换到深色', k: 'dark theme', run: () => setTheme('dark') },
  { g: '外观', icon: 'monitor', label: '外观跟随系统', k: 'auto system theme', run: () => setTheme('auto') },
  { g: '操作', icon: 'share', label: '分享项目…', k: 'share invite', run: () => openDialog(sheet) },
  { g: '操作', icon: 'bell', label: '显示一条提示', k: 'toast notify', run: () => toast('这条提示是从命令面板发出的') }
];
let cmdkShown = [], cmdkSel = 0;
function markCmdk(scroll) {
  $$('.cmdk-opt', cmdkList).forEach((o, i) => o.setAttribute('aria-selected', i === cmdkSel ? 'true' : 'false'));
  if (cmdkShown.length) cmdkInput.setAttribute('aria-activedescendant', 'cmdk-o' + cmdkSel); else cmdkInput.removeAttribute('aria-activedescendant');
  if (scroll) { const o = $('#cmdk-o' + cmdkSel); if (o) o.scrollIntoView({ block: 'nearest' }); }
}
function renderCmdk() {
  const raw = cmdkInput.value.trim(), q = raw.toLowerCase();
  cmdkShown = COMMANDS.filter(c => !q || (c.label + ' ' + c.k + ' ' + c.g).toLowerCase().includes(q));
  cmdkSel = Math.max(0, Math.min(cmdkSel, cmdkShown.length - 1));
  cmdkList.textContent = '';
  const none = !cmdkShown.length;
  cmdkList.hidden = none; cmdkEmpty.hidden = !none; cmdkInput.setAttribute('aria-expanded', none ? 'false' : 'true');
  cmdkEmpty.textContent = none ? '没有找到“' + raw + '”。换个词试试，比如“深色”。' : '';
  let group = null;
  cmdkShown.forEach((c, i) => {
    if (!q && c.g !== group) { group = c.g; const g = el('div', 'cmdk-group', c.g); g.setAttribute('role', 'presentation'); cmdkList.appendChild(g); }
    const o = el('div', 'cmdk-opt'); o.id = 'cmdk-o' + i; o.setAttribute('role', 'option');
    o.appendChild(icon(c.icon)); o.appendChild(el('span', null, c.label)); if (q) o.appendChild(el('span', 'cat', c.g));
    o.addEventListener('click', () => runCmd(i));
    o.addEventListener('pointermove', () => { if (cmdkSel !== i) { cmdkSel = i; markCmdk(); } });
    cmdkList.appendChild(o);
  });
  markCmdk();
}
function runCmd(i) {
  const c = cmdkShown[i]; if (!c) return;
  if (cmdkLayer.open) { cmdkLayer.addEventListener('closed', () => c.run(), { once: true }); closeDialog(cmdkLayer); }   /* 先关浮层，再执行 */
  else c.run();
}
cmdkInput.addEventListener('input', () => { cmdkSel = 0; renderCmdk(); });
cmdkInput.addEventListener('keydown', e => {
  if (e.isComposing || e.keyCode === 229) return;   /* 正在用输入法选字时，回车和方向键归输入法 */
  const n = cmdkShown.length;
  if (e.key === 'ArrowDown' && n) { e.preventDefault(); cmdkSel = (cmdkSel + 1) % n; markCmdk(true); }
  else if (e.key === 'ArrowUp' && n) { e.preventDefault(); cmdkSel = (cmdkSel - 1 + n) % n; markCmdk(true); }
  else if (e.key === 'Enter' && n) { e.preventDefault(); runCmd(cmdkSel); }
  else if (e.key === 'Escape' && !cmdkLayer.open && cmdkInput.value) { e.stopPropagation(); cmdkInput.value = ''; cmdkSel = 0; renderCmdk(); }
});
function openCmdk() {
  if (document.querySelector('dialog[open]')) return;
  const from = document.activeElement;
  cmdkHome.style.minHeight = cmdk.offsetHeight + 'px';   /* 原来的位置先撑住，页面不跳 */
  cmdkLayer.appendChild(cmdk); cmdkEsc.hidden = false;
  cmdkInput.value = ''; cmdkSel = 0; renderCmdk();
  openDialog(cmdkLayer, from === cmdkInput ? $('#cmdkOpen') : from);
  cmdkInput.focus();
}
cmdkLayer.addEventListener('closed', () => {
  cmdkHome.appendChild(cmdk); cmdkHome.style.minHeight = ''; cmdkEsc.hidden = true;
  cmdkInput.value = ''; cmdkSel = 0; renderCmdk();
});
$('#cmdkOpen').addEventListener('click', openCmdk);
cmdkEsc.addEventListener('click', () => closeDialog(cmdkLayer));
document.addEventListener('keydown', e => {
  if ((e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'k') { e.preventDefault(); if (cmdkLayer.open) closeDialog(cmdkLayer); else if (!document.querySelector('dialog[open]')) openCmdk(); }
});
renderCmdk();

/* ---------- 提示条 ---------- */
$('#toastBtn').addEventListener('click', () => toast('邀请已发给 3 位同事'));
$('#toastUndoBtn').addEventListener('click', () => toast('已归档 1 个项目', { label: '撤销', run: () => toast('已撤销归档') }));

})();
</script>
</body>
</html>
