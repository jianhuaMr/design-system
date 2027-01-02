
<script>
/* 展示页的交互。全部是原生写法，不依赖任何库。 */
(() => {
'use strict';

/* ---------- 小工具 ---------- */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
const root = document.documentElement;
const SVG = 'http://www.w3.org/2000/svg';
const store = {
  get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
  set(k, v) { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch (e) {} }
};
const mqMotion = matchMedia('(prefers-reduced-motion: reduce)');
const reduced = () => (root.dataset.motion ? root.dataset.motion === 'reduce' : mqMotion.matches);
const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
const icon = (name, cls) => {
  const s = document.createElementNS(SVG, 'svg'); s.setAttribute('class', 'icon' + (cls ? ' ' + cls : '')); s.setAttribute('aria-hidden', 'true');
  const u = document.createElementNS(SVG, 'use'); u.setAttribute('href', '#i-' + name); s.appendChild(u); return s;
};
const fmt = n => n.toLocaleString('en-US');
const nextFrame = fn => requestAnimationFrame(() => requestAnimationFrame(fn));
const isEmail = v => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);
const EMAIL_HELP = '邮箱少了点什么。正确的样子像 name@example.com。';

/* ---------- 分段控件（单选组：点击、方向键、Home/End） ---------- */
function initSeg(seg, onChange) {
  const items = $$('[role="radio"]', seg);
  seg.style.setProperty('--n', items.length);
  const select = (i, focus, silent) => {
    items.forEach((b, j) => { b.setAttribute('aria-checked', j === i ? 'true' : 'false'); b.tabIndex = j === i ? 0 : -1; });
    seg.style.setProperty('--i', i);
    if (focus) items[i].focus();
    if (!silent && onChange) onChange(items[i].dataset.value, i);
  };
  items.forEach((b, i) => b.addEventListener('click', () => select(i)));
  seg.addEventListener('keydown', e => {
    const cur = items.findIndex(b => b.getAttribute('aria-checked') === 'true');
    let n = null;
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') n = (cur + 1) % items.length;
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') n = (cur - 1 + items.length) % items.length;
    else if (e.key === 'Home') n = 0;
    else if (e.key === 'End') n = items.length - 1;
    if (n != null) { e.preventDefault(); select(n, true); }
  });
  return { select(v) { const i = items.findIndex(b => b.dataset.value === v); if (i >= 0) select(i, false, true); } };
}
$$('[data-seg]').forEach(s => initSeg(s));

/* ---------- 提示条 ---------- */
const toasts = $('#toasts');
function toast(msg, action) {
  const t = el('div', 'toast');
  t.appendChild(el('span', null, msg));
  let timer;
  const close = () => { clearTimeout(timer); t.classList.remove('is-open'); setTimeout(() => t.remove(), 180); };
  const arm = () => { clearTimeout(timer); timer = setTimeout(close, action ? 7000 : 4000); };
  if (action) {
    const b = el('button', 'toast-action', action.label); b.type = 'button';
    b.addEventListener('click', () => { close(); action.run(); });
    t.appendChild(b);
  }
  while (toasts.children.length >= 2) toasts.firstChild.remove();   /* 最多同时两条 */
  toasts.appendChild(t);
  nextFrame(() => t.classList.add('is-open'));
  t.addEventListener('pointerenter', () => clearTimeout(timer));   /* 鼠标停在上面或键盘聚焦时不消失 */
  t.addEventListener('pointerleave', arm);
  t.addEventListener('focusin', () => clearTimeout(timer));
  t.addEventListener('focusout', arm);
  arm();
}

/* ---------- 能左右滑的区域：哪边还有内容就让哪边渐隐，并让键盘也能滑 ---------- */
const scrollAreas = new Set();
function syncScrollArea(w) {
  const max = w.scrollWidth - w.clientWidth, more = max > 1;
  w.classList.toggle('can-scroll', more);
  if (more) { w.tabIndex = 0; w.setAttribute('role', 'region'); if (!w.hasAttribute('aria-label')) w.setAttribute('aria-label', '表格，可以左右滑动'); }
  else { w.removeAttribute('tabindex'); w.removeAttribute('role'); }
  w.style.setProperty('--fade-l', more && w.scrollLeft > 1 ? '24px' : '0px');
  w.style.setProperty('--fade-r', more && w.scrollLeft < max - 1 ? '24px' : '0px');
}
function watchScrollArea(w) {
  scrollAreas.forEach(o => { if (!o.isConnected) scrollAreas.delete(o); });   // 重画后旧的那个已经不在页面上了
  scrollAreas.add(w);
  w.addEventListener('scroll', () => syncScrollArea(w), { passive: true });
  syncScrollArea(w);
}
let scrollAreaRaf = 0;
addEventListener('resize', () => { cancelAnimationFrame(scrollAreaRaf); scrollAreaRaf = requestAnimationFrame(() => scrollAreas.forEach(syncScrollArea)); });
$$('.table-wrap').forEach(watchScrollArea);

/* ---------- 工具提示 ---------- */
const tip = $('#tip');
let tipTimer = 0, tipFor = null;
function showTip(target) {
  tipFor = target; tip.textContent = target.dataset.tip; tip.setAttribute('role', 'tooltip');
  const r = target.getBoundingClientRect(), tw = tip.offsetWidth, th = tip.offsetHeight;
  const x = Math.max(8, Math.min(r.left + r.width / 2 - tw / 2, innerWidth - tw - 8));
  const y = r.top - th - 8 < 8 ? r.bottom + 8 : r.top - th - 8;
  tip.style.transform = 'translate(' + Math.round(x) + 'px,' + Math.round(y) + 'px)';
  tip.classList.add('is-open');
  /* 提示和按钮名字一样时，不再让读屏软件重复念一遍 */
  if (target.dataset.tip !== target.getAttribute('aria-label')) target.setAttribute('aria-describedby', 'tip');
}
function hideTip() {
  clearTimeout(tipTimer); tip.classList.remove('is-open'); tip.removeAttribute('role');   // 空着的时候不算一个提示
  if (tipFor) tipFor.removeAttribute('aria-describedby');
  tipFor = null;
}
document.addEventListener('pointerover', e => {
  if (e.pointerType !== 'mouse') return;
  const t = e.target.closest('[data-tip]');
  if (!t || t === tipFor) return;
  clearTimeout(tipTimer); tipTimer = setTimeout(() => showTip(t), 350);
});
document.addEventListener('pointerout', e => { const t = e.target.closest('[data-tip]'); if (t && !t.contains(e.relatedTarget)) hideTip(); });
document.addEventListener('focusin', e => { const t = e.target.closest && e.target.closest('[data-tip]'); if (t && t.matches(':focus-visible')) showTip(t); });
document.addEventListener('focusout', hideTip);
document.addEventListener('pointerdown', hideTip);
/* 页面滚动时：键盘聚焦带出来的提示跟着走（聚焦本身就会让页面滚一下），鼠标悬停的提示收起 */
addEventListener('scroll', () => { if (tipFor && tipFor === document.activeElement && tipFor.matches(':focus-visible')) showTip(tipFor); else hideTip(); }, { passive: true, capture: true });

/* ---------- 对话框：进场、离场、点遮罩关闭、焦点回到原处 ---------- */
function openDialog(d, opener) {
  d._opener = opener || document.activeElement;
  d.showModal();
  nextFrame(() => d.classList.add('is-open'));
}
function closeDialog(d) {
  if (!d.open || d._closing) return;
  d._closing = true; d.classList.remove('is-open');
  const done = () => {
    d._closing = false; d.close();
    if (d._opener && d._opener.isConnected) d._opener.focus();
    d.dispatchEvent(new Event('closed'));
  };
  reduced() ? done() : setTimeout(done, 160);
}
$$('dialog').forEach(d => {
  d.addEventListener('cancel', e => { e.preventDefault(); closeDialog(d); });        /* Esc */
  d.addEventListener('click', e => { if (e.target === d) closeDialog(d); });          /* 点遮罩 */
  d.addEventListener('click', e => { if (e.target.closest('[data-close]')) closeDialog(d); });
});

/* ---------- 演示用的链接不真的跳转 ---------- */
document.addEventListener('click', e => {
  const a = e.target.closest('a[data-demo]');
  if (a) { e.preventDefault(); toast('演示：' + a.dataset.demo); }
});

/* ---------- 右上角：外观、减弱动效、最坏情况数据 ---------- */
const themeSeg = initSeg($('#segTheme'), v => setTheme(v));
const themeRadios = $$('#themes input');
function setTheme(v) {
  if (v === 'auto') root.removeAttribute('data-theme'); else root.setAttribute('data-theme', v);
  store.set('ds-theme', v === 'auto' ? null : v);
  themeSeg.select(v);
  themeRadios.forEach(r => { r.checked = r.value === v; });
  refreshColors();
}
themeRadios.forEach(r => r.addEventListener('change', () => setTheme(r.value)));
{ /* 打开页面时，把两个外观开关拨到上次保存的位置 */
  const cur = root.getAttribute('data-theme') || 'auto';
  themeSeg.select(cur); themeRadios.forEach(r => { r.checked = r.value === cur; });
}
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => refreshColors());

