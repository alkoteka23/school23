/* Маршрутизация (кнопки браузера «назад/вперёд», обновление страницы) и автообновление данных.
   Адрес хранится в хэше: #/kb, #/kb/a/12, #/m/1.2/t, #/crs/5 и т.д. Работает на любом статичном хостинге. */
(function () {
  'use strict';
  const R = { on: false, cur: null, silent: false, pending: null, timer: 0 };
  const TABS = ['th', 't', 'k'];
  const SIMPLE = { rep: '/rep', emp: '/emp', prof: '/prof', cases: '/cases', mnt: '/mnt', notif: '/notif', rating: '/rating', crs: '/crs', cm: '/cm', mb: '/mb' };

  /* ---------- состояние -> адрес ---------- */
  function build() {
    if (view === 'home') return '/';
    if (view === 'mod') {
      const d = D[cur]; if (!d) return null;
      const p = window.CRS && CRS.on() && CRS.ctxId ? CRS.ctxId() : null;
      return '/m/' + encodeURIComponent(code(d)) + '/' + (TABS.includes(tab) ? tab : 'th') + (p ? '?p=' + p : '');
    }
    if (view === 'kb' && window.SX) { const st = SX.getState(); return '/kb' + (st.sec && st.sec !== 'all' ? '/' + st.sec : '') }
    if (view === 'kba' && window.SX) { const st = SX.getState(); return st.aid ? '/kb/a/' + encodeURIComponent(st.aid) : '/kb' }
    if (view === 'crsp' && window.CRS) return '/crs/' + CRS.selId();
    return SIMPLE[view] || null;
  }
  function sync() {
    if (!R.on) return;
    const r = build(); if (r == null || r === R.cur) return;
    const st = { r, q: window.SX ? SX.getState().q : '' };
    try {
      if (R.silent || R.cur == null) history.replaceState(st, '', '#' + r);
      else history.pushState(st, '', '#' + r);
    } catch (e) { /* file:// и т.п. */ }
    R.cur = r;
  }

  /* ---------- адрес -> состояние ---------- */
  function parse(h) {
    h = String(h || '').replace(/^#/, '');
    if (h.charAt(0) !== '/') return null;
    const [path, qs] = h.split('?');
    return { seg: path.split('/').filter(Boolean).map(decodeURIComponent), q: new URLSearchParams(qs || '') };
  }
  function show(fn) { R.silent = true; try { fn() } finally { R.silent = false } }
  function home() { view = 'home'; renderTop(); nav(); draw(); window.scrollTo({ top: 0 }) }
  function apply(h, st) {
    const p = parse(h); if (!p) return home();
    const [a, b, c] = p.seg;
    if (!a) return show(home);
    if (a === 'm') {
      const i = D.findIndex(x => String(code(x)) === String(b));
      if (i < 0 || !moduleForEmployee(D[i])) { if (!D.length && !R.pending) R.pending = { h, n: 0 }; return show(home) }
      if (window.CRS && CRS.setCtx) CRS.setCtx(p.q.get('p') ? +p.q.get('p') : null);
      return show(() => { cur = i; tab = TABS.includes(c) ? c : 'th'; view = 'mod'; renderTop(); nav(); draw(); window.scrollTo({ top: 0 }) });
    }
    if (a === 'kb' && window.SX) {
      if (b === 'a' && c) return show(() => SX.goArticle(c));
      return show(() => SX.restore({ sec: b || 'all', q: st && st.q != null ? st.q : '' }));
    }
    if (a === 'crs' && window.CRS && CRS.on()) {
      if (b) return show(() => CRS.openProgram(+b));
      return show(() => CRS.goMy());
    }
    const need = { rep: CAN_REP, emp: CAN_EDIT, cases: CAN_EDIT, cm: CAN_EDIT, mb: CAN_EDIT };
    if (a in need && !need[a]) return show(home);
    const go = {
      rep: () => goRep(), emp: () => goEmp(), prof: () => goProf(), cases: () => goCases(),
      mnt: () => window.MN && MN.go(), notif: () => window.MN && MN.goNotes(),
      rating: () => window.RT && RT.goRating(), cm: () => window.CRS && CRS.goManage(), mb: () => window.CRS && CRS.goManage()
    }[a];
    show(go ? go : home);
  }
  function retryPending() {
    if (!R.pending) return;
    if (D.length || ++R.pending.n > 40) { const h = R.pending.h; R.pending = null; if (D.length) { const p = parse(h); if (p && D.some(x => String(code(x)) === String(p.seg[1]))) apply(h) } }
    else setTimeout(retryPending, 400);
  }

  /* ---------- запуск: возвращает true, если открыта не главная ---------- */
  function boot() {
    if (R.on) return false;
    /* draw() оборачиваем здесь: к этому моменту все функции index.html уже объявлены */
    const base = window.draw;
    window.draw = function () { sync(); const r = base.apply(this, arguments); crumbs(); theory(); return r };
    R.on = true;
    window.addEventListener('popstate', e => {
      if (!U) return;
      if (typeof closeDlg === 'function') closeDlg();
      apply(location.hash, e.state);
    });
    const p = parse(location.hash);
    if (p && p.seg.length) { apply(location.hash, history.state); if (R.pending) setTimeout(retryPending, 400); return true }
    try { history.replaceState({ r: '/' }, '', '#/') } catch (e) { }
    R.cur = '/';
    return false;
  }

  /* ---------- «хлебные крошки» на страницах верхнего уровня ---------- */
  const TITLES = { crs: 'Мои курсы', prof: 'Личный кабинет', notif: 'Уведомления', rep: 'Отчёты', emp: 'Сотрудники', cases: 'Проверка кейсов', mnt: 'Наставничество', cm: 'Управление курсами' };
  function crumbs() {
    const t = TITLES[view]; if (!t || !m || m.querySelector('.crumb')) return;
    m.insertAdjacentHTML('afterbegin', '<div class="crumb"><a href="#" data-cr="h">Главная</a> › ' + t + '</div>');
  }

  /* ---------- учёт изучения теории ---------- */
  const marked = new Set();
  function theory() {
    if (view !== 'mod' || tab !== 'th' || CAN_EDIT || PIN || !sb || !U) return;
    const d = D[cur]; if (!d) return;
    const c = String(code(d)); if (marked.has(c)) return;
    setTimeout(() => {
      if (marked.has(c) || view !== 'mod' || tab !== 'th' || !D[cur] || String(code(D[cur])) !== c) return;
      marked.add(c);
      try { sb.rpc('theory_mark', { p_module: c }).then(r => { if (r.error) marked.delete(c) }, () => marked.delete(c)) } catch (e) { marked.delete(c) }
    }, 5000);
  }

  /* ---------- автообновление ---------- */
  const L = { run: false, last: 0, lastHeavy: 0, sig: '', seen: null, started: 0 };
  function busy() {
    if (document.querySelector('dialog[open]')) return true;
    const a = document.activeElement;
    if (a && m && m.contains(a) && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)) return true;
    if (view === 'mb' || view === 'cm' || PIN) return true;
    if (view === 'mod' && tab === 't' && typeof TR !== 'undefined' && TR && TR.started && !TR.done) return true;
    if (m && [...m.querySelectorAll('textarea')].some(t => t.value.trim())) return true;
    if (m && m.querySelector('input[type=checkbox]:checked')) return true;
    return false;
  }
  const safe = fn => { try { return Promise.resolve(fn()).catch(() => { }) } catch (e) { return Promise.resolve() } };
  function stateSig() {
    const g = f => { try { return f() } catch (e) { return '' } };
    return JSON.stringify([
      g(() => ATT.map(a => a.module_id + a.percent + a.passed).join()), g(() => JSON.stringify(MYCS)), g(() => JSON.stringify(MINE)),
      g(() => D.length), g(() => window.CRS && CRS.sig()), g(() => window.MN && MN.sig()), g(() => window.SX && SX.sig && SX.sig())
    ]);
  }
  function toast(n) {
    let box = document.getElementById('live-toast');
    if (!box) { box = document.createElement('div'); box.id = 'live-toast'; box.setAttribute('role', 'status'); document.body.appendChild(box) }
    const e = document.createElement('div'); e.className = 'lt';
    e.innerHTML = '<span class="lt-i" aria-hidden="true">🔔</span><div class="lt-t"><b></b><span></span></div><button type="button" class="btn">Открыть</button><button type="button" class="lt-x" aria-label="Закрыть">×</button>';
    e.querySelector('.lt-t b').textContent = n.title || 'Новое уведомление';
    e.querySelector('.lt-t span').textContent = n.body || '';
    e.querySelector('.btn').onclick = () => { e.remove(); if (window.MN) MN.goNotes() };
    e.querySelector('.lt-x').onclick = () => e.remove();
    box.appendChild(e); setTimeout(() => e.remove(), 12000);
    while (box.children.length > 3) box.firstChild.remove();
  }
  function checkNotes() {
    if (!window.MN) return;
    const ids = MN.unread().map(n => String(n.id));
    if (L.seen) MN.unread().filter(n => !L.seen.has(String(n.id))).forEach(toast);
    L.seen = new Set(ids);
  }
  function repreload() {
    if (!CAN_REP || busy()) return Promise.resolve();
    if (Date.now() - (L.lastRep || 0) < 120000) return Promise.resolve(); /* отчёт большой: не чаще раза в 2 минуты */
    L.lastRep = Date.now();
    if (view === 'rep' && typeof reloadRep === 'function') return safe(reloadRep);
    return Promise.resolve();
  }
  async function refresh(force) {
    if (L.run || !U || !sb || document.hidden) return;
    const now = Date.now(); if (!force && now - L.last < 12000) return;
    L.run = true; L.last = now;
    try {
      const heavy = now - L.lastHeavy > 300000; /* тяжёлые выборки: раз в 5 минут */
      const jobs = [safe(loadAttempts), safe(loadMine), window.CRS && CRS.on() && (heavy || !(CAN_EDIT || CAN_REP)) ? safe(() => CRS.load(true)) : null, window.MN ? safe(() => MN.load(false)) : null];
      if (heavy) { L.lastHeavy = now; jobs.push(safe(loadContent), window.SX && SX.refresh ? safe(SX.refresh) : null); if (CAN_EDIT) jobs.push(safe(refreshPend), window.MN ? safe(() => MN.refreshPend()) : null) }
      jobs.push(repreload());
      await Promise.all(jobs.filter(Boolean));
      checkNotes();
      const s = stateSig();
      if (s !== L.sig) {
        const first = !L.sig; L.sig = s;
        if (!first) { renderTop(); nav(); if (!busy()) { const y = window.scrollY; draw(); window.scrollTo(0, y) } }
      }
    } finally { L.run = false }
  }
  function start() {
    if (L.started) return; L.started = 1;
    /* опрос раз в 45–75 с со случайным сдвигом, чтобы 2000 человек не стучались одновременно */
    const tick = () => { refresh(false); setTimeout(tick, 45000 + Math.random() * 30000) };
    setTimeout(tick, 45000 + Math.random() * 30000);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(false) });
    window.addEventListener('focus', () => refresh(false));
    window.addEventListener('online', () => refresh(true));
  }
  window.ROUTER = { boot, sync };
  window.LIVE = { start, refresh, notesChanged: () => { checkNotes(); if (view === 'home' && !busy()) { const y = window.scrollY; draw(); window.scrollTo(0, y) } } };
})();
