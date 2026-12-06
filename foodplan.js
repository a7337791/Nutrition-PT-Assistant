/*
  foodplan.js — "Food Plan / خطة المأكولات" tab (replaces the daily meal-by-meal planner).

  The client says what he has at home (rice, chicken, eggs...). The coach adds those foods and sets how much
  of each to eat; the totals (calories / protein / carbs / fat / fiber) are calculated automatically.
  One plan per client + month (food_plans / food_plan_items). Foods come from state.foods (shared foods +
  THIS coach's private custom foods) or can be typed freely with their own values.

  Amounts: grams, or the food's household unit when it has one (e.g. 3 eggs = 3 × 50 g).
  Values follow the amount automatically (FoodLib.portion) and stay editable before saving.
*/
(function () {
  'use strict';

  var tt = function (k, v) { return window.t ? window.t(k, v) : k; };
  var lang = function () { return (window.appSettings && window.appSettings.getLang && window.appSettings.getLang()) || 'ar'; };
  var E = function (v) { return String(v == null ? '' : v).replace(/[&<>'"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' }[c]; }); };
  var N = function (v) { var x = Number(v); return isFinite(x) ? x : 0; };
  var r1 = function (v) { return String(Math.round(N(v) * 10) / 10); };
  var r0 = function (v) { return String(Math.round(N(v))); };
  var MU = window.MonthUtil;
  var el = function (id) { return document.getElementById(id); };

  // draft of the add / edit form
  var F = null;        // null = closed
  var busy = false;

  function blank() {
    return { id: null, mode: 'db', foodId: '', name: '', amount: '', unit: 'g', calories: '', protein: '', carbs: '', fat: '', fiber: '', notes: '', q: '', cat: '' };
  }

  function foodById(id) {
    return (state.foods || []).filter(function (f) { return String(f.id) === String(id); })[0] || null;
  }

  function foodDisplay(f) { return typeof foodName === 'function' ? foodName(f) : (f.name_ar || f.name_en || ''); }

  // grams that the entered amount represents (null when the food has no gram basis)
  function gramsOf(d) {
    var a = N(d.amount);
    if (!(a > 0)) return 0;
    if (d.mode === 'db') {
      var f = foodById(d.foodId), srv = f && window.FoodLib ? window.FoodLib.serving(f) : null;
      if (srv && d.unit === srv.unit) return a * srv.grams;
    }
    return a;
  }

  function recalc(d) {
    if (d.mode !== 'db') return;
    var f = foodById(d.foodId), g = gramsOf(d);
    if (!f || !(g > 0)) return;
    var p = window.FoodLib.portion(f, g);
    d.calories = r1(p.calories); d.protein = r1(p.protein); d.carbs = r1(p.carbs); d.fat = r1(p.fat); d.fiber = r1(p.fiber);
  }

  function totalsHTML(t) {
    var cells = [['t-kcal', tt('m_calories'), r0(t.calories), 'kcal'], ['t-protein', tt('m_protein'), r1(t.protein), 'g'],
      ['t-carbs', tt('m_carbs'), r1(t.carbs), 'g'], ['t-fat', tt('m_fat'), r1(t.fat), 'g'], ['t-fiber', tt('m_fiber'), r1(t.fiber), 'g']];
    return '<div class="meal-total fp-total">' + cells.map(function (c) {
      return '<div class="total-item ' + c[0] + '"><span>' + E(c[1]) + '</span><strong>' + c[2] + '</strong><small>' + c[3] + '</small></div>';
    }).join('') + '</div>';
  }

  function unitLabel(it) { return it.unit && it.unit !== 'g' ? it.unit : tt('fp_g'); }

  function tableHTML(plan) {
    if (!plan || !plan.items.length) return '<div class="empty fp-empty">' + E(tt('fp_empty')) + '</div>';

    var rows = plan.items.map(function (it) {
      var gtxt = it.unit && it.unit !== 'g' && it.grams ? ' <small>(' + r0(it.grams) + ' ' + E(tt('fp_g')) + ')</small>' : '';
      return '<tr data-item="' + E(it.id) + '">' +
        '<td data-label="' + E(tt('fp_food')) + '"><strong>' + E(it.food_name) + '</strong>' + (it.notes ? '<small class="fp-note">' + E(it.notes) + '</small>' : '') + '</td>' +
        '<td data-label="' + E(tt('fp_amount')) + '">' + r1(it.amount) + ' ' + E(unitLabel(it)) + gtxt + '</td>' +
        '<td data-label="' + E(tt('m_calories')) + '">' + r0(it.calories) + '</td>' +
        '<td data-label="' + E(tt('m_protein')) + '">' + r1(it.protein) + '</td>' +
        '<td data-label="' + E(tt('m_carbs')) + '">' + r1(it.carbs) + '</td>' +
        '<td data-label="' + E(tt('m_fat')) + '">' + r1(it.fat) + '</td>' +
        '<td data-label="' + E(tt('m_fiber')) + '">' + r1(it.fiber) + '</td>' +
        '<td class="cell-actions"><button type="button" class="link-button" data-fp="edit">' + E(tt('edit')) + '</button>' +
        '<button type="button" class="link-button danger-link" data-fp="del">' + E(tt('delete')) + '</button></td></tr>';
    }).join('');

    var t = window.MonthStore.foodTotals(plan);
    return '<div class="table-wrap"><table class="progress-table fp-table"><thead><tr>' +
      ['fp_food', 'fp_amount', 'm_calories', 'm_protein', 'm_carbs', 'm_fat', 'm_fiber'].map(function (k) { return '<th>' + E(tt(k)) + '</th>'; }).join('') + '<th></th></tr></thead>' +
      '<tbody>' + rows + '</tbody>' +
      '<tfoot><tr class="fp-sum"><td colspan="2">' + E(tt('fp_total')) + '</td><td>' + r0(t.calories) + '</td><td>' + r1(t.protein) + '</td><td>' + r1(t.carbs) + '</td><td>' + r1(t.fat) + '</td><td>' + r1(t.fiber) + '</td><td></td></tr></tfoot></table></div>';
  }

  /* ------------------------------------------------------------- the form */

  function pickerList(d) {
    var q = String(d.q || '').trim().toLowerCase();
    var list = (state.foods || []).filter(function (f) { return window.FoodLib.matches(f, d.cat, q); })
      .sort(function (a, b) { return foodDisplay(a).localeCompare(foodDisplay(b), lang()); }).slice(0, 60);

    if (!list.length) return '<div class="empty">' + E(tt('no_foods')) + '</div>';
    return '<div class="food-grid">' + list.map(function (f) {
      return '<button type="button" class="food-chip' + (String(f.id) === String(d.foodId) ? ' selected' : '') + '" data-fp="pick" data-id="' + E(f.id) + '">' +
        '<strong>' + E(foodDisplay(f)) + '</strong><small>' + r0(f.calories) + ' ' + E(tt('kcal')) + E(window.FoodLib.basisText(f)) + '</small></button>';
    }).join('') + '</div>';
  }

  function catButtons(d) {
    var cats = (typeof CATEGORIES !== 'undefined' ? CATEGORIES : []).concat(['custom']);
    return '<button type="button" class="cat-btn' + (!d.cat ? ' active' : '') + '" data-fp="cat" data-cat="">' + E(tt('cat_all')) + '</button>' +
      cats.map(function (c) { return '<button type="button" class="cat-btn' + (c === 'custom' ? ' cat-custom' : '') + (d.cat === c ? ' active' : '') + '" data-fp="cat" data-cat="' + c + '">' + E(tt('cat_' + c)) + '</button>'; }).join('');
  }

  function macroInputs(d) {
    var fld = function (k, label) {
      return '<div class="input-group"><label>' + E(label) + '</label><input type="number" min="0" step="any" inputmode="decimal" data-ff="' + k + '" value="' + E(d[k]) + '"></div>';
    };
    return '<div class="form-grid fp-macros">' + fld('calories', tt('m_calories') + ' (kcal)') + fld('protein', tt('m_protein') + ' (g)') +
      fld('carbs', tt('m_carbs') + ' (g)') + fld('fat', tt('m_fat') + ' (g)') + fld('fiber', tt('m_fiber') + ' (g)') + '</div>';
  }

  function formHTML() {
    var d = F, f = d.mode === 'db' ? foodById(d.foodId) : null;
    var srv = f ? window.FoodLib.serving(f) : null;

    var unitSel = '';
    if (d.mode === 'db') {
      unitSel = '<select data-ff="unit" aria-label="' + E(tt('fp_unit')) + '"><option value="g"' + (d.unit === 'g' ? ' selected' : '') + '>' + E(tt('fp_g')) + '</option>' +
        (srv ? '<option value="' + E(srv.unit) + '"' + (d.unit === srv.unit ? ' selected' : '') + '>' + E(srv.unit) + ' (' + srv.grams + ' ' + E(tt('fp_g')) + ')</option>' : '') + '</select>';
    } else {
      unitSel = '<input data-ff="unit" value="' + E(d.unit === 'g' ? '' : d.unit) + '" placeholder="' + E(tt('fp_unit_free')) + '" maxlength="20" aria-label="' + E(tt('fp_unit')) + '">';
    }

    var top = d.mode === 'db'
      ? '<div class="fp-picker"><div class="picker-cats" role="group">' + catButtons(d) + '</div>' +
          '<input type="search" class="picker-search" data-ff="q" value="' + E(d.q) + '" placeholder="' + E(tt('search_food_ph')) + '" aria-label="' + E(tt('search_food_ph')) + '">' +
          '<div class="picker-list" data-fp-region="list">' + pickerList(d) + '</div></div>' +
        (f ? '<p class="fp-picked">✔ ' + E(foodDisplay(f)) + '</p>' : '')
      : '<div class="input-group full"><label>' + E(tt('fp_food_name')) + '</label><input data-ff="name" value="' + E(d.name) + '" maxlength="80"></div>';

    return '<section class="card fp-form" data-fp-form><div class="section-head"><h3>' + E(tt(d.id ? 'fp_edit_item' : 'fp_add_item')) + '</h3>' +
      '<div class="fp-mode"><button type="button" class="chip' + (d.mode === 'db' ? ' on' : '') + '" data-fp="mode" data-mode="db">' + E(tt('fp_from_list')) + '</button>' +
      '<button type="button" class="chip' + (d.mode === 'free' ? ' on' : '') + '" data-fp="mode" data-mode="free">' + E(tt('fp_free_entry')) + '</button></div></div>' +
      top +
      '<div class="fp-amount-row"><div class="input-group"><label>' + E(tt('fp_amount')) + '</label><input type="number" min="0" step="any" inputmode="decimal" data-ff="amount" value="' + E(d.amount) + '"></div>' +
        '<div class="input-group"><label>' + E(tt('fp_unit')) + '</label>' + unitSel + '</div></div>' +
      '<p class="hint">' + E(d.mode === 'db' ? tt('fp_auto_hint') : tt('fp_free_hint')) + '</p>' +
      macroInputs(d) +
      '<div class="input-group"><label>' + E(tt('fp_item_notes')) + '</label><input data-ff="notes" value="' + E(d.notes) + '" maxlength="120"></div>' +
      '<div class="form-actions"><button type="button" class="secondary-button" data-fp="cancel">' + E(tt('cancel')) + '</button>' +
      '<button type="button" class="main-button" data-fp="save">' + E(tt('fp_save_item')) + '</button></div></section>';
  }

  /* --------------------------------------------------------------- render */

  function render() {
    var box = el('foodPlanPanel');
    if (!box) return;

    var S = window.MonthStore;
    if (!state.selectedClient || !S.S.month) { box.innerHTML = ''; return; }

    var key = S.S.month, plan = S.foodPlanOf(key);
    var totals = S.foodTotals(plan);

    box.innerHTML = '<div class="tr-month">' + E(MU.label(key, lang())) + '</div>' +
      '<p class="hint">' + E(tt('fp_intro')) + '</p>' +
      (F ? formHTML() : '<div class="fp-toolbar"><button type="button" class="main-button" data-fp="new">' + E(tt('fp_add_item')) + '</button>' +
        (plan && plan.items.length ? '<button type="button" class="secondary-button" data-fp="delete-plan">' + E(tt('fp_clear')) + '</button>' : '') + '</div>') +
      tableHTML(plan) + (plan && plan.items.length ? totalsHTML(totals) : '') + targetHTML(totals) +
      '<div class="input-group fp-notes"><label for="fpNotes">' + E(tt('fp_plan_notes')) + '</label><textarea id="fpNotes" data-fp-notes rows="2" maxlength="600">' + E(plan ? plan.notes || '' : '') + '</textarea></div>';
  }

  // compare with the calorie target calculated from the latest InBody of the month (when there is one)
  function targetHTML(t) {
    var recs = window.MonthCtx ? window.MonthCtx.upTo() : [];
    if (!recs.length || !t.count || typeof targetsFromRecord !== 'function') return '';
    var tg = targetsFromRecord(recs[0]);
    if (!tg || !(N(tg.calories) > 0)) return '';
    var diff = t.calories - tg.calories, pct = Math.abs(diff) / tg.calories * 100;
    var cls = pct <= 5 ? 'good' : pct <= 10 ? 'watch' : 'bad';
    return '<p class="fp-target s-' + cls + '">' + E(tt('fp_vs_target', { plan: r0(t.calories), target: r0(tg.calories), pct: r1(pct) })) + '</p>';
  }

  /* --------------------------------------------------------------- actions */

  function toItem(d) {
    var f = d.mode === 'db' ? foodById(d.foodId) : null;
    var g = gramsOf(d);
    return {
      food_id: f && !f.is_custom ? f.id : null,
      custom_food_id: f && f.is_custom ? f.custom_id : null,
      food_name: d.mode === 'db' ? (f ? f.name_ar : '') : String(d.name || '').trim(),
      amount: N(d.amount), unit: d.unit || 'g', grams: g > 0 ? g : null,
      calories: N(d.calories), protein: N(d.protein), carbs: N(d.carbs), fat: N(d.fat), fiber: N(d.fiber), notes: d.notes
    };
  }

  async function save() {
    if (busy) return;
    var it = toItem(F);

    if (!it.food_name) { toast(tt(F.mode === 'db' ? 'fp_err_pick' : 'fp_err_name'), 'error'); return; }
    if (!(it.amount > 0)) { toast(tt('fp_err_amount'), 'error'); return; }
    if ([it.calories, it.protein, it.carbs, it.fat, it.fiber].some(function (x) { return x < 0; })) { toast(tt('fp_err_neg'), 'error'); return; }

    busy = true;
    var S = window.MonthStore;
    try {
      if (F.id) { var plan = S.foodPlanOf(S.S.month); await S.updateFoodItem(plan.id, F.id, it); toast(tt('fp_updated')); }
      else { await S.addFoodItem(S.S.month, it); toast(tt('fp_added')); }
      F = null;
    } catch (err) { S.fail(err); }
    busy = false;
    render();
  }

  document.addEventListener('click', function (e) {
    var b = e.target.closest ? e.target.closest('[data-fp]') : null;
    if (!b || !b.closest('#foodPlanPanel')) return;

    var S = window.MonthStore, act = b.getAttribute('data-fp');
    var row = b.closest('[data-item]');

    if (act === 'new') { F = blank(); render(); var a = el('foodPlanPanel').querySelector('[data-ff="q"]'); if (a) a.focus({ preventScroll: true }); }
    else if (act === 'cancel') { F = null; render(); }
    else if (act === 'cat') { F.cat = b.getAttribute('data-cat'); render(); }
    else if (act === 'mode') { var m = b.getAttribute('data-mode'); if (F.mode !== m) { F.mode = m; F.unit = 'g'; F.foodId = ''; render(); } }
    else if (act === 'pick') {
      F.foodId = b.getAttribute('data-id'); F.unit = 'g';
      if (!F.amount) F.amount = '100';
      recalc(F); render();
    }
    else if (act === 'save') save();
    else if (act === 'edit' && row) {
      var plan = S.foodPlanOf(S.S.month), it = plan && plan.items.filter(function (x) { return x.id === row.getAttribute('data-item'); })[0];
      if (!it) return;
      var food = it.custom_food_id ? foodById('custom:' + it.custom_food_id) : (it.food_id ? foodById(it.food_id) : null);
      F = Object.assign(blank(), { id: it.id, mode: food ? 'db' : 'free', foodId: food ? food.id : '', name: it.food_name, amount: String(it.amount), unit: it.unit || 'g',
        calories: String(it.calories), protein: String(it.protein), carbs: String(it.carbs), fat: String(it.fat), fiber: String(it.fiber), notes: it.notes || '' });
      render();
      el('foodPlanPanel').querySelector('[data-fp-form]').scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
    else if (act === 'del' && row) {
      var pl = S.foodPlanOf(S.S.month);
      if (pl && confirm(tt('fp_confirm_item'))) S.removeFoodItem(pl.id, row.getAttribute('data-item')).then(function () { toast(tt('fp_removed')); }).catch(S.fail);
    }
    else if (act === 'delete-plan') {
      var p2 = S.foodPlanOf(S.S.month);
      if (p2 && confirm(tt('fp_confirm_clear'))) S.deleteFoodPlan(p2.id).then(function () { F = null; toast(tt('fp_cleared')); }).catch(S.fail);
    }
  });

  // typing: keep the draft in memory; the amount / unit recompute the values (without re-rendering the field)
  document.addEventListener('input', function (e) {
    var t = e.target;
    if (!F || !t.closest || !t.closest('#foodPlanPanel')) return;

    if (t.matches('[data-ff="q"]')) {
      F.q = t.value;
      var list = el('foodPlanPanel').querySelector('[data-fp-region="list"]');
      if (list) list.innerHTML = pickerList(F);
      return;
    }

    var k = t.getAttribute('data-ff');
    if (!k) return;
    F[k] = t.value;

    if (k === 'amount' && F.mode === 'db') {
      recalc(F);
      ['calories', 'protein', 'carbs', 'fat', 'fiber'].forEach(function (m) { var i = el('foodPlanPanel').querySelector('[data-ff="' + m + '"]'); if (i) i.value = F[m]; });
    }
  });

  document.addEventListener('change', function (e) {
    var t = e.target;
    if (!t.closest || !t.closest('#foodPlanPanel')) return;

    if (F && t.matches('select[data-ff="unit"]')) {
      F.unit = t.value; recalc(F); render(); return;
    }

    if (t.matches('[data-fp-notes]')) {
      var S = window.MonthStore, key = S.S.month, plan = S.foodPlanOf(key), val = t.value.trim() || null;
      if (!plan && !val) return;
      (plan ? Promise.resolve(plan) : S.ensureFoodPlan(key)).then(function (p) { return S.updateFoodPlan(p.id, { notes: val }); }).catch(S.fail);
    }
  });

  document.addEventListener('keydown', function (e) {
    if (e.key === 'Enter' && e.target.closest && e.target.closest('[data-fp-form]') && e.target.tagName !== 'TEXTAREA') { e.preventDefault(); save(); }
  });

  window.addEventListener('store:changed', render);
  window.addEventListener('month:changed', function () { F = null; render(); });
  window.addEventListener('foods:changed', function () { if (F) render(); });
  window.addEventListener('lang:changed', render);
  window.addEventListener('client:selected', function () { F = null; });

  window.FoodPlan = { render: render };

  var MSG = {
    ar: {
      tab_foodplan: 'خطة المأكولات', fp_intro: 'اكتب المأكولات المتوفرة عند العميل وحدّد الكمية التي يأكلها من كل واحدة. الإجماليات تُحسب تلقائيًا.',
      fp_add_item: '+ إضافة مأكول', fp_edit_item: 'تعديل المأكول', fp_food: 'المأكول', fp_amount: 'الكمية', fp_unit: 'الوحدة', fp_g: 'جم',
      fp_unit_free: 'مثل: حبة (اختياري)', fp_total: 'الإجمالي', fp_empty: 'لا توجد مأكولات في خطة هذا الشهر بعد. أضف أول مأكول.',
      fp_from_list: 'من القائمة', fp_free_entry: 'إدخال حر', fp_food_name: 'اسم المأكول', fp_item_notes: 'ملاحظات (اختياري)',
      fp_auto_hint: 'القيم تُحسب تلقائيًا من الكمية ويمكن تعديلها قبل الحفظ.', fp_free_hint: 'اكتب القيم الغذائية للكمية المدخلة (كلها اختيارية).',
      fp_save_item: 'حفظ المأكول', fp_plan_notes: 'ملاحظات الخطة (اختياري)', fp_clear: 'مسح الخطة', fp_default_title: 'خطة المأكولات',
      fp_added: 'تمت إضافة المأكول ✅', fp_updated: 'تم تعديل المأكول ✅', fp_removed: 'تم حذف المأكول.', fp_cleared: 'تم مسح خطة المأكولات.',
      fp_confirm_item: 'حذف هذا المأكول من الخطة؟', fp_confirm_clear: 'مسح كل مأكولات هذا الشهر؟',
      fp_err_pick: 'اختر مأكولًا من القائمة أولًا.', fp_err_name: 'اكتب اسم المأكول.', fp_err_amount: 'أدخل كمية أكبر من صفر.', fp_err_neg: 'القيم الغذائية لا يمكن أن تكون سالبة.',
      fp_vs_target: 'إجمالي الخطة {plan} kcal مقابل هدف الـInBody {target} kcal (فرق {pct}%).', cat_all: 'الكل', search_food_ph: 'ابحث عن مأكول...'
    },
    en: {
      tab_foodplan: 'Food Plan', fp_intro: 'Enter the foods the client has at home and set how much of each he eats. Totals are calculated automatically.',
      fp_add_item: '+ Add food', fp_edit_item: 'Edit food', fp_food: 'Food', fp_amount: 'Amount', fp_unit: 'Unit', fp_g: 'g',
      fp_unit_free: 'e.g. piece (optional)', fp_total: 'Total', fp_empty: 'No foods in this month’s plan yet. Add the first one.',
      fp_from_list: 'From list', fp_free_entry: 'Free entry', fp_food_name: 'Food name', fp_item_notes: 'Notes (optional)',
      fp_auto_hint: 'Values follow the amount automatically and can be edited before saving.', fp_free_hint: 'Type the nutrition values for the entered amount (all optional).',
      fp_save_item: 'Save food', fp_plan_notes: 'Plan notes (optional)', fp_clear: 'Clear plan', fp_default_title: 'Food plan',
      fp_added: 'Food added ✅', fp_updated: 'Food updated ✅', fp_removed: 'Food removed.', fp_cleared: 'Food plan cleared.',
      fp_confirm_item: 'Remove this food from the plan?', fp_confirm_clear: 'Clear every food of this month?',
      fp_err_pick: 'Pick a food from the list first.', fp_err_name: 'Type the food name.', fp_err_amount: 'Enter an amount above zero.', fp_err_neg: 'Nutrition values cannot be negative.',
      fp_vs_target: 'Plan total {plan} kcal vs InBody target {target} kcal ({pct}% difference).', cat_all: 'All', search_food_ph: 'Search foods...'
    }
  };
  if (window.appSettings && window.appSettings.extend) window.appSettings.extend(MSG);
})();
