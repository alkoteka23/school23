/* =====================================================================
   ГЛАВНАЯ (две версии: для сотрудника и для редактора)
   Подключается из index.html после js/courses.js и js/modbuilder.js.
   Работает, когда подключены курсы (CRS.on()); иначе index.html рисует прежнюю главную.

   Сотрудник: бордовый блок → слева «курс в процессе» и все назначенные курсы с прогрессом,
              справа «быстрые курсы» и «новости» (из базы знаний), рейтинг магазина.
   Редактор:  бордовый блок → слева срочные задачи и сводка по обучению,
              справа быстрые действия.
   «Путь Лиса» с главной убран: он теперь небольшой блок в личном кабинете.
   ===================================================================== */
(function () {
  'use strict';

  const $ = (s, r) => (r || document).querySelector(s);
  const pl = (n, a, b, c) => { const k = Math.abs(n) % 100, j = k % 10; return k > 10 && k < 20 ? c : j === 1 ? a : j > 1 && j < 5 ? b : c };
  const fdate = d => { const x = new Date(d); return isNaN(x) ? '' : x.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' }) };
  const fday = d => d ? new Date(String(d).slice(0, 10) + 'T12:00:00').toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' }) : '';
  const dayDiff = d => Math.round((new Date(String(d).slice(0, 10) + 'T12:00:00') - new Date(TODAY() + 'T12:00:00')) / 864e5);
  const cut = (s, n) => { s = String(s || ''); return s.length > n ? s.slice(0, n).replace(/\s+\S*$/, '') + '…' : s };
  const modsWord = n => n + ' ' + pl(n, 'модуль', 'модуля', 'модулей');
  const ICON = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg>';
  const MEDAL = ['🥇', '🥈', '🥉'];

  let TOKEN = 0, lastPend = 0, lastSum = 0;

  const card = (id, title, inner, extra) => `<section class="hm-card${extra ? ' ' + extra : ''}" id="${id}"><h3 class="hm-h">${title}</h3>${inner}</section>`;
  const fox = (pose, title, text, btn) => `<div class="hm-empty"><img src="fox/${pose}.webp" alt="" width="84"><div><b>${title}</b>${text ? `<p>${text}</p>` : ''}${btn || ''}</div></div>`;
  const loading = t => `<p class="hm-load">${t || 'Загружаю…'}</p>`;
  const setCard = (id, html) => { const n = document.getElementById(id); if (n) n.outerHTML = html };

  /* ======================= СОТРУДНИК ======================= */
  function currentCard() {
    const c = CRS.current();
    if (!c) {
      const all = CRS.assigned(), av = CRS.availCount();
      const btn = av ? `<button type="button" class="btn" data-hm="avail">Доступные курсы (${av})</button>` : '';
      return card('hm-cur', 'Курс в процессе', all.length
        ? fox('cool', 'Все назначенные курсы пройдены', 'Отличная работа! Новые курсы появятся здесь, как только их назначат.', btn)
        : fox('info', 'Курсы пока не назначены', 'Обратитесь к руководителю или в обучающий отдел.', btn), 'hm-cur');
    }
    const d = c.next, t = d.n.split(' ').slice(1).join(' ') || d.n;
    const where = c.done > 0 ? `Вы остановились на модуле ${code(d)}: «${esc(t)}»` : `Начните с модуля ${code(d)}: «${esc(t)}»`;
    const n = c.nextDue ? dayDiff(c.nextDue) : null;
    const due = c.nextDue ? `<span class="hm-due${n <= 3 ? ' hot' : ''}">${n < 0 ? 'Срок прошёл ' + esc(fday(c.nextDue)) : 'Срок: до ' + esc(fday(c.nextDue))}</span>` : '';
    return card('hm-cur', 'Курс в процессе', `<h4 class="hm-cur-t">${esc(c.p.title)}</h4><p class="hm-cur-w">${where}</p>
      <div class="cbar big"><i style="width:${c.pct}%"></i></div>
      <div class="hm-cur-f"><span class="hm-prog"><b>${c.pct}%</b> · пройдено ${c.done} из ${c.total} ${pl(c.total, 'модуля', 'модулей', 'модулей')}</span>${due}
      <button type="button" class="btn" data-hm="go" data-v="${c.p.id}">${c.done > 0 ? 'Продолжить' : 'Начать'}</button></div>`, 'hm-cur');
  }

  function assignedCard() {
    const list = CRS.assigned();
    if (!list.length) return card('hm-asg', 'Назначенные курсы', '<p class="hm-load">Назначенных курсов пока нет.</p>');
    const row = c => {
      let chip;
      const n = c.due ? dayDiff(c.due) : null;
      if (c.all) chip = '<span class="cchip ok">Завершён</span>';
      else if (n !== null && n < 0) chip = '<span class="cchip red">Просрочен</span>';
      else chip = c.started ? '<span class="cchip prog">В процессе</span>' : '<span class="cchip new">Новый</span>';
      const due = !c.all && c.due ? `<span class="${n !== null && n <= 3 ? 'hot' : ''}">до ${esc(fday(c.due))}</span>` : '';
      return `<button type="button" class="hm-course${c.all ? ' done' : ''}" data-hm="course" data-v="${c.p.id}"><div class="hm-ct"><b>${esc(c.p.title)}</b>${chip}</div>
        <div class="cbar"><i style="width:${c.pct}%"></i></div><div class="hm-cs"><span>${c.done} из ${c.total} · ${c.pct}%</span>${due}</div></button>`;
    };
    return card('hm-asg', 'Назначенные курсы', `<div class="hm-courses">${list.map(row).join('')}</div>`);
  }

  function quickCard() {
    if (!window.SX) return '';
    const L = SX.quick(4), more = SX.kbCount('courses');
    const body = !L.length ? '<p class="hm-load">Быстрых курсов пока нет. Они появятся здесь, когда их добавят в базу знаний.</p>'
      : `<div class="hm-list">${L.map(a => `<button type="button" class="hm-qc" data-hm="art" data-v="${esc(a.id)}"><span class="hm-qi" aria-hidden="true">⚡</span><span class="hm-qt"><b>${esc(a.title)}${a.fresh ? ' <i class="hm-new">новое</i>' : ''}</b>${a.text ? `<span class="ex">${esc(cut(a.text, 90))}</span>` : ''}</span></button>`).join('')}</div>
      <button type="button" class="hm-more" data-hm="quickall">Все быстрые курсы${more ? ' (' + more + ')' : ''}</button>`;
    return card('hm-quick', 'Быстрые курсы', body);
  }
  const quickLoading = () => card('hm-quick', 'Быстрые курсы', loading());

  function newsCard() {
    if (!window.SX) return '';
    const L = SX.news(3);
    const body = !L.length ? '<p class="hm-load">Новостей пока нет.</p>'
      : `<div class="hm-list">${L.map(a => `<button type="button" class="hm-nw" data-hm="art" data-v="${esc(a.id)}"><time datetime="${esc(String(a.date || '').slice(0, 10))}">${esc(fdate(a.date))}</time><b>${esc(a.title)}</b>${a.text ? `<span class="ex">${esc(cut(a.text, 110))}</span>` : ''}</button>`).join('')}</div>
      <button type="button" class="hm-more" data-hm="newsall">Все новости</button>`;
    return card('hm-news', 'Новости', body);
  }
  const newsLoading = () => card('hm-news', 'Новости', loading());

  function ratingCard(s) {
    if (s === undefined) return card('hm-rate', 'Рейтинг магазина', loading(), 'hm-rate');
    if (!s || s.err || s.enabled === false) return s && s.enabled === false ? '<span id="hm-rate"></span>' : card('hm-rate', 'Рейтинг магазина', '<p class="hm-load">Рейтинг сейчас недоступен. Попробуйте обновить страницу.</p>', 'hm-rate');
    if (s.noShop) return card('hm-rate', 'Рейтинг магазина', '<p class="hm-load">У вас не указан магазин, поэтому место в рейтинге не определено. Обратитесь к администратору портала.</p>', 'hm-rate');
    if (s.out) return card('hm-rate', 'Рейтинг магазина', `<p class="hm-load">Магазин «${esc(s.shop)}» пока не участвует в рейтинге: в нём слишком мало сотрудников.</p>`, 'hm-rate');
    const month = RT.monthName(s.month);
    const medal = s.place <= 3 && s.tokens > 0 ? MEDAL[s.place - 1] : '';
    let next;
    if (s.tokens === 0 && s.place !== 1) next = 'Пока в магазине нет жетонов за этот месяц. Сдайте тест или кейс, и магазин поднимется в рейтинге.';
    else if (s.place === 1) next = s.lead > 0 ? `Ваш магазин на первом месте, отрыв — ${s.lead} ${pl(s.lead, 'балл', 'балла', 'баллов')}. Так держать!` : 'Ваш магазин на первом месте. Так держать!';
    else if (s.need) next = `Чтобы подняться на ${s.targetPlace}-е место («${esc(s.target)}»), магазину нужно ещё примерно <b>${s.need} ${RT.tokWord(s.need)}</b>.`;
    else next = 'До места выше не хватает совсем немного.';
    return card('hm-rate', 'Рейтинг магазина', `<div class="hm-rk"><div class="hm-place"><b>${medal || s.place}</b><span>${medal ? s.place + '-е место' : 'место'} из ${s.total}</span></div>
      <div class="hm-rkt"><b>${esc(s.shop)}</b><span class="ex">${esc(month)} · жетонов у магазина: ${s.tokens} · баллов: ${s.score}</span></div></div>
      <p class="hm-next">${next}</p>${s.need ? '<p class="ex hm-note">Оценка примерная: другие магазины тоже набирают жетоны.</p>' : ''}
      <button type="button" class="hm-more" data-hm="rating">Весь рейтинг</button>`, 'hm-rate');
  }

  /* ======================= РЕДАКТОР ======================= */
  function urgentItems() {
    const it = [];
    if (PEND > 0) it.push({ ic: '📝', n: PEND, t: 'Непроверенные кейсы', s: 'Сотрудники ждут оценку', b: 'Проверить', a: 'cases' });
    const mc = window.MN ? MN.counts() : { apps: 0, signals: 0 };
    if (mc.apps > 0) it.push({ ic: '🤝', n: mc.apps, t: 'Заявки на наставничество', s: 'Нужно принять решение', b: 'Рассмотреть', a: 'apps' });
    if (mc.signals > 0) it.push({ ic: '🚩', n: mc.signals, t: 'Сигналы по наставничеству', s: 'Подопечным нужна помощь', b: 'Открыть', a: 'sig' });
    const sm = CRS.summary();
    if (sm && sm.odEmployees > 0) it.push({ ic: '⏰', n: sm.odEmployees, t: sm.odEmployees + ' ' + pl(sm.odEmployees, 'сотрудник', 'сотрудника', 'сотрудников') + ' с просроченным курсом', s: 'Срок прохождения уже прошёл', b: 'Посмотреть', a: 'overdue', nonum: true });
    const pa = window.SX ? SX.pending() : 0;
    if (pa > 0) it.push({ ic: '📰', n: pa, t: 'Статьи на проверке', s: 'Ждут решения редактора', b: 'Проверить', a: 'review' });
    return it;
  }
  function urgentCard(ready) {
    const L = urgentItems();
    const body = L.length ? `<div class="hm-urg">${L.map(x => `<div class="hm-ur"><span class="hm-ui" aria-hidden="true">${x.ic}</span><div class="hm-ut"><b>${esc(x.t)}</b><span class="ex">${esc(x.s)}</span></div>${x.nonum ? '' : `<span class="hm-badge">${x.n}</span>`}<button type="button" class="fbtn alt" data-hm="${x.a}">${x.b}</button></div>`).join('')}</div>${ready ? '' : loading('Проверяю остальное…')}`
      : (ready ? fox('cool', 'Срочных задач нет', 'Всё проверено: кейсы, заявки и сроки в порядке.') : loading());
    return card('hm-urgent', 'Срочные задачи', body);
  }
  function summaryCard() {
    const s = CRS.summary();
    if (!s) return card('hm-sum', 'Сводка по обучению', loading());
    if (!s.assigned) return card('hm-sum', 'Сводка по обучению', fox('book', 'Пока нет назначенных курсов', 'Назначьте курс сотрудникам, и здесь появится картина по обучению.', '<button type="button" class="btn" data-hm="assign">Назначить курс</button>'));
    const t = (n, l, cls) => `<div class="hm-t${cls ? ' ' + cls : ''}"><b>${n}</b><span>${l}</span></div>`;
    return card('hm-sum', 'Сводка по обучению', `<div class="hm-tiles">${t(s.learners, pl(s.learners, 'сотрудник обучается', 'сотрудника обучаются', 'сотрудников обучаются'))}${t(s.done + ' из ' + s.assigned, 'курсов завершено (' + s.pct + '%)')}${t(s.prog, 'в процессе')}${t(s.od, 'просрочено', s.od ? 'bad' : '')}${t(s.avg != null ? s.avg + '%' : '—', 'средний результат')}</div>
      ${s.byProg.length ? `<h4 class="hm-sub">По курсам</h4><div class="hm-bp">${s.byProg.map(x => { const p = Math.round(x.done / x.n * 100); return `<div class="hm-bpr"><div class="hm-bpt"><b>${esc(x.title)}</b><span>завершили ${x.done} из ${x.n}${x.od ? ` · <em>просрочено ${x.od}</em>` : ''}</span></div><div class="cbar"><i style="width:${p}%"></i></div></div>` }).join('')}</div>` : ''}
      <button type="button" class="hm-more" data-hm="stats">Подробная аналитика</button>`);
  }
  function actionsCard() {
    const A = [['➕', 'Создать курс', 'newcourse'], ['👥', 'Назначить курс', 'assign'], ['📝', 'Проверить кейсы' + (PEND ? ' (' + PEND + ')' : ''), 'cases'], ['📊', 'Отчёты', 'rep'], ['🧑‍💼', 'Сотрудники', 'emp'], ['📰', 'Добавить статью', 'newart']];
    if (window.RT && RT.visible()) A.push(['🏆', 'Рейтинг', 'rating']);
    if (window.MN && MN.visible()) A.push(['🤝', 'Наставничество', 'mnt']);
    return card('hm-act', 'Быстрые действия', `<div class="hm-acts">${A.map(x => `<button type="button" class="hm-a" data-hm="${x[2]}"><span aria-hidden="true">${x[0]}</span>${esc(x[1])}</button>`).join('')}</div>`);
  }

  /* ======================= ДЕЙСТВИЯ ======================= */
  const GO = {
    go: v => CRS.continueCourse(+v), course: v => CRS.openProgram(+v), avail: () => CRS.goAvail(),
    art: v => SX.goArticle(v), quickall: () => SX.goSection('courses'), newsall: () => SX.goKb('новости'), rating: () => RT.goRating(),
    cases: () => goCases(), apps: () => MN.go('apps'), sig: () => MN.go('sig'), overdue: () => CRS.goManage('assign'), review: () => SX.goReview(),
    newcourse: () => CRS.goManage('build', { newProgram: true }), assign: () => CRS.assignDlg(), rep: () => goRep(), emp: () => goEmp(),
    newart: () => SX.newArticle(), mnt: () => MN.go(), stats: () => CRS.goManage('stats')
  };

  /* ======================= СБОРКА ======================= */
  function render() {
    if (!U) return;
    const tok = ++TOKEN;
    document.body.classList.add('home');
    const parts = U.name.trim().split(/\s+/), nm = parts[1] || parts[0], fc = foxCtx();
    const hero = `<section class="hhero"><div class="hhero-text"><h1>Здравствуйте,<br>${esc(nm)}!</h1><p>${esc(fc.text)}</p></div><img src="fox/${fc.pose}.webp" alt="Лис"></section>`;
    const alerts = (CLOADERR && !MODS.length ? '<div class="empty" role="alert" style="margin-bottom:12px">Не удалось загрузить материалы. Проверьте интернет и обновите страницу.</div>' : '')
      + (window.MN ? MN.homeAlert() : '') + (CAN_EDIT ? '' : CRS.urgentHtml());
    const search = window.SX ? `<button type="button" class="sx-home" id="sxh">${ICON}<span>Найти в модулях, статьях и файлах…</span><span class="k">Ctrl K</span></button>` : '';
    let left, right;
    if (CAN_EDIT) {
      left = urgentCard(false) + summaryCard();
      right = actionsCard();
    } else {
      left = currentCard() + assignedCard();
      right = quickLoading() + newsLoading() + ratingCard(undefined);
    }
    m.innerHTML = `<div id="hm">${hero}${alerts}${search}<div class="hm-grid${CAN_EDIT ? ' ed' : ''}"><div class="hm-col">${left}</div><div class="hm-col">${right}</div></div></div>`;
    const root = $('#hm');
    root.addEventListener('click', ev => {
      const b = ev.target.closest('[data-hm]'); if (!b || !GO[b.dataset.hm]) return;
      GO[b.dataset.hm](b.dataset.v);
    });
    const sx = $('#sxh'); if (sx) sx.onclick = () => SX.openPalette();
    if (window.MN) MN.wireHome();
    wireAuth();
    const alive = () => tok === TOKEN && view === 'home' && !!$('#hm');

    if (CAN_EDIT) {
      const repaint = ready => { if (!alive()) return; setCard('hm-urgent', urgentCard(ready)); setCard('hm-sum', summaryCard()); setCard('hm-act', actionsCard()) };
      const now = Date.now(), fresh = now - lastSum > 30000, fp = now - lastPend > 20000;
      if (fp) lastPend = now;
      const jobs = [
        fp ? refreshPend() : null,
        window.MN && fp ? MN.refreshPend() : null,
        window.SX ? SX.warm() : null,
        CRS.loadSummary(fresh)
      ].map(p => Promise.resolve(p).catch(() => { }));
      if (fresh) lastSum = now;
      Promise.all(jobs).then(() => repaint(true));
    } else {
      if (window.SX) SX.warm().then(() => { if (alive()) { setCard('hm-quick', quickCard()); setCard('hm-news', newsCard()) } });
      if (window.RT) RT.standing().then(s => { if (alive()) setCard('hm-rate', ratingCard(s)) });
      else setCard('hm-rate', '<span id="hm-rate"></span>');
    }
  }

  window.HM = { render };
})();
