/* =====================================================================
   КОНСТРУКТОР МОДУЛЯ (страница для редактора)
   Открывается из «Управление курсами» → «Конструктор программ»:
   кнопка «＋ Создать модуль» или «Редактировать» у модуля курса.

   Вкладки:
   1. Настройки — номер, название, статус, «сначала нужно пройти»
   2. Теория    — загрузка файлов (PDF, Word, Excel, видео, картинки…)
   3. Тест      — загрузка таблицы Excel/CSV, настройки теста и правка вопросов
   4. Кейсы     — ситуации, критерии оценки, минимальная длина ответа

   Прежний «режим редактора» убран. Здесь переиспользованы готовые части портала
   (загрузка файлов, тесты, окно кейса), они работают, пока открыта эта страница.
   Подключается из index.html после js/courses.js.
   ===================================================================== */
(function () {
  'use strict';

  const S = { code: null, isNew: false, tab: 'set', f: null, busy: false, msg: '' };
  const $ = (s, r) => (r || document).querySelector(s);
  const pl = (n, a, b, c) => { const k = Math.abs(n) % 100, j = k % 10; return k > 10 && k < 20 ? c : j === 1 ? a : j > 1 && j < 5 ? b : c };
  const CODE_RE = /^\d{1,3}(\.\d{1,3}){0,2}$/;
  const curMod = () => (S.code ? D.find(d => code(d) === S.code) : null);

  /* предлагаем следующий свободный номер: после последнего модуля курса или новый раздел */
  function nextCode() {
    const mine = (window.CRS ? CRS.draftMods() : []).filter(Boolean);
    const taken = c => D.some(d => code(d) === c);
    let c;
    if (mine.length) {
      const last = mine.slice().sort(cmpCode).pop().split('.');
      last[last.length - 1] = String((+last[last.length - 1] || 0) + 1);
      c = last.join('.');
    } else {
      const top = Math.max(0, ...D.map(d => parseInt(code(d), 10) || 0));
      c = (top + 1) + '.1';
    }
    while (taken(c)) { const q = c.split('.'); q[q.length - 1] = String((+q[q.length - 1] || 0) + 1); c = q.join('.') }
    return c;
  }

  const counts = d => {
    const c = code(d);
    return {
      th: FILES.filter(f => String(f.module) === c && fok(f) && !isImg(f)).length,
      t: TESTS.filter(x => String(x.module) === c && Array.isArray(x.q) && x.q.length).length,
      k: (d.k || []).length
    };
  };

  /* ---------- вход и выход ---------- */
  function open(c, o) {
    if (!CAN_EDIT) return;
    const d = c ? D.find(x => code(x) === String(c)) : null;
    if (c && !d) return;
    S.isNew = !d; S.code = d ? code(d) : null; S.tab = (o && o.tab) || 'set'; S.msg = '';
    S.f = d ? { code: d.cd, title: d.ttl, hidden: !!d.hid, req: (d.req || []).map(String) }
      : { code: nextCode(), title: '', hidden: true, req: [] };
    setPin('editor'); view = 'mb';
    renderTop(); nav(); draw(); window.scrollTo({ top: 0 });
    loadFiles(); loadTests();
  }
  function back() {
    setPin(''); S.code = null;
    if (window.CRS) CRS.goManage('build'); else goHome();
  }

  /* ---------- сохранение настроек ---------- */
  const readForm = () => {
    if (!$('#mb-t')) return;
    S.f.title = $('#mb-t').value; S.f.hidden = $('#mb-h').value === '1';
    if ($('#mb-c')) S.f.code = $('#mb-c').value;
    S.f.req = [...document.querySelectorAll('#mb-req input:checked')].map(x => x.value);
  };
  const check = () => {
    const f = S.f, cd = String(f.code || '').trim(), ti = String(f.title || '').trim();
    if (S.isNew && !CODE_RE.test(cd)) return 'Номер — цифры через точку, например 3.1.';
    if (S.isNew && D.some(x => code(x) === cd)) return 'Модуль с номером ' + cd + ' уже есть.';
    if (!ti) return 'Введите название модуля.';
    return '';
  };
  /* сохраняет модуль; для нового создаёт черновик и добавляет его в программу, которую правит редактор */
  async function saveMod() {
    readForm();
    const er = check(); if (er) { S.msg = er; return false }
    const f = S.f, d = curMod();
    S.busy = true; S.msg = 'Сохраняю…'; paintMsg();
    const role = ROLES.some(r => r.id == R) ? R : ROLES[0].id;
    const o = S.isNew
      ? { action: 'module_save', code: f.code.trim(), title: f.title.trim(), role, hidden: f.hidden, requires: f.req }
      : { action: 'module_save', id: d.id, title: f.title.trim(), role: d.role, hidden: f.hidden, requires: f.req };
    const j = await api(o);
    S.busy = false;
    if (!j.ok) { S.msg = j.error === 'dup' ? 'Модуль с таким номером уже есть.' : 'Не удалось сохранить. Проверьте связь и обновите страницу.'; return false }
    MODS = up(MODS, j.module); ls.s('sb_m', MODS);
    setD(j.module.code + ' ' + j.module.title);
    if (S.isNew) { S.isNew = false; S.code = String(j.module.code); if (window.CRS) CRS.addToDraft(S.code) }
    S.f = { code: String(j.module.code), title: j.module.title, hidden: !!j.module.hidden, req: (j.module.requires || []).map(String) };
    S.msg = '';
    return true;
  }
  async function delMod() {
    const d = curMod(); if (!d) return;
    if (!confirm('Удалить модуль «' + d.n + '»?\nОн пропадёт из всех курсов. Материалы, тесты и разделы останутся в таблице.')) return;
    const j = await api({ action: 'module_delete', id: d.id });
    if (!j.ok) { alert('Не удалось удалить модуль.'); return }
    MODS = MODS.filter(x => String(x.id) !== String(d.id)); ls.s('sb_m', MODS);
    if (window.CRS) CRS.dropFromDraft(S.code);
    setD(null); back();
  }
  const paintMsg = () => { const n = $('#mb-m'); if (n) n.textContent = S.msg };

  /* вкладки «Теория / Тест / Кейсы» нужны уже созданному модулю: новый сохраняем черновиком */
  async function goTab(tab) {
    if (tab !== 'set' && S.isNew) {
      readForm();
      const ok = await saveMod();
      if (!ok) { S.tab = 'set'; draw(); return }
    } else readForm();
    S.tab = tab; S.msg = ''; draw();
    if (tab === 'th') loadFiles();
    if (tab === 't') loadTests();
  }

  /* ---------- вкладки ---------- */
  function tabSettings(box, d) {
    const f = S.f, cnt = d ? counts(d) : { th: 0, t: 0, k: 0 };
    const others = D.filter(x => x.page && (!d || x.id !== d.id)).sort((a, b) => cmpCode(code(a), code(b)));
    const row = (ic, lbl, n, tab, hint) => `<div class="mb-st${n ? ' ok' : ''}"><span class="mb-ic" aria-hidden="true">${n ? '✓' : '·'}</span><div><b>${lbl}</b><span class="ex">${n ? hint(n) : 'пока ничего нет'}</span></div><button type="button" class="fbtn alt" data-mbgo="${tab}">${n ? 'Открыть' : 'Добавить'}</button></div>`;
    box.innerHTML = `<div class="mb-grid">
      <section class="q fm mb-card"><h3>Основные настройки</h3>
        <div class="mb-two"><label class="fl">Номер модуля<input id="mb-c" maxlength="12" placeholder="например, 3.1"${S.isNew ? '' : ' disabled'}></label>
        <label class="fl">Название<input id="mb-t" maxlength="100" placeholder="например, Работа с жалобами"></label></div>
        <label class="fl">Статус<select id="mb-h"><option value="1">Черновик: сотрудники не видят</option><option value="0">Опубликован</option></select></label>
        <div class="fl"><b>Сначала нужно пройти (по желанию)</b>
          <div class="mb-req" id="mb-req">${others.map(x => `<label class="pb-chk"><input type="checkbox" value="${esc(code(x))}"${f.req.includes(code(x)) ? ' checked' : ''}> Модуль ${esc(code(x))}: ${esc(x.ttl)}</label>`).join('') || '<span class="ex">Других модулей пока нет.</span>'}</div>
          <p class="ex">Пока отмеченные модули не пройдены, этот модуль у сотрудника закрыт.</p></div>
        <div class="fmsg" id="mb-m" role="status"></div>
        <div class="mb-btns">${S.isNew ? '' : '<button type="button" class="fbtn alt del" id="mb-del">Удалить модуль</button>'}
          ${S.isNew ? '<button type="button" class="btn" id="mb-next">Создать модуль и перейти к теории</button>' : '<button type="button" class="btn" id="mb-save">Сохранить настройки</button>'}</div>
      </section>
      <aside class="q mb-card mb-side"><h3>Что внутри модуля</h3>
        ${S.isNew ? '<p class="ex">После создания здесь появятся теория, тест и кейсы. Новый модуль сохраняется как черновик: сотрудники его не видят, пока вы не выберете статус «Опубликован».</p>'
          : row('', 'Теория', cnt.th, 'th', n => n + ' ' + pl(n, 'файл', 'файла', 'файлов'))
          + row('', 'Тест', cnt.t, 't', n => n + ' ' + pl(n, 'тест', 'теста', 'тестов'))
          + row('', 'Кейсы', cnt.k, 'k', n => n + ' ' + pl(n, 'кейс', 'кейса', 'кейсов'))}
        ${S.isNew ? '' : '<p class="ex">Модуль сохраняется как черновик, пока в статусе не выбрано «Опубликован». Чтобы сотрудники его увидели, модуль должен входить в опубликованный курс.</p>'}
      </aside></div>`;
    $('#mb-c').value = f.code; $('#mb-t').value = f.title; $('#mb-h').value = f.hidden ? '1' : '0';
    box.querySelectorAll('#mb-c,#mb-t,#mb-h,#mb-req input').forEach(x => { x.oninput = x.onchange = readForm });
    box.querySelectorAll('[data-mbgo]').forEach(b => b.onclick = () => goTab(b.dataset.mbgo));
    const save = $('#mb-save'), next = $('#mb-next'), del = $('#mb-del');
    if (save) save.onclick = async () => { save.disabled = true; const ok = await saveMod(); if (ok) S.msg = 'Настройки сохранены.'; draw() };
    if (next) next.onclick = async () => { next.disabled = true; const ok = await saveMod(); if (ok) { S.tab = 'th'; draw(); loadFiles() } else { draw() } };
    if (del) del.onclick = delMod;
    paintMsg();
  }

  function tabTheory(box, d) {
    const c = code(d);
    const files = FILES.filter(f => String(f.module) === c && fok(f) && !isImg(f)).sort((x, y) => String(x.date || '').localeCompare(String(y.date || '')));
    box.innerHTML = `<section class="q mb-card"><h3>Загруженная теория</h3>
      <p class="ex">Файлы показываются сотруднику на вкладке «Теория» прямо на странице модуля, в порядке загрузки.</p>
      ${FERR && !FILES.length ? '<div class="empty">Не удалось загрузить список файлов. Проверьте интернет и обновите страницу.</div>' : files.length ? files.map(fcard).join('') : '<div class="empty">Файлов пока нет. Загрузите первый ниже.</div>'}</section>${edHtml(c, 'theory')}`;
    wireFiles(box, c, 'theory');
  }

  function tabTest(box, d) {
    const c = code(d), list = TESTS.filter(t => String(t.module) === c && Array.isArray(t.q) && t.q.length);
    box.innerHTML = `<section class="q mb-card"><h3>Тест модуля</h3>
      <p class="ex">Загрузите таблицу Excel или CSV: один вопрос в строке. После загрузки можно настроить проходной балл, попытки и таймер, а вопросы поправить прямо здесь. ${list.length ? '' : 'Тестов в модуле пока нет.'}</p></section>${tedHtml(c, list)}`;
    wireTests(box, c);
  }

  function tabCases(box, d) {
    const L = d.k || [], nl = s => esc(s).replace(/\n/g, '<br>');
    box.innerHTML = `<section class="q mb-card"><div class="mb-ch"><h3>Кейсы</h3><button type="button" class="btn" id="mb-kadd">＋ Добавить кейс</button></div>
      <p class="ex">Сотрудник отвечает на каждый кейс своими словами один раз. Ответы проверяет отдел обучения по критериям, которые вы здесь зададите.</p>
      ${L.length ? L.map((k, i) => `<div class="mb-case"><div class="mb-cb"><b>Кейс ${i + 1}</b><p>${nl(String(k.situation || '').slice(0, 420))}${String(k.situation || '').length > 420 ? '…' : ''}</p><span class="ex">Минимум знаков в ответе: ${+k.min_len || 0}</span></div>
        <div class="fa"><button type="button" class="fbtn alt" data-ce="${k.id}">Изменить</button><button type="button" class="fbtn del" data-cd="${k.id}">Удалить</button></div></div>`).join('') : '<div class="empty">Кейсов пока нет. Нажмите «Добавить кейс».</div>'}</section>`;
    $('#mb-kadd').onclick = () => caseDlg(d, null);
    box.querySelectorAll('[data-ce]').forEach(x => x.onclick = () => caseDlg(d, L.find(y => y.id == x.dataset.ce)));
    box.querySelectorAll('[data-cd]').forEach(x => x.onclick = () => {
      if (!confirm('Удалить кейс? Ответы сотрудников сохранятся в базе.')) return; x.disabled = true;
      sb.rpc('delete_case', { p_case_id: +x.dataset.cd }).then(r => { if (r.error) { alert('Не удалось удалить кейс.'); x.disabled = false; return } reloadCases(d) });
    });
  }

  /* ---------- страница ---------- */
  function viewPage() {
    document.body.classList.remove('home');
    if (!CAN_EDIT) { setPin(''); goHome(); return }
    setPin('editor');
    const d = curMod();
    if (S.code && !d) { back(); return }
    if (S.isNew) S.tab = 'set';
    const cnt = d ? counts(d) : { th: 0, t: 0, k: 0 };
    const tabs = [['set', 'Настройки'], ['th', 'Теория', cnt.th], ['t', 'Тест', cnt.t], ['k', 'Кейсы', cnt.k]];
    const prog = window.CRS ? CRS.draftTitle() : '';
    m.innerHTML = `<div class="crs mb"><div class="crumb"><a href="#" data-cr="h">Главная</a> › <a href="#" id="mb-bc">Конструктор программ</a>${prog ? ' › ' + esc(prog) : ''}</div>
      <div class="mb-head"><div><h2 class="crs-title">${d ? 'Модуль ' + esc(d.cd) + '. ' + esc(d.ttl) : 'Новый модуль'}</h2>
        <div class="al-badges">${d ? (d.hid ? '<span class="cchip amber">Черновик</span>' : '<span class="cchip green">Опубликован</span>') : '<span class="cchip gray">Не сохранён</span>'}</div></div>
        <div class="al-act">${d ? '<button type="button" class="fbtn alt" id="mb-prev">Посмотреть как сотрудник</button>' : ''}<button type="button" class="btn" id="mb-done">${d ? 'Готово, вернуться к курсу' : 'Вернуться к курсу'}</button></div></div>
      <div class="tabs crs-tabs mb-tabs" role="tablist">${tabs.map(x => `<button type="button" role="tab" aria-selected="${S.tab === x[0]}" data-mbt="${x[0]}">${x[1]}${x[2] ? ' (' + x[2] + ')' : ''}</button>`).join('')}</div>
      <div id="mb-body"></div></div>`;
    $('#mb-bc').onclick = ev => { ev.preventDefault(); back() };
    $('#mb-done').onclick = back;
    const pv = $('#mb-prev'); if (pv) pv.onclick = () => { setPin(''); goModule(d.n) };
    m.querySelectorAll('[data-mbt]').forEach(b => b.onclick = () => goTab(b.dataset.mbt));
    const box = $('#mb-body');
    if (S.tab === 'set' || !d) tabSettings(box, d);
    else if (S.tab === 'th') tabTheory(box, d);
    else if (S.tab === 't') tabTest(box, d);
    else tabCases(box, d);
  }

  window.MB = { open, back, view: viewPage, active: () => view === 'mb' };
})();
