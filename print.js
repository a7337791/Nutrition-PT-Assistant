/*
  print.js — printable A4 reports.

  How it works: the report is built into a hidden #printRoot element at the end of <body>,
  then window.print() is called. style.css (@media print) hides everything except #printRoot,
  sets the page to A4 and forces a light, ink-friendly theme (even when the app is in dark mode).
  So dashboards, top bar, tabs and buttons never appear on paper.

  Reports (all show client name, coach name and date):
    PrintReports.analysis()    INBODY ANALYSIS tab: assessment + comparison + references
    PrintReports.inbody()      the InBody result on screen (saved record or the form values)
    PrintReports.progress()    progress record: table + trend charts + latest comparison
    PrintReports.schedule(s,m) a daily / weekly / monthly meal schedule

  Globals: state, esc, num, fmt, goalLabel, genderLabel, t, InbodyAnalysis, InbodyAnalysisView.
*/
(function () {
  'use strict';

  var A = window.InbodyAnalysis;
  var tt = function (k, v) { return window.t ? window.t(k, v) : k; };
  var ICON = { good: '●', watch: '●', bad: '●', none: '○' };
  var $ = function (id) { return document.getElementById(id); };
  var MU = window.MonthUtil;

  // Records of the selected month (+ earlier history), newest first — same scope as the screens.
  var recs = function () { return window.MonthCtx ? window.MonthCtx.upTo() : state.inbodyHistory; };
  var monthLabel = function () { var k = window.MonthStore && window.MonthStore.S.month; return k ? MU.label(k, (window.appSettings && window.appSettings.getLang()) || 'ar') : ''; };

  /* ------------------------------------------------------------ plumbing */

  function root() {
    var r = $('printRoot');
    if (!r) {
      r = document.createElement('div');
      r.id = 'printRoot';
      r.setAttribute('aria-hidden', 'true');
      document.body.appendChild(r);
    }
    return r;
  }

  function cleanup() {
    document.body.classList.remove('is-printing');
    var r = $('printRoot');
    if (r) r.innerHTML = '';
    document.title = originalTitle;
  }

  var originalTitle = document.title;

  function run(html, fileTitle) {
    originalTitle = document.title;
    root().innerHTML = html;
    document.body.classList.add('is-printing');

    // The browser uses the page title as the default PDF file name.
    if (fileTitle) document.title = fileTitle;

    window.addEventListener('afterprint', cleanup, { once: true });

    // Let the browser lay the report out before the print dialog opens.
    setTimeout(function () { window.print(); }, 60);
  }

  function need(clientOnly) {
    if (!state.selectedClient) { toast(tt('err_pick_client'), 'error'); return false; }
    if (!clientOnly && !recs().length) { toast(tt('an_no_records'), 'error'); return false; }
    return true;
  }

  function today() {
    var d = new Date();
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }

  function fileName(kind) {
    var name = (state.selectedClient && state.selectedClient.full_name) || 'client';
    return kind + ' - ' + name + ' - ' + today();
  }

  var f1 = function (v) { return String(Math.round(num(v) * 10) / 10); };
  var f0 = function (v) { return String(Math.round(num(v))); };

  function signed(v, d) {
    var p = Math.pow(10, d);
    var x = Math.round(v * p) / p;
    return (x > 0 ? '+' : x < 0 ? '−' : '') + Math.abs(x);
  }

  function coachName() {
    var p = window.currentProfile;
    return (p && p.full_name) || '';
  }

  function header(title) {
    var c = state.selectedClient || {};
    var last = recs()[0] || null;

    var meta = [
      [tt('pr_client'), c.full_name || '—'],
      [tt('pr_coach'), coachName() || '—'],
      [tt('pr_date'), today()]
    ];
    if (monthLabel()) meta.push([tt('mo_month'), monthLabel()]);
    if (c.phone) meta.push([tt('phone'), c.phone]);
    if (genderLabel(c.gender)) meta.push([tt('gender'), genderLabel(c.gender)]);
    if (last && last.age) meta.push([tt('age'), String(last.age)]);

    return '' +
      '<header class="pr-head">' +
        '<div class="pr-brand"><img src="logo.jpg" alt=""><div><strong>Nutrition PT Assistant</strong><small>Montu Gym</small></div></div>' +
        '<h1>' + esc(title) + '</h1>' +
      '</header>' +
      '<dl class="pr-meta">' + meta.map(function (m) {
        return '<div><dt>' + esc(m[0]) + '</dt><dd>' + esc(m[1]) + '</dd></div>';
      }).join('') + '</dl>';
  }

  function footer() {
    return '<footer class="pr-foot">' + esc(tt('pr_footer')) + '</footer>';
  }

  function page(title, body) {
    return '<article class="pr-page">' + header(title) + body + footer() + '</article>';
  }

  var msg = function (m) { return A.text(m, tt); };

  function statusTag(s) {
    return '<span class="pr-tag pr-' + s + '">' + esc(tt('an_status_' + s)) + '</span>';
  }

  function list(items) {
    return '<ul class="pr-list">' + items.map(function (x) { return '<li>' + x + '</li>'; }).join('') + '</ul>';
  }

  function findingItems(findings) {
    return findings.map(function (f) {
      return '<span class="pr-dot pr-' + (f.s || 'none') + '">' + ICON[f.s || 'none'] + '</span> ' + esc(msg(f));
    });
  }

  function plainItems(msgs) { return msgs.map(function (m) { return esc(msg(m)); }); }

  /* ----------------------------------------------- shared report fragments */

  function valuesTable(a) {
    var d = a.rec;
    var rows = [
      [tt('an_metric_weight'), f1(d.weight) + ' ' + tt('kg'), a.range ? tt('an_healthy_range', { min: f1(a.range.min), max: f1(a.range.max) }) : '', a.range ? a.range.status : 'none'],
      [tt('an_metric_bmi'), f1(d.bmi), a.bmi ? tt('an_bmi_' + a.bmi.cat) : '', a.bmi ? (a.range ? a.range.status : a.bmi.status) : 'none'],
      [tt('an_metric_bf'), f1(d.bf) + ' %', a.fat ? tt('an_fat_' + a.fat.cat) + ' (' + a.fat.low + '–' + f1(a.fat.high) + ' %)' : '', a.fat ? a.fat.status : 'none'],
      [tt('an_metric_fatMass'), f1(a.fatMass) + ' ' + tt('kg'), '', 'none'],
      [tt('an_metric_lean'), f1(a.leanMass) + ' ' + tt('kg'), '', 'none'],
      [tt('an_metric_muscle'), f1(d.muscle) + ' ' + tt('kg'), '', 'none'],
      [tt('an_metric_waterPct'), f1(d.waterPct) + ' % (' + f1(d.waterKg) + ' ' + tt('kg') + ')',
        a.water && a.water.lean ? tt('an_hyd_' + a.water.cls.cat) + ' · ' + f0(a.water.lean) + ' %' : '', a.water ? a.water.cls.status : 'none'],
      [tt('an_metric_bmr'), f0(d.bmr) + ' kcal', a.bmr ? tt('an_expected', { n: f0(a.bmr.expected) }) : '', 'none']
    ];
    if (a.visceral) rows.push([tt('an_metric_visceral'), f0(a.visceral.value), tt('an_visc_' + a.visceral.cat), a.visceral.status]);

    return '<table class="pr-table"><tbody>' + rows.map(function (r) {
      return '<tr><th>' + esc(r[0]) + '</th><td><b>' + esc(r[1]) + '</b></td><td>' + esc(r[2]) + '</td>' +
        '<td class="pr-c"><span class="pr-dot pr-' + r[3] + '">' + ICON[r[3]] + '</span></td></tr>';
    }).join('') + '</tbody></table>';
  }

  function assessmentBlock(a) {
    if (!a) return '';

    var meta = [genderLabel(a.rec.gender), a.rec.age ? tt('an_age_n', { n: a.rec.age }) : '', a.rec.height ? f0(a.rec.height) + ' ' + tt('cm') : '', goalLabel(a.rec.goal)]
      .filter(Boolean).join(' • ');

    return '' +
      '<section class="pr-sec">' +
        '<h2>' + esc(tt('an_single_title')) + ' — ' + esc(a.rec.date) + '</h2>' +
        '<p class="pr-sub">' + esc(meta) + (a.overall !== 'none' ? ' &nbsp; ' + statusTag(a.overall) : '') + '</p>' +
        valuesTable(a) +
        (a.warns.length ? '<div class="pr-warn">' + list(plainItems(a.warns)) + '</div>' : '') +
        list(findingItems(a.findings)) +
        (a.goalNote ? '<p><span class="pr-dot pr-' + a.goalNote.s + '">' + ICON[a.goalNote.s] + '</span> ' + esc(msg(a.goalNote)) + '</p>' : '') +
      '</section>';
  }

  function comparisonBlock(c) {
    if (!c || !c.ok) return '';

    var unit = function (r) { return r.unit ? ' ' + (r.unit === 'kg' ? tt('kg') : r.unit) : ''; };

    var rows = c.rows.map(function (r) {
      return '<tr><th>' + esc(tt('an_metric_' + r.key)) + '</th>' +
        '<td>' + esc(f1(r.from) + unit(r)) + '</td><td>' + esc(f1(r.to) + unit(r)) + '</td>' +
        '<td><b>' + esc(signed(r.d, r.dec) + unit(r)) + '</b></td>' +
        '<td class="pr-c"><span class="pr-dot pr-' + r.s + '">' + ICON[r.s] + '</span></td></tr>';
    }).join('');

    return '' +
      '<section class="pr-sec">' +
        '<h2>' + esc(tt('an_compare_title')) + '</h2>' +
        '<div class="pr-verdict pr-box-' + c.status + '">' +
          '<p class="pr-vtop">' + statusTag(c.status) + ' <span>' + esc(tt('an_days_between', { d: c.days })) + '</span></p>' +
          '<p class="pr-vtext">' + esc(msg(c.head)) + '</p>' +
          (c.head.note ? '<p>' + esc(msg(c.head.note)) + '</p>' : '') +
          (c.rateNote ? '<p>' + esc(A.rateText(c, tt)) + '</p>' : '') +
        '</div>' +
        '<h3>' + esc(tt('an_what_happened')) + '</h3>' +
        '<table class="pr-table pr-cmp"><thead><tr><th></th><th>' + esc(c.from.date) + '</th><th>' + esc(c.to.date) + '</th><th>Δ</th><th></th></tr></thead><tbody>' + rows + '</tbody></table>' +
        '<h3>' + esc(tt('an_why')) + '</h3>' + list(plainItems(c.why)) +
        '<h3>' + esc(tt('an_is_fit')) + '</h3><p><span class="pr-dot pr-' + c.status + '">' + ICON[c.status] + '</span> ' + esc(msg(c.fit)) + '</p>' +
        (c.warns.length ? '<div class="pr-warn">' + list(plainItems(c.warns)) + '</div>' : '') +
        '<h3>' + esc(tt('an_needs')) + '</h3>' + list(plainItems(c.needs)) +
      '</section>';
  }

  function referencesBlock(refs) {
    return '' +
      '<section class="pr-sec pr-refs">' +
        '<h3>' + esc(tt('an_refs_title')) + '</h3>' +
        list(refs.map(function (k) { return esc(tt(k)); })) +
        '<p class="pr-note">' + esc(tt('an_disclaimer')) + '</p>' +
      '</section>';
  }

  /* ------------------------------------------------------------- reports */

  function analysis() {
    if (!need()) return;

    var m = window.InbodyAnalysisView.model();
    var refs = m.comparison && m.comparison.ok ? m.comparison.refs : (m.assessment ? m.assessment.refs : []);

    run(page(tt('an_title'), assessmentBlock(m.assessment) + comparisonBlock(m.comparison) + referencesBlock(refs)), fileName('InBody Analysis'));
  }

  // The InBody result shown under the form: saved record, or what is currently typed.
  function recordFromForm() {
    var id = $('inbodyId') ? $('inbodyId').value : '';
    if (id) {
      var saved = state.inbodyHistory.filter(function (r) { return String(r.id) === String(id); })[0];
      if (saved) return saved;
    }

    return {
      age: num($('age').value), gender: $('gender').value, height: num($('height').value), weight: num($('weight').value),
      body_fat: num($('bodyFat').value), muscle_mass: num($('muscleMass').value), body_water: num($('bodyWater').value),
      bmr: num($('bmr').value), visceral_fat: $('visceralFat').value === '' ? null : num($('visceralFat').value),
      activity: num($('activity').value), goal: $('goal').value, measured_at: $('measuredAt').value || today()
    };
  }

  function inbody() {
    if (!need(true)) return;

    var rec = recordFromForm();
    if (!(num(rec.weight) > 0)) { toast(tt('err_weight'), 'error'); return; }

    var a = A.assess(rec);
    var snap = state.lastSnapshot;

    var targets = '';
    if (snap && num(snap.calories) > 0) {
      var cells = [
        [tt('m_tdee'), f0(snap.tdee), 'kcal'], [tt('m_calories'), f0(snap.calories), 'kcal'],
        [tt('m_protein'), f0(snap.protein), 'g'], [tt('m_carbs'), f0(snap.carbs), 'g'], [tt('m_fat'), f0(snap.fat), 'g']
      ];

      targets = '<section class="pr-sec"><h2>' + esc(tt('pr_targets')) + '</h2><div class="pr-cards">' +
        cells.map(function (c) { return '<div><small>' + esc(c[0]) + '</small><b>' + esc(c[1]) + '</b><span>' + esc(c[2]) + '</span></div>'; }).join('') +
        '</div><p class="pr-note">' + esc(tt('pr_targets_note')) + '</p></section>';
    }

    var refs = a.refs;
    run(page(tt('pr_inbody_title'), assessmentBlock(a) + targets + referencesBlock(refs)), fileName('InBody'));
  }

  /* ---- progress: charts ---- */

  function chart(title, points, unit) {
    var W = 330, H = 120, L = 36, R = 10, T = 14, B = 22;
    var vals = points.map(function (p) { return p.y; });
    var min = Math.min.apply(null, vals), max = Math.max.apply(null, vals);
    if (min === max) { min -= 1; max += 1; }
    var pad = (max - min) * 0.15; min -= pad; max += pad;

    var x = function (i) { return points.length === 1 ? (L + (W - L - R) / 2) : L + i * (W - L - R) / (points.length - 1); };
    var y = function (v) { return T + (H - T - B) * (1 - (v - min) / (max - min)); };

    var path = points.map(function (p, i) { return x(i).toFixed(1) + ',' + y(p.y).toFixed(1); }).join(' ');

    var dots = points.map(function (p, i) {
      return '<circle cx="' + x(i).toFixed(1) + '" cy="' + y(p.y).toFixed(1) + '" r="2.6"/>' +
        '<text x="' + x(i).toFixed(1) + '" y="' + (y(p.y) - 6).toFixed(1) + '" text-anchor="middle" class="pr-cv">' + esc(f1(p.y)) + '</text>';
    }).join('');

    return '' +
      '<figure class="pr-chart"><figcaption>' + esc(title) + (unit ? ' <small>(' + esc(unit) + ')</small>' : '') + '</figcaption>' +
        '<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + esc(title) + '">' +
          '<line x1="' + L + '" y1="' + (H - B) + '" x2="' + (W - R) + '" y2="' + (H - B) + '" class="pr-axis"/>' +
          '<line x1="' + L + '" y1="' + T + '" x2="' + L + '" y2="' + (H - B) + '" class="pr-axis"/>' +
          '<text x="' + (L - 4) + '" y="' + (y(max) + 3).toFixed(1) + '" text-anchor="end" class="pr-ct">' + esc(f1(max)) + '</text>' +
          '<text x="' + (L - 4) + '" y="' + (y(min) + 3).toFixed(1) + '" text-anchor="end" class="pr-ct">' + esc(f1(min)) + '</text>' +
          (points.length > 1 ? '<polyline points="' + path + '" class="pr-line"/>' : '') +
          '<g class="pr-pt">' + dots + '</g>' +
          '<text x="' + x(0).toFixed(1) + '" y="' + (H - 6) + '" text-anchor="' + (points.length === 1 ? 'middle' : 'start') + '" class="pr-ct">' + esc(points[0].label) + '</text>' +
          (points.length > 1 ? '<text x="' + x(points.length - 1).toFixed(1) + '" y="' + (H - 6) + '" text-anchor="end" class="pr-ct">' + esc(points[points.length - 1].label) + '</text>' : '') +
        '</svg></figure>';
  }

  function progress() {
    if (!need()) return;

    var list = recs().slice().reverse(); // oldest -> newest
    var ds = list.map(function (r) { return A.derive(r); });
    var hasVisc = ds.some(function (d) { return d.visceral !== null; });

    var head = ['th_date', 'th_weight', 'an_metric_fatMass', 'th_fat', 'an_metric_muscle', 'th_water', 'an_metric_bmi', 'an_metric_bmr']
      .map(function (k) { return '<th>' + esc(tt(k)) + '</th>'; }).join('') + (hasVisc ? '<th>' + esc(tt('an_metric_visceral')) + '</th>' : '');

    var rows = ds.map(function (d) {
      return '<tr><td>' + esc(d.date) + '</td><td>' + f1(d.weight) + '</td><td>' + f1(d.fatMass) + '</td><td>' + f1(d.bf) + '%</td><td>' + f1(d.muscle) +
        '</td><td>' + f1(d.waterPct) + '%</td><td>' + f1(d.bmi) + '</td><td>' + f0(d.bmr) + '</td>' +
        (hasVisc ? '<td>' + (d.visceral === null ? '—' : f0(d.visceral)) + '</td>' : '') + '</tr>';
    }).join('');

    var pts = function (get) { return ds.map(function (d) { return { label: d.date, y: get(d) }; }); };

    var charts =
      chart(tt('an_metric_weight'), pts(function (d) { return d.weight; }), tt('kg')) +
      chart(tt('an_metric_fatMass'), pts(function (d) { return d.fatMass; }), tt('kg')) +
      chart(tt('an_metric_muscle'), pts(function (d) { return d.muscle; }), tt('kg')) +
      chart(tt('an_metric_bf'), pts(function (d) { return d.bf; }), '%');

    var cmp = null;
    if (recs().length > 1) {
      var c = A.compare(recs()[1], recs()[0]);
      if (c && c.ok) cmp = c;
    }

    var body =
      '<section class="pr-sec"><h2>' + esc(tt('progress_title')) + '</h2>' +
        '<div class="pr-wide"><table class="pr-table pr-log"><thead><tr>' + head + '</tr></thead><tbody>' + rows + '</tbody></table></div></section>' +
      '<section class="pr-sec"><h2>' + esc(tt('pr_trends')) + '</h2><div class="pr-charts">' + charts + '</div></section>' +
      (cmp ? comparisonBlock(cmp) : '') +
      referencesBlock(cmp ? cmp.refs : A.assess(recs()[0]).refs);

    run(page(tt('progress_title'), body), fileName('Progress'));
  }

  /* ---- meal schedule ---- */

  function schedule(sched, meals) {
    if (!state.selectedClient) return;

    var byDay = {};
    meals.forEach(function (m) { (byDay[m.day_number] = byDay[m.day_number] || []).push(m); });
    var days = Object.keys(byDay).map(Number).sort(function (a, b) { return a - b; });

    var sum = function (items) {
      return items.reduce(function (o, i) {
        o.c += num(i.calories); o.p += num(i.protein); o.k += num(i.carbs); o.f += num(i.fat); o.b += num(i.fiber);
        return o;
      }, { c: 0, p: 0, k: 0, f: 0, b: 0 });
    };

    var ordinals = String(tt('ordinals')).split('|');
    var dayLabel = function (d) { return ordinals[d - 1] ? tt('day_ord', { o: ordinals[d - 1] }) : tt('day_n', { n: d }); };

    var withFood = 0, kcalSum = 0;

    var dayHtml = days.map(function (d) {
      var list = byDay[d];
      var items = [].concat.apply([], list.map(function (m) { return m.items || []; }));
      var tot = sum(items);
      if (tot.c > 0) { withFood++; kcalSum += tot.c; }

      var date = sched.start_date ? addDaysIso(sched.start_date, d - 1) : '';

      var mealRows = list.map(function (m, idx) {
        var its = m.items || [];
        var mt = sum(its);

        if (!its.length) {
          return '<tr class="pr-meal-head"><th colspan="7">' + esc(m.name) + ' <small>(' + esc(tt('meal_n', { n: idx + 1 })) + ')</small> — ' + esc(tt('mp_empty_meal')) + '</th></tr>';
        }

        return '<tr class="pr-meal-head"><th colspan="7">' + esc(m.name) + ' <small>(' + esc(tt('meal_n', { n: idx + 1 })) + ')</small></th></tr>' +
          its.map(function (i) {
            return '<tr><td>' + esc(itemName(i)) + '</td><td>' + f0(i.grams) + '</td><td>' + f0(i.calories) + '</td><td>' + f1(i.protein) + '</td><td>' + f1(i.carbs) + '</td><td>' + f1(i.fat) + '</td><td>' + f1(i.fiber) + '</td></tr>';
          }).join('') +
          '<tr class="pr-sub-total"><td>' + esc(tt('pr_meal_total')) + '</td><td></td><td>' + f0(mt.c) + '</td><td>' + f1(mt.p) + '</td><td>' + f1(mt.k) + '</td><td>' + f1(mt.f) + '</td><td>' + f1(mt.b) + '</td></tr>' +
          (m.notes ? '<tr><td colspan="7" class="pr-mnote">' + esc(m.notes) + '</td></tr>' : '');
      }).join('');

      return '' +
        '<section class="pr-day">' +
          '<h3>' + esc(dayLabel(d)) + (date ? ' <small>' + esc(date) + '</small>' : '') +
            (tot.c > 0 ? '<span class="pr-day-tot">' + f0(tot.c) + ' kcal · P ' + f1(tot.p) + ' · C ' + f1(tot.k) + ' · F ' + f1(tot.f) + '</span>' : '') + '</h3>' +
          '<table class="pr-table pr-food"><thead><tr><th>' + esc(tt('pr_food')) + '</th><th>' + esc(tt('pr_grams')) + '</th><th>' + esc(tt('m_calories')) + '</th><th>P</th><th>C</th><th>F</th><th>' + esc(tt('m_fiber')) + '</th></tr></thead><tbody>' + mealRows + '</tbody></table>' +
        '</section>';
    }).join('');

    var latest = recs()[0] ? A.derive(recs()[0]) : null;
    var target = null;
    if (typeof targetsFromRecord === 'function' && recs()[0]) target = targetsFromRecord(recs()[0]);

    var summary = '<p class="pr-sub">' + esc(sched.title) + ' — ' + esc(tt('mp_stat_days', { n: sched.days_count })) +
      (withFood ? ' — ' + esc(tt('mp_stat_avg', { n: Math.round(kcalSum / withFood) })) : '') +
      (target ? ' — ' + esc(tt('pr_target_kcal', { n: f0(target.calories) })) : '') + '</p>' +
      (sched.notes ? '<p class="pr-note">' + esc(sched.notes) + '</p>' : '') +
      (latest ? '' : '');

    run(page(tt('tab_' + sched.schedule_type), summary + dayHtml + '<p class="pr-note">' + esc(tt('foods_source')) + '</p>'), fileName(sched.title));
  }

  function addDaysIso(iso, days) {
    var p = String(iso).split('-').map(Number);
    if (p.length !== 3 || p.some(isNaN)) return '';
    return new Date(Date.UTC(p[0], p[1] - 1, p[2] + days)).toISOString().slice(0, 10);
  }


  /* ---- month summary / food plan / training plan (Client → Month) ---- */

  function cardsHTML(cells) {
    return '<div class="pr-cards">' + cells.map(function (c) {
      return '<div><small>' + esc(c[0]) + '</small><b>' + esc(c[1]) + '</b><span>' + esc(c[2] || '') + '</span></div>';
    }).join('') + '</div>';
  }

  function foodPlanBlock(plan) {
    if (!plan || !plan.items.length) return '<p class="pr-note">' + esc(tt('mo_no_food')) + '</p>';
    var t = window.MonthStore.foodTotals(plan);
    var rows = plan.items.map(function (i) {
      var u = i.unit && i.unit !== 'g' ? i.unit : tt('fp_g');
      var g = i.unit && i.unit !== 'g' && i.grams ? ' (' + f0(i.grams) + ' ' + tt('fp_g') + ')' : '';
      return '<tr><td>' + esc(i.food_name) + (i.notes ? '<br><small>' + esc(i.notes) + '</small>' : '') + '</td><td>' + esc(f1(i.amount) + ' ' + u + g) + '</td><td>' + f0(i.calories) +
        '</td><td>' + f1(i.protein) + '</td><td>' + f1(i.carbs) + '</td><td>' + f1(i.fat) + '</td><td>' + f1(i.fiber) + '</td></tr>';
    }).join('');
    return '<table class="pr-table pr-food"><thead><tr><th>' + esc(tt('fp_food')) + '</th><th>' + esc(tt('fp_amount')) + '</th><th>' + esc(tt('m_calories')) + '</th><th>P</th><th>C</th><th>F</th><th>' + esc(tt('m_fiber')) + '</th></tr></thead><tbody>' + rows +
      '<tr class="pr-sub-total"><td colspan="2">' + esc(tt('fp_total')) + '</td><td>' + f0(t.calories) + '</td><td>' + f1(t.protein) + '</td><td>' + f1(t.carbs) + '</td><td>' + f1(t.fat) + '</td><td>' + f1(t.fiber) + '</td></tr></tbody></table>' +
      (plan.notes ? '<p class="pr-note">' + esc(plan.notes) + '</p>' : '');
  }

  function trainingBlock(plan) {
    if (!plan || !plan.days.length) return '<p class="pr-note">' + esc(tt('mo_no_training')) + '</p>';
    var days = plan.days.map(function (d, i) {
      var muscles = (d.muscles || []).map(window.Training.mName).join(' • ');
      var ex = (d.exercises || []).filter(function (x) { return x.name; }).map(function (x) {
        return '<tr><td>' + esc(x.name) + '</td><td>' + esc(x.sets || '') + '</td><td>' + esc(x.reps || '') + '</td><td>' + esc(x.notes || '') + '</td></tr>';
      }).join('');
      return '<section class="pr-day"><h3>' + (i + 1) + '. ' + esc(d.name || tt('tr_day_name')) + (muscles ? '<small>' + esc(muscles) + '</small>' : '') + '</h3>' +
        (ex ? '<table class="pr-table pr-food"><thead><tr><th>' + esc(tt('tr_ex_name')) + '</th><th>' + esc(tt('tr_sets')) + '</th><th>' + esc(tt('tr_reps')) + '</th><th>' + esc(tt('tr_ex_notes')) + '</th></tr></thead><tbody>' + ex + '</tbody></table>' : '') +
        (d.notes ? '<p class="pr-note">' + esc(d.notes) + '</p>' : '') + '</section>';
    }).join('');
    return '<p class="pr-sub">' + esc(window.Training.tName(plan.template)) + ' — ' + esc(tt('tr_n_days', { n: plan.days.length })) + '</p>' + days + (plan.notes ? '<p class="pr-note">' + esc(plan.notes) + '</p>' : '');
  }

  function injuriesBlock(list) {
    if (!list.length) return '<p class="pr-note">' + esc(tt('mo_no_injuries')) + '</p>';
    return list_(list.map(function (i) {
      return esc(window.Injuries.labelOf(i)) + (i.injury_date ? ' — ' + esc(tt('inj_from') + ' ' + i.injury_date) : '') + (i.healed_date ? ' — ' + esc(tt('inj_healed') + ' ' + i.healed_date) : '') + (i.notes ? ' — ' + esc(i.notes) : '');
    }));
  }
  function list_(items) { return list(items); }

  function foodPlanReport() {
    if (!need(true)) return;
    var S = window.MonthStore;
    run(page(tt('tab_foodplan'), '<section class="pr-sec">' + foodPlanBlock(S.foodPlanOf(S.S.month)) + '</section><p class="pr-note">' + esc(tt('foods_source')) + '</p>'), fileName('Food plan'));
  }

  function trainingReport() {
    if (!need(true)) return;
    var S = window.MonthStore;
    var inj = S.injuriesOf(S.S.month);
    run(page(tt('tr_title'), '<section class="pr-sec">' + trainingBlock(S.trainingPlanOf(S.S.month)) + '</section>' +
      (inj.length ? '<section class="pr-sec"><h2>' + esc(tt('inj_title')) + '</h2>' + injuriesBlock(inj) + '</section>' : '')), fileName('Training'));
  }

  function monthReport() {
    if (!need(true)) return;
    var S = window.MonthStore, key = S.S.month, f = window.MonthUI.figures(key);
    var body = '';

    if (f.last) {
      var d = f.d;
      body += '<section class="pr-sec"><h2>' + esc(tt('mo_inbody')) + '</h2>' + cardsHTML([
        [tt('an_metric_weight'), f1(d.weight), tt('kg')], [tt('an_metric_bf'), f1(d.bf), '%'], [tt('an_metric_muscle'), f1(d.muscle), tt('kg')],
        [tt('an_metric_waterPct'), f1(d.waterPct), '%'], [tt('an_metric_bmr'), f0(d.bmr), 'kcal']]) +
        '<p class="pr-note">' + esc(tt('mo_n_records', { n: f.recs.length, a: f.first.measured_at, b: f.last.measured_at })) + '</p>';
      if (f.recs.length > 1) { var c1 = A.compare(f.first, f.last); if (c1 && c1.ok) body += comparisonBlock(c1); }
      body += '</section>';
    } else body += '<section class="pr-sec"><h2>' + esc(tt('mo_inbody')) + '</h2><p class="pr-note">' + esc(tt('mo_no_inbody')) + '</p></section>';

    body += '<section class="pr-sec"><h2>' + esc(tt('tab_foodplan')) + '</h2>' + foodPlanBlock(S.foodPlanOf(key)) + '</section>';
    body += '<section class="pr-sec"><h2>' + esc(tt('tab_training')) + '</h2>' + trainingBlock(S.trainingPlanOf(key)) + '</section>';
    body += '<section class="pr-sec"><h2>' + esc(tt('inj_title')) + '</h2>' + injuriesBlock(f.injuries) + '</section>';
    if (f.notes) body += '<section class="pr-sec"><h2>' + esc(tt('mo_notes')) + '</h2><p>' + esc(f.notes) + '</p></section>';

    var other = window.MonthUI.defaultCompare(key);
    if (other) {
      var older = MU.cmp(other, key) < 0 ? other : key, newer = older === key ? other : key;
      var rows = window.MonthUI.compareRows(window.MonthUI.figures(older), window.MonthUI.figures(newer)).map(function (r) {
        return '<tr><th>' + esc(r[0]) + '</th><td>' + esc(r[1]) + '</td><td>' + esc(r[2]) + '</td><td><b>' + esc(r[3]) + '</b></td></tr>';
      }).join('');
      var lang = (window.appSettings && window.appSettings.getLang()) || 'ar';
      body += '<section class="pr-sec"><h2>' + esc(tt('mo_compare')) + '</h2><table class="pr-table pr-cmp"><thead><tr><th></th><th>' + esc(MU.label(older, lang)) + '</th><th>' + esc(MU.label(newer, lang)) + '</th><th>Δ</th></tr></thead><tbody>' + rows + '</tbody></table></section>';
    }

    run(page(tt('mo_summary_of', { m: monthLabel() }), body), fileName('Month ' + key));
  }

  /* --------------------------------------------------------------- events */

  document.addEventListener('click', function (event) {
    var btn = event.target.closest ? event.target.closest('button') : null;
    if (!btn) return;

    if (btn.id === 'printAnalysisBtn') analysis();
    else if (btn.id === 'printProgressBtn') progress();
    else if (btn.id === 'printInbodyBtn') inbody();
    else if (btn.getAttribute('data-print') === 'month') monthReport();
    else if (btn.getAttribute('data-print') === 'foodplan') foodPlanReport();
    else if (btn.getAttribute('data-print') === 'training') trainingReport();
  });

  window.addEventListener('beforeprint', function () {
    // Ctrl+P while a report is not prepared: print nothing extra (the normal page is hidden for print only when is-printing).
  });

  window.PrintReports = { analysis: analysis, inbody: inbody, progress: progress, schedule: schedule, month: monthReport, foodPlan: foodPlanReport, training: trainingReport };

  /* ------------------------------------------------------------- messages */

  var MSG = {
    ar: {
      pr_client: 'العميل', pr_coach: 'الكابتن', pr_date: 'التاريخ',
      pr_footer: 'تقرير مساعد للمدرب وليس تشخيصًا طبيًا. القيم الغذائية لكل 100 جم مصدرها USDA FoodData Central.',
      pr_inbody_title: 'نتيجة تحليل InBody',
      pr_targets: 'الاحتياجات المحسوبة',
      pr_targets_note: 'المعادلة: BMR × النشاط، تعديل حسب الهدف، بروتين 1.8 جم/كجم، دهون 0.8 جم/كجم، والكارب المتبقي.',
      pr_trends: 'تطور القيم',
      pr_meal_total: 'إجمالي الوجبة',
      pr_food: 'الصنف', pr_grams: 'جم',
      pr_target_kcal: 'هدف InBody {n} kcal'
    },
    en: {
      pr_client: 'Client', pr_coach: 'Coach', pr_date: 'Date',
      pr_footer: 'A coaching aid, not a medical diagnosis. Nutrient values are per 100 g from USDA FoodData Central.',
      pr_inbody_title: 'InBody analysis result',
      pr_targets: 'Calculated needs',
      pr_targets_note: 'Formula: BMR × activity, goal adjustment, protein 1.8 g/kg, fat 0.8 g/kg, remaining calories as carbs.',
      pr_trends: 'Trends',
      pr_meal_total: 'Meal total',
      pr_food: 'Food', pr_grams: 'g',
      pr_target_kcal: 'InBody target {n} kcal'
    }
  };

  if (window.appSettings && window.appSettings.extend) window.appSettings.extend(MSG);
})();
