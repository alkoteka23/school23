/* =====================================================================
   НАСТАВНИЧЕСТВО — интерфейс
   Подключается из index.html. Данные и правила — в миграциях 17–32.

   Что внутри:
   0. Инструкции: окно для наставника («Принять» / «Решить позже») и для подопечного
   1. Профиль: приглашение стать наставником, «Ваш наставник», подопечные
      наставника, копилка баллов, бейджи, роль «Наставник» рядом с ролью
   2. Колокольчик: уведомления и кнопки «Подробнее»
   3. Панель «Наставничество» (руководитель, редактор): Активные, Заявки, Архив,
      Аналитика (сигналы), Настройки (настройки — только редактор)
   4. Отчёт «Эффективность наставников» (вкладка в «Отчётах»)
   Серверная часть: supabase_migration_17/18 и 32.
   ===================================================================== */
(function () {
  'use strict';

  const $ = (s, r) => (r || document).querySelector(s);
  const plural = (n, a, b, c) => {
    const k = Math.abs(n) % 100, j = k % 10;
    return k > 10 && k < 20 ? c : j === 1 ? a : j > 1 && j < 5 ? b : c;
  };
  const fd = d => d ? new Date(d).toLocaleDateString('ru-RU', { day: '2-digit', month: '2-digit', year: 'numeric' }) : '';
  const fs = d => d ? new Date(d).toLocaleDateString('ru-RU', { day: '2-digit', month: '2-digit' }) : '';
  /* ФИО у нас «Фамилия Имя»: в тексте уведомлений берём имя */
  const first = n => { const p = String(n || '').trim().split(/\s+/); return p[1] || p[0] || '' };
  const pct = (a, b) => b ? Math.round(a / b * 100) : 0;
  const nz = v => v == null ? '—' : v + '%';
  const nn = v => v == null ? '—' : v;

  let MYM = null, NOTES = null;                         /* подопечные и общий центр уведомлений */
  let NOTIF_CHANNEL = null;
  let APPS = null, SIG = null, ACT = null, ARC = null, SET = null, RPT = null, RPTERR = false;
  let MTAB = 'act', MPEND = 0, MSIG = 0, LOADERR = false;

  const REASON = {
    completed: 'завершено',
    removed: 'наставника сняли',
    admin: 'откреплён редактором',
    mentor_left: 'завершено досрочно',
    mentee_left: 'завершено досрочно'
  };

  const errText = e => {
    const s = (e && e.message) || '';
    if (/shop_mismatch/.test(s)) return 'Наставник и подопечный должны быть из одного магазина.';
    if (/no_capacity/.test(s)) return 'У наставника уже максимум подопечных.';
    if (/already_has_mentor/.test(s)) return 'У этого сотрудника уже есть наставник.';
    if (/not_mentor/.test(s)) return 'Этот сотрудник не является наставником.';
    if (/not_pending/.test(s)) return 'Заявка уже рассмотрена.';
    if (/self_review/.test(s)) return 'Нельзя рассматривать собственную заявку.';
    if (/course_not_passed/.test(s)) return 'Сначала нужно пройти курс по наставничеству.';
    if (/not_eligible/.test(s)) return 'Пока не выполнены условия для наставника.';
    if (/too_soon/.test(s)) return 'Вы уже просили помощи недавно. Наставник получил сообщение, попробуйте позже.';
    if (/no_mentor/.test(s)) return 'У вас сейчас нет наставника.';
    if (/reason_required/.test(s)) return 'Напишите причину (хотя бы несколько слов).';
    if (/not_found/.test(s)) return 'Запись не найдена: возможно, её уже изменили. Обновите страницу.';
    if (/already/.test(s)) return 'Это уже сделано.';
    if (/not_enabled/.test(s)) return 'Наставничество сейчас выключено.';
    if (/forbidden/.test(s)) return 'Недостаточно прав.';
    return 'Не удалось выполнить действие. Попробуйте ещё раз.';
  };

  /* Правила начисления баллов: один текст для профиля и отчёта */
  const matrixHtml = () => `<details class="mn-how"><summary>Как начисляются баллы наставнику</summary><div class="mn-mx">
    <p>Оцениваются три параметра: срок (от закрепления до сдачи последнего модуля), средний балл подопечного по модулям и среднее число попыток теста на модуль.</p>
    <ul>
      <li><strong>2 балла</strong>: срок до 2 месяцев, средний балл от 80%, не больше 2 попыток на модуль.</li>
      <li><strong>1 балл</strong>: срок 2–3 месяца при среднем балле от 80% и не больше 2 попыток; или срок до 2 месяцев, но попыток больше 2.</li>
      <li><strong>0 баллов</strong>: срок 3–4 месяца, средний балл ниже 70% или другие случаи.</li>
      <li><strong>Провал</strong>: срок больше 4 месяцев. Баллов нет, в профиле появляется флаг «Требует пересмотра статуса».</li>
    </ul>
    <p>После успешной сдачи выбранного в настройках модуля наставник получает баллы по матрице и бейдж «Наставник-год». Жетоны за наставничество не начисляются. Если подопечный сменил наставника, баллы за эту пару не начисляются.</p></div></details>`;

  /* ================= 0. ИНСТРУКЦИИ ================= */
  /* срок в тексте берётся из настроек (по умолчанию 60 дней = 2 месяца) */
  const termText = () => {
    const d = +(MENT && MENT.term_days) || 60;
    if (d % 30 === 0) { const k = d / 30; return k + ' ' + plural(k, 'месяц', 'месяца', 'месяцев') }
    return d + ' ' + plural(d, 'день', 'дня', 'дней');
  };

  const mentorGuide = () => `<div class="mn-guide">
    <h4>Что это значит</h4>
    <p>Вы — лидер, который передаёт опыт и помогает новому сотруднику стать частью команды. Это не только обязанность, но и возможность прокачать свои управленческие навыки.</p>
    <h4>Что вы получите</h4>
    <ul>
      <li><strong>Денежную премию:</strong> за успешное завершение адаптации стажёра (размер зависит от срока и его среднего балла).</li>
      <li><strong>Статус и признание:</strong> вы вносите прямой вклад в развитие магазина и растёте как руководитель.</li>
      <li><strong>Опыт управления:</strong> вы научитесь лучше понимать людей и передавать знания — это пригодится в карьере.</li>
    </ul>
    <h4>Что нужно делать</h4>
    <p>Ваша задача — не только общаться вживую, но и мониторить прогресс стажёра в личном кабинете.</p>
    <ul>
      <li><strong>Реагируйте на сигналы.</strong> Если стажёр завалил тест или давно не заходил — портал пришлёт уведомление. Не игнорируйте его: проверьте, в чём проблема, и помогите.</li>
      <li><strong>Соблюдайте сроки.</strong> Идеально — ${termText()}.</li>
    </ul></div>`;

  const menteeGuide = () => `<div class="mn-guide">
    <h4>Что это значит для вас</h4>
    <p>У вас есть личный эксперт, который поможет быстрее освоиться и начать работать уверенно. Это ваш шанс получить опыт от лучшего сотрудника магазина.</p>
    <h4>Что вы получите в итоге</h4>
    <ul>
      <li><strong>Быстрый старт:</strong> пройдёте адаптацию без стресса и лишних ошибок.</li>
      <li><strong>Реальные навыки:</strong> научитесь работать с кассой, товаром и клиентами так, как это делают лучшие.</li>
      <li><strong>Рост результативности:</strong> знания помогут быстрее выполнять планы и зарабатывать больше.</li>
    </ul>
    <h4>Что нужно делать</h4>
    <ul>
      <li><strong>Следите за сроками.</strong> У адаптации есть чёткий дедлайн (${termText()}). Это не формальность — от этого зависит ваша скорость выхода на плановые показатели.</li>
      <li><strong>Относитесь ответственно.</strong> Не откладывайте курсы на последний день. Проходите модули постепенно, чтобы не перегружать себя в конце.</li>
      <li><strong>Задавайте вопросы.</strong> Если что-то непонятно в теории или на практике — спрашивайте наставника вживую. Он рядом, чтобы помочь.</li>
    </ul></div>`;

  /* уведомление становится прочитанным (на экране сразу, на сервере — если есть миграция 28) */
  async function readNote(id) {
    const n = (NOTES || []).find(x => String(x.id) === String(id));
    if (!n || n.is_read) return;
    n.is_read = true;
    try { await sb.rpc('notifications_read_one', { p_id: n.id }) } catch (e) { }
    renderTop();
  }

  /* Окно для наставника: «Принять» ведёт дальше по готовому процессу (курс -> заявка),
     «Решить позже» просто закрывает окно: приглашение остаётся в уведомлениях и в профиле */
  function inviteDlg(noteId) {
    if (!MENT) return;
    const hint = !(MENT.course_module || MENT.course_program)
      ? 'Курс по наставничеству пока не настроен. Обратитесь к редактору.'
      : MENT.course_ok
        ? 'Курс по наставничеству уже пройден: после «Принять» заявка уйдёт редактору.'
        : 'После «Принять» откроется короткий курс по наставничеству. Когда вы его пройдёте, останется отправить заявку.';
    dlg('Ваша роль: Наставник', mentorGuide() + `<p class="ex">${hint}</p><div class="fmsg" id="mnm" role="status"></div>
      <div class="dact"><button type="button" class="btn" id="mnacc">Принять</button><button type="button" class="fbtn alt" id="mnlater">Решить позже</button></div>`, d => {
      $('#mnlater', d).onclick = () => d.close();
      $('#mnacc', d).onclick = async ev => {
        const msg = t => { $('#mnm', d).textContent = t };
        if (!MENT.course_module && !MENT.course_program) { msg('Курс по наставничеству пока недоступен. Обратитесь к редактору.'); return }
        ev.target.disabled = true;
        if (noteId) readNote(noteId);
        if (!MENT.course_ok) { d.close(); goCourse(); return }
        const r = await sb.rpc('mentor_apply');
        if (r.error) { msg(errText(r.error)); ev.target.disabled = false; await load(false); return }
        d.close();
        await load(false);
        if (view === 'notif') nview(); else if (view === 'prof') draw();
        alert('Заявка отправлена редактору. Решение придёт в уведомлениях.');
      };
    });
  }

  /* Окно для подопечного */
  function menteeInfoDlg(name) {
    dlg('Ваш наставник: ' + (name || ''), menteeGuide() + '<div class="dact"><button type="button" class="btn" id="mnok">Отлично!</button></div>',
      d => { $('#mnok', d).onclick = () => d.close() });
  }
  const menteeName = n => (MENT && MENT.mentor && MENT.mentor.name) || String((n && n.body) || '').split(' — ')[0] || '';

  /* ================= СТАТУС ТЕКУЩЕГО СОТРУДНИКА ================= */
  async function loadNotes() {
    try {
      const r = await sb.rpc('notifications_list');
      NOTES = r.error ? [] : (r.data || []);
    } catch (e) { NOTES = [] }
  }
  async function loadMentees() {
    try {
      const [a, b] = await Promise.all([sb.rpc('mentor_my_mentees'), sb.rpc('notifications_list')]);
      MYM = a.error ? [] : (a.data || []);
      NOTES = b.error ? [] : (b.data || []);
    } catch (e) { MYM = []; NOTES = [] }
  }

  /* Загрузка статуса. Курс по наставничеству скрыт от тех, кто ещё не дорос до него */
  async function load(withMentees) {
    if (!sb || !U) return;
    let st = null;
    try {
      const r = await sb.rpc('mentor_status');
      st = r.error ? { enabled: false, missing: true } : r.data;
    } catch (e) { st = { enabled: false } }
    MENT = st || { enabled: false };
    MENT.edit = !!CAN_EDIT;
    await loadNotes();
    if (!NOTIF_CHANNEL && sb && ME && ME.id && sb.channel) {
      NOTIF_CHANNEL = sb.channel('user-notifications-' + ME.id)
        .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'notifications', filter: 'recipient_id=eq.' + ME.id }, async () => {
          await loadNotes(); renderTop(); if (view === 'notif') nview(); if (window.LIVE) LIVE.notesChanged();
        }).subscribe();
    }
    setD(); buildP();
    if (withMentees && (MENT.is_mentor || +MENT.mentees > 0)) await loadMentees();
    renderTop();
  }

  async function onProf() {
    await load(true);
    if (view === 'prof') draw();
  }

  /* после теста: вдруг пройден курс, набран нужный уровень или завершено наставничество */
  function afterTest() {
    load(false).then(() => { if (view === 'prof') draw() });
  }

  const goCourse = () => {
    if ((window.CRS && CRS.on()) && MENT && MENT.course_program) { CRS.openMentorCourse(MENT.course_program); return }
    const d = D.find(x => String(x.id) === String(MENT && MENT.course_module));
    if (d) goModule(d.n); else alert('Курс по наставничеству пока недоступен. Обратитесь к администратору портала.');
  };

  /* ================= 1. ПРОФИЛЬ ================= */
  function menteeCard(x) {
    const p = pct(x.done, x.total), th = (MENT && MENT.notify_below) || 70;
    const need = (x.modules || []).filter(m => !m.done && m.attempts > 0 && m.best != null && m.best < th);
    return `<div class="q mn-m"><div class="mn-h"><b>${esc(x.name)}</b><span class="ex">${esc([x.job_title, x.shop].filter(Boolean).join(' · '))}</span></div>
      <div class="pbar" role="progressbar" aria-valuenow="${p}" aria-valuemin="0" aria-valuemax="100"><i style="width:${p}%"></i></div>
      <div class="ex">Пройдено модулей: ${x.done} из ${x.total} · средний балл: ${nz(x.avg)} · последняя активность: ${x.last_at ? fd(x.last_at) : 'ещё не начинал(а)'} · с вами с ${fs(x.since)}${MENT && MENT.term_days && x.since ? ' · срок до ' + fd(new Date(new Date(x.since).getTime() + MENT.term_days * 86400000)) : ''}</div>
      ${need.length ? `<div class="mn-warn">Нужна помощь: ${need.map(m => esc(m.id) + ' (' + m.best + '%)').join(', ')}</div>` : ''}
      <div class="fa" style="margin-top:8px"><button type="button" class="fbtn alt" data-md="${esc(x.id)}">Подробнее</button></div></div>`;
  }

  function mentorHtml() {
    const badges = (MENT.badges || []).map(b => `<span class="mn-badge">🏅 ${esc(b)}</span>`).join('');
    let h = `<div class="q mn-st mn-ok"><b>Вы наставник</b>
      <div class="ex">Подопечных сейчас: ${+MENT.mentees || 0}. Придёт уведомление (значок колокольчика вверху), если подопечный сдал тест ниже ${MENT.notify_below || 70}%${MENT.mentee_idle_days ? ' или не заходил на портал больше ' + MENT.mentee_idle_days + ' ' + plural(+MENT.mentee_idle_days, 'дня', 'дней', 'дней') : ''}.</div>
      <div class="mn-stats"><span><strong>${+MENT.points || 0}</strong> ${plural(+MENT.points || 0, 'балл', 'балла', 'баллов')} в копилке</span><span><strong>${+MENT.completed || 0}</strong> завершено</span></div>
      ${badges ? '<div class="mn-badges">' + badges + '</div>' : ''}
      ${MENT.flag ? '<div class="mn-warn">Требует пересмотра статуса: срок одного из наставничеств превысил 4 месяца. Руководитель рассмотрит ваш статус.</div>' : ''}
      ${matrixHtml()}</div>`;
    if (!MYM) h += '<div class="q">Загружаю подопечных…</div>';
    else if (!MYM.length) h += '<div class="empty">Пока подопечного нет. Как только редактор закрепит за вами нового сотрудника вашего магазина, вы получите уведомление, а он появится здесь.</div>';
    else h += MYM.map(menteeCard).join('');
    return h;
  }

  function menteeHtml() {
    return `<div class="q mn-st"><div class="mn-my"><div class="mn-ico" aria-hidden="true">🤝</div><div><b>Ваш наставник: ${esc(MENT.mentor.name)}</b>
      <div class="ex">${esc([MENT.mentor.job_title, MENT.mentor.shop].filter(Boolean).join(' · '))}${MENT.mentor.since ? ' · с ' + fs(MENT.mentor.since) : ''}</div>
      <div class="ex">Если что-то непонятно, обращайтесь к нему. Наставник видит ваш прогресс в обучении.</div></div></div>
      <div class="fa" style="margin-top:10px"><button type="button" class="fbtn alt" data-mn="guide">Подробнее</button></div></div>`;
  }

  function candidateHtml() {
    const a = MENT.app;
    if (a && a.status === 'pending')
      return `<div class="q mn-st"><b>Заявка на наставничество на рассмотрении</b><div class="ex">Подана ${fd(a.created_at)}. Решение придёт в уведомлениях.</div></div>`;
    let h = '';
    if (a && a.status === 'rejected')
      h += `<div class="q mn-st mn-no"><b>Заявка отклонена</b>${a.reason ? '<div>Причина: ' + esc(a.reason) + '</div>' : ''}<div class="ex">${fd(a.decided_at)}. Попробуйте подать заявку позже.</div></div>`;
    if (!MENT.eligible) return h;
    const hasCourse = !!(MENT.course_module || MENT.course_program), byProg = (window.CRS && CRS.on()) && MENT.course_program;
    const course = !hasCourse
      ? '<div class="ex">Курс по наставничеству пока не настроен. Обратитесь к редактору.</div>'
      : MENT.course_ok
        ? `<div class="ex">Курс по наставничеству пройден (${MENT.course_best}%). Осталось отправить заявку: нажмите «Подробнее» и «Принять».</div>`
        : byProg
          ? `<div class="ex">Курс по наставничеству доступен в разделе «Мои курсы», вкладка «Доступные». Средний результат по курсу не меньше ${MENT.course_min}%.</div>`
          : `<div class="ex">Нужно пройти короткий курс по наставничеству: теория и тест, не меньше ${MENT.course_min}%.</div>`;
    return h + `<div class="mn-ban"><img src="fox/cool.webp" alt=""><div><b>Вам предлагают стать наставником</b>
      <p>Хотите помочь новичкам? Вы достигли нужного уровня.</p>${course}
      <div class="fa" style="margin-top:10px"><button type="button" class="btn" data-mn="invite">Подробнее</button></div></div></div>`;
  }

  /* рядом с ролью в шапке профиля */
  const roleChip = () => (MENT && MENT.is_mentor) ? '<span class="mn-role">Наставник</span>' : '';

  function profBox() {
    if (!MENT || MENT.missing) return '';
    let h = '';
    if (MENT.mentor) h += menteeHtml();
    if (MENT.is_mentor || +MENT.mentees > 0) h += mentorHtml();
    else if (MENT.enabled) h += candidateHtml();
    return h ? '<h3 class="psec">Наставничество</h3>' + h : '';
  }

  function detailDlg(id) {
    const x = (MYM || []).find(y => String(y.id) === String(id));
    if (!x) return;
    const th = (MENT && MENT.notify_below) || 70;
    const rows = (x.modules || []).map(m => {
      const st = m.done ? 'Пройден' : m.attempts > 0 ? 'В процессе' : 'Не начат';
      const low = !m.done && m.attempts > 0 && m.best != null && m.best < th;
      return `<div class="hr"><div><b>${esc(m.id)} ${esc(m.title)}</b><span class="ex">${st}${m.attempts ? ' · попыток теста: ' + m.attempts : ''}</span></div>
        <div class="hs ${m.done ? 'ok' : low ? 'no' : ''}"><b>${m.best != null ? m.best + '%' : '—'}</b><span>${m.score != null ? 'итог ' + m.score + '%' : ''}</span></div></div>`;
    }).join('');
    dlg('Прогресс: ' + x.name, `<p class="ex" style="margin-top:0">${esc([x.job_title, x.shop].filter(Boolean).join(' · '))} · с вами с ${fd(x.since)}</p>
      <p>Пройдено модулей: <b>${x.done} из ${x.total}</b> · средний балл: <b>${nz(x.avg)}</b></p>
      ${rows ? '<div class="hl">' + rows + '</div>' : '<div class="empty">Для этого сотрудника пока нет обязательных модулей.</div>'}`);
  }

  /* окно с полем причины: общий шаблон */
  function reasonDlg(title, lead, label, required, btnText, onSend) {
    dlg(title, `<p style="margin-top:0">${lead}</p><label class="fl" for="mnr">${label}</label>
      <textarea id="mnr" rows="4" maxlength="500"></textarea><div class="fmsg" id="mnm" role="status"></div>
      <div class="fa"><button type="button" class="btn" id="mnok">${btnText}</button></div>`, d => {
      $('#mnok', d).onclick = async ev => {
        const v = $('#mnr', d).value.trim();
        if (required && v.length < 3) { $('#mnm', d).textContent = 'Напишите причину (хотя бы несколько слов).'; return }
        ev.target.disabled = true;
        const err = await onSend(v);
        if (err) { $('#mnm', d).textContent = err; ev.target.disabled = false; return }
        d.close();
      };
    });
  }

  function wireProf() {
    m.querySelectorAll('[data-mn]').forEach(b => b.onclick = () => {
      const a = b.dataset.mn;
      if (a === 'invite') inviteDlg(null);
      if (a === 'guide') menteeInfoDlg(menteeName());
    });
    m.querySelectorAll('[data-md]').forEach(b => b.onclick = () => detailDlg(b.dataset.md));
  }

  /* ================= 2. КОЛОКОЛЬЧИК ================= */
  const bell = () => {
    const show = !!U;
    const unread = (NOTES || []).filter(n => !n.is_read).length;
    return { show, n: unread };
  };

  function noteHtml(n) {
    const ico = { assignment: '📚', mentor_wait: '⏳', mentor_ready: '✅', mentor_ignore: '⚠️', deadline: '🗓️', mentorship: '🤝', mentorship_ended: '🎉',
      mentor_request: '👥', mentor_invite: '🤝', mentor_approved: '✅', mentor_rejected: '📝', mentor_assigned: '🤝', mentee_assigned: '🤝',
      mentee_idle: '⏰', mentor_idle: '⏰', mentor_done: '🎉', help: '🆘', article_published: '📰', article_revision: '✏️', article_rejected: '📝', finished: '🎉', ended: 'ℹ️', low_score: '⚠️' }[n.kind] || '🔔';
    const title = esc(n.title || 'Уведомление');
    const body = esc(n.body || '');
    /* «Начать»: только у уведомления о назначении и пока оно не прочитано */
    const start = n.kind === 'assignment' && (n.entity_type === 'module' || n.entity_type === 'program') && n.entity_id && !n.is_read
      ? `<div class="mn-nact"><button type="button" class="btn" data-mnstart="${esc(n.id)}">Начать</button></div>` : '';
    const art = n.entity_type === 'article' && n.entity_id && window.SX
      ? `<div class="mn-nact"><button type="button" class="btn" data-mnart="${esc(n.id)}">${n.kind === 'article_published' ? 'Открыть статью' : 'Открыть и исправить'}</button></div>` : '';
    const nb = (a, t) => `<div class="mn-nact"><button type="button" class="btn" data-mnb="${a}" data-id="${esc(n.id)}">${t}</button></div>`;
    let go2 = '';
    if (n.kind === 'mentor_invite' && MENT && MENT.eligible && !MENT.app) go2 = nb('invite', 'Подробнее');
    else if (n.kind === 'mentee_assigned') go2 = nb('guide', 'Подробнее');
    else if (n.kind === 'mentor_assigned') go2 = nb('prof', 'Открыть');
    else if ((n.kind === 'mentor_ready' || n.kind === 'mentor_done') && CAN_EDIT) go2 = nb('act', 'Открыть «Активные»');
    else if (n.kind === 'mentor_idle' && CAN_REP) go2 = nb('sig', 'Открыть «Аналитику»');
    else if (n.kind === 'mentor_request' && CAN_REP) go2 = nb('apps', 'Открыть «Заявки»');
    return `<div class="mn-note${n.is_read ? '' : ' new'}"><span class="mn-ni" aria-hidden="true">${ico}</span><div><strong>${title}</strong>${body ? `<div>${body}</div>` : ''}<div class="ex">${fdt(n.created_at)}</div>${start}${art}${go2}</div></div>`;
  }

  /* уведомление о статье: прочитано, открывается статья */
  async function openNoteArticle(id) {
    const n = (NOTES || []).find(x => String(x.id) === String(id));
    if (!n) return;
    n.is_read = true;
    try { await sb.rpc('notifications_read_one', { p_id: n.id }) } catch (e) { }
    renderTop();
    SX.goArticle(n.entity_id);
  }

  /* «Начать»: уведомление перестаёт быть новым, открывается назначенный курс (или отдельный модуль) */
  async function startNote(id) {
    const n = (NOTES || []).find(x => String(x.id) === String(id));
    if (!n) return;
    n.is_read = true;
    try { await sb.rpc('notifications_read_one', { p_id: n.id }) } catch (e) { /* миграция 28 не выполнена: на экране уже прочитано */ }
    renderTop();
    /* уведомление о курсе: открывается страница курса */
    if (n.entity_type === 'program') {
      if (window.CRS && CRS.openProgram) CRS.openProgram(n.entity_id); else nview();
      return;
    }
    const d = D.find(x => String(x.id) === String(n.entity_id) || String(code(x)) === String(n.entity_id));
    if (d && (!window.CRS || !CRS.openModuleById || !CRS.openModuleById(code(d)))) goModule(d.n);
    else if (!d) nview();
  }

  /* кнопки в уведомлениях */
  function noteAction(a, id) {
    const n = (NOTES || []).find(x => String(x.id) === String(id));
    if (a === 'invite') inviteDlg(id);
    else if (a === 'guide') { readNote(id).then(() => { if (view === 'notif') nview() }); menteeInfoDlg(menteeName(n)) }
    else if (a === 'prof') { readNote(id); goProf() }
    else if (a === 'act' || a === 'sig' || a === 'apps') { readNote(id); go(a) }
  }

  function goNotes() {
    view = 'notif'; renderTop(); nav(); draw(); window.scrollTo({ top: 0 });
    loadNotes().then(() => { if (view === 'notif') nview() });
  }

  function nview() {
    document.body.classList.remove('home');
    const unread = (NOTES || []).filter(n => !n.is_read).length;
    m.innerHTML = `<div class="pagehd"><img src="fox/look.webp" alt=""><h2>Уведомления</h2></div>` +
      (!NOTES ? '<div class="q">Загружаю…</div>'
        : !NOTES.length ? '<div class="empty">Уведомлений пока нет. Здесь будут сообщения о назначении модулей, сроках, наставничестве и других важных событиях.</div>'
          : `<div class="q mn-notes">${NOTES.map(noteHtml).join('')}</div>`
            + (unread ? '<div class="fa"><button type="button" class="btn" id="mnrd">Отметить все прочитанными</button></div>' : ''));
    m.querySelectorAll('[data-mnstart]').forEach(x => x.onclick = () => { x.disabled = true; startNote(x.dataset.mnstart) });
    m.querySelectorAll('[data-mnart]').forEach(x => x.onclick = () => openNoteArticle(x.dataset.mnart));
    m.querySelectorAll('[data-mnb]').forEach(x => x.onclick = () => noteAction(x.dataset.mnb, x.dataset.id));
    const b = $('#mnrd');
    if (b) b.onclick = async () => {
      b.disabled = true; await sb.rpc('notifications_read_all');
      (NOTES || []).forEach(n => { n.is_read = true }); renderTop(); nview();
    };
  }

  /* ---- напоминание на главной ---- */
  function homeAlert() {
    if (!MENT || !(+MENT.unread > 0)) return '';
    const n = +MENT.unread;
    return `<div class="q mn-st mn-alert" role="status"><span>🔔 Новых уведомлений о подопечных: <strong>${n}</strong>.</span> <button type="button" class="fbtn alt" data-mnh="1">Открыть</button></div>`;
  }
  function wireHome() { const b = $('[data-mnh]'); if (b) b.onclick = goNotes }

  /* ================= 3. ПАНЕЛЬ РЕДАКТОРА / РУКОВОДИТЕЛЯ ================= */
  const visible = () => !!(MENT && !MENT.missing && (MENT.enabled || CAN_EDIT) && CAN_REP);
  const pend = () => MPEND + MSIG;
  const counts = () => (CAN_REP ? { apps: MPEND, signals: MSIG } : { apps: 0, signals: 0 });

  function refreshPend() {
    if (!CAN_REP || !sb) return Promise.resolve();
    return sb.rpc('mentor_counts').then(r => {
      const d = (!r.error && r.data) || {}, a = +d.apps || 0, s = +d.signals || 0;
      if (a !== MPEND || s !== MSIG) { MPEND = a; MSIG = s; renderTop() }
    });
  }

  function go(tabName) {
    if (tabName) MTAB = tabName;
    view = 'mnt'; renderTop(); nav(); draw(); window.scrollTo({ top: 0 });
    loadTab();
  }

  function loadTab() {
    LOADERR = false;
    const done = () => { if (view === 'mnt') mview() };
    const call = (name, args, set, empty) => {
      sb.rpc(name, args).then(r => { if (r.error) { LOADERR = true; set(empty) } else set(r.data); done() });
    };
    if (MTAB === 'act') { ACT = null; call('mentor_active_data', undefined, v => { ACT = v || { items: [] } }, { items: [] }) }
    else if (MTAB === 'apps') { APPS = null; call('mentor_applications_list', { p_status: 'pending' }, v => { APPS = v || [] }, []) }
    else if (MTAB === 'arc') { ARC = null; call('mentor_archive', undefined, v => { ARC = v || [] }, []) }
    else if (MTAB === 'sig') { SIG = null; call('mentor_signals', undefined, v => { SIG = v || {} }, {}) }
    else if (MTAB === 'cfg') { SET = null; call('mentor_get_settings', undefined, v => { SET = v || {} }, {}) }
    refreshPend();
  }

  const failMsg = 'Не удалось загрузить данные. Проверьте, что в базе выполнены миграции 17, 18 и 32.';

  /* ---- Активные: пары «Наставник → Стажёр» ---- */
  const ACT_ST = { progress: ['в процессе', 'mn-s-prog'], overdue: ['просрочено', 'mn-s-over'], waiting: ['ждёт стажёра', 'mn-s-wait'] };

  function actCard(it) {
    const st = ACT_ST[it.status] || ACT_ST.progress, ed = !!CAN_EDIT;
    const tag = `<span class="mn-tag ${st[1]}">${st[0]}</span>`;
    const revokeBtn = ed ? `<button type="button" class="fbtn alt" data-rv="${esc(it.mentor_id)}" data-nm="${esc(it.mentor)}">Снять статус наставника</button>` : '';
    if (it.status === 'waiting') {
      const c = it.candidates || [];
      const assign = ed ? `<button type="button" class="btn" data-asg="${esc(it.mentor_id)}"${c.length ? '' : ' disabled'}>Назначить</button>` : '';
      return `<div class="q mn-act"><div class="mn-top"><div class="mn-pair"><strong>${esc(it.mentor)}</strong><span class="mn-arrow" aria-hidden="true">→</span><span class="ex">стажёр не назначен</span></div>${tag}</div>
        <div class="ex">${esc(it.shop || 'магазин не указан')}${it.since ? ' · наставник с ' + fd(it.since) : ''}</div>
        ${ed ? `<div class="fa">${assign}${revokeBtn}</div>` : ''}
        ${c.length ? `<div class="ex">Новых сотрудников в магазине: ${c.length}.</div>` : '<div class="ex">Кнопка «Назначить» станет активной, когда в магазине наставника появится новый сотрудник.</div>'}</div>`;
    }
    const p = pct(it.done, it.total);
    const late = it.status === 'overdue';
    return `<div class="q mn-act"><div class="mn-top"><div class="mn-pair"><strong>${esc(it.mentor)}</strong><span class="mn-arrow" aria-hidden="true">→</span><strong>${esc(it.mentee)}</strong></div>${tag}</div>
      <div class="ex">${esc([it.shop, it.mentee_job].filter(Boolean).join(' · '))} · с ${fd(it.since)} · срок до ${fd(it.deadline)}${late ? ' (истёк)' : ''}</div>
      <div class="pbar" role="progressbar" aria-valuenow="${p}" aria-valuemin="0" aria-valuemax="100"><i style="width:${p}%"></i></div>
      <div class="ex">Прогресс стажёра: ${nn(it.done)} из ${nn(it.total)} ${plural(+it.total || 0, 'модуля', 'модулей', 'модулей')} (${p}%) · средний балл: ${nz(it.avg)}</div>
      ${ed ? `<div class="fa"><button type="button" class="fbtn alt" data-cm="${esc(it.mentee_id)}" data-nm="${esc(it.mentee)}">Завершить наставничество</button>
        <button type="button" class="fbtn alt" data-un="${esc(it.mentee_id)}" data-nm="${esc(it.mentee)}">Открепить</button>${revokeBtn}</div>` : ''}</div>`;
  }

  function actHtml() {
    if (!ACT) return '<div class="q">Загружаю…</div>';
    if (LOADERR) return `<div class="q">${failMsg}</div>`;
    const items = ACT.items || [];
    if (!items.length) return '<div class="empty">Пока нет наставников и пар. Одобренные заявки появятся здесь.</div>';
    return items.map(actCard).join('');
  }

  /* «Назначить»: подопечный выбирается из нового персонала того же магазина */
  function assignDlg(uid) {
    const it = ((ACT && ACT.items) || []).find(x => x.status === 'waiting' && String(x.mentor_id) === String(uid));
    if (!it || !(it.candidates || []).length) return;
    dlg('Назначить подопечного', `<p style="margin-top:0">Наставник <strong>${esc(it.mentor)}</strong>, магазин: <strong>${esc(it.shop || 'не указан')}</strong>. Выберите нового сотрудника из этого же магазина.</p>
      <label class="fl" for="mno">Новый сотрудник</label><select id="mno">${it.candidates.map(n => `<option value="${esc(n.id)}">${esc(n.name)}${n.job_title ? ' · ' + esc(n.job_title) : ''}</option>`).join('')}</select>
      <div class="fmsg" id="mnm" role="status"></div>
      <div class="dact"><button type="button" class="btn" id="mnok">Назначить</button></div>`, dd => {
      $('#mnok', dd).onclick = async ev => {
        ev.target.disabled = true;
        const a = await sb.rpc('mentor_assign', { p_mentee: $('#mno', dd).value, p_mentor: uid });
        if (a.error) { $('#mnm', dd).textContent = errText(a.error); ev.target.disabled = false; return }
        dd.close(); loadTab();
      };
    });
  }

  function wireAct() {
    m.querySelectorAll('[data-asg]').forEach(b => b.onclick = () => assignDlg(b.dataset.asg));
    m.querySelectorAll('[data-rv]').forEach(b => b.onclick = () => revoke(b.dataset.rv, b.dataset.nm));
    m.querySelectorAll('[data-un]').forEach(b => b.onclick = async () => {
      if (!confirm('Открепить ' + b.dataset.nm + ' от наставника? Это для ошибочного закрепления: баллы не начисляются, на наставника это не влияет.')) return;
      const r = await sb.rpc('mentor_unassign', { p_mentee: b.dataset.un });
      if (r.error) { alert(errText(r.error)); return }
      loadTab();
    });
    m.querySelectorAll('[data-cm]').forEach(b => b.onclick = async () => {
      if (!confirm('Завершить наставничество для ' + b.dataset.nm + '? Наставнику начислятся баллы по текущим результатам подопечного, пара уйдёт в архив.')) return;
      b.disabled = true;
      const r = await sb.rpc('mentor_complete', { p_mentee: b.dataset.cm });
      if (r.error) { alert(errText(r.error)); b.disabled = false; return }
      const d = r.data || {};
      alert('Наставничество завершено. ' + (d.failed ? 'Срок превысил 4 месяца: баллов нет, статус наставника отмечен для пересмотра.' : 'Баллов наставнику: ' + (d.points || 0) + '.'));
      loadTab();
    });
  }

  async function revoke(id, nm) {
    if (!confirm('Снять статус наставника с ' + nm + '? Если у него есть подопечный, он будет откреплён и останется без наставника.')) return;
    const r = await sb.rpc('mentor_revoke', { p_user: id, p_reason: '' });
    if (r.error) { alert(errText(r.error)); return }
    loadTab();
  }

  /* ---- Заявки (очередь): только ожидающие решения ---- */
  function appCard(a) {
    const stat = `пройдено ${a.modules_done} ${plural(a.modules_done, 'модуль', 'модуля', 'модулей')}, средний балл ${nz(a.avg_score)}, курс по наставничеству: ${nz(a.course_percent)}`;
    return `<div class="q mn-app"><strong>${esc(a.full_name)}</strong>
      <div class="ex">хочет быть наставником, ${esc(a.shop || 'магазин не указан')}</div>
      <div class="ex">${esc(a.job_title ? a.job_title + ' · ' : '')}${stat} · заявка от ${fd(a.created_at)}</div>
      <div class="fa"><button type="button" class="btn" data-ok="${a.id}">Одобрить</button><button type="button" class="fbtn alt" data-no="${a.id}">Отклонить</button></div></div>`;
  }

  function appsHtml() {
    if (!APPS) return '<div class="q">Загружаю…</div>';
    if (LOADERR) return `<div class="q">${failMsg}</div>`;
    if (!APPS.length) return '<div class="empty">Новых заявок нет.</div>';
    return APPS.map(appCard).join('');
  }

  function rejectDlg(id) {
    reasonDlg('Отклонить заявку', 'Сотрудник получит уведомление с просьбой попробовать позже. Причину (если напишете) он увидит в уведомлении и в профиле.',
      'Причина (необязательно)', false, 'Отклонить заявку', async v => {
        const r = await sb.rpc('mentor_decide', { p_id: id, p_approve: false, p_reason: v });
        if (r.error) return errText(r.error);
        loadTab();
      });
  }

  function wireApps() {
    m.querySelectorAll('[data-ok]').forEach(b => b.onclick = async () => {
      if (!confirm('Одобрить заявку? Сотрудник станет наставником и появится на вкладке «Активные» как ожидающий стажёра.')) return;
      b.disabled = true;
      const r = await sb.rpc('mentor_decide', { p_id: +b.dataset.ok, p_approve: true, p_reason: '' });
      if (r.error) { alert(errText(r.error)); b.disabled = false; return }
      loadTab();
    });
    m.querySelectorAll('[data-no]').forEach(b => b.onclick = () => rejectDlg(+b.dataset.no));
  }

  /* ---- Архив: завершённые пары таблицей ---- */
  function arcHtml() {
    if (!ARC) return '<div class="q">Загружаю…</div>';
    if (LOADERR) return `<div class="q">${failMsg}</div>`;
    if (!ARC.length) return '<div class="empty">Архив пуст. Завершённые пары появятся здесь.</div>';
    return `<div class="mn-scroll"><table class="mn-tbl"><thead><tr><th>Наставник</th><th>Стажёр</th><th>Магазин</th><th>Период</th><th>Срок, дн.</th><th>Средний балл стажёра</th><th>Баллы наставника</th><th>Итог</th></tr></thead><tbody>`
      + ARC.map(a => {
        const r = a.result || {}, done = a.reason === 'completed';
        const pts = done ? `<strong>${nn(a.points)}</strong>${r.failed ? '<div class="mn-warn">срок больше 4 месяцев</div>' : ''}` : '—';
        return `<tr><td><strong>${esc(a.mentor)}</strong></td><td>${esc(a.mentee)}</td><td>${esc(a.shop || '')}</td><td>${fd(a.assigned_at)} — ${fd(a.ended_at)}</td>
          <td>${done ? nn(r.term_days) : '—'}</td><td>${done ? nz(r.avg) : '—'}</td><td>${pts}</td><td>${esc(REASON[a.reason] || '')}${!done && a.note ? '<div class="ex">' + esc(a.note) + '</div>' : ''}</td></tr>`;
      }).join('') + '</tbody></table></div>';
  }

  /* ---- Аналитика (сигналы): таблица ---- */
  const SIG_T = {
    mentee_idle: 'Стажёр не заходит', mentor_idle: 'Наставник не заходит', overdue: 'Просрочено',
    low_score: 'Низкий результат теста', flag: 'Пересмотр статуса'
  };

  function sigHtml() {
    if (!SIG) return '<div class="q">Загружаю…</div>';
    if (LOADERR) return `<div class="q">${failMsg}</div>`;
    const rows = SIG.rows || [];
    if (!rows.length) return '<div class="empty">Сигналов нет: все наставничества идут по плану.</div>';
    const what = r => {
      if (r.kind === 'mentee_idle' || r.kind === 'mentor_idle') return `не заходил на портал ${nn(r.days)} дн. (с ${fd(r.at)})`;
      if (r.kind === 'overdue') return `срок ${nn(r.term)} дн. истёк ${nn(r.days)} дн. назад`;
      if (r.kind === 'low_score') return `модуль ${esc(r.module)}${r.module_title ? ' «' + esc(r.module_title) + '»' : ''}: ${nn(r.percent)}%`;
      return `срок наставничества ${nn(r.term_days)} дн. (больше 4 месяцев), баллы не начислены`;
    };
    const actions = r => (r.kind === 'flag' && CAN_EDIT)
      ? `<div class="fa" style="margin:0"><button type="button" class="fbtn alt" data-fc="${r.id}">Оставить статус</button><button type="button" class="fbtn alt" data-fr="${esc(r.user_id)}" data-nm="${esc(r.mentor)}">Снять статус</button></div>` : '';
    return `<div class="mn-scroll"><table class="mn-tbl mn-wrap"><thead><tr><th>Сигнал</th><th>Наставник</th><th>Стажёр</th><th>Магазин</th><th>Что произошло</th><th>Дата</th><th></th></tr></thead><tbody>`
      + rows.map(r => `<tr><td><strong>${SIG_T[r.kind] || ''}</strong></td><td>${esc(r.mentor || '')}</td><td>${esc(r.mentee || '—')}</td><td>${esc(r.shop || '')}</td><td>${what(r)}</td><td>${fd(r.at)}</td><td>${actions(r)}</td></tr>`).join('')
      + '</tbody></table></div>';
  }

  function wireSig() {
    m.querySelectorAll('[data-fc]').forEach(b => b.onclick = async () => {
      const r = await sb.rpc('mentor_flag_clear', { p_id: +b.dataset.fc });
      if (r.error) { alert(errText(r.error)); return }
      loadTab();
    });
    m.querySelectorAll('[data-fr]').forEach(b => b.onclick = () => revoke(b.dataset.fr, b.dataset.nm));
  }

  /* ---- Настройки ---- */
  function cfgHtml() {
    if (!SET) return '<div class="q">Загружаю…</div>';
    if (LOADERR) return `<div class="q">${failMsg}</div>`;
    const mods = (MODS || []).filter(x => x && x.id).slice().sort((a, b) => cmpCode(String(a.id), String(b.id)));
    const byCourse = (window.CRS && CRS.on()), progs = byCourse ? CRS.programs() : [];
    const num = (id, label, v, min, max, hint) => `<label class="fl" for="${id}">${label}</label><input id="${id}" type="number" min="${min}" max="${max}" value="${esc(v == null ? '' : v)}" style="max-width:140px">${hint ? '<div class="ex">' + hint + '</div>' : ''}`;
    return `<div class="q mn-form"><label class="mn-chk"><input type="checkbox" id="mc-en"${SET.enabled ? ' checked' : ''}> Наставничество включено</label>
      <div class="ex">Пока выключено, сотрудники не получают приглашений и не видят курса.</div>
      <h3 class="psec">Кто может стать наставником</h3>
      ${byCourse ? `<label class="fl" for="mc-up">Приглашение приходит после прохождения курса</label>
      <select id="mc-up"><option value="">— не выбран —</option>${progs.map(x => `<option value="${x.id}"${String(SET.unlock_program || '') === String(x.id) ? ' selected' : ''}>${esc(x.title)}</option>`).join('')}</select>
      <div class="ex">Сотрудник, прошедший этот курс, получает уведомление-приглашение, а курс по наставничеству появляется у него в «Мои курсы» → «Доступные».</div>
      ${num('mc-ma', 'Минимальный средний результат по курсу, %', SET.min_avg, 0, 100)}` : `<label class="fl" for="mc-sec">Раздел, по которому считаем успехи</label>
      <select id="mc-sec">${ROLES.map(r => `<option value="${r.id}"${SET.section === r.id ? ' selected' : ''}>${esc(r.t)}</option>`).join('')}</select>
      ${num('mc-mm', 'Сколько модулей нужно пройти', SET.min_modules, 1, 100)}
      ${num('mc-ma', 'Минимальный средний балл, %', SET.min_avg, 0, 100)}`}
      <label class="fl" for="mc-ti">Должность содержит (необязательно)</label><input id="mc-ti" maxlength="80" value="${esc(SET.candidate_title || '')}" placeholder="например: администратор">
      <div class="ex">Если поле пустое, подходит любая должность.</div>
      <h3 class="psec">Курс по наставничеству</h3>
      ${byCourse ? `<label class="fl" for="mc-cr">Курс по наставничеству</label>
      <select id="mc-cr"><option value="">— не выбран —</option>${progs.map(x => `<option value="${x.id}"${String(SET.course_program || '') === String(x.id) ? ' selected' : ''}>${esc(x.title)}${x.published ? '' : ' (черновик)'}</option>`).join('')}</select>
      <div class="ex">Создайте обычный курс в «Управлении курсами» и опубликуйте его. После сохранения он станет доступным для записи и откроется только тем, кто прошёл курс выше.</div>
      ${num('mc-cp', 'Минимальный средний результат по курсу наставничества, %', SET.course_min_percent, 0, 100)}` : `<label class="fl" for="mc-cm">Модуль с курсом</label>
      <select id="mc-cm"><option value="">— не выбран —</option>${mods.map(x => `<option value="${esc(x.id)}"${String(SET.course_module) === String(x.id) ? ' selected' : ''}>${esc(x.id)} ${esc(x.title)}</option>`).join('')}</select>
      <div class="ex">Создайте обычный модуль (теория и тест) в разделе, который вы выбрали выше. Не скрывайте его: показ нужным людям портал берёт на себя.</div>
      ${num('mc-cp', 'Минимальный балл за тест курса, %', SET.course_min_percent, 0, 100)}`}
      <h3 class="psec">Сроки и сигналы</h3>
      ${num('mc-td', 'Срок наставничества, дней', SET.term_days, 14, 365, 'Идеально — 60 дней (2 месяца). Когда срок истекает, пара получает статус «просрочено» и попадает в «Аналитику». Срок указан и в инструкциях для наставника и стажёра.')}
      ${num('mc-ei', 'Стажёр не заходил на портал, дней', SET.mentee_idle_days, 1, 60, 'Наставнику придёт уведомление.')}
      ${num('mc-mi', 'Наставник не заходил на портал, дней', SET.mentor_idle_days, 1, 90, 'Редактору придёт уведомление.')}
      ${num('mc-nb', 'Сообщать наставнику, если стажёр сдал тест ниже, %', SET.notify_below, 1, 100)}
      ${num('mc-nd', 'Новый сотрудник считается стажёром, дней после первого входа в портал', SET.newbie_days, 1, 365, 'Только таких сотрудников можно закрепить за наставником.')}
      <h3 class="psec">Завершение и баллы</h3>
      ${byCourse ? `<label class="fl" for="mc-fp">Курс, прохождение которого завершает наставничество</label>
      <select id="mc-fp"><option value="">— не выбран —</option>${progs.map(x => `<option value="${x.id}"${String(SET.completion_program || '') === String(x.id) ? ' selected' : ''}>${esc(x.title)}${x.published ? '' : ' (черновик)'}</option>`).join('')}</select>
      <div class="ex">Когда стажёр пройдёт этот курс целиком, наставничество завершится автоматически, а наставнику будут начислены баллы.</div>` : `<label class="fl" for="mc-fm">Модуль, успешная сдача которого завершает наставничество</label>
      <select id="mc-fm"><option value="">— не выбран —</option>${mods.map(x => `<option value="${esc(x.id)}"${String(SET.completion_module || '') === String(x.id) ? ' selected' : ''}>${esc(x.id)} ${esc(x.title)}</option>`).join('')}</select>
      <div class="ex">После успешной сдачи этого модуля наставничество завершится автоматически, а наставнику будут начислены баллы.</div>`}
      ${matrixHtml()}
      <div class="fmsg" id="mc-msg" role="status"></div>
      <div class="fa"><button type="button" class="btn" id="mc-save">Сохранить настройки</button></div></div>`;
  }

  function wireCfg() {
    const b = $('#mc-save'); if (!b) return;
    const byCourse = (window.CRS && CRS.on());
    b.onclick = async () => {
      const g = id => $('#' + id).value, msg = $('#mc-msg');
      const p = {
        enabled: $('#mc-en').checked, section: byCourse ? SET.section : g('mc-sec'), candidate_title: g('mc-ti').trim(),
        min_modules: byCourse ? SET.min_modules : +g('mc-mm'), min_avg: +g('mc-ma'), course_module: byCourse ? '' : g('mc-cm'),
        course_program: byCourse ? g('mc-cr') : '', unlock_program: byCourse ? g('mc-up') : '',
        course_min_percent: +g('mc-cp'), notify_below: +g('mc-nb'), newbie_days: +g('mc-nd'),
        term_days: +g('mc-td'), mentee_idle_days: +g('mc-ei'), mentor_idle_days: +g('mc-mi'),
        completion_module: byCourse ? '' : g('mc-fm'), completion_program: byCourse ? g('mc-fp') : ''
      };
      if (p.enabled && !p.course_module && !p.course_program && !confirm('Курс по наставничеству не выбран: сотрудники не смогут подать заявку. Сохранить так?')) return;
      if (p.enabled && !p.completion_module && !p.completion_program && !confirm((byCourse ? 'Курс' : 'Модуль') + ' завершения наставничества не выбран: автоматическое завершение работать не будет. Сохранить так?')) return;
      b.disabled = true; msg.textContent = 'Сохраняю…';
      const r = await sb.rpc('mentor_set_settings', { p });
      b.disabled = false;
      if (r.error) { msg.textContent = /check|violates|invalid/i.test(r.error.message || '') ? 'Проверьте значения: числа вне допустимых пределов.' : errText(r.error); return }
      msg.textContent = 'Сохранено.'; Object.assign(SET, p);
      await load(false); if (view === 'mnt') renderTop();
    };
  }

  function mview() {
    document.body.classList.remove('home');
    const tabs = [['act', 'Активные'], ['apps', 'Заявки' + (MPEND ? ' (' + MPEND + ')' : '')], ['arc', 'Архив'], ['sig', 'Аналитика' + (MSIG ? ' (' + MSIG + ')' : '')]];
    if (CAN_EDIT) tabs.push(['cfg', 'Настройки']);
    if (!tabs.some(t => t[0] === MTAB)) MTAB = 'act';
    const body = { act: actHtml, apps: appsHtml, arc: arcHtml, sig: sigHtml, cfg: cfgHtml }[MTAB]();
    m.innerHTML = `<div class="pagehd"><img src="fox/look.webp" alt=""><h2>Наставничество</h2></div>
      <div class="tabs" role="tablist">${tabs.map(t => `<button type="button" role="tab" aria-selected="${MTAB === t[0]}" data-mt="${t[0]}">${t[1]}</button>`).join('')}</div>${body}`;
    m.querySelectorAll('[data-mt]').forEach(b => b.onclick = () => { MTAB = b.dataset.mt; mview(); loadTab() });
    ({ act: wireAct, apps: wireApps, arc: () => 0, sig: wireSig, cfg: wireCfg }[MTAB])();
  }

  /* ================= 4. ОТЧЁТ «ЭФФЕКТИВНОСТЬ НАСТАВНИКОВ» ================= */
  function repView() {
    document.body.classList.remove('home');
    const head = `<div class="pagehd"><img src="fox/info.webp" alt=""><h2>Отчёты по обучению</h2></div><div class="tabs" role="tablist">${repTabs()}</div>`;
    const wire = () => m.querySelectorAll('[data-rm]').forEach(b => b.onclick = () => { repMode = b.dataset.rm; draw() });
    if (RPT === null && !RPTERR) {
      m.innerHTML = head + '<div class="q">Загружаю…</div>'; wire();
      sb.rpc('mentor_report').then(r => { if (r.error) { RPTERR = true; RPT = {} } else RPT = r.data; if (view === 'rep' && repMode === 'mnt') repView() });
      return;
    }
    if (RPTERR) { m.innerHTML = head + `<div class="q">${failMsg}</div>`; wire(); return }
    const rows = RPT.mentors || [], mt = RPT.mentees || [], b = RPT.baseline || {};
    const medal = ['🥇', '🥈', '🥉'];
    const bar = v => `<span class="mn-bar"><i style="width:${Math.max(0, Math.min(100, +v || 0))}%"></i></span>${nz(v)}`;
    const base = b && b.n ? `<div class="q mn-base">Для сравнения: новички без наставника за последние ${RPT.newbie_days} дн. (${b.n} чел.): средний балл ${nz(b.avg)}, прогресс ${nz(b.progress)}.</div>` : '';
    let h = head;
    h += '<p class="ex" style="margin:0 0 8px">Сводка по наставникам: места по баллам копилки, затем по среднему баллу подопечных. Если модули пройдены не с первой попытки, растёт число попыток на модуль и итоговые баллы наставника снижаются. «Сигналы» — сколько раз наставник получал уведомление о низком результате или просьбе о помощи.</p>' + matrixHtml();
    if (!rows.length) return (m.innerHTML = h + '<div class="empty">Пока нет закреплённых подопечных. Отчёт появится, когда наставникам назначат новичков.</div>' + base, wire());
    h += `<div class="mn-scroll"><table class="mn-tbl"><thead><tr><th>#</th><th>Наставник</th><th>Подопечных</th><th>Завершено</th><th>Баллы</th><th>Средний балл</th><th>Попыток на модуль</th><th>С первой попытки</th><th>Срок, дн.</th><th>Сигналы</th></tr></thead><tbody>`
      + rows.map((r, i) => `<tr><td>${medal[i] || i + 1}</td><td><strong>${esc(r.mentor)}</strong>${r.flag ? '<div class="mn-warn">Требует пересмотра статуса</div>' : ''}</td><td>${r.active}</td><td>${r.completed}</td><td><strong>${r.points}</strong></td><td>${bar(r.avg)}</td><td>${nn(r.attempts)}</td><td>${nz(r.first_try)}</td><td>${nn(r.term_days)}</td><td>${r.alerts || 0}</td></tr>`).join('')
      + '</tbody></table></div>' + base;
    h += '<h3 class="psec">Подопечные</h3><div class="mn-scroll"><table class="mn-tbl"><thead><tr><th>Подопечный</th><th>Наставник</th><th>Статус</th><th>Модулей</th><th>Средний балл</th><th>Попыток на модуль</th><th>Баллы</th></tr></thead><tbody>'
      + mt.slice().sort((a, b2) => String(a.mentor).localeCompare(String(b2.mentor)) || String(a.mentee).localeCompare(String(b2.mentee)))
        .map(x => `<tr><td><strong>${esc(x.mentee)}</strong><div class="ex">${esc(x.shop || '')}</div></td><td>${esc(x.mentor)}</td><td>${x.status === 'completed' ? 'Завершено' + (x.term_days != null ? ' за ' + x.term_days + ' дн.' : '') : 'Идёт'}</td><td>${nn(x.done)} из ${nn(x.total)}</td><td>${nz(x.avg)}</td><td>${nn(x.attempts)}</td><td>${x.status === 'completed' ? nn(x.points) : '—'}</td></tr>`).join('')
      + '</tbody></table></div>';
    m.innerHTML = h; wire();
  }
  const resetReport = () => { RPT = null; RPTERR = false };

  window.MN = { unread: () => (NOTES || []).filter(n => !n.is_read), sig: () => JSON.stringify([MENT, (NOTES || []).map(n => n.id + ':' + n.is_read)]), load, onProf, afterTest, profBox, roleChip, wireProf, homeAlert, wireHome, visible, pend, counts, refreshPend, go, mview, repView, resetReport, bell, goNotes, nview };
})();
