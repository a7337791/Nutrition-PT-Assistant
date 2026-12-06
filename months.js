/*
  months.js — the month bar, the "Month summary" tab and month-to-month comparison.

  The selected month (MonthStore.S.month, 'YYYY-MM') scopes every tab of the client workspace:
  InBody / progress / analysis / food plan / training / injuries / notes. Nothing is shared between months
  except history the coach explicitly compares.

  MonthCtx  (used by script.js, analysis-ui.js, progress.js, print.js, foodplan.js)
    records()  InBody records measured inside the selected month (newest first)
    upTo()     those records + earlier ones as history (newest first) — empty when the month has no record,
               so a month page never shows another month's data as its own.
*/
(function () {
  'use strict';

  var MU = window.MonthUtil;
  var A = window.InbodyAnalysis;
  var tt = function (k, v) { return window.t ? window.t(k, v) : k; };
  var lang = function () { return (window.appSettings && window.appSettings.getLang && window.appSettings.getLang()) || 'ar'; };
  var E = function (v) { return String(v == null ? '' : v).replace(/[&<>'"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' }[c]; }); };
  var el = function (id) { return document.getElementById(id); };
  var r1 = function (v) { return String(Math.round((Number(v) || 0) * 10) / 10); };
  var r0 = function (v) { return String(Math.round(Number(v) || 0)); };
  var sg = function (v, d) { var p = Math.pow(10, d); var x = Math.round(v * p) / p; return (x > 0 ? '+' : x < 0 ? '−' : '') + Math.abs(x); };
  var ICON = { good: '🟢', watch: '🟡', bad: '🔴', none: '⚪' };

  var S = function () { return window.MonthStore; };
  var all = function () { return (typeof state !== 'undefined' && state.inbodyHistory) || []; };
  var month = function () { return S().S.month; };

  var cmpKey = null;         // the month chosen in "compare with"
  var addOpen = false;
  var inbodyLoaded = false;

  /* ----------------------------------------------------------------- MonthCtx */

  function records(key) {
    var k = key || month();
    if (!k) return all();
    return all().filter(function (r) { return MU.keyOf(r.measured_at) === k; });
  }

  function upTo(key) {
    var k = key || month();
    if (!k) return all();
    if (!records(k).length) return [];
    var end = MU.end(k);
    return all().filter(function (r) { return String(r.measured_at).slice(0, 10) <= end; });
  }

  window.MonthCtx = { records: records, upTo: upTo, all: all };

  /* -------------------------------------------------------------- default month */

  // The client opens on his newest month (Month 1 for a new client).
  function pickDefault() {
    var keys = S().monthKeys();
    return keys.length ? keys[keys.length - 1] : MU.todayKey();
  }

  function tryInit() {
    var st = S().S;
    if (st.month || !inbodyLoaded || !st.ready || !st.clientId) return;
    S().setMonth(pickDefault());
  }

  /* ---- numbering: Month 1 = clients.start_month, then 2, 3 ... ---- */

  function startKey() {
    var c = state.selectedClient;
    var k = c && c.start_month ? String(c.start_month).slice(0, 7) : '';
    return MU.valid(k) ? k : (S().monthKeys()[0] || MU.todayKey());
  }

  function monthNumber(key) {
    var p1 = /^(\d{4})-(\d{2})$/.exec(startKey()), p2 = /^(\d{4})-(\d{2})$/.exec(key);
    if (!p1 || !p2) return 1;
    return Math.max(1, (+p2[1] - +p1[1]) * 12 + (+p2[2] - +p1[2]) + 1);
  }

  function monthTitle(key) { return tt('mo_n', { n: monthNumber(key) }) + ' · ' + MU.label(key, lang()); }

  // The only month that can be opened next: the one right after the newest existing month, and never in the future.
  function nextToCreate() {
    var keys = S().monthKeys();
    var next = MU.add(keys[keys.length - 1], 1);
    return { key: next, allowed: MU.cmp(next, MU.todayKey()) <= 0 };
  }

  /* ---- monthly follow-up dot: blue = something required is still missing, green = complete ---- */

  function dotState(key) {
    var st = S().monthStatus(key);
    var names = { inbody: tt('mo_need_inbody'), food: tt('mo_need_food'), training: tt('mo_need_training') };
    return {
      complete: st.complete,
      title: st.complete ? tt('mo_dot_done') : tt('mo_dot_open', { items: st.missing.map(function (m) { return names[m]; }).join('، ') })
    };
  }

  function refreshDots() {
    var k = month();
    document.querySelectorAll('[data-month-dot]').forEach(function (d) {
      if (!k || !state.selectedClient) { d.hidden = true; return; }
      var st = dotState(k);
      d.hidden = false;
      d.classList.toggle('is-complete', st.complete);
      d.setAttribute('role', 'img');
      d.setAttribute('aria-label', st.title);
      d.title = st.title;
    });
  }

  /* ----------------------------------------------------------------- month bar */

  function hasBadges(key) {
    var h = S().monthHas(key);
    return ['inbody', 'food', 'training', 'injuries', 'notes'].filter(function (x) { return h[x]; }).length;
  }

  function renderBar() {
    var box = el('monthBar');
    if (!box) return;

    var k = month();
    if (!state.selectedClient || !k) { box.innerHTML = ''; refreshDots(); return; }

    var keys = S().monthKeys();
    var idx = keys.indexOf(k);
    var rtl = document.documentElement.dir !== 'ltr';
    var nx = nextToCreate();

    var opts = keys.slice().reverse().map(function (x) {
      return '<option value="' + x + '"' + (x === k ? ' selected' : '') + '>' + E(monthTitle(x)) + '</option>';
    }).join('');

    box.innerHTML =
      '<div class="month-nav" role="group" aria-label="' + E(tt('mo_bar_label')) + '">' +
        '<button type="button" class="icon-button" data-mo="prev"' + (idx <= 0 ? ' disabled' : '') + ' aria-label="' + E(tt('mo_prev')) + '">' + (rtl ? '›' : '‹') + '</button>' +
        '<label class="month-current"><span class="month-cap">' + E(tt('mo_month')) + ' <span class="month-dot" data-month-dot hidden></span></span>' +
          '<select data-mo="select" aria-label="' + E(tt('mo_month')) + '">' + opts + '</select></label>' +
        '<button type="button" class="icon-button" data-mo="next"' + (idx >= keys.length - 1 ? ' disabled' : '') + ' aria-label="' + E(tt('mo_next')) + '">' + (rtl ? '‹' : '›') + '</button>' +
      '</div>' +
      '<div class="month-add"><button type="button" class="secondary-button" data-mo="add"' + (nx.allowed ? '' : ' disabled') +
        ' title="' + E(nx.allowed ? '' : tt('mo_add_wait')) + '">' + E(tt('mo_add_next', { n: monthNumber(nx.key), m: MU.label(nx.key, lang()) })) + '</button></div>';

    refreshDots();
  }

  document.addEventListener('click', function (e) {
    var b = e.target.closest ? e.target.closest('[data-mo]') : null;
    if (!b || b.disabled) return;
    var act = b.getAttribute('data-mo'), k = month();
    if (!k) return;

    var keys = S().monthKeys(), idx = keys.indexOf(k);

    if (act === 'prev' && idx > 0) S().setMonth(keys[idx - 1]);
    else if (act === 'next' && idx < keys.length - 1) S().setMonth(keys[idx + 1]);
    else if (act === 'add') {
      var nx = nextToCreate();
      if (!nx.allowed) { toast(tt('mo_add_wait'), 'error'); return; }
      b.disabled = true;
      S().createMonth(nx.key).then(function () { S().setMonth(nx.key); toast(tt('mo_created', { n: monthNumber(nx.key) })); });
    }
    else if (act === 'open-analysis') {
      if (window.InbodyAnalysisView && b.getAttribute('data-from')) window.InbodyAnalysisView.select(b.getAttribute('data-from'), b.getAttribute('data-to'));
      if (window.appTabs) window.appTabs.set('analysis');
    }
    else if (act === 'go-tab' && window.appTabs) window.appTabs.set(b.getAttribute('data-tab'));
    else if (act === 'next-summary' && idx < keys.length - 1) S().setMonth(keys[idx + 1]);
  });

  document.addEventListener('change', function (e) {
    var t = e.target;
    if (t.matches && t.matches('[data-mo="select"]')) S().setMonth(t.value);
    else if (t.matches && t.matches('[data-mo="compare"]')) { cmpKey = t.value; renderSummary(); }
    else if (t.matches && t.matches('[data-mo-notes]')) S().saveMonthNotes(month(), t.value);
  });

  /* ------------------------------------------------------------ month figures */

  function figures(key) {
    var recs = records(key);                       // newest first
    var last = recs[0] || null, first = recs[recs.length - 1] || null;
    var fp = S().foodPlanOf(key), tp = S().trainingPlanOf(key);
    var inj = S().injuriesOf(key);

    return {
      key: key, recs: recs, last: last, first: first, d: last ? A.derive(last) : null,
      food: fp && fp.items.length ? S().foodTotals(fp) : null,
      training: tp && tp.days.length ? tp : null,
      injuries: inj, activeInj: inj.filter(function (i) { return !i.healed_date }),
      notes: (S().monthRow(key) || {}).notes || ''
    };
  }

  function defaultCompare(key) {
    var keys = S().monthKeys().filter(function (k) { return k !== key; });
    if (!keys.length) return null;
    var withData = keys.filter(function (k) { var h = S().monthHas(k); return h.inbody || h.food || h.training; });
    var pool = withData.length ? withData : keys;
    var prev = MU.add(key, -1);
    if (pool.indexOf(prev) !== -1) return prev;
    var earlier = pool.filter(function (k) { return MU.cmp(k, key) < 0; });
    if (earlier.length) return earlier[earlier.length - 1];
    return pool[0];
  }

  /* ------------------------------------------------------------ summary panel */

  function card(icon, title, body, tab) {
    return '<section class="mo-card"><header><span aria-hidden="true">' + icon + '</span><h3>' + E(title) + '</h3>' +
      (tab ? '<button type="button" class="link-button" data-mo="go-tab" data-tab="' + tab + '">' + E(tt('mo_open_tab')) + '</button>' : '') + '</header>' + body + '</section>';
  }

  function kv(label, value, extra) {
    return '<div class="mo-kv"><span>' + E(label) + '</span><strong>' + E(value) + '</strong>' + (extra ? '<small>' + E(extra) + '</small>' : '') + '</div>';
  }

  function inbodyCard(f) {
    if (!f.last) return card('📊', tt('mo_inbody'), '<p class="empty">' + E(tt('mo_no_inbody')) + '</p>', 'progress');
    var d = f.d, body = '<div class="mo-kvs">' +
      kv(tt('an_metric_weight'), r1(d.weight) + ' ' + tt('kg')) + kv(tt('an_metric_bf'), r1(d.bf) + ' %') +
      kv(tt('an_metric_fatMass'), r1(d.fatMass) + ' ' + tt('kg')) + kv(tt('an_metric_muscle'), r1(d.muscle) + ' ' + tt('kg')) +
      kv(tt('an_metric_waterPct'), r1(d.waterPct) + ' %') + kv(tt('an_metric_bmr'), r0(d.bmr) + ' kcal') + '</div>' +
      '<p class="hint">' + E(tt('mo_n_records', { n: f.recs.length, a: f.first.measured_at, b: f.last.measured_at })) + '</p>';

    if (f.recs.length > 1) {
      var c = A.compare(f.first, f.last);
      if (c && c.ok) body += '<p class="mo-verdict s-' + c.status + '">' + (ICON[c.status]) + ' ' + E(A.text(c.head, tt)) + '</p>';
    }
    return card('📊', tt('mo_inbody'), body, 'analysis');
  }

  function foodCard(f) {
    if (!f.food) return card('🍽️', tt('tab_foodplan'), '<p class="empty">' + E(tt('mo_no_food')) + '</p>', 'foodplan');
    var t = f.food;
    return card('🍽️', tt('tab_foodplan'), '<div class="mo-kvs">' + kv(tt('m_calories'), r0(t.calories) + ' kcal') + kv(tt('m_protein'), r1(t.protein) + ' g') +
      kv(tt('m_carbs'), r1(t.carbs) + ' g') + kv(tt('m_fat'), r1(t.fat) + ' g') + '</div><p class="hint">' + E(tt('mo_n_foods', { n: t.count })) + '</p>', 'foodplan');
  }

  function trainingCard(f) {
    if (!f.training) return card('🏋️', tt('tab_training'), '<p class="empty">' + E(tt('mo_no_training')) + '</p>', 'training');
    var tp = f.training;
    var names = tp.days.map(function (d) { return d.name; }).filter(Boolean).join(' / ');
    return card('🏋️', tt('tab_training'), '<div class="mo-kvs">' + kv(tt('mo_split'), window.Training.tName(tp.template)) + kv(tt('mo_days'), String(tp.days.length)) + '</div>' +
      (names ? '<p class="hint">' + E(names) + '</p>' : ''), 'training');
  }

  function injuryCard(f) {
    var list = f.injuries;
    var body = list.length
      ? '<ul class="an-list">' + list.map(function (i) { return '<li class="an-item"><span aria-hidden="true">' + (i.healed_date ? '✔' : '🔵') + '</span><span>' + E(window.Injuries.labelOf(i)) + (i.healed_date ? ' — ' + E(tt('inj_healed')) : '') + '</span></li>'; }).join('') + '</ul>'
      : '<p class="empty">' + E(tt('mo_no_injuries')) + '</p>';
    return '<section class="mo-card"><header><span aria-hidden="true">🔵</span><h3>' + E(tt('inj_title')) + '</h3>' +
      '<button type="button" class="link-button" data-inj-open>' + E(tt('mo_manage')) + '</button></header>' + body + '</section>';
  }

  /* comparison rows: [label, fromText, toText, delta, status] */
  function compareRows(a, b) {
    var rows = [];
    var add = function (label, x, y, unit, dec, goodDir) {
      var has = x != null && y != null;
      var d = has ? y - x : null;
      var s = 'none';
      if (has && goodDir && Math.abs(d) > 0) s = d * goodDir > 0 ? 'good' : 'watch';
      rows.push([label, x == null ? '—' : (dec ? r1(x) : r0(x)) + (unit ? ' ' + unit : ''), y == null ? '—' : (dec ? r1(y) : r0(y)) + (unit ? ' ' + unit : ''), has ? sg(d, dec ? 1 : 0) + (unit ? ' ' + unit : '') : '—', s]);
    };
    var da = a.d, db = b.d;
    add(tt('an_metric_weight'), da && da.weight, db && db.weight, tt('kg'), 1, 0);
    add(tt('an_metric_bf'), da && da.bf, db && db.bf, '%', 1, 0);
    add(tt('an_metric_fatMass'), da && da.fatMass, db && db.fatMass, tt('kg'), 1, 0);
    add(tt('an_metric_muscle'), da && da.muscle, db && db.muscle, tt('kg'), 1, 0);
    add(tt('an_metric_waterPct'), da && da.waterPct, db && db.waterPct, '%', 1, 0);
    add(tt('an_metric_bmr'), da && da.bmr, db && db.bmr, 'kcal', 0, 0);
    add(tt('m_calories') + ' (' + tt('tab_foodplan') + ')', a.food && a.food.calories, b.food && b.food.calories, 'kcal', 0, 0);
    add(tt('m_protein'), a.food && a.food.protein, b.food && b.food.protein, 'g', 1, 0);
    add(tt('m_carbs'), a.food && a.food.carbs, b.food && b.food.carbs, 'g', 1, 0);
    add(tt('m_fat'), a.food && a.food.fat, b.food && b.food.fat, 'g', 1, 0);
    rows.push([tt('tab_training'), a.training ? window.Training.tName(a.training.template) : '—', b.training ? window.Training.tName(b.training.template) : '—',
      a.training && b.training ? sg(b.training.days.length - a.training.days.length, 0) + ' ' + tt('mo_days') : '—', 'none']);
    add(tt('inj_title'), a.activeInj.length, b.activeInj.length, '', 0, 0);
    return rows;
  }

  function comparisonHTML(key, other) {
    var keys = S().monthKeys().filter(function (k) { return k !== key; });
    if (!keys.length) return '<section class="mo-compare"><h3>' + E(tt('mo_compare')) + '</h3><p class="empty">' + E(tt('mo_need_other')) + '</p></section>';

    var older = MU.cmp(other, key) < 0 ? other : key, newer = older === key ? other : key;
    var fa = figures(older), fb = figures(newer);

    var sel = '<label class="an-select"><span>' + E(tt('mo_compare_with')) + '</span><select data-mo="compare">' +
      keys.slice().reverse().map(function (k) { return '<option value="' + k + '"' + (k === other ? ' selected' : '') + '>' + E(monthTitle(k)) + '</option>'; }).join('') + '</select></label>';

    var rows = compareRows(fa, fb).map(function (r) {
      return '<tr class="s-' + r[4] + '"><th scope="row">' + E(r[0]) + '</th><td>' + E(r[1]) + '</td><td>' + E(r[2]) + '</td><td class="an-delta"><b>' + E(r[3]) + '</b></td></tr>';
    }).join('');

    var verdict = '';
    if (fa.last && fb.last) {
      var c = A.compare(fa.last, fb.last);
      if (c && c.ok) {
        verdict = '<div class="an-verdict s-' + c.status + '"><div class="an-verdict-top"><span class="status-badge s-' + c.status + '">' + ICON[c.status] + ' ' + E(tt('an_status_' + c.status)) + '</span>' +
          '<span class="an-days">' + E(tt('an_days_between', { d: c.days })) + '</span></div><p class="an-verdict-text">' + E(A.text(c.head, tt)) + '</p>' +
          (c.rateNote ? '<p class="an-rate">' + E(A.rateText(c, tt)) + '</p>' : '') +
          '<p class="an-fit">' + E(A.text(c.fit, tt)) + '</p>' +
          (c.needs.length ? '<ul class="an-list">' + c.needs.slice(0, 4).map(function (n) { return '<li class="an-item"><span aria-hidden="true">•</span><span>' + E(A.text(n, tt)) + '</span></li>'; }).join('') + '</ul>' : '') +
          '<button type="button" class="link-button" data-mo="open-analysis" data-from="' + E(fa.last.id) + '" data-to="' + E(fb.last.id) + '">' + E(tt('mo_full_analysis')) + '</button></div>';
      }
    } else {
      verdict = '<p class="hint">' + E(tt('mo_inbody_missing')) + '</p>';
    }

    return '<section class="mo-compare"><div class="an-head"><h3>' + E(tt('mo_compare')) + '</h3>' + sel + '</div>' + verdict +
      '<div class="table-wrap"><table class="an-table"><thead><tr><th></th><th>' + E(monthTitle(older)) + '</th><th>' + E(monthTitle(newer)) + '</th><th>Δ</th></tr></thead><tbody>' + rows + '</tbody></table></div></section>';
  }

  function renderSummary() {
    var box = el('monthSummary');
    if (!box) return;
    var key = month();
    if (!state.selectedClient || !key) { box.innerHTML = ''; return; }

    var f = figures(key);
    if (!cmpKey || cmpKey === key || S().monthKeys().indexOf(cmpKey) === -1) cmpKey = defaultCompare(key);

    var keysAll = S().monthKeys(), at = keysAll.indexOf(key);
    var nextBtn = at >= 0 && at < keysAll.length - 1
      ? '<button type="button" class="secondary-button" data-mo="next">' + E(tt('mo_go_next', { m: monthTitle(keysAll[at + 1]) })) + '</button>' : '';

    box.innerHTML =
      '<div class="mo-head"><h2>' + E(tt('mo_summary_of', { m: monthTitle(key) })) + '</h2>' +
        '<div class="mo-head-actions">' + nextBtn + '<button type="button" class="secondary-button" data-print="month">' + E(tt('print_btn')) + '</button></div></div>' +
      '<div class="mo-grid">' + inbodyCard(f) + foodCard(f) + trainingCard(f) + injuryCard(f) + '</div>' +
      '<div class="input-group mo-notes"><label for="moNotes">' + E(tt('mo_notes')) + '</label><textarea id="moNotes" data-mo-notes rows="3" maxlength="1000" placeholder="' + E(tt('mo_notes_ph')) + '">' + E(f.notes) + '</textarea></div>' +
      (cmpKey ? comparisonHTML(key, cmpKey) : '<section class="mo-compare"><h3>' + E(tt('mo_compare')) + '</h3><p class="empty">' + E(tt('mo_need_other')) + '</p></section>');
  }

  function renderAll() { renderBar(); renderSummary(); refreshDots(); }

  window.addEventListener('client:selected', function () { inbodyLoaded = false; cmpKey = null; addOpen = false; renderAll(); });
  window.addEventListener('client:ready', function () { inbodyLoaded = true; tryInit(); renderAll(); });
  window.addEventListener('client:cleared', function () { inbodyLoaded = false; renderAll(); });
  window.addEventListener('store:changed', function () { tryInit(); renderAll(); });
  window.addEventListener('foods:changed', refreshDots);
  window.addEventListener('progress:changed', renderAll);
  window.addEventListener('month:changed', function () { cmpKey = null; renderAll(); });
  window.addEventListener('lang:changed', renderAll);

  window.MonthUI = { monthTitle: monthTitle, monthNumber: monthNumber, figures: figures, compareRows: compareRows, defaultCompare: defaultCompare, render: renderAll };

  var MSG = {
    ar: {
      tab_summary: 'ملخص الشهر', tab_progress: 'InBody وسجل التقدم', mo_n: 'الشهر {n}',
      mo_add_next: '+ بدء الشهر {n} ({m})', mo_add_wait: 'يمكن بدء الشهر التالي عند حلول موعده.', mo_created: 'تم بدء الشهر {n} ✅',
      mo_need_inbody: 'قياس InBody', mo_need_food: 'خطة المأكولات', mo_need_training: 'خطة التدريب',
      mo_dot_done: 'المتابعة الشهرية مكتملة', mo_dot_open: 'المتابعة الشهرية غير مكتملة — الناقص: {items}', mo_bar_label: 'اختيار الشهر', mo_month: 'الشهر', mo_prev: 'الشهر السابق', mo_next: 'الشهر التالي',
      mo_new: '+ شهر جديد', mo_open: 'فتح', mo_err_month: 'اختر شهرًا صحيحًا.', mo_summary_of: 'ملخص {m}',
      mo_inbody: 'InBody والتقدم', mo_no_inbody: 'لا توجد قياسات InBody في هذا الشهر.', mo_no_food: 'لا توجد خطة مأكولات لهذا الشهر.',
      mo_no_training: 'لا توجد خطة تدريب لهذا الشهر.', mo_no_injuries: 'لا توجد إصابات مسجلة لهذا الشهر.', mo_manage: 'إدارة الإصابات',
      mo_n_records: '{n} قياس ({a} ← {b})', mo_n_foods: '{n} مأكول في الخطة', mo_split: 'النظام', mo_days: 'يوم تدريب', mo_open_tab: 'فتح ←',
      mo_compare: 'مقارنة الأشهر', mo_compare_with: 'قارن مع', mo_need_other: 'أضف بيانات لشهر آخر لتظهر المقارنة.',
      mo_inbody_missing: 'أحد الشهرين لا يحتوي قياس InBody، لذلك لا يوجد تحليل للجسم — تظهر باقي المقارنات فقط.',
      mo_full_analysis: 'عرض التحليل الكامل ←', mo_go_next: 'الانتقال إلى {m} ←', mo_notes: 'ملاحظات الشهر (اختياري)', mo_notes_ph: 'ما الذي حدث مع العميل في هذا الشهر؟',
      mo_notes_saved: 'تم حفظ ملاحظات الشهر ✅', no_records_month: 'لا توجد قياسات في هذا الشهر.'
    },
    en: {
      tab_summary: 'Month summary', tab_progress: 'InBody & progress', mo_n: 'Month {n}',
      mo_add_next: '+ Start month {n} ({m})', mo_add_wait: 'The next month can be started when it begins.', mo_created: 'Month {n} started ✅',
      mo_need_inbody: 'InBody measurement', mo_need_food: 'food plan', mo_need_training: 'training plan',
      mo_dot_done: 'Monthly follow-up complete', mo_dot_open: 'Monthly follow-up incomplete — missing: {items}', mo_bar_label: 'Select month', mo_month: 'Month', mo_prev: 'Previous month', mo_next: 'Next month',
      mo_new: '+ New month', mo_open: 'Open', mo_err_month: 'Pick a valid month.', mo_summary_of: 'Summary of {m}',
      mo_inbody: 'InBody & progress', mo_no_inbody: 'No InBody measurements in this month.', mo_no_food: 'No food plan for this month.',
      mo_no_training: 'No training plan for this month.', mo_no_injuries: 'No injuries recorded for this month.', mo_manage: 'Manage injuries',
      mo_n_records: '{n} measurement(s) ({a} → {b})', mo_n_foods: '{n} foods in the plan', mo_split: 'Split', mo_days: 'training days', mo_open_tab: 'Open →',
      mo_compare: 'Month comparison', mo_compare_with: 'Compare with', mo_need_other: 'Add data for another month to see a comparison.',
      mo_inbody_missing: 'One of the two months has no InBody measurement, so there is no body analysis — the other comparisons are still shown.',
      mo_full_analysis: 'Open the full analysis →', mo_go_next: 'Go to {m} →', mo_notes: 'Month notes (optional)', mo_notes_ph: 'What happened with the client this month?',
      mo_notes_saved: 'Month notes saved ✅', no_records_month: 'No measurements in this month.'
    }
  };
  if (window.appSettings && window.appSettings.extend) window.appSettings.extend(MSG);
})();