const optMotion = $('#optMotion');
optMotion.checked = reduced();
optMotion.addEventListener('change', () => {
  const v = optMotion.checked ? 'reduce' : 'full';
  root.dataset.motion = v; store.set('ds-motion', v);
});

const optStress = $('#optStress');
const stressEls = $$('[data-stress]').map(n => ({ n, normal: n.textContent, long: n.dataset.stress }));
let stress = false;
optStress.addEventListener('change', () => {
  stress = optStress.checked;
  stressEls.forEach(o => { o.n.textContent = stress ? o.long : o.normal; });
  renderTags(true); renderTable(); renderPagerDemo(); renderCount(); renderKpis(); renderChart(); syncBell();
  if (stress) toast('已换成最坏情况：超长文字、超大数字');   /* 换回来时页面自己看得出来，不再提示 */
});

const settingsToggle = $('#settingsToggle'), settings = $('#settings');
const setSettings = open => { settings.classList.toggle('is-open', open); settingsToggle.setAttribute('aria-expanded', open ? 'true' : 'false'); };
settingsToggle.addEventListener('click', () => setSettings(!settings.classList.contains('is-open')));
document.addEventListener('pointerdown', e => { if (!e.target.closest('.topbar-inner')) setSettings(false); });

/* ---------- 目录：滚到哪一章，哪一项就高亮 ---------- */
const tocLinks = $$('#toc a'), tocSecs = tocLinks.map(a => $(a.getAttribute('href')));
if ('IntersectionObserver' in window) {
  const spy = new IntersectionObserver(entries => {
    entries.forEach(en => {
      if (!en.isIntersecting) return;
      tocLinks.forEach(a => a.removeAttribute('aria-current'));
      tocLinks[tocSecs.indexOf(en.target)].setAttribute('aria-current', 'true');
    });
  }, { rootMargin: '-15% 0px -75% 0px' });
  tocSecs.forEach(s => spy.observe(s));
}

/* ---------- Esc：一次只关最上面的一层 ---------- */
document.addEventListener('keydown', e => {
  if (e.key !== 'Escape') return;
  hideTip();
  if (settings.classList.contains('is-open')) { setSettings(false); settingsToggle.focus(); }
});
