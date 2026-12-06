/*
  analysis-ui.js — the "INBODY ANALYSIS" tab (replaces the old nutrition-plan builder).

  Shows, for the selected client:
    1. Assessment of ONE measurement (default: the latest) against the references in analysis.js
    2. Comparison of TWO measurements: what happened, why, is it appropriate, what is needed

  All judgement lives in analysis.js (InbodyAnalysis). This file only renders.
  Globals from script.js: state, esc, num, fmt, t (settings.js), goalLabel, genderLabel.
  The same view models are used by print.js, so what is printed equals what is on screen.
*/
(function () {
  'use strict';

  var A = window.InbodyAnalysis;
  var tt = function (k, v) { return window.t ? window.t(k, v) : k; };
  var el = function (id) { return document.getElementById(id); };

  var ICON = { good: '🟢', watch: '🟡', bad: '🔴', none: '⚪' };

  // selection made by the coach (record ids); reset when the client changes
  var sel = { clientId: null, single: null, from: null, to: null };

  /* ---------------------------------------------------------------- data */

  // The tab shows the selected month (plus earlier records as comparison history).
  function records() {
    if (window.MonthCtx) return window.MonthCtx.upTo();
    return (typeof state !== 'undefined' && state.inbodyHistory) || [];
  }

  function byId(id) {
    var list = records();
    for (var i = 0; i < list.length; i++) if (String(list[i].id) === String(id)) return list[i];
    return null;
  }

  // Default: compare the two most recent measurements (older = "from", newer = "to").
  function ensureSelection() {
    var list = records();
    var cid = state.selectedClient ? state.selectedClient.id : null;

    if (sel.clientId !== cid) sel = { clientId: cid, single: null, from: null, to: null };

    if (!byId(sel.single)) sel.single = list[0] ? list[0].id : null;
    if (!byId(sel.to)) sel.to = list[0] ? list[0].id : null;

    if (!byId(sel.from) || String(sel.from) === String(sel.to)) {
      var other = list.filter(function (r) { return String(r.id) !== String(sel.to); })[0];
      // prefer the record just before "to" in time
      var idx = -1;
      list.forEach(function (r, i) { if (String(r.id) === String(sel.to)) idx = i; });
      sel.from = list[idx + 1] ? list[idx + 1].id : (other ? other.id : null);
    }
  }

  function model() {
    ensureSelection();

    var single = byId(sel.single);
    var from = byId(sel.from);
    var to = byId(sel.to);

    return {
      client: state.selectedClient,
      records: records(),
      single: single,
      assessment: single ? A.assess(single) : null,
      from: from,
      to: to,
      comparison: from && to && String(from.id) !== String(to.id) ? A.compare(from, to) : null
    };
  }

  /* ------------------------------------------------------------ rendering */

  function msgText(m) { return A.text(m, tt); }

  function badge(status) {
    return '<span class="status-badge s-' + status + '">' + ICON[status] + ' ' + esc(tt('an_status_' + status)) + '</span>';
  }

  function recLabel(r) {
    return r.measured_at + ' · ' + fmt(r.weight) + ' ' + tt('kg');
  }

  function optionsHTML(selectedId, exclude) {
    return records().map(function (r) {
      var dis = exclude != null && String(r.id) === String(exclude) ? ' disabled' : '';
      return '<option value="' + esc(r.id) + '"' + (String(r.id) === String(selectedId) ? ' selected' : '') + dis + '>' + esc(recLabel(r)) + '</option>';
    }).join('');
  }

  function fmtVal(v, dec) {
    var p = Math.pow(10, dec);
    return String(Math.round(v * p) / p);
  }

  function signed(v, dec) {
    var p = Math.pow(10, dec);
    var x = Math.round(v * p) / p;
    return (x > 0 ? '+' : x < 0 ? '−' : '') + Math.abs(x);
  }

  function findingsHTML(list) {
    return '<ul class="an-list">' + list.map(function (f) {
      return '<li class="an-item s-' + (f.s || 'none') + '"><span aria-hidden="true">' + ICON[f.s || 'none'] + '</span><span>' + esc(msgText(f)) + '</span></li>';
    }).join('') + '</ul>';
  }

  function plainList(list, cls) {
    return '<ul class="an-list ' + (cls || '') + '">' + list.map(function (m) {
      return '<li class="an-item"><span aria-hidden="true">•</span><span>' + esc(msgText(m)) + '</span></li>';
    }).join('') + '</ul>';
  }

  function valuesGrid(a) {
    var d = a.rec;
    var cells = [];

    function cell(label, value, unit, note, status) {
      cells.push('<div class="an-cell s-' + (status || 'none') + '"><small>' + esc(label) + '</small><strong>' + esc(value) + '</strong><span>' + esc(unit || '') + '</span>' +
        (note ? '<em>' + esc(note) + '</em>' : '') + '</div>');
    }

    cell(tt('an_metric_weight'), fmtVal(d.weight, 1), tt('kg'),
      a.range ? tt('an_healthy_range', { min: fmtVal(a.range.min, 1), max: fmtVal(a.range.max, 1) }) : '', a.range ? a.range.status : 'none');
    cell(tt('an_metric_bmi'), fmtVal(d.bmi, 1), '', a.bmi ? tt('an_bmi_' + a.bmi.cat) : '', a.bmi ? (a.range ? a.range.status : a.bmi.status) : 'none');
    cell(tt('an_metric_bf'), fmtVal(d.bf, 1), '%', a.fat ? tt('an_fat_' + a.fat.cat) : '', a.fat ? a.fat.status : 'none');
    cell(tt('an_metric_fatMass'), fmtVal(a.fatMass, 1), tt('kg'), '', 'none');
    cell(tt('an_metric_lean'), fmtVal(a.leanMass, 1), tt('kg'), '', 'none');
    cell(tt('an_metric_muscle'), fmtVal(d.muscle, 1), tt('kg'), '', 'none');
    cell(tt('an_metric_waterPct'), fmtVal(d.waterPct, 1), '%',
      a.water && a.water.lean ? tt('an_hyd_' + a.water.cls.cat) + ' · ' + fmtVal(a.water.lean, 0) + '%' : '', a.water ? a.water.cls.status : 'none');
    cell(tt('an_metric_bmr'), String(Math.round(d.bmr)), 'kcal',
      a.bmr ? tt('an_expected', { n: Math.round(a.bmr.expected) }) : '', 'none');
    if (a.visceral) cell(tt('an_metric_visceral'), fmtVal(a.visceral.value, 0), '', tt('an_visc_' + a.visceral.cat), a.visceral.status);

    return '<div class="an-grid">' + cells.join('') + '</div>';
  }

  function assessmentHTML(m) {
    var a = m.assessment;
    if (!a) return '';

    var head =
      '<div class="an-head">' +
        '<h3>' + esc(tt('an_single_title')) + '</h3>' +
        '<label class="an-select"><span>' + esc(tt('an_measurement')) + '</span>' +
          '<select data-an-select="single">' + optionsHTML(sel.single) + '</select></label>' +
      '</div>';

    var meta = '<p class="hint">' + esc([
      genderLabel(a.rec.gender), a.rec.age ? tt('an_age_n', { n: a.rec.age }) : '', a.rec.height ? fmtVal(a.rec.height, 0) + ' ' + tt('cm') : '',
      goalLabel(a.rec.goal)
    ].filter(Boolean).join(' • ')) + '</p>';

    var overall = a.overall !== 'none'
      ? '<p class="an-overall">' + badge(a.overall) + '</p>'
      : '';

    var body = valuesGrid(a);
    if (a.warns.length) body += '<div class="an-warns">' + plainList(a.warns.map(function (w) { return w; }), 'warn') + '</div>';

    var goal = a.goalNote ? '<p class="an-goal s-' + a.goalNote.s + '">' + ICON[a.goalNote.s] + ' ' + esc(msgText(a.goalNote)) + '</p>' : '';

    return '<section class="an-block">' + head + meta + overall + body + findingsHTML(a.findings) + goal + '</section>';
  }

  function rowsTable(c) {
    var rows = c.rows.map(function (r) {
      var unit = r.unit ? ' ' + esc(r.unit === 'kg' ? tt('kg') : r.unit) : '';
      return '<tr class="s-' + r.s + '">' +
        '<th scope="row">' + esc(tt('an_metric_' + r.key)) + '</th>' +
        '<td>' + fmtVal(r.from, r.dec) + unit + '</td>' +
        '<td>' + fmtVal(r.to, r.dec) + unit + '</td>' +
        '<td class="an-delta"><b>' + signed(r.d, r.dec) + '</b>' + unit + '</td>' +
        '<td>' + ICON[r.s] + '</td>' +
      '</tr>';
    }).join('');

    return '<div class="table-wrap"><table class="an-table">' +
      '<thead><tr><th></th><th>' + esc(c.from.date) + '</th><th>' + esc(c.to.date) + '</th><th>Δ</th><th></th></tr></thead>' +
      '<tbody>' + rows + '</tbody></table></div>';
  }

  function referencesHTML(refs) {
    return '<details class="an-refs"><summary>' + esc(tt('an_refs_title')) + '</summary><ul>' +
      refs.map(function (k) { return '<li>' + esc(tt(k)) + '</li>'; }).join('') + '</ul></details>';
  }

  function comparisonHTML(m) {
    var title = '<h3>' + esc(tt('an_compare_title')) + '</h3>';

    if (records().length < 2) {
      return '<section class="an-block"><div class="an-head">' + title + '</div>' +
        '<p class="empty">' + esc(tt('an_need_two')) + '</p></section>';
    }

    var head =
      '<div class="an-head">' + title +
        '<div class="an-selects">' +
          '<label class="an-select"><span>' + esc(tt('an_from')) + '</span><select data-an-select="from">' + optionsHTML(sel.from, sel.to) + '</select></label>' +
          '<label class="an-select"><span>' + esc(tt('an_to')) + '</span><select data-an-select="to">' + optionsHTML(sel.to, sel.from) + '</select></label>' +
        '</div>' +
      '</div>';

    var c = m.comparison;
    if (!c) return '<section class="an-block">' + head + '<p class="empty">' + esc(tt('an_pick_two')) + '</p></section>';
    if (!c.ok) return '<section class="an-block">' + head + '<p class="notice">' + esc(tt(c.k)) + '</p></section>';

    var verdict =
      '<div class="an-verdict s-' + c.status + '">' +
        '<div class="an-verdict-top">' + badge(c.status) + '<span class="an-days">' + esc(tt('an_days_between', { d: c.days })) + '</span></div>' +
        '<p class="an-verdict-text">' + esc(msgText(c.head)) + '</p>' +
        (c.head.note ? '<p class="an-verdict-note">' + esc(msgText(c.head.note)) + '</p>' : '') +
      '</div>';

    var rate = c.rateNote ? '<p class="an-rate">' + esc(A.rateText(c, tt)) + '</p>' : '';

    return '<section class="an-block">' + head + verdict + rate +
      '<h4>' + esc(tt('an_what_happened')) + '</h4>' + rowsTable(c) +
      '<h4>' + esc(tt('an_why')) + '</h4>' + plainList(c.why) +
      '<h4>' + esc(tt('an_is_fit')) + '</h4><p class="an-fit s-' + c.status + '">' + ICON[c.status] + ' ' + esc(msgText(c.fit)) + '</p>' +
      (c.warns.length ? '<div class="an-warns">' + plainList(c.warns, 'warn') + '</div>' : '') +
      '<h4>' + esc(tt('an_needs')) + '</h4>' + plainList(c.needs) +
      referencesHTML(c.refs) +
    '</section>';
  }

  function render() {
    var box = el('analysisPanel');
    if (!box) return;

    if (!state.selectedClient) { box.innerHTML = ''; return; }

    if (!records().length) {
      box.innerHTML =
        '<div class="empty an-empty"><p>' + esc(tt(window.MonthCtx ? 'no_records_month' : 'an_no_records')) + '</p>' +
        '<button type="button" class="main-button" data-an-go="progress">' + esc(tt('an_add_first')) + '</button></div>';
      return;
    }

    var m = model();

    box.innerHTML =
      '<p class="notice">' + esc(tt('an_disclaimer')) + '</p>' +
      assessmentHTML(m) +
      comparisonHTML(m) +
      (m.assessment && !m.comparison ? referencesHTML(m.assessment.refs) : '');
  }

  /* ---------------------------------------------------------------- events */

  document.addEventListener('change', function (event) {
    var select = event.target.closest ? event.target.closest('[data-an-select]') : null;
    if (!select) return;

    sel[select.getAttribute('data-an-select')] = select.value;
    render();
  });

  document.addEventListener('click', function (event) {
    var go = event.target.closest ? event.target.closest('[data-an-go]') : null;
    if (go && window.appTabs) {
      window.appTabs.set(go.getAttribute('data-an-go'));
      var first = document.getElementById('weight');
      if (first) first.focus({ preventScroll: true });
    }
  });

  window.addEventListener('progress:changed', render);
  window.addEventListener('lang:changed', render);
  window.addEventListener('client:cleared', function () { sel = { clientId: null, single: null, from: null, to: null }; render(); });
  window.addEventListener('client:selected', function () { sel = { clientId: null, single: null, from: null, to: null }; });

  // months.js: open the analysis with two chosen measurements.
  function select(fromId, toId) {
    ensureSelection();
    if (byId(fromId) && byId(toId)) { sel.from = fromId; sel.to = toId; sel.single = toId; }
    render();
  }

  window.addEventListener('month:changed', function () { sel = { clientId: null, single: null, from: null, to: null }; render(); });
  window.addEventListener('store:changed', render);

  window.InbodyAnalysisView = { model: model, render: render, select: select };

  /* ---------------------------------------------------------------- messages */

  var MSG = {
    ar: {
      tab_analysis: 'INBODY ANALYSIS',
      visceral_fat: 'الدهون الحشوية (اختياري)',
      an_disclaimer: 'التحليل أداة مساعدة للمدرب مبنية على مراجع منشورة وعلى بيانات العميل نفسه، وليس تشخيصًا طبيًا.',
      an_single_title: 'تقييم القياس',
      an_measurement: 'القياس',
      an_compare_title: 'مقارنة قياسين',
      an_from: 'من (الأقدم)',
      an_to: 'إلى (الأحدث)',
      an_need_two: 'أضف قياس InBody ثانيًا لإجراء المقارنة.',
      an_pick_two: 'اختر قياسين مختلفين للمقارنة.',
      an_no_records: 'لا توجد قياسات InBody لهذا العميل بعد.',
      an_add_first: 'إضافة أول قياس',
      an_days_between: 'الفترة بين القياسين: {d} يوم',
      an_what_happened: 'ماذا حدث؟',
      an_why: 'لماذا حدث ذلك؟',
      an_is_fit: 'هل التغيير مناسب؟',
      an_needs: 'ماذا يحتاج العميل؟',
      an_refs_title: 'المراجع والقواعد المستخدمة في التقييم',
      an_healthy_range: 'النطاق الصحي {min}–{max}',
      an_expected: 'المتوقع ≈ {n}',
      an_age_n: '{n} سنة',
      kg: 'كجم',
      cm: 'سم',
      print_btn: '🖨 طباعة',
      print_inbody: '🖨 طباعة نتيجة الـInBody'
    },
    en: {
      tab_analysis: 'INBODY ANALYSIS',
      visceral_fat: 'Visceral fat (optional)',
      an_disclaimer: 'The analysis is a coaching aid based on published references and the client’s own data. It is not a medical diagnosis.',
      an_single_title: 'Measurement assessment',
      an_measurement: 'Measurement',
      an_compare_title: 'Compare two measurements',
      an_from: 'From (older)',
      an_to: 'To (newer)',
      an_need_two: 'Add a second InBody measurement to run a comparison.',
      an_pick_two: 'Pick two different measurements to compare.',
      an_no_records: 'This client has no InBody measurements yet.',
      an_add_first: 'Add the first measurement',
      an_days_between: 'Period between measurements: {d} days',
      an_what_happened: 'What happened?',
      an_why: 'Why did it happen?',
      an_is_fit: 'Is the change appropriate?',
      an_needs: 'What does the client need?',
      an_refs_title: 'References and rules used in the assessment',
      an_healthy_range: 'Healthy range {min}–{max}',
      an_expected: 'Expected ≈ {n}',
      an_age_n: '{n} y',
      kg: 'kg',
      cm: 'cm',
      print_btn: '🖨 Print',
      print_inbody: '🖨 Print InBody result'
    }
  };

  if (window.appSettings && window.appSettings.extend) window.appSettings.extend(MSG);
})();
