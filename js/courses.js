/* =====================================================================
   КУРСЫ (ПРОГРАММЫ ОБУЧЕНИЯ)
   Подключается из index.html. Данные и правила: supabase_migration_25.sql.

   Что внутри:
   1. «Мои курсы» для сотрудника: продолжить, срочный срок, список курсов
      (В работе / Завершённые / Доступные), страница курса со списком модулей.
   2. «Управление курсами» для редактора: Конструктор программ,
      Назначения (разово, группой, правилом), Аналитика.
   Если миграция 25 не выполнена, CRS.on() == false и портал работает по-старому.
   ===================================================================== */
(function () {
  'use strict';

  const S = {
    ok: null, load: null, P: [], PM: [], PA: [], RU: [],
    EM: null, RM: null, mdata: null,
    ctx: null, sel: null, tab: 'work', mt: 'all', aq: '', af: 'all',
    draft: null, dirty: false, lib: '', q: '', pick: new Set()
  };

  const $ = (s, r) => (r || document).querySelector(s);
  const pl = (n, a, b, c) => { const k = Math.abs(n) % 100, j = k % 10; return k > 10 && k < 20 ? c : j === 1 ? a : j > 1 && j < 5 ? b : c };
  const isMissing = e => !!e && (e.code === '42P01' || e.code === 'PGRST205' || /does not exist|schema cache|Could not find the table/i.test(e.message || ''));
  const on = () => S.ok === true;
  const dayDiff = d => Math.round((new Date(d + 'T12:00:00') - new Date(TODAY() + 'T12:00:00')) / 864e5);
  const fd = d => d ? new Date(d + 'T12:00:00').toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' }) : '';
  const fds = d => d ? new Date(d + 'T12:00:00').toLocaleDateString('ru-RU') : '';
  const modOf = id => D.find(d => code(d) === String(id));
  const mTitle = d => d.n.split(' ').slice(1).join(' ') || d.n;
  const progMods = pid => S.PM.filter(x => x.program_id == pid).sort((a, b) => a.position - b.position).map(x => String(x.module_id));
  const progOf = id => S.P.find(p => p.id == id);
  const isEmp = e => e.active && (e.role === 'employee' || e.role === 'manager');
  const modsWord = n => n + ' ' + pl(n, 'модуль', 'модуля', 'модулей');
  const weeksWord = n => n + ' ' + pl(n, 'неделя', 'недели', 'недель');
  /* результат модуля = среднее теста и кейса (как на сервере), результат курса = сумма результатов модулей */
  const modRes = d => {
    if (!passed(d)) return 0;
    const x = (typeof P !== 'undefined' && P[d.n]) || {}, t = x['Тест'] || 0, k = x['Кейс'] || 0;
    const nt = TESTS.some(y => String(y.module) === code(d)), nc = hasCase(d);
    return nt && nc ? Math.round((t + k) / 2) : nt ? t : nc ? k : 0;
  };
  const AUD = [['seller', 'Продавцам', 'Для продавцов'], ['admin', 'Администраторам', 'Для администраторов'], ['supervisor', 'Супервайзерам', 'Для супервайзеров'], ['extra', 'Дополнительные', 'Дополнительный']];
  const audOf = p => (p && p.audience) || 'extra';
  const audLabel = a => (AUD.find(x => x[0] === a) || AUD[3])[2];
  const ofMods = n => 'из ' + n + ' ' + (n % 10 === 1 && n % 100 !== 11 ? 'модуля' : 'модулей');
  const daysLeft = n => n + ' ' + pl(n, 'день', 'дня', 'дней');

  /* ---------- загрузка ---------- */
  function load(force) {
    if (S.load && !force) return S.load;
    S.load = (async () => {
      try {
        const q = [sb.from('programs').select('*').order('sort'), sb.from('program_modules').select('*'), sb.from('program_assignments').select('*')];
        if (CAN_EDIT) q.push(sb.from('program_rules').select('*'));
        const r = await Promise.all(q);
        const bad = r.find(x => x.error);
        if (bad) { if (isMissing(bad.error)) S.ok = false; else S.load = null; return }
        S.P = r[0].data || []; S.PM = r[1].data || []; S.PA = r[2].data || []; S.RU = CAN_EDIT ? (r[3].data || []) : [];
        S.ok = true;
      } catch (e) { S.load = null }
    })();
    return S.load;
  }

  /* ---------- доступ к модулям (подключается в moduleForEmployee) ---------- */
  const has = d => {
    const c = code(d);
    return MINE.some(a => String(a.module_id) === c) || !!(window.MENT && MENT.course_module && String(MENT.course_module) === c);
  };

  /* ---------- сведения о курсе для сотрудника ---------- */
  function info(p) {
    const mm = {}; MINE.forEach(a => { mm[String(a.module_id)] = a.due_date || '' });
    const mods = progMods(p.id).map(modOf).filter(d => d && moduleForEmployee(d) && !d.hid);
    const left = mods.filter(d => !passed(d));
    const pa = S.PA.find(x => x.program_id == p.id && x.email === ME.email);
    const dues = left.map(d => mm[code(d)]).filter(Boolean).sort();
    const due = left.length ? (dues[0] || (pa && pa.due_date) || '') : '';
    const next = left.find(d => PIN || !lockedBy(d).length) || left[0] || null;
    const done = mods.length - left.length, score = mods.reduce((s, d) => s + modRes(d), 0);
    const started = mods.some(d => passed(d) || (typeof P !== 'undefined' && P[d.n]));
    return { p, assigned: !!pa, mods, total: mods.length, done, all: mods.length > 0 && !left.length, due, next,
      score, max: mods.length * 100, res: mods.length ? Math.round(score / mods.length) : 0, pct: mods.length ? Math.round(done / mods.length * 100) : 0, started };
  }
  const mine = () => S.P.filter(p => S.PA.some(x => x.program_id == p.id && x.email === ME.email)).map(info).filter(c => c.total > 0);
  /* «Доступные»: дополнительные курсы. Появляются автоматически, когда пройдены нужные курсы */
  const reqDone = p => (p.requires_programs || []).every(id => { const q = progOf(id); if (!q) return false; const c = info(q); return c.assigned && c.all });
  const mentorOk = p => !(window.MENT && MENT.course_program && String(MENT.course_program) === String(p.id)) || !!(MENT.eligible || MENT.course_ok);
  const avail = () => S.P.filter(p => p.published && p.self_enroll && !S.PA.some(x => x.program_id == p.id && x.email === ME.email) && reqDone(p) && mentorOk(p))
    .map(p => ({ p, assigned: false, total: progMods(p.id).length, done: 0, all: false, due: '', next: null, score: 0, max: 0, pct: 0, started: false }));

  function urgent(list) {
    let best = null;
    list.forEach(c => c.mods.forEach(d => {
      if (passed(d)) return;
      const a = MINE.find(x => String(x.module_id) === code(d));
      if (a && a.due_date && (!best || a.due_date < best.due)) best = { d, due: a.due_date };
    }));
    if (!best) return '';
    const n = dayDiff(best.due);
    if (n > 3) return '';
    const od = n < 0;
    const head = od ? 'Просрочено: срок был ' + fd(best.due) : n === 0 ? 'Срочно: сегодня последний день!' : 'Срочно: осталось ' + daysLeft(n) + '!';
    return `<div class="crs-alert"><svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 7v5l3 2" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>
      <div><b>${esc(head)}</b><span>Модуль «${esc(mTitle(best.d))}» нужно сдать до ${esc(fd(best.due))}.</span></div></div>`;
  }

  function banner(list) {
    if (!list.length) return '';
    const last = ls.g('shk_last', '');
    let c = list.find(x => x.next && x.next.n === last) || list.slice().sort((a, b) => (a.due || '9').localeCompare(b.due || '9'))[0];
    if (!c || !c.next) return '';
    const d = c.next;
    const t = c.done > 0 ? 'Вы остановились на модуле ' + code(d) + ': «' + mTitle(d) + '»' : 'Начните с модуля ' + code(d) + ': «' + mTitle(d) + '»';
    const nd = MINE.find(a => String(a.module_id) === code(d)), due = (nd && nd.due_date) || c.due;
    return `<div class="crs-hero"><div><h3>${esc(c.p.title)}</h3><p>${esc(t)}</p>${due ? `<span class="crs-due">⏰ Срок: до ${esc(fd(due))}</span>` : ''}</div><button type="button" class="btn" data-cc="${c.p.id}">${c.done > 0 ? 'Продолжить' : 'Начать'} →</button></div>`;
  }

  /* ---------- карточка курса ---------- */
  function card(c) {
    const p = c.p, chips = [];
    if (!c.assigned) chips.push('<span class="cchip green">Доступно сейчас</span>');
    else if (c.all) chips.push('<span class="cchip ok">Завершено</span>');
    else {
      chips.push(c.started ? '<span class="cchip prog">В процессе</span>' : '<span class="cchip new">Новый курс</span>');
      if (c.due) { const n = dayDiff(c.due); chips.push(`<span class="cchip ${n <= 7 ? 'red' : 'amber'}">${n < 0 ? 'Просрочено' : 'Срок'}: до ${esc(fd(c.due))}</span>`) }
    }
    const meta = `<span>📚 ${modsWord(c.total)}</span>` + (p.duration_weeks ? `<span>⏱ ${weeksWord(p.duration_weeks)}</span>` : '');
    let extra = '';
    if (c.assigned && !c.all) extra = `<div class="cbar"><i style="width:${c.pct}%"></i></div><div class="cprog"><b>${c.pct}%</b> завершено · ${c.done} ${ofMods(c.total)}</div>`;
    else if (c.all) extra = `<div class="cres">Результат курса: <b>${c.res}%</b></div>`;
    else { const rq = (p.requires_programs || []).map(id => progOf(id)).filter(Boolean).map(q => '«' + q.title + '»'); extra = rq.length ? `<div class="cres ex">Открылся после курса ${esc(rq.join(', '))}</div>` : '' }
    const label = !c.assigned ? 'Начать' : c.all ? 'Открыть' : c.done > 0 || c.started ? 'Продолжить' : 'Начать';
    const act = !c.assigned ? `data-ce="${p.id}"` : c.all ? `data-cp="${p.id}"` : `data-cc="${p.id}"`;
    return `<article class="ccard${c.assigned && !c.all ? ' work' : ''}" data-cp="${p.id}"><div class="cchips">${chips.join('')}</div><h4>${esc(p.title)}</h4><div class="cmeta">${meta}</div>
      <p>${esc(p.description || '')}</p>${extra}<button type="button" class="btn" ${act}>${label}</button></article>`;
  }

  function wireCards(root) {
    root.querySelectorAll('[data-cc]').forEach(b => b.onclick = ev => { ev.stopPropagation(); continueCourse(+b.dataset.cc) });
    root.querySelectorAll('[data-ce]').forEach(b => b.onclick = ev => { ev.stopPropagation(); enroll(+b.dataset.ce) });
    root.querySelectorAll('[data-cp]').forEach(b => { if (b.tagName === 'ARTICLE') b.onclick = () => openProgram(+b.dataset.cp); else b.onclick = ev => { ev.stopPropagation(); openProgram(+b.dataset.cp) } });
  }

  /* ---------- экран «Мои курсы» ---------- */
  function viewMy() {
    document.body.classList.remove('home');
    const all = mine(), work = all.filter(c => !c.all), done = all.filter(c => c.all), av = avail();
    if (!['work', 'done', 'avail'].includes(S.tab)) S.tab = 'work';
    const list = S.tab === 'work' ? work : S.tab === 'done' ? done : av;
    const tabs = [['work', 'В работе', work.length], ['done', 'Завершённые', done.length], ['avail', 'Доступные', av.length]];
    const empty = S.tab === 'work' ? (all.length || av.length ? 'Сейчас нет курсов в работе.' : 'Вам пока не назначены курсы. Обратитесь к руководителю или в обучающий отдел.')
      : S.tab === 'done' ? 'Завершённых курсов пока нет.' : 'Сейчас нет курсов, на которые можно записаться.';
    m.innerHTML = `<div class="crs"><h2 class="crs-title">Мои курсы</h2>${banner(work)}${urgent(all)}
      <h3 class="crs-sub">Все курсы</h3>
      <div class="tabs crs-tabs" role="tablist">${tabs.map(t => `<button type="button" role="tab" aria-selected="${S.tab === t[0]}" data-ct="${t[0]}">${t[1]} (${t[2]})</button>`).join('')}</div>
      ${list.length ? `<div class="crs-grid">${list.map(card).join('')}</div>` : `<div class="empty">${empty}</div>`}</div>`;
    m.querySelectorAll('[data-ct]').forEach(b => b.onclick = () => { S.tab = b.dataset.ct; viewMy() });
    wireCards(m);
  }

  /* ---------- страница курса ---------- */
  function viewProgram() {
    document.body.classList.remove('home');
    const p = progOf(S.sel);
    if (!p) { goMy(); return }
    const c = info(p);
    const mm = {}; MINE.forEach(a => { mm[String(a.module_id)] = a.due_date || '' });
    const rows = c.mods.map(d => {
      const ok = passed(d), lk = !PIN && lockedBy(d).length, due = mm[code(d)];
      const od = !ok && due && dayDiff(due) < 0;
      const st = ok ? 'Пройден ✓ · результат ' + modRes(d) + '%' : lk ? '🔒 Откроется после модуля ' + lockedBy(d).map(x => code(x)).join(', ') : od ? 'Просрочено, срок был ' + fd(due) : due ? 'Срок: до ' + fd(due) : 'Без срока';
      const isNext = c.next === d;
      return `<div class="crs-mod ${ok ? 'done' : lk ? 'lock' : isNext ? 'now' : ''}"><span class="crs-n">${ok ? '✓' : lk ? '🔒' : esc(code(d))}</span>
        <div class="crs-mt"><b>${esc(mTitle(d))}</b><span class="ex">${esc(st)}</span></div>
        <button type="button" class="${isNext ? 'btn' : 'fbtn alt'}" data-mo="${esc(code(d))}"${lk ? ' disabled' : ''}>${ok ? 'Открыть' : isNext && c.done > 0 ? 'Продолжить' : 'Открыть'}</button></div>`;
    }).join('');
    m.innerHTML = `<div class="crs"><div class="crumb"><a href="#" data-cr="h">Главная</a> › <a href="#" data-cr="crs">Мои курсы</a> › ${esc(p.title)}</div><h2 class="crs-title">${esc(p.title)}</h2>
      ${p.description ? `<p class="crs-desc">${esc(p.description)}</p>` : ''}
      <div class="crs-meta"><span>📚 ${modsWord(c.total)}</span>${p.duration_weeks ? `<span>⏱ ${weeksWord(p.duration_weeks)}</span>` : ''}${c.due && !c.all ? `<span>📅 до ${esc(fd(c.due))}</span>` : ''}<span>Пройдено ${c.done} из ${c.total}</span>${c.done ? `<span>🏁 Результат курса: <b>${c.score}</b> из ${c.max}</span>` : ''}</div>
      <div class="cbar big"><i style="width:${c.total ? Math.round(c.done / c.total * 100) : 0}%"></i></div>
      <div class="crs-mods">${rows || '<div class="empty">Материалы курса загружаются или пока не опубликованы.</div>'}</div></div>`;
    m.querySelectorAll('[data-mo]').forEach(b => b.onclick = () => openModule(p.id, b.dataset.mo));
  }

  /* ---------- переходы ---------- */
  /* курс по наставничеству: если уже записан, открыть курс, иначе показать вкладку «Доступные» */
  function openMentorCourse(pid) {
    if (S.PA.some(x => x.program_id == pid && x.email === ME.email)) { openProgram(pid); return }
    S.tab = 'avail'; goMy();
  }
  function goMy() { S.ctx = null; view = 'crs'; renderTop(); nav(); draw(); window.scrollTo({ top: 0 }) }
  function openProgram(id) { S.sel = id; view = 'crsp'; renderTop(); nav(); draw(); window.scrollTo({ top: 0 }) }
  function openModule(pid, id) { const d = modOf(id); if (!d) return; S.ctx = pid; goModule(d.n) }
  function continueCourse(pid) {
    const p = progOf(pid); if (!p) return;
    const c = info(p);
    if (c.next) openModule(pid, code(c.next)); else openProgram(pid);
  }
  /* модуль из уведомления: открыть его внутри назначенного курса. false, если курс не найден */
  function openModuleById(id) {
    if (!S.ok || !modOf(id)) return false;
    const p = S.P.find(q => S.PA.some(x => x.program_id == q.id && x.email === ME.email) && progMods(q.id).includes(String(id)));
    if (!p) return false;
    openModule(p.id, String(id));
    return true;
  }

  /* ---------- после модуля: «Далее», завершение курса ---------- */
  const sameMod = (a, b) => code(a) === code(b);
  /* курс, в котором сейчас проходят модуль: открытый из курса, иначе первый незавершённый */
  function progFor(d) {
    if (S.ctx && progMods(S.ctx).includes(code(d))) return progOf(S.ctx);
    const l = mine().filter(x => x.mods.some(m => sameMod(m, d)));
    return ((l.find(x => !x.all) || l[0] || {}).p) || null;
  }
  /* что дальше после модуля d: следующий модуль курса, окно завершения или страница курса */
  function flow(d) {
    if (!S.ok || CAN_EDIT || !d) return null;
    const p = progFor(d);
    if (!p) return null;
    const c = info(p), i = c.mods.findIndex(m => sameMod(m, d));
    const rest = c.mods.slice(i + 1).concat(c.mods.slice(0, Math.max(i, 0)));
    const next = rest.find(m => !passed(m)) || null;
    return { p, c, next, finished: !next && c.all };
  }
  const hasFlow = d => !!flow(d);
  function afterModule(d) {
    const f = flow(d);
    if (!f) return;
    if (f.next) openModule(f.p.id, code(f.next));
    else if (f.finished) finishDlg(f.p);
    else openProgram(f.p.id);
  }
  /* сразу после зачёта последнего модуля: сразу показать окно с лисом */
  function maybeFinish(d) {
    const f = flow(d);
    if (f && f.finished) setTimeout(() => { if (!document.querySelector('dialog.dlg')) finishDlg(f.p) }, 700);
  }
  function finishDlg(p) {
    const c = info(p);
    const nx = assigned().find(x => !x.all && x.next && x.p.id !== p.id);
    const res = `<div class="crs-fin-res">Результат курса: <b>${c.res}%</b></div>`;
    let body, btns;
    if (nx) {
      body = `<p>Вы прошли курс «${esc(p.title)}». Следующий назначенный курс: «${esc(nx.p.title)}».</p>`;
      btns = `<button type="button" class="btn" data-fin="next">Перейти к следующему курсу</button>`;
    } else {
      body = `<p>Вы прошли курс «${esc(p.title)}». Назначенных курсов больше нет. Можно пройти «Быстрые курсы» или заглянуть в «Электронную библиотеку».</p>`;
      btns = window.SX ? `<button type="button" class="btn" data-fin="quick">Быстрые курсы</button><button type="button" class="btn" data-fin="lib">Электронная библиотека</button>` : '';
    }
    dlg('Курс завершён!', `<div class="crs-fin"><img src="fox/cool.webp" alt="" width="120"><div>${body}${res}</div></div><div class="dact">${btns}<button type="button" class="fbtn alt" data-fin="close">Закрыть</button></div>`, dd => {
      dd.querySelectorAll('[data-fin]').forEach(b => b.onclick = () => {
        const k = b.dataset.fin;
        dd.close();
        if (k === 'next') continueCourse(nx.p.id);
        else if (k === 'quick') SX.goSection('courses');
        else if (k === 'lib') SX.goSection('library');
      });
    });
  }
  /* курс завершён: тест повторно не проходят и вопросы не смотрят, вместо этого последний результат */
  function finishedResult(d, T, att) {
    if (!S.ok || CAN_EDIT || PIN) return '';
    const c = mine().find(x => x.all && x.mods.some(m => sameMod(m, d)));
    if (!c) return '';
    const mine_ = (att || []).filter(a => a.kind === 'test' && String(a.test_id) === String(T.id));
    const last = mine_.length ? mine_[mine_.length - 1] : null;
    const x = (typeof P !== 'undefined' && P[d.n]) || {};
    const pct = last ? last.percent : (x['Тест'] || 0);
    return `<div class="res resfox"><img src="fox/cool.webp" alt="" width="110"><div>Последний результат: <strong>${pct}%</strong>. Тест сдан.<br><span class="ex">Курс «${esc(c.p.title)}» завершён, поэтому тест нельзя пройти заново и посмотреть вопросы.</span></div></div>`;
  }

  async function enroll(pid) {
    const r = await sb.rpc('program_enroll', { p_program: pid });
    if (r.error) { alert('Не удалось записаться на курс. Попробуйте позже.'); return }
    try {
      await loadMine(); await load(true);
      const j = await fetchContent(); MODS = j.modules; TOPICS = j.topics; ls.s('sb_m', MODS); ls.s('sb_tp', TOPICS); setD();
    } catch (e) { /* контент подтянется при следующем обновлении */ }
    renderTop(); openProgram(pid);
  }
  /* путь навигации внутри модуля: список модулей текущего курса */
  function ctxIdx() {
    if (!S.ctx || view !== 'mod') return null;
    const l = progMods(S.ctx).map(id => D.findIndex(d => code(d) === String(id))).filter(i => i >= 0 && moduleForEmployee(D[i]));
    return l.includes(cur) ? l : null;
  }
  function crumb(d) {
    const H = '<a href="#" data-cr="h">Главная</a> › ';
    if (CAN_EDIT) return '<div class="crumb">' + H + '<a href="#" data-cr="cm">Управление курсами</a></div>';
    const p = progFor(d);
    return '<div class="crumb">' + H + '<a href="#" data-cr="crs">Мои курсы</a>' + (p ? ' › <a href="#" data-cr="crsp" data-p="' + p.id + '">' + esc(p.title) + '</a>' : '') + '</div>';
  }
  function crumbClick(k, a) {
    if (k === 'crs') { goMy(); return true }
    if (k === 'crsp') { const id = a && a.dataset.p ? +a.dataset.p : S.ctx; if (id) { openProgram(id); return true } }
    if (k === 'cm') { goManage(); return true }
    return false;
  }

  /* ---------- «Путь Лиса»: путь от курса к курсу, внутри курса кружочки поменьше, это модули ---------- */
  function trailHtml(lvl, done, total) {
    const courses = S.P.filter(p => S.PA.some(x => x.program_id == p.id && x.email === ME.email))
      .sort((a, b) => (a.sort - b.sort) || (a.id - b.id)).map(info).filter(c => c.total > 0);
    if (!courses.length) return '';
    const cur = courses.find(c => !c.all);
    const node = c => {
      const st = c.all ? 'done' : c === cur ? 'now' : 'todo', n = c.mods.length, sz = Math.max(96, 58 + Math.ceil(n / 4) * 24);
      const dots = c.mods.map(d => {
        const ok = passed(d), lk = !PIN && lockedBy(d).length, nx = c === cur && c.next === d;
        return `<button type="button" class="md${ok ? ' done' : lk ? ' lock' : nx ? ' now' : ''}" data-ctm="${esc(code(d))}" data-ctp="${c.p.id}" title="${esc(d.n)}${ok ? ': пройден' : lk ? ': закрыт' : ''}" aria-label="Модуль ${esc(code(d))}${ok ? ', пройден' : lk ? ', закрыт' : ''}"${lk ? ' disabled' : ''}></button>`;
      }).join('');
      return `<div class="cn ${st}">${st === 'now' ? '<img class="sfox" src="fox/go.webp" alt="Лис">' : ''}<div class="cn-c" data-ctp="${c.p.id}" style="--sz:${sz}px"><span class="cn-mods">${dots}</span></div>
        <button type="button" class="cn-t" data-ctp="${c.p.id}">${esc(c.p.title)}</button><span class="cn-s">${c.all ? 'Пройден ✓' : c.done + ' из ' + c.total}</span></div>`;
    };
    return `<div class="trail ctr" id="trail"><div class="thead"><h3>Мой путь</h3><span class="lvl" title="Уровень растёт вместе с пройденными модулями">${esc(lvl)} · ${done} из ${total}</span></div>
      <div class="ctr-path" tabindex="0" aria-label="Путь по назначенным курсам">${courses.map(node).join('<span class="ctr-link" aria-hidden="true"></span>')}</div></div>`;
  }
  function wireTrail(tr) {
    tr.querySelectorAll('.md[data-ctm]').forEach(b => b.onclick = ev => { ev.stopPropagation(); openModule(+b.dataset.ctp, b.dataset.ctm) });
    tr.querySelectorAll('.cn-c[data-ctp],.cn-t[data-ctp]').forEach(b => b.onclick = ev => { if (ev.target.closest('.md')) return; openProgram(+b.dataset.ctp) });
    const path = tr.querySelector('.ctr-path'), now = tr.querySelector('.cn.now');
    if (path && now) path.scrollLeft = Math.max(0, now.offsetLeft - 24);
  }

  /* ---------- меню и главная ---------- */
  function menu() {
    if (CAN_EDIT && !S.PA.some(x => x.email === ME.email)) return [];
    return [{ t: 'Мои курсы', on: goMy, cur: view === 'crs' || view === 'crsp' || (view === 'mod' && !CAN_EDIT) }];
  }
  const mgItem = () => ({ t: 'Управление курсами', on: () => goManage(), cur: view === 'cm' || view === 'mb' || (view === 'mod' && CAN_EDIT) });

  function homeCards() {
    if (CAN_EDIT) {
      return `<button type="button" class="hcard" data-cgo="cm"><div class="hcard-icon">📚</div><div class="hcard-content"><b>Управление курсами</b><span>Программ: ${S.P.length} · модулей: ${D.filter(d => d.page).length}</span></div></button>`;
    }
    const all = mine(), work = all.filter(c => !c.all).slice(0, 4);
    const items = work.map(c => `<button type="button" class="hcard" data-cp="${c.p.id}"><div class="hcard-icon">📚</div><div class="hcard-content"><b>${esc(c.p.title)}</b><span>Пройдено ${c.done} из ${c.total}${c.due ? ' · до ' + esc(fd(c.due)) : ''}</span></div>
      <div class="hcard-progress"><div class="hbar" aria-hidden="true"><i style="width:${Math.round(c.done / c.total * 100)}%"></i></div></div></button>`);
    const av = avail().length;
    if (!items.length) items.push(`<button type="button" class="hcard" data-cgo="my"><div class="hcard-icon">📚</div><div class="hcard-content"><b>Мои курсы</b><span>${all.length ? 'Все курсы пройдены' : av ? 'Доступно курсов: ' + av : 'Курсы пока не назначены'}</span></div></button>`);
    else items.push(`<button type="button" class="hcard" data-cgo="my"><div class="hcard-icon">🗂</div><div class="hcard-content"><b>Все мои курсы</b><span>Завершённых: ${all.filter(c => c.all).length}${av ? ' · доступно: ' + av : ''}</span></div></button>`);
    return items.join('');
  }
  function wireHome(root) {
    root.querySelectorAll('.hcards-wrap [data-cp]').forEach(b => b.onclick = () => openProgram(+b.dataset.cp));
    root.querySelectorAll('.hcards-wrap [data-cgo]').forEach(b => b.onclick = () => b.dataset.cgo === 'cm' ? goManage() : goMy());
  }

  /* =====================================================================
     УПРАВЛЕНИЕ КУРСАМИ (редактор)
     ===================================================================== */
  const errText = m => /unknown_job_title/.test(m) ? 'Такой должности нет в справочнике.' : /bad_title/.test(m) ? 'Название: от 2 до 120 символов.'
    : /bad_module/.test(m) ? 'Один из модулей не найден. Обновите страницу.' : /program_not_found/.test(m) ? 'Курс не найден. Обновите страницу.'
    : /forbidden/.test(m) ? 'Недостаточно прав.' : /too_many/.test(m) ? 'Слишком много сотрудников или модулей за один раз.'
    : 'Не удалось выполнить. Проверьте связь и что выполнена миграция 25.';

  /* goManage('build') открывает нужную вкладку; без аргумента (или с событием клика) остаётся прежняя */
  function goManage(tab, o) {
    if (typeof tab === 'string' && ['all', 'build', 'assign', 'stats'].includes(tab)) { S.mt = tab; S.det = null }
    if (o && o.newProgram) { S.draft = newDraft(); S.dirty = false }
    view = 'cm'; S.ctx = null; renderTop(); nav(); draw(); window.scrollTo({ top: 0 });
    load(true).then(() => { if (view === 'cm') draw() });
    S.mdata = null;
    loadMgr().then(() => { if (view === 'cm' && S.mt !== 'build') draw() });
  }
  function loadMgr() {
    return Promise.all([sb.rpc('list_employees'), sb.rpc('report_matrix')]).then(r => {
      S.EM = r[0].error ? [] : (r[0].data || []); S.RM = r[1].error ? [] : (r[1].data || []); S.mdata = true;
    });
  }

  function viewManage() {
    document.body.classList.remove('home');
    const tabs = [['all', 'Все курсы'], ['build', 'Конструктор программ'], ['assign', 'Назначения'], ['stats', 'Аналитика']];
    m.innerHTML = `<div class="crs cm"><h2 class="crs-title">Управление курсами</h2>
      <div class="tabs crs-tabs cm-tabs" role="tablist">${tabs.map(t => `<button type="button" role="tab" aria-selected="${S.mt === t[0]}" data-mt="${t[0]}">${t[1]}</button>`).join('')}</div>
      <div id="cm-body"></div></div>`;
    m.querySelectorAll('[data-mt]').forEach(b => b.onclick = () => {
      if (S.mt === 'build' && S.dirty && !confirm('В программе есть несохранённые изменения. Перейти без сохранения?')) return;
      S.mt = b.dataset.mt; S.dirty = false; S.det = null; draw();
    });
    const body = $('#cm-body');
    if (!on()) { body.innerHTML = '<div class="empty">Курсы не подключены. Выполните в Supabase файл supabase_migration_25.sql.</div>'; return }
    if (S.mt === 'build') buildTab(body);
    else if (S.mt === 'all') allTab(body);
    else if (!S.mdata) body.innerHTML = '<div class="q">Загружаю…</div>';
    else if (S.mt === 'assign') assignTab(body);
    else statsTab(body);
  }

  /* ---------- вкладка «Все курсы»: список, поиск, фильтры, действия ---------- */
  function allTab(body) {
    if (S.det && progOf(S.det)) {
      if (!S.mdata) { body.innerHTML = '<div class="q">Загружаю…</div>'; return }
      detailView(body); return;
    }
    S.det = null;
    const q = S.aq.trim().toLowerCase();
    const cnt = a => S.P.filter(p => a === 'all' || audOf(p) === a).length;
    const list = S.P.filter(p => (S.af === 'all' || audOf(p) === S.af) && (!q || p.title.toLowerCase().includes(q)));
    const row = p => {
      const pa = S.PA.filter(x => x.program_id == p.id), done = S.mdata ? pa.filter(x => statusOf(x).k === 'done').length : '…';
      const jobs = [...new Set(S.RU.filter(r => r.program_id == p.id && r.job_title).map(r => r.job_title))];
      return `<article class="al-row"><div class="al-main"><h4>${esc(p.title)}</h4>
        <div class="al-badges"><span class="cchip gray">${esc(audLabel(audOf(p)))}</span>${p.published ? '' : '<span class="cchip amber">Черновик</span>'}${p.self_enroll ? '<span class="cchip green">Можно записаться самому</span>' : ''}</div>
        ${jobs.length ? `<p class="ex">Назначается по правилу: ${esc(jobs.join(', '))}</p>` : ''}</div>
        <dl class="al-stats"><div><dt>Модулей</dt><dd>${progMods(p.id).length}</dd></div><div><dt>Назначено</dt><dd>${pa.length}</dd></div><div><dt>Прошли</dt><dd>${done}</dd></div></dl>
        <div class="al-act"><button type="button" class="fbtn alt" data-ae="${p.id}">Редактировать</button><button type="button" class="fbtn alt" data-aa="${p.id}">Назначить</button><button type="button" class="btn" data-ad="${p.id}">Подробнее</button><button type="button" class="fbtn alt del" data-ax="${p.id}">Удалить</button></div></article>`;
    };
    body.innerHTML = `<div class="al-bar"><button type="button" class="btn" id="al-new">+ Создать курс</button>
      <input id="al-q" type="search" placeholder="Поиск по названию…" value="${esc(S.aq)}" autocomplete="off" aria-label="Поиск курса по названию"></div>
      <div class="crs-tabs al-chips" role="group" aria-label="Для кого курс"><button type="button" aria-pressed="${S.af === 'all'}" data-af="all">Все (${cnt('all')})</button>${AUD.map(a => `<button type="button" aria-pressed="${S.af === a[0]}" data-af="${a[0]}">${a[1]} (${cnt(a[0])})</button>`).join('')}</div>
      ${list.length ? `<div class="al-list">${list.map(row).join('')}</div>` : '<div class="empty">Курсов не найдено. Измените поиск или фильтр, либо создайте новый курс.</div>'}`;
    $('#al-new').onclick = () => { S.draft = newDraft(); S.dirty = false; S.mt = 'build'; draw(); window.scrollTo({ top: 0 }) };
    const sq = $('#al-q'); sq.oninput = () => { S.aq = sq.value; const pos = sq.selectionStart; draw(); const n = $('#al-q'); if (n) { n.focus(); try { n.setSelectionRange(pos, pos) } catch (x) { } } };
    body.querySelectorAll('[data-af]').forEach(b => b.onclick = () => { S.af = b.dataset.af; draw() });
    body.querySelectorAll('[data-ae]').forEach(b => b.onclick = () => { const p = progOf(+b.dataset.ae); if (!p) return; S.draft = draftFrom(p); S.dirty = false; S.mt = 'build'; draw(); window.scrollTo({ top: 0 }) });
    body.querySelectorAll('[data-aa]').forEach(b => b.onclick = () => { const p = progOf(+b.dataset.aa); if (p && !p.published) { alert('Курс ещё не опубликован. Откройте «Редактировать» и нажмите «Сохранить и опубликовать».'); return } assignDlg(+b.dataset.aa) });
    body.querySelectorAll('[data-ad]').forEach(b => b.onclick = () => { S.det = +b.dataset.ad; draw(); window.scrollTo({ top: 0 }) });
    body.querySelectorAll('[data-ax]').forEach(b => b.onclick = () => {
      const p = progOf(+b.dataset.ax); if (!p) return;
      const n = S.PA.filter(x => x.program_id == p.id).length;
      if (!confirm('Удалить курс «' + p.title + '»?' + (n ? '\nОн назначен сотрудникам: ' + n + '. Уже выданные модули и результаты останутся.' : ''))) return;
      sb.rpc('program_delete', { p_id: p.id }).then(async r => { if (r.error) { alert(errText(r.error.message || '')); return } if (S.draft && S.draft.id === p.id) S.draft = null; await load(true); draw() });
    });
  }

  /* ---------- вкладка «Конструктор программ» ----------
     Слева: модули выбранного курса (создать, открыть, переставить, убрать из курса).
     Справа: настройки самого курса. Сам модуль (настройки, теория, тест, кейсы) собирается
     на отдельной странице js/modbuilder.js */
  const newDraft = () => ({ id: null, title: '', description: '', weeks: '', self: false, published: false, mods: [], requires: [], asg: true, audience: 'extra' });
  const draftFrom = p => ({ id: p.id, title: p.title, description: p.description || '', weeks: p.duration_weeks || '', self: !!p.self_enroll, published: !!p.published, mods: progMods(p.id), requires: (p.requires_programs || []).slice(), asg: false, audience: audOf(p) });

  /* что уже загружено в модуль: теория, тест, кейсы */
  const modInfo = d => {
    const c = code(d);
    return {
      nf: FILES.filter(f => String(f.module) === c && fok(f) && !isImg(f)).length,
      nt: TESTS.filter(x => String(x.module) === c && Array.isArray(x.q) && x.q.length).length,
      nk: (d.k || []).length
    };
  };
  const modChips = d => {
    const i = modInfo(d), chip = (n, lbl) => `<span class="pb-m${n ? ' ok' : ''}">${lbl}: ${n ? n : 'нет'}</span>`;
    return chip(i.nf, 'Теория') + chip(i.nt, 'Тест') + chip(i.nk, 'Кейсы');
  };

  function buildTab(body) {
    if (!S.draft || (S.draft.id && !progOf(S.draft.id))) S.draft = S.P.length ? draftFrom(S.P[0]) : newDraft();
    const dr = S.draft;
    const rows = dr.mods.map((id, i) => {
      const d = modOf(id);
      return `<div class="pb-row${d ? '' : ' miss'}" draggable="true" data-pm="${esc(id)}"><span class="pb-h" aria-hidden="true">≡</span>
        <span class="pb-n">${esc(id)}</span>
        <span class="pb-t"><b>${d ? esc(mTitle(d)) : 'Модуль не найден'}</b>${d && d.hid ? ' <em>черновик</em>' : ''}<span class="pb-ms">${d ? modChips(d) : ''}</span></span>
        <span class="pb-act">${d ? `<button type="button" class="fbtn alt" data-open="${esc(id)}">Редактировать</button>` : ''}<button type="button" class="ic" data-up="${i}" aria-label="Выше"${i === 0 ? ' disabled' : ''}>↑</button><button type="button" class="ic" data-dn="${i}" aria-label="Ниже"${i === dr.mods.length - 1 ? ' disabled' : ''}>↓</button><button type="button" class="ic" data-rm="${i}" title="Убрать из курса (сам модуль останется)" aria-label="Убрать из курса">×</button></span></div>`;
    }).join('');
    const empty = `<div class="pb-emptybox"><img src="fox/book.webp" alt="" width="96"><b>В этом курсе пока нет модулей</b>
      <p>Создайте первый модуль: настройки, теория, тест и кейсы собираются на одной странице.</p>
      <div class="pb-madd"><button type="button" class="btn" id="pb-new">＋ Создать модуль</button><button type="button" class="fbtn alt" id="pb-ex">Добавить из существующих</button></div></div>`;
    const sel = `<select id="pb-sel" aria-label="Программа">${S.P.map(p => `<option value="${p.id}"${dr.id == p.id ? ' selected' : ''}>${esc(p.title)}${p.published ? '' : ' (черновик)'}</option>`).join('')}<option value="new"${dr.id ? '' : ' selected'}>＋ Новая программа</option></select>`;
    const assigned = dr.id ? S.PA.filter(x => x.program_id == dr.id).length : 0;
    const others = S.P.filter(p => p.id != dr.id);
    const reqBlock = `<div class="pb-req" id="pb-req" style="display:${dr.self ? '' : 'none'}"><span class="pb-rl">Откроется после прохождения курсов</span>
      <p class="ex">Пока сотрудник не прошёл отмеченные курсы, этот курс ему не виден. Ничего не отмечено: курс доступен сразу.</p>
      ${others.map(p => `<label class="pb-chk"><input type="checkbox" class="pb-rq" value="${p.id}"${dr.requires.includes(p.id) ? ' checked' : ''}> ${esc(p.title)}</label>`).join('') || '<span class="ex">Других курсов пока нет.</span>'}</div>`;
    body.innerHTML = `<div class="pb-top q fm">${sel}</div>
      <div class="bld">
        <aside class="pb-mods q fm"><div class="pb-mh"><h3>Модули курса</h3>${dr.mods.length ? `<span class="ex">${modsWord(dr.mods.length)}</span>` : ''}</div>
          <div class="pb-zone" id="pb-zone">${rows || empty}</div>
          ${dr.mods.length ? '<div class="pb-madd"><button type="button" class="btn" id="pb-new">＋ Создать модуль</button><button type="button" class="fbtn alt" id="pb-ex">Добавить из существующих</button></div>' : ''}
        </aside>
        <section class="pb-ed q fm">
          <h3 class="pb-h3">${dr.id ? 'Настройки курса' : 'Новый курс'}${dr.id ? ` <span class="ex">${dr.published ? 'опубликован' : 'черновик'}${assigned ? ' · назначен: ' + assigned : ''}</span>` : ''}</h3>
          <label class="fl">Название<input id="pb-t" maxlength="120" value="${esc(dr.title)}" placeholder="например, Адаптация продавца"></label>
          <label class="fl">Для кого курс<select id="pb-au">${AUD.map(a => `<option value="${a[0]}"${dr.audience === a[0] ? ' selected' : ''}>${a[2]}</option>`).join('')}</select></label>
          <label class="fl">Описание<textarea id="pb-d" maxlength="600" rows="3" placeholder="Коротко: для кого и чему учит">${esc(dr.description)}</textarea></label>
          <div class="pb-two"><label class="fl">Срок, недель<input id="pb-w" type="number" min="1" max="52" value="${esc(dr.weeks)}" placeholder="не указан"></label>
          <label class="pb-chk"><input type="checkbox" id="pb-s"${dr.self ? ' checked' : ''}> Можно записаться самому (вкладка «Доступные» у сотрудников)</label></div>
          ${reqBlock}
          <label class="pb-chk pb-asg"><input type="checkbox" id="pb-asg"${dr.asg ? ' checked' : ''}> После публикации сразу перейти к назначению курса</label>
          <div class="pb-dirty" id="pb-dirty"${S.dirty ? '' : ' hidden'}>Есть несохранённые изменения курса. Нажмите «Сохранить», чтобы они не потерялись.</div>
          <div class="fmsg" id="pb-m" role="status"></div>
          <div class="pb-btns">${dr.id ? '<button type="button" class="fbtn alt del" id="pb-del">Удалить курс</button>' : ''}<button type="button" class="fbtn alt" id="pb-sd">Сохранить черновик</button><button type="button" class="btn" id="pb-sp">Сохранить и опубликовать</button></div>
        </section>
      </div>`;
    wireBuild(body);
  }

  /* окно «Добавить из существующих»: отметить готовые модули, которых ещё нет в этом курсе */
  function pickDlg() {
    const dr = S.draft;
    const list = () => D.filter(d => d.page && !dr.mods.includes(code(d))).sort((a, b) => cmpCode(code(a), code(b)));
    if (!list().length) { alert('Все созданные модули уже есть в этом курсе. Чтобы добавить новый, нажмите «Создать модуль».'); return }
    const chosen = new Set();
    dlg('Добавить существующие модули', `<div class="q fm"><input id="px-q" type="search" placeholder="Поиск по номеру или названию" autocomplete="off"><div class="as-list px-list" id="px-l"></div><div class="ex" id="px-c"></div></div>
      <div class="dact">${dbtn('px-ok', 'Добавить в курс', 'btn')}${dbtn('px-no', 'Отмена')}</div>`, d => {
      const draw2 = () => {
        const q = $('#px-q', d).value.trim().toLowerCase();
        $('#px-l', d).innerHTML = list().filter(x => !q || x.n.toLowerCase().includes(q)).map(x => {
          const inP = S.PM.filter(y => String(y.module_id) === code(x)).map(y => progOf(y.program_id)).filter(Boolean).map(y => y.title);
          return `<label class="rd"><input type="checkbox" class="px-i" value="${esc(code(x))}"${chosen.has(code(x)) ? ' checked' : ''}> Модуль ${esc(code(x))}: ${esc(mTitle(x))}${x.hid ? ' <em class="ex">черновик</em>' : ''}${inP.length ? `<span class="ex"> · уже в курсах: ${esc(inP.join(', '))}</span>` : ''}</label>`;
        }).join('') || '<span class="ex">Ничего не найдено.</span>';
        d.querySelectorAll('.px-i').forEach(c => c.onchange = () => { c.checked ? chosen.add(c.value) : chosen.delete(c.value); $('#px-c', d).textContent = 'Выбрано: ' + chosen.size });
        $('#px-c', d).textContent = 'Выбрано: ' + chosen.size;
      };
      draw2();
      $('#px-q', d).oninput = draw2; $('#px-no', d).onclick = () => d.close();
      $('#px-ok', d).onclick = () => {
        if (!chosen.size) { $('#px-c', d).textContent = 'Отметьте хотя бы один модуль.'; return }
        list().filter(x => chosen.has(code(x))).forEach(x => dr.mods.push(code(x)));
        S.dirty = true; d.close(); const y = window.scrollY; draw(); window.scrollTo({ top: y });
      };
    });
  }

  function wireBuild(body) {
    const dr = S.draft, say = z => { $('#pb-m').textContent = z }, redraw = () => { const y = window.scrollY; buildTab(body); window.scrollTo({ top: y }) };
    const touch = () => { S.dirty = true; const n = $('#pb-dirty'); if (n) n.hidden = false };
    $('#pb-sel').onchange = e => {
      if (S.dirty && !confirm('В курсе есть несохранённые изменения. Переключиться без сохранения?')) { e.target.value = dr.id || 'new'; return }
      const v = e.target.value; S.draft = v === 'new' ? newDraft() : draftFrom(progOf(+v)); S.dirty = false; redraw();
    };
    $('#pb-t').oninput = e => { dr.title = e.target.value; touch() };
    $('#pb-d').oninput = e => { dr.description = e.target.value; touch() };
    $('#pb-au').onchange = e => { dr.audience = e.target.value; touch() };
    $('#pb-w').oninput = e => { dr.weeks = e.target.value; touch() };
    $('#pb-s').onchange = e => { dr.self = e.target.checked; $('#pb-req').style.display = dr.self ? '' : 'none'; touch() };
    body.querySelectorAll('.pb-rq').forEach(c => c.onchange = () => { dr.requires = [...body.querySelectorAll('.pb-rq:checked')].map(x => +x.value); touch() });
    $('#pb-asg').onchange = e => { dr.asg = e.target.checked };
    $('#pb-new').onclick = () => MB.open(null);
    $('#pb-ex').onclick = pickDlg;
    body.querySelectorAll('[data-open]').forEach(b => b.onclick = () => MB.open(b.dataset.open));
    body.querySelectorAll('[data-up]').forEach(b => b.onclick = () => { const i = +b.dataset.up; [dr.mods[i - 1], dr.mods[i]] = [dr.mods[i], dr.mods[i - 1]]; touch(); redraw() });
    body.querySelectorAll('[data-dn]').forEach(b => b.onclick = () => { const i = +b.dataset.dn; [dr.mods[i + 1], dr.mods[i]] = [dr.mods[i], dr.mods[i + 1]]; touch(); redraw() });
    body.querySelectorAll('[data-rm]').forEach(b => b.onclick = () => { dr.mods.splice(+b.dataset.rm, 1); touch(); redraw() });
    /* перетаскивание: порядок модулей внутри курса */
    body.querySelectorAll('[data-pm]').forEach(el => el.ondragstart = ev => { ev.dataTransfer.setData('text/plain', 'mv:' + el.dataset.pm); ev.dataTransfer.effectAllowed = 'move' });
    const zone = $('#pb-zone');
    zone.ondragover = ev => { ev.preventDefault(); zone.classList.add('over') };
    zone.ondragleave = () => zone.classList.remove('over');
    zone.ondrop = ev => {
      ev.preventDefault(); zone.classList.remove('over');
      const t = (ev.dataTransfer.getData('text/plain') || '').split(':'), kind = t[0], id = t.slice(1).join(':');
      if (!id || kind !== 'mv') return;
      const row = ev.target.closest && ev.target.closest('[data-pm]');
      let at = dr.mods.length;
      if (row) { const r = row.getBoundingClientRect(); at = dr.mods.indexOf(row.dataset.pm) + (ev.clientY > r.top + r.height / 2 ? 1 : 0) }
      const from = dr.mods.indexOf(id); if (from < 0) return;
      dr.mods.splice(from, 1); if (from < at) at--; dr.mods.splice(at, 0, id);
      touch(); redraw();
    };
    const save = pub => {
      const t = dr.title.trim();
      if (t.length < 2) { say('Введите название курса.'); return }
      if (pub && !dr.mods.length) { say('Добавьте в курс хотя бы один модуль.'); return }
      const dd = dr.mods.map(modOf).filter(x => x && x.hid);
      if (pub && dd.length && !confirm('В курсе есть модули-черновики (' + dd.map(x => code(x)).join(', ') + '): сотрудники их не увидят, пока модуль не опубликован. Продолжить?')) return;
      const w = dr.weeks === '' ? null : parseInt(dr.weeks, 10);
      if (w !== null && !(w >= 1 && w <= 52)) { say('Срок: от 1 до 52 недель.'); return }
      const goAssign = pub && dr.asg;
      say('Сохраняю…'); $('#pb-sd').disabled = $('#pb-sp').disabled = true;
      sb.rpc('program_save', { p_id: dr.id, p_title: t, p_description: dr.description.trim(), p_weeks: w, p_self_enroll: dr.self, p_published: pub, p_modules: dr.mods, p_requires: dr.self ? dr.requires : [], p_audience: dr.audience }).then(async r => {
        if (r.error) { say(errText(r.error.message || '')); $('#pb-sd').disabled = $('#pb-sp').disabled = false; return }
        await load(true); const p = progOf(r.data); S.draft = p ? draftFrom(p) : newDraft(); S.dirty = false;
        draw(); const n = $('#pb-m'); if (n) n.textContent = pub ? 'Курс опубликован.' : 'Черновик сохранён.';
        if (goAssign && p) assignDlg(p.id);
      });
    };
    $('#pb-sd').onclick = () => save(false);
    $('#pb-sp').onclick = () => save(true);
    const del = $('#pb-del');
    if (del) del.onclick = () => {
      const n = S.PA.filter(x => x.program_id == dr.id).length;
      if (!confirm('Удалить курс «' + dr.title + '»?' + (n ? '\nОн назначен сотрудникам: ' + n + '. Уже выданные модули и результаты останутся.' : ''))) return;
      sb.rpc('program_delete', { p_id: dr.id }).then(async r => {
        if (r.error) { say(errText(r.error.message || '')); return }
        await load(true); S.draft = null; S.dirty = false; draw();
      });
    };
  }

  /* ---------- статус сотрудника по программе ---------- */
  const rowRes = r => r.passed ? (r.module_score != null ? r.module_score : (r.best_percent || 0)) : 0;
  const rowStarted = r => !!(r.passed || r.attempts > 0 || r.theory_at || (r.case_total && (r.case_passed || r.case_pending || r.case_failed)));
  function statusOf(pa) {
    const ids = progMods(pa.program_id), rows = (S.RM || []).filter(r => r.email === pa.email && ids.includes(String(r.module_id)));
    const total = rows.length, done = rows.filter(r => r.passed).length, sum = rows.reduce((s, r) => s + rowRes(r), 0);
    const started = rows.some(rowStarted), pct = total ? Math.round(done / total * 100) : 0;
    const overdue = !!pa.due_date && dayDiff(pa.due_date) < 0 && !(total && done === total);
    const k = total && done === total ? 'done' : overdue ? 'od' : started ? 'prog' : 'new';
    return { k, pct, total, done, overdue, sum, max: total * 100, res: total ? Math.round(sum / total) : 0 };
  }
  const ST = { done: ['Завершено', 'st-ok'], od: ['Просрочено', 'st-od'], prog: ['В процессе', 'st-pr'], new: ['Ждёт старта', 'st-nw'] };
  const stLabel = s => ST[s.k][0] + (s.k === 'prog' ? ' (' + s.pct + '%)' : '');

  /* ---------- вкладка «Назначения» ---------- */
  function assignRows() {
    const em = {}; (S.EM || []).forEach(e => { em[e.email] = e });
    const q = S.q.trim().toLowerCase();
    return S.PA.map(pa => ({ pa, e: em[pa.email], p: progOf(pa.program_id), s: statusOf(pa) })).filter(r => r.e && r.p)
      .filter(r => !q || (r.e.full_name + ' ' + r.e.email + ' ' + (r.e.shop || '') + ' ' + r.p.title).toLowerCase().includes(q))
      .sort((a, b) => a.e.full_name.localeCompare(b.e.full_name, 'ru') || a.p.title.localeCompare(b.p.title, 'ru'));
  }
  function assignTab(body) {
    const rows = assignRows();
    const rules = S.RU.map(r => { const p = progOf(r.program_id); return p ? { r, p } : null }).filter(Boolean);
    body.innerHTML = `<div class="as-bar"><button type="button" class="btn" id="as-new">+ Назначить курс</button><button type="button" class="fbtn alt" id="as-x">Экспорт в Excel</button>
      <input id="as-q" type="search" placeholder="Поиск сотрудника…" value="${esc(S.q)}" autocomplete="off" aria-label="Поиск сотрудника"></div>
      ${rows.length ? `<div class="rwrap"><table class="rt as-t"><thead><tr><th><input type="checkbox" id="as-all" aria-label="Выбрать все"></th><th class="l">Сотрудник</th><th class="l">Магазин</th><th class="l">Курс</th><th>Статус</th><th>Результат</th><th>Дедлайн</th><th>Действия</th></tr></thead><tbody>
      ${rows.map(x => { const k = x.pa.id; return `<tr><td><input type="checkbox" data-pk="${k}" aria-label="Выбрать"${S.pick.has(k) ? ' checked' : ''}></td><td class="l"><b>${esc(x.e.full_name)}</b></td><td class="l">${esc(x.e.shop || '—')}</td><td class="l">${esc(x.p.title)}</td>
        <td><span class="crs-pill ${ST[x.s.k][1]}">${esc(stLabel(x.s))}</span></td><td>${x.s.total ? x.s.res + '%' : '—'}</td><td>${x.pa.due_date ? esc(fds(x.pa.due_date)) : '—'}</td><td><button type="button" class="clnk" data-pe="${k}">Изменить</button></td></tr>` }).join('')}</tbody></table></div>
      <div class="as-sel" id="as-sel" style="display:${S.pick.size ? '' : 'none'}"><span>Выбрано: <b>${S.pick.size}</b></span><button type="button" class="fbtn alt del" id="as-un">Снять назначение у выбранных</button></div>`
        : '<div class="empty">Назначений пока нет. Нажмите «Назначить курс».</div>'}
      <h3 class="crs-sub">Правила автоназначения</h3>
      ${rules.length ? `<div class="as-rules">${rules.map(x => `<div class="as-rule"><div><b>${esc(x.p.title)}</b><span class="ex">${x.r.job_title ? 'Должность: ' + esc(x.r.job_title) : 'Любая должность'} · ${x.r.shop ? 'Магазин: ' + esc(x.r.shop) : 'Любой магазин'}${x.r.due_days ? ' · срок ' + daysLeft(x.r.due_days) : ''}</span></div><button type="button" class="fbtn alt del" data-rd="${x.r.id}">Удалить правило</button></div>`).join('')}</div>`
        : '<p class="ex">Правил нет. Правило автоматически назначает курс всем новым сотрудникам выбранной должности или магазина.</p>'}`;
    $('#as-new').onclick = () => assignDlg();
    $('#as-x').onclick = () => exportCsv(rows);
    const q = $('#as-q'); q.oninput = () => { S.q = q.value; const pos = q.selectionStart; draw(); const n = $('#as-q'); if (n) { n.focus(); try { n.setSelectionRange(pos, pos) } catch (x) { } } };
    body.querySelectorAll('[data-pe]').forEach(b => b.onclick = () => editDlg(+b.dataset.pe));
    body.querySelectorAll('[data-pk]').forEach(c => c.onchange = () => { const k = +c.dataset.pk; c.checked ? S.pick.add(k) : S.pick.delete(k); const s = $('#as-sel'); s.style.display = S.pick.size ? '' : 'none'; s.querySelector('b').textContent = S.pick.size });
    const all = $('#as-all'); if (all) all.onchange = () => { rows.forEach(x => all.checked ? S.pick.add(x.pa.id) : S.pick.delete(x.pa.id)); draw() };
    const un = $('#as-un'); if (un) un.onclick = () => {
      const sel = S.PA.filter(x => S.pick.has(x.id)); if (!sel.length) return;
      if (!confirm('Снять назначение у выбранных (' + sel.length + ')? Результаты прохождения сохранятся.')) return;
      const by = new Map(); sel.forEach(x => { if (!by.has(x.program_id)) by.set(x.program_id, []); by.get(x.program_id).push(x.email) });
      Promise.all([...by].map(([pid, em]) => sb.rpc('program_unassign', { p_program: pid, p_emails: em }))).then(async r => {
        const er = r.find(x => x.error); if (er) { alert(errText(er.error.message || '')); return }
        S.pick.clear(); await refreshAll(); draw();
      });
    };
    body.querySelectorAll('[data-rd]').forEach(b => b.onclick = () => {
      if (!confirm('Удалить правило? Уже назначенные курсы останутся.')) return;
      sb.rpc('program_rule_delete', { p_rule: +b.dataset.rd }).then(async r => { if (r.error) { alert(errText(r.error.message || '')); return } await load(true); draw() });
    });
  }
  async function refreshAll() {
    await load(true);
    const r = await Promise.all([sb.rpc('list_employees'), sb.rpc('report_matrix')]);
    S.EM = r[0].error ? S.EM : (r[0].data || []); S.RM = r[1].error ? S.RM : (r[1].data || []);
  }

  function editDlg(paId) {
    const pa = S.PA.find(x => x.id === paId); if (!pa) return;
    const e = (S.EM || []).find(x => x.email === pa.email) || { full_name: pa.email }, p = progOf(pa.program_id);
    dlg('Назначение', `<div class="q fm"><p style="margin:0 0 8px"><b>${esc(e.full_name)}</b><br><span class="ex">${esc(p ? p.title : '')}</span></p>
      <label class="fl">Срок выполнения<input type="date" id="ed-d" value="${esc(pa.due_date || '')}"></label><div class="fmsg" id="ed-m" role="status"></div></div>
      <div class="dact">${dbtn('ed-u', 'Снять курс', 'fbtn alt del')}${dbtn('ed-s', 'Сохранить срок', 'btn')}</div>`, d => {
      const say = z => { $('#ed-m', d).textContent = z };
      $('#ed-s', d).onclick = () => { say('Сохраняю…'); sb.rpc('program_set_due', { p_program: pa.program_id, p_emails: [pa.email], p_due: $('#ed-d', d).value || null }).then(async r => { if (r.error) { say(errText(r.error.message || '')); return } await refreshAll(); d.close(); draw() }) };
      $('#ed-u', d).onclick = () => { if (!confirm('Снять курс у сотрудника? Результаты сохранятся.')) return; sb.rpc('program_unassign', { p_program: pa.program_id, p_emails: [pa.email] }).then(async r => { if (r.error) { say(errText(r.error.message || '')); return } await refreshAll(); d.close(); draw() }) };
    });
  }

  /* ---------- окно «Назначить курс»: сотрудникам, группе разово или правилом ---------- */
  async function assignDlg(presetPid) {
    if (!S.EM) { try { await loadMgr() } catch (e) { alert('Не удалось загрузить сотрудников. Проверьте связь.'); return } }
    const progs = S.P.filter(p => p.published);
    if (!progs.length) { alert('Сначала создайте и опубликуйте программу во вкладке «Конструктор программ».'); return }
    const emps = (S.EM || []).filter(isEmp).sort((a, b) => a.full_name.localeCompare(b.full_name, 'ru'));
    const jobs = [...new Set(((typeof JT !== 'undefined' && JT) ? JT.map(x => x.name) : emps.map(e => e.job_title)).map(x => String(x || '').trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'ru'));
    const shops = [...new Set(emps.map(e => e.shop).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'ru'));
    dlg('Назначить курс', `<div class="q fm">
      <label class="fl">Курс<select id="as-p">${progs.map(p => `<option value="${p.id}"${p.id == presetPid ? ' selected' : ''}>${esc(p.title)}</option>`).join('')}</select></label>
      <div class="fl"><b>Кому назначить</b><label class="rd"><input type="radio" name="as-m" value="grp" checked> Группе по должности (например, только продавцам)</label><label class="rd"><input type="radio" name="as-m" value="sel"> Конкретным сотрудникам (поиск по ФИО)</label></div>
      <div id="as-bsel" style="display:none"><input id="as-sq" type="search" placeholder="Найти сотрудника" autocomplete="off"><div class="as-list" id="as-list"></div><div class="ex" id="as-c1"></div></div>
      <div id="as-bgrp"><div class="fl"><b>Должности</b><div class="as-list" id="as-jobs">${jobs.map(j => `<label class="rd"><input type="checkbox" class="as-j" value="${esc(j)}"> ${esc(j)}</label>`).join('') || '<span class="ex">Справочник должностей пуст.</span>'}</div></div>
        <label class="fl">Магазин<select id="as-shop"><option value="">Все магазины</option>${shops.map(s => `<option value="${esc(s)}">${esc(s)}</option>`).join('')}</select></label>
        <div class="ex" id="as-c2"></div>
        <div class="fl"><b>Как назначить</b><label class="rd"><input type="radio" name="as-h" value="once" checked> Разово: только тем, кто есть сейчас</label><label class="rd"><input type="radio" name="as-h" value="rule"> Правилом: ещё и всем новым сотрудникам этой группы автоматически</label></div></div>
      <label class="fl" id="as-dl">Срок выполнения (необязательно)<input type="date" id="as-d"></label>
      <label class="fl" id="as-nl" style="display:none">Срок для каждого сотрудника, дней с момента назначения<input type="number" id="as-n" min="1" max="365" placeholder="например, 14"></label>
      <div class="fmsg" id="as-msg" role="status"></div></div>
      <div class="dact">${dbtn('as-go', 'Назначить', 'btn')}${dbtn('as-cancel', 'Отмена')}</div>`, d => {
      const say = z => { $('#as-msg', d).textContent = z };
      const mode = () => d.querySelector('input[name=as-m]:checked').value, how = () => d.querySelector('input[name=as-h]:checked').value;
      const chosen = new Set();
      const drawList = () => {
        const q = $('#as-sq', d).value.trim().toLowerCase();
        $('#as-list', d).innerHTML = emps.filter(e => !q || (e.full_name + ' ' + (e.shop || '') + ' ' + (e.job_title || '')).toLowerCase().includes(q))
          .map(e => `<label class="rd"><input type="checkbox" class="as-e" value="${esc(e.email)}"${chosen.has(e.email) ? ' checked' : ''}> ${esc(e.full_name)} <span class="ex">${esc([e.shop, e.job_title].filter(Boolean).join(' · '))}</span></label>`).join('') || '<span class="ex">Никого не найдено.</span>';
        d.querySelectorAll('.as-e').forEach(c => c.onchange = () => { c.checked ? chosen.add(c.value) : chosen.delete(c.value); cnt() });
      };
      const groupEmails = () => {
        const js = [...d.querySelectorAll('.as-j:checked')].map(x => x.value), sh = $('#as-shop', d).value;
        return emps.filter(e => (!js.length || js.some(j => normJob(j) === normJob(e.job_title))) && (!sh || normJob(e.shop) === normJob(sh))).map(e => e.email);
      };
      const cnt = () => {
        $('#as-c1', d).textContent = 'Выбрано: ' + chosen.size;
        const g = mode() === 'grp', rule = g && how() === 'rule';
        $('#as-c2', d).textContent = 'Подходит сейчас сотрудников: ' + groupEmails().length;
        $('#as-bsel', d).style.display = g ? 'none' : ''; $('#as-bgrp', d).style.display = g ? '' : 'none';
        $('#as-dl', d).style.display = rule ? 'none' : ''; $('#as-nl', d).style.display = rule ? '' : 'none';
      };
      drawList(); cnt();
      d.querySelectorAll('input[name=as-m],input[name=as-h],.as-j').forEach(x => x.onchange = cnt); $('#as-shop', d).onchange = cnt;
      $('#as-sq', d).oninput = drawList; $('#as-cancel', d).onclick = () => d.close();
      $('#as-go', d).onclick = async () => {
        const pid = +$('#as-p', d).value, g = mode() === 'grp', rule = g && how() === 'rule', due = $('#as-d', d).value || null;
        const nd = $('#as-n', d).value === '' ? null : parseInt($('#as-n', d).value, 10);
        if (rule && nd !== null && !(nd >= 1 && nd <= 365)) { say('Срок: от 1 до 365 дней.'); return }
        const js = [...d.querySelectorAll('.as-j:checked')].map(x => x.value), sh = $('#as-shop', d).value;
        let emails = g ? groupEmails() : [...chosen];
        if (!rule && !emails.length) { say(g ? 'Нет подходящих сотрудников.' : 'Выберите хотя бы одного сотрудника.'); return }
        if (g && !js.length && !sh && !confirm('Вы не выбрали ни должность, ни магазин: курс получат ВСЕ сотрудники' + (rule ? ' (сейчас и в будущем)' : '') + '. Продолжить?')) return;
        $('#as-go', d).disabled = true; say('Назначаю…');
        try {
          let n = 0;
          if (rule) {
            for (const j of (js.length ? js : [null])) {
              const r = await sb.rpc('program_rule_save', { p_program: pid, p_job: j, p_shop: sh || null, p_due_days: nd });
              if (r.error) throw r.error; n += r.data || 0;
            }
          } else {
            const r = await sb.rpc('program_assign', { p_program: pid, p_emails: emails, p_due: due });
            if (r.error) throw r.error; n = r.data || 0;
          }
          await refreshAll(); d.close(); draw();
          alert(rule ? 'Правило сохранено. Назначено сейчас: ' + n + '. Новые сотрудники этой группы получат курс автоматически.' : 'Курс назначен сотрудникам: ' + n + '.');
        } catch (e) { $('#as-go', d).disabled = false; say(errText((e && e.message) || '')) }
      };
    });
  }

  function exportCsv(rows) {
    const q = v => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"';
    const L = [['Сотрудник', 'Почта', 'Магазин', 'Должность', 'Курс', 'Статус', 'Выполнено, %', 'Результат курса, %', 'Дедлайн'].map(q).join(';')];
    rows.forEach(x => L.push([x.e.full_name, x.e.email, x.e.shop || '', x.e.job_title || '', x.p.title, ST[x.s.k][0], x.s.pct, x.s.total ? x.s.res : '', x.pa.due_date ? fds(x.pa.due_date) : ''].map(q).join(';')));
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(['\ufeff' + L.join('\r\n')], { type: 'text/csv;charset=utf-8' }));
    a.download = 'naznacheniya_' + TODAY() + '.csv'; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }

  /* ---------- вкладка «Аналитика»: по курсам, с детальным отчётом по каждому модулю ---------- */
  function statsTab(body) {
    if (S.det && progOf(S.det)) { detailView(body); return }
    S.det = null;
    if (!S.P.length) { body.innerHTML = '<div class="empty">Программ пока нет.</div>'; return }
    body.innerHTML = '<div class="st-grid">' + S.P.map(p => {
      const pa = S.PA.filter(x => x.program_id == p.id), ss = pa.map(statusOf);
      const done = ss.filter(s => s.k === 'done').length, prog = ss.filter(s => s.k === 'prog').length, od = ss.filter(s => s.k === 'od').length, nw = ss.filter(s => s.k === 'new').length;
      const pct = pa.length ? Math.round(done / pa.length * 100) : 0;
      const tot = ss.reduce((s, x) => s + x.sum, 0), mx = ss.reduce((s, x) => s + (x.sum ? x.max : 0), 0);
      return `<article class="st-card"><h4>${esc(p.title)}${p.published ? '' : ' <span class="ex">(черновик)</span>'}</h4><p class="ex">${esc(p.description || modsWord(progMods(p.id).length))}</p>
        <div class="st-r"><span>Назначено:</span><b>${pa.length} чел.</b></div><div class="st-r"><span>Завершено:</span><b>${done} чел.</b></div>
        <div class="st-r"><span>В процессе:</span><b>${prog} чел.</b></div><div class="st-r"><span>Ждут старта:</span><b>${nw} чел.</b></div>
        <div class="st-r od"><span>Просрочено:</span><b>${od} чел.</b></div>
        <div class="st-r"><span>Средний результат:</span><b>${mx ? Math.round(tot / mx * 100) + '%' : '—'}</b></div>
        <div class="cbar${od ? ' warn' : ''}"><i style="width:${pct}%"></i></div>
        <button type="button" class="fbtn alt st-more" data-det="${p.id}">Отчёт по модулям →</button></article>`;
    }).join('') + '</div>';
    body.querySelectorAll('[data-det]').forEach(b => b.onclick = () => { S.det = +b.dataset.det; draw(); window.scrollTo({ top: 0 }) });
  }

  function detailData(p) {
    const ids = progMods(p.id), emails = new Set(S.PA.filter(x => x.program_id == p.id).map(x => x.email)), td = TODAY();
    const rows = (S.RM || []).filter(r => emails.has(r.email) && ids.includes(String(r.module_id)));
    const mods = ids.map(id => {
      const d = modOf(id), rs = rows.filter(r => String(r.module_id) === id), ps = rs.filter(r => r.passed);
      const sc = ps.map(rowRes);
      return { id, t: d ? mTitle(d) : 'Модуль ' + id, assigned: rs.length, started: rs.filter(rowStarted).length, passed: ps.length,
        avg: sc.length ? Math.round(sc.reduce((a, b2) => a + b2, 0) / sc.length) : null,
        att: rs.reduce((s, r) => s + (r.attempts || 0), 0), stuck: rs.filter(r => !r.passed && r.attempts > 0).length,
        od: rs.filter(r => !r.passed && r.due_date && r.due_date < td).length };
    });
    const em = new Map();
    rows.forEach(r => { let e = em.get(r.email); if (!e) { e = { name: r.full_name, shop: r.shop || '—', cells: {}, sum: 0 }; em.set(r.email, e) } e.cells[String(r.module_id)] = r; e.sum += rowRes(r) });
    return { mods, E: [...em.values()].sort((a, b2) => a.shop.localeCompare(b2.shop, 'ru') || a.name.localeCompare(b2.name, 'ru')), n: emails.size };
  }

  function detailView(body) {
    const p = progOf(S.det), D2 = detailData(p), td = TODAY();
    const ss = S.PA.filter(x => x.program_id == p.id).map(statusOf);
    const cDone = ss.filter(s => s.k === 'done').length, cProg = ss.filter(s => s.k === 'prog').length, cNew = ss.filter(s => s.k === 'new').length, cOd = ss.filter(s => s.k === 'od').length;
    const withRes = D2.E.filter(e => e.sum > 0), sumAll = withRes.reduce((s, e) => s + e.sum, 0), maxAll = withRes.reduce((s, e) => s + Object.keys(e.cells).length * 100, 0);
    const cell = r => !r ? '<td class="zz">·</td>' : r.passed ? `<td class="ok">✓ ${rowRes(r)}%</td>` : rowStarted(r) ? `<td class="no">${r.attempts ? (r.best_percent || 0) + '%' : 'в процессе'}${r.due_date && r.due_date < td ? '<small>просрочено</small>' : ''}</td>` : `<td class="zz">${r.due_date && r.due_date < td ? '<small>просрочено</small>' : 'не начат'}</td>`;
    const backLbl = S.mt === 'all' ? '← Все курсы' : '← Аналитика';
    body.innerHTML = `<div class="det"><button type="button" class="lnk clnk" id="dt-back">${backLbl}</button>
      <div class="det-head"><div><h3 class="crs-sub" style="margin:8px 0 6px">${esc(p.title)}</h3>
        <div class="al-badges"><span class="cchip gray">${esc(audLabel(audOf(p)))}</span><span class="cchip gray">📚 ${modsWord(progMods(p.id).length)}</span>${p.duration_weeks ? `<span class="cchip gray">⏱ ${weeksWord(p.duration_weeks)}</span>` : ''}${p.published ? '' : '<span class="cchip amber">Черновик</span>'}</div></div>
        <div class="al-act"><button type="button" class="fbtn alt" id="dt-e">Редактировать</button><button type="button" class="btn" id="dt-a">Назначить</button></div></div>
      <div class="det-sum"><div><b>${ss.length}</b><span>назначено</span></div><div><b>${cDone}</b><span>завершили курс</span></div><div><b>${cProg}</b><span>в процессе</span></div><div><b>${cNew}</b><span>ждут старта</span></div><div class="${cOd ? 'bad' : ''}"><b>${cOd}</b><span>просрочено</span></div><div><b>${maxAll ? Math.round(sumAll / maxAll * 100) + '%' : '—'}</b><span>средний результат</span></div></div>
      <h4 class="det-h">По модулям</h4>
      <div class="rwrap"><table class="rt"><thead><tr><th class="l">Модуль</th><th>Назначено</th><th>Приступили</th><th>Прошли</th><th>Средний результат</th><th>Попыток</th><th>Не сдают</th><th>Просрочено</th></tr></thead><tbody>
      ${D2.mods.map(x => `<tr><td class="l" style="white-space:normal;min-width:180px"><b>${esc(x.id)}</b> ${esc(x.t)}</td><td>${x.assigned}</td><td>${x.started}</td><td>${x.passed}${x.assigned ? ' (' + Math.round(100 * x.passed / x.assigned) + '%)' : ''}</td><td>${x.avg != null ? x.avg + '%' : '·'}</td><td>${x.att || '·'}</td><td>${x.stuck || '·'}</td><td class="${x.od ? 'no' : ''}">${x.od || '·'}</td></tr>`).join('')}</tbody></table></div>
      <h4 class="det-h">Результаты сотрудников</h4>
      ${D2.E.length ? `<div class="rwrap"><table class="rt"><thead><tr><th class="l">Сотрудник</th><th class="l">Магазин</th>${D2.mods.map(x => `<th title="${esc(x.t)}">${esc(x.id)}</th>`).join('')}<th>Результат курса</th></tr></thead><tbody>
      ${D2.E.map(e => `<tr><td class="l"><b>${esc(e.name)}</b></td><td class="l">${esc(e.shop)}</td>${D2.mods.map(x => cell(e.cells[x.id])).join('')}<td><b>${Math.round(e.sum / Math.max(1, Object.keys(e.cells).length))}%</b></td></tr>`).join('')}</tbody></table></div>` : '<div class="empty">Курс пока никому не назначен.</div>'}
      <p><button type="button" class="fbtn alt" id="dt-x">Скачать CSV</button></p></div>`;
    $('#dt-back').onclick = () => { S.det = null; draw() };
    $('#dt-e').onclick = () => { S.draft = draftFrom(p); S.dirty = false; S.det = null; S.mt = 'build'; draw(); window.scrollTo({ top: 0 }) };
    $('#dt-a').onclick = () => { if (!p.published) { alert('Курс ещё не опубликован. Откройте «Редактировать» и нажмите «Сохранить и опубликовать».'); return } assignDlg(p.id) };
    $('#dt-x').onclick = () => {
      const q = v => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"', L = [['Сотрудник', 'Магазин'].concat(D2.mods.map(x => 'Модуль ' + x.id + ' (%)')).concat(['Результат курса (%)']).map(q).join(';')];
      D2.E.forEach(e => L.push([e.name, e.shop].concat(D2.mods.map(x => { const r = e.cells[x.id]; return r ? (r.passed ? rowRes(r) : '') : '' })).concat([Math.round(e.sum / Math.max(1, Object.keys(e.cells).length))]).map(q).join(';')));
      const a2 = document.createElement('a'); a2.href = URL.createObjectURL(new Blob(['\ufeff' + L.join('\r\n')], { type: 'text/csv;charset=utf-8' }));
      a2.download = 'kurs_' + p.id + '_' + TODAY() + '.csv'; document.body.appendChild(a2); a2.click(); a2.remove(); setTimeout(() => URL.revokeObjectURL(a2.href), 2000);
    };
  }

  /* к какому из назначенных сотруднику курсов относится модуль (для отчётов): { id, title } или null */
  function courseOfModule(email, moduleId) {
    const id = String(moduleId);
    for (const pa of S.PA) {
      if (pa.email !== email || !progMods(pa.program_id).includes(id)) continue;
      const p = progOf(pa.program_id);
      if (p) return { id: String(p.id), title: p.title };
    }
    return null;
  }

  /* ---------- отчёты по курсам: строки «сотрудник × модуль» превращаются в «сотрудник × курс» ---------- */
  function courseRows(rows) {
    const by = new Map();
    rows.forEach(r => { if (!by.has(r.email)) by.set(r.email, new Map()); by.get(r.email).set(String(r.module_id), r) });
    const out = [];
    S.PA.forEach(pa => {
      const p = progOf(pa.program_id), em = by.get(pa.email); if (!p || !em) return;
      const cells = progMods(p.id).map(id => em.get(id)).filter(Boolean); if (!cells.length) return;
      const ps = cells.filter(c => c.passed), sum = cells.reduce((s, c) => s + rowRes(c), 0), full = ps.length === cells.length;
      const dues = cells.filter(c => c.assigned && !c.passed && c.due_date).map(c => c.due_date).sort();
      const add = k => cells.reduce((s, c) => s + (c[k] || 0), 0), last = cells.map(c => c.last_at).filter(Boolean).sort().pop() || null;
      out.push({ email: pa.email, full_name: cells[0].full_name, shop: cells[0].shop, job_title: cells[0].job_title,
        module_id: String(p.id), module_title: p.title, assigned: true, passed: full, due_date: dues[0] || pa.due_date || null,
        attempts: add('attempts'), best_percent: ps.length ? Math.round(sum / ps.length) : 0, module_score: full ? Math.round(sum / cells.length) : null,
        course_sum: sum, course_max: cells.length * 100, course_pct: Math.round(sum / cells.length), last_at: last, theory_at: cells.map(c => c.theory_at).filter(Boolean).sort().pop() || null,
        case_total: add('case_total'), case_passed: add('case_passed'), case_allowed: add('case_allowed'), case_failed: add('case_failed'), case_pending: add('case_pending') });
    });
    return out;
  }

  /* ---------- назначение курса из отчётов (руководитель или редактор, выбранным сотрудникам) ---------- */
  function assignFor(emails) {
    if (!S.P.length) { load(true) }
    const progs = S.P.filter(p => p.published);
    if (!progs.length) { alert('Нет опубликованных курсов. Курсы создаёт редактор в разделе «Управление курсами».'); return }
    dlg('Назначить курс', `<div class="q fm"><p style="margin:0 0 8px">Выбрано сотрудников: <b>${emails.length}</b></p>
      <label class="fl">Курс<select id="af-p">${progs.map(p => `<option value="${p.id}">${esc(p.title)}</option>`).join('')}</select></label>
      <label class="fl">Срок выполнения (необязательно)<input type="date" id="af-d"></label><div class="fmsg" id="af-m" role="status"></div></div>
      <div class="dact">${dbtn('af-u', 'Снять курс', 'fbtn alt')}${dbtn('af-s', 'Назначить', 'btn')}</div>`, d => {
      const say = z => { $('#af-m', d).textContent = z };
      const go = (fn, ok) => { if (!emails.length) { say('Не выбраны сотрудники.'); return } say('Сохраняю…'); fn().then(r => { if (r.error) { say(/forbidden/.test(r.error.message || '') ? 'Нет прав на этих сотрудников.' : errText(r.error.message || '')); return } d.close(); load(true).then(() => goRep(true)) }) };
      $('#af-s', d).onclick = () => go(() => sb.rpc('program_assign', { p_program: +$('#af-p', d).value, p_emails: emails, p_due: $('#af-d', d).value || null }));
      $('#af-u', d).onclick = () => { if (confirm('Снять курс у выбранных сотрудников? Результаты сохранятся.')) go(() => sb.rpc('program_unassign', { p_program: +$('#af-p', d).value, p_emails: emails })) };
    });
  }


  /* ---------- для страницы модуля (js/modbuilder.js): связь с черновиком курса ---------- */
  const draftMods = () => (S.draft ? S.draft.mods.slice() : []);
  const draftTitle = () => (S.draft ? (S.draft.title.trim() || (S.draft.id ? '' : 'Новый курс')) : '');
  function addToDraft(c) { if (!S.draft) S.draft = newDraft(); if (!S.draft.mods.includes(String(c))) { S.draft.mods.push(String(c)); S.dirty = true } }
  function dropFromDraft(c) { if (S.draft) { const i = S.draft.mods.indexOf(String(c)); if (i >= 0) { S.draft.mods.splice(i, 1); S.dirty = true } } }

  /* ---------- для главной (js/home.js) ---------- */
  /* курс «в процессе» для сотрудника: где остановился, иначе начатый, иначе ближайший по сроку */
  function current() {
    if (!S.ok) return null;
    const work = mine().filter(c => !c.all && c.next);
    if (!work.length) return null;
    const last = ls.g('shk_last', ''), byDue = (a, b) => (a.due || '9').localeCompare(b.due || '9');
    const c = work.find(x => x.next.n === last) || work.filter(x => x.started).sort(byDue)[0] || work.slice().sort(byDue)[0];
    const d = c.next, nd = MINE.find(a => String(a.module_id) === code(d));
    return Object.assign({}, c, { nextDue: (nd && nd.due_date) || c.due || '' });
  }
  /* все назначенные курсы: сначала незавершённые (начатые выше), потом завершённые */
  function assigned() {
    if (!S.ok) return [];
    const rank = c => c.all ? 2 : c.started ? 0 : 1;
    return mine().sort((a, b) => rank(a) - rank(b) || (a.due || '9').localeCompare(b.due || '9') || (a.p.sort - b.p.sort));
  }
  const urgentHtml = () => (S.ok ? urgent(mine()) : '');
  const availCount = () => (S.ok ? avail().length : 0);
  const goAvail = () => { S.tab = 'avail'; goMy() };

  /* сводка по обучению для редактора: нужны назначения (S.PA) и результаты (S.RM) */
  const summaryReady = () => S.ok === true && S.mdata === true;
  function loadSummary(force) {
    return load(!!force).then(() => (force || !S.mdata ? loadMgr() : null)).catch(() => { });
  }
  function summary() {
    if (!summaryReady()) return null;
    const td = TODAY();
    const asg = S.PA.filter(pa => progOf(pa.program_id)), ss = asg.map(statusOf);
    const cnt = k => ss.filter(s => s.k === k).length;
    const odEm = new Set();
    asg.forEach((pa, i) => { if (ss[i].k === 'od') odEm.add(pa.email) });
    (S.RM || []).forEach(r => { if (r.assigned && !r.passed && r.due_date && r.due_date < td) odEm.add(r.email) });
    const tot = ss.reduce((s, x) => s + x.sum, 0), mx = ss.reduce((s, x) => s + (x.sum ? x.max : 0), 0);
    const byProg = S.P.map(p => {
      const pa = asg.filter(x => x.program_id == p.id), st = pa.map(statusOf);
      return { id: p.id, title: p.title, n: pa.length, done: st.filter(x => x.k === 'done').length, od: st.filter(x => x.k === 'od').length };
    }).filter(x => x.n).sort((a, b) => b.n - a.n).slice(0, 5);
    return {
      programs: S.P.length, published: S.P.filter(p => p.published).length, assigned: asg.length,
      learners: new Set(asg.map(pa => pa.email)).size, done: cnt('done'), prog: cnt('prog'), nw: cnt('new'), od: cnt('od'),
      odEmployees: odEm.size, avg: mx ? Math.round(tot / mx * 100) : null, pct: asg.length ? Math.round(cnt('done') / asg.length * 100) : 0, byProg
    };
  }

  window.CRS = { ctxId: () => S.ctx, selId: () => S.sel, setCtx: id => { S.ctx = id }, sig: () => JSON.stringify([S.P, S.PM, S.PA]), openModuleById, hasFlow, afterModule, maybeFinish, finishedResult, on, load, has, ctxIdx, menu, mgItem, homeCards, wireHome, crumb, crumbClick, viewMy, viewProgram, viewManage, goMy, goManage, openProgram, courseRows, assignFor, assignDlg, continueCourse, draftMods, draftTitle, addToDraft, dropFromDraft, current, assigned, urgentHtml, availCount, goAvail, loadSummary, summary, trailHtml, wireTrail, programs: () => S.P.slice(), programTitle: id => (progOf(id) || {}).title || '', openMentorCourse, courseOfModule };
})();
