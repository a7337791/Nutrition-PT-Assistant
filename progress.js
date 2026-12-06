/*
  progress.js — progress indicators for the selected client.

  Statuses are NOT decided by "did the number go down/up". They come from InbodyAnalysis
  (analysis.js), which compares the LATEST measurement with the PREVIOUS one and judges each change
  by its cause (fat vs muscle vs water), the person's own age / sex / height, the time between
  measurements and published references:
    good   🟢 appropriate change
    watch  🟡 needs follow-up / partly appropriate
    bad    🔴 inappropriate change / needs intervention
    none   ⚪ not enough data (first record, or too short a period)

  Calories compare the average daily calories of the coach's newest meal schedule
  (daily / weekly / monthly tabs) with the calorie target calculated from the latest InBody.

  Data comes from state.inbodyHistory (loaded by script.js, newest first). No extra queries.
*/
(function () {
  'use strict';

  var tt = function (key, vars) { return window.t ? window.t(key, vars) : key; };
  var esc = function (v) {
    return String(v == null ? '' : v).replace(/[&<>'"]/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' }[c];
    });
  };
  var n = function (v) { return Number(v) || 0; };
  var round2 = function (v) { return Math.round(v * 100) / 100; };

  var ICON = { good: '🟢', watch: '🟡', bad: '🔴', none: '⚪' };
  var RANK = { good: 0, watch: 1, bad: 2 };

  var A = window.InbodyAnalysis;

  // key -> how to read the value from a record, and which row of the comparison judges it
  var INDICATORS = [
    { key: 'weight', row: 'weight', unit: 'kg', dec: 1, core: true, get: function (r) { return n(r.weight); } },
    { key: 'fat', row: 'bf', unit: '%', dec: 1, core: true, get: function (r) { return n(r.body_fat); } },
    { key: 'muscle', row: 'muscle', unit: 'kg', dec: 1, core: true, get: function (r) { return n(r.muscle_mass); } },
    { key: 'water', row: 'waterPct', unit: '%', dec: 1, get: function (r) { return n(r.body_water); } },
    { key: 'bmi', row: 'bmi', unit: '', dec: 1,
      get: function (r) { var h = n(r.height) / 100; return h > 0 ? n(r.weight) / (h * h) : 0; } },
    { key: 'bmr', row: 'bmr', unit: 'kcal', dec: 0, get: function (r) { return n(r.bmr); } }
  ];

  function fmtNum(v, dec) {
    var f = Math.pow(10, dec);
    return String(Math.round(v * f) / f);
  }

  function signed(v, dec) {
    var s = fmtNum(Math.abs(v), dec);
    return (v > 0 ? '+' : v < 0 ? '−' : '') + s;
  }

  function sparkline(values) {
    if (values.length < 2) return '';

    var w = 100, h = 30, pad = 3;
    var min = Math.min.apply(null, values);
    var max = Math.max.apply(null, values);
    var span = max - min || 1;

    var pts = values.map(function (v, i) {
      var x = pad + (i * (w - pad * 2)) / (values.length - 1);
      var y = h - pad - ((v - min) / span) * (h - pad * 2);
      return x.toFixed(1) + ',' + y.toFixed(1);
    });

    var last = pts[pts.length - 1].split(',');

    return '<svg class="spark" viewBox="0 0 ' + w + ' ' + h + '" preserveAspectRatio="none" aria-hidden="true">' +
      '<polyline points="' + pts.join(' ') + '" fill="none" stroke="currentColor" stroke-width="2" ' +
      'stroke-linecap="round" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>' +
      '<circle cx="' + last[0] + '" cy="' + last[1] + '" r="2.4" fill="currentColor"/></svg>';
  }

  function badge(status) {
    return '<span class="status-badge s-' + status + '">' + ICON[status] + ' ' + esc(tt('st_' + status)) + '</span>';
  }

  /* records: newest first (state.inbodyHistory); statusOf: row key -> status from the analysis */
  function buildIndicator(def, recs, statusOf) {
    // Only records that really have this value take part in the comparison.
    var valid = recs.filter(function (r) { return def.get(r) > 0; });
    if (!valid.length) return null;

    var cur = valid[0];
    var prev = valid[1] || null;
    var first = valid[valid.length - 1];
    var curV = def.get(cur);

    var out = {
      def: def,
      value: curV,
      status: statusOf(def.key, def.row),
      delta: null,
      prevDate: null,
      sinceFirst: null,
      series: valid.slice(0, 12).reverse().map(def.get)
    };

    if (prev) {
      out.delta = curV - def.get(prev);
      out.prevDate = prev.measured_at;
    }

    if (valid.length > 2) out.sinceFirst = curV - def.get(first);

    return out;
  }

  function caloriesIndicator(recs) {
    if (typeof targetsFromRecord !== 'function') return null;

    var cur = targetsFromRecord(recs[0]);
    if (!cur || n(cur.calories) <= 0) return null;

    var prev = recs[1] ? targetsFromRecord(recs[1]) : null;
    var target = n(cur.calories);

    var planKcal = 0;

    // The month's Food Plan (total of the plan) comes first; the weekly / monthly meal planners are the fallback.
    if (window.MonthStore && window.MonthStore.S.month) {
      planKcal = n(window.MonthStore.foodTotals(window.MonthStore.foodPlanOf(window.MonthStore.S.month)).calories);
    }

    if (!(planKcal > 0) && window.mealPlanner && typeof window.mealPlanner.avgDailyKcal === 'function') {
      planKcal = n(window.mealPlanner.avgDailyKcal());
    }

    var status = 'none';
    var note = tt('cal_no_plan');

    if (planKcal > 0) {
      var gap = Math.abs(planKcal - target) / target;
      status = gap <= 0.05 ? 'good' : gap <= 0.1 ? 'watch' : 'bad';
      note = tt('cal_plan_vs_target', { plan: Math.round(planKcal), target: Math.round(target) });
    }

    return {
      def: { key: 'calories', unit: 'kcal', dec: 0 },
      value: target,
      status: status,
      delta: prev && n(prev.calories) > 0 ? target - n(prev.calories) : null,
      prevDate: prev ? recs[1].measured_at : null,
      sinceFirst: null,
      note: note,
      series: []
    };
  }

  function cardHTML(ind) {
    var d = ind.def;
    var deltaHTML = '';

    if (ind.delta !== null) {
      var dv = round2(ind.delta);
      var arrow = dv > 0 ? '▲' : dv < 0 ? '▼' : '■';
      deltaHTML =
        '<div class="ind-delta">' + arrow + ' <b>' + signed(dv, d.dec) + '</b> ' + esc(d.unit) +
        ' <span>' + esc(tt('since_date', { date: ind.prevDate })) + '</span></div>';
    } else {
      deltaHTML = '<div class="ind-delta muted">' + esc(tt('one_record_only')) + '</div>';
    }

    var extra = '';
    if (ind.sinceFirst !== null) {
      extra = '<div class="ind-note">' + esc(tt('since_first', { v: signed(round2(ind.sinceFirst), d.dec) + ' ' + d.unit })) + '</div>';
    }
    if (ind.note) extra += '<div class="ind-note">' + esc(ind.note) + '</div>';

    return '' +
      '<div class="ind-card s-' + ind.status + '">' +
        '<div class="ind-top">' +
          '<span class="ind-label">' + esc(tt('ind_' + d.key)) + '</span>' +
          badge(ind.status) +
        '</div>' +
        '<div class="ind-value"><strong>' + fmtNum(ind.value, d.dec) + '</strong><small>' + esc(d.unit) + '</small></div>' +
        deltaHTML + extra +
        (ind.series.length > 1 ? '<div class="ind-spark">' + sparkline(ind.series) + '</div>' : '') +
      '</div>';
  }

  function render() {
    var box = document.getElementById('progressInsights');
    if (!box) return;

    var recs = window.MonthCtx ? window.MonthCtx.upTo() : ((typeof state !== 'undefined' && state.inbodyHistory) || []);

    if (!recs.length) {
      box.innerHTML = '';
      return;
    }

    var cmp = null;
    var cur = A ? A.assess(recs[0]) : null;

    if (A && recs.length > 1) {
      var c = A.compare(recs[1], recs[0]);
      if (c && c.ok) cmp = c;
    }

    var rowStatus = {};
    if (cmp) cmp.rows.forEach(function (r) { rowStatus[r.key] = r.s; });

    var statusOf = function (key, row) {
      if (key === 'bmi') return cur && cur.range && cur.adult ? cur.range.status : 'none';
      if (cmp && cmp.shortPeriod && key !== 'bmi') return 'none';
      return rowStatus[row] || 'none';
    };

    var list = [];

    INDICATORS.forEach(function (def) {
      var ind = buildIndicator(def, recs, statusOf);
      if (ind) list.push(ind);
    });

    var cal = caloriesIndicator(recs);
    if (cal) list.push(cal);

    // Overall state = the analysis verdict of the two latest measurements (cause-based),
    // or the assessment of the single measurement when there is only one.
    var summary = '';

    if (cmp) {
      summary = '<p class="insights-summary">' + badge(cmp.status) + ' <span>' + esc(A.text(cmp.head, tt)) +
        (cmp.head.note ? ' ' + esc(A.text(cmp.head.note, tt)) : '') + '</span></p>' +
        (cmp.rateNote ? '<p class="insights-rate">' + esc(A.rateText(cmp, tt)) + '</p>' : '') +
        '<p class="insights-more"><button type="button" class="link-button" data-an-go="analysis">' + esc(tt('open_analysis')) + '</button></p>';
    } else if (cur && cur.overall !== 'none') {
      summary = '<p class="insights-summary">' + badge(cur.overall) + ' <span>' + esc(tt('overall_single')) + '</span></p>' +
        '<p class="insights-more"><button type="button" class="link-button" data-an-go="analysis">' + esc(tt('open_analysis')) + '</button></p>';
    } else {
      summary = '<p class="insights-summary">' + badge('none') + ' <span>' + esc(tt('overall_none')) + '</span></p>';
    }

    box.innerHTML = summary + '<div class="ind-grid">' + list.map(cardHTML).join('') + '</div>';
  }

  var MSG = {
    ar: {
      ind_bmi: 'BMI',
      cal_no_plan: 'لا توجد وجبات محفوظة بأصناف للمقارنة مع الهدف.',
      open_analysis: 'عرض التحليل الكامل ←',
      overall_single: 'قياس واحد فقط: راجع تبويب INBODY ANALYSIS لتقييمه. المقارنة تتطلب قياسين.'
    },
    en: {
      ind_bmi: 'BMI',
      cal_no_plan: 'No saved meals with foods yet to compare with the target.',
      open_analysis: 'Open the full analysis →',
      overall_single: 'Only one measurement: see the INBODY ANALYSIS tab for its assessment. A comparison needs two.'
    }
  };
  if (window.appSettings && window.appSettings.extend) window.appSettings.extend(MSG);

  window.renderProgressInsights = render;

  window.addEventListener('progress:changed', render);
  window.addEventListener('lang:changed', render);
  window.addEventListener('month:changed', render);
  window.addEventListener('store:changed', render);
  window.addEventListener('client:cleared', function () {
    var box = document.getElementById('progressInsights');
    if (box) box.innerHTML = '';
  });

  // The saved plan can change while another tab is open: refresh when this tab is shown.
  window.addEventListener('tab:changed', function (e) {
    if (e.detail && e.detail.tab === 'progress') render();
  });

  // "+ New measurement": a fresh form (today's date, values pre-filled from the last one).
  document.addEventListener('click', function (event) {
    var btn = event.target.closest ? event.target.closest('#newMeasurementBtn') : null;
    if (!btn || typeof resetInbody !== 'function') return;

    resetInbody();

    var form = document.getElementById('inbodyForm');
    if (form) form.scrollIntoView({ behavior: 'smooth', block: 'center' });

    var first = document.getElementById('weight');
    if (first) first.focus({ preventScroll: true });
  });
})();
