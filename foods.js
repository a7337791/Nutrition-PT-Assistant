/*
  foods.js — food helpers + "Custom foods" (أكلات مخصصة) of the signed-in coach.

  FoodLib     : shared calculation helpers (used by meals.js / script.js).
                Every food carries a reference weight (ref_grams): its values are "per ref_grams".
                System foods are per 100 g. The amount eaten is always scaled dynamically:
                value * grams / ref_grams.
  CustomFoods : create / edit / delete foods that belong to ONE coach.

  Isolation: custom foods live in public.custom_foods (schema.sql) with trainer_id = auth.uid().
  Row Level Security allows select / insert / update / delete only when trainer_id = auth.uid(),
  so another coach (and even an admin through the API) can never read or change them.
  The queries below also filter by trainer_id, but the database — not this file — is the guard.

  Globals used from script.js: state, sb, $, esc, num, fmt, toast, showError, withBusy, CATEGORIES.
*/
(function () {
  'use strict';

  /* ------------------------------------------------------------ messages */

  var MSG = {
    ar: {
      cat_custom: 'أكلاتي',
      m_fiber: 'الألياف',
      my_foods: 'أكلاتي',
      my_foods_title: 'أكلاتي المخصصة',
      cf_private: 'هذه الأكلات خاصة بحسابك فقط ولا تظهر لأي كابتن آخر.',
      cf_new: '+ أكلة جديدة',
      cf_new_title: 'أكلة مخصصة جديدة',
      cf_edit_title: 'تعديل الأكلة',
      cf_name: 'اسم الأكلة',
      cf_category: 'التصنيف',
      cf_none_cat: 'بدون تصنيف',
      cf_ref: 'الوزن المرجعي (جم)',
      cf_ref_hint: 'القيم التالية تخص هذا الوزن، مثلًا 100 جم أو وزن الوجبة كاملة.',
      cf_cal: 'السعرات (kcal)',
      cf_protein: 'البروتين (g)',
      cf_carbs: 'الكارب (g)',
      cf_fat: 'الدهون (g)',
      cf_fiber: 'الألياف (g)',
      cf_unit: 'وحدة التقديم (اختياري)',
      cf_unit_ph: 'مثال: طبق، ملعقة، حبة',
      cf_unit_g: 'وزن الوحدة (جم)',
      cf_notes: 'ملاحظات (اختياري)',
      cf_save: 'حفظ الأكلة',
      cf_back: 'رجوع',
      cf_empty: 'لا توجد أكلات مخصصة بعد. أضف أول أكلة.',
      cf_per: 'لكل {g} جم',
      cf_saved: 'تمت إضافة الأكلة ✅',
      cf_updated: 'تم تعديل الأكلة ✅',
      cf_deleted: 'تم حذف الأكلة.',
      cf_confirm_delete: 'حذف هذه الأكلة؟ الوجبات المحفوظة سابقًا تحتفظ بقيمها.',
      cf_note_past: 'تعديل الأكلة لا يغيّر الوجبات المحفوظة سابقًا.',
      cf_err_name: 'اسم الأكلة مطلوب.',
      cf_err_ref: 'الوزن المرجعي يجب أن يكون بين 1 و 5000 جم.',
      cf_err_num: 'أدخل قيمًا رقمية صحيحة (لا تقل عن صفر) للسعرات والماكروز.',
      cf_err_unit: 'أدخل وزن الوحدة بالجرام أو اترك الوحدة فارغة.',
      cf_confirm_kcal: 'السعرات المدخلة ({cal}) تختلف عن المحسوبة من الماكروز (≈ {exp}). هل تريد الحفظ كما هي؟',
      pick_custom_manage: 'إدارة أكلاتي',
      pick_custom_add: '+ أكلة مخصصة',
      serving_btn: '1 {unit} = {g} جم',
      basis_per: 'لكل {g} جم',
      err_run_schema: 'قاعدة البيانات تحتاج تحديثًا: شغّل ملف schema.sql المحدّث من SQL Editor في Supabase ثم أعد تحميل الصفحة.'
    },
    en: {
      cat_custom: 'My foods',
      m_fiber: 'Fiber',
      my_foods: 'My foods',
      my_foods_title: 'My custom foods',
      cf_private: 'These foods are private to your account and never appear for any other coach.',
      cf_new: '+ New food',
      cf_new_title: 'New custom food',
      cf_edit_title: 'Edit food',
      cf_name: 'Food name',
      cf_category: 'Category',
      cf_none_cat: 'No category',
      cf_ref: 'Reference weight (g)',
      cf_ref_hint: 'The values below are for this weight, e.g. 100 g or the whole meal.',
      cf_cal: 'Calories (kcal)',
      cf_protein: 'Protein (g)',
      cf_carbs: 'Carbs (g)',
      cf_fat: 'Fat (g)',
      cf_fiber: 'Fiber (g)',
      cf_unit: 'Serving unit (optional)',
      cf_unit_ph: 'e.g. plate, spoon, piece',
      cf_unit_g: 'Unit weight (g)',
      cf_notes: 'Notes (optional)',
      cf_save: 'Save food',
      cf_back: 'Back',
      cf_empty: 'No custom foods yet. Add your first one.',
      cf_per: 'per {g} g',
      cf_saved: 'Food added ✅',
      cf_updated: 'Food updated ✅',
      cf_deleted: 'Food deleted.',
      cf_confirm_delete: 'Delete this food? Meals saved earlier keep their values.',
      cf_note_past: 'Editing a food does not change meals that were saved earlier.',
      cf_err_name: 'Food name is required.',
      cf_err_ref: 'Reference weight must be between 1 and 5000 g.',
      cf_err_num: 'Enter valid numbers (not below zero) for calories and macros.',
      cf_err_unit: 'Enter the unit weight in grams or leave the unit empty.',
      cf_confirm_kcal: 'The entered calories ({cal}) differ from what the macros give (≈ {exp}). Save as entered?',
      pick_custom_manage: 'Manage my foods',
      pick_custom_add: '+ Custom food',
      serving_btn: '1 {unit} = {g} g',
      basis_per: 'per {g} g',
      err_run_schema: 'The database needs an update: run the updated schema.sql in the Supabase SQL Editor, then reload the page.'
    }
  };

  if (window.appSettings && typeof window.appSettings.extend === 'function') window.appSettings.extend(MSG);

  var tt = function (k, v) { return window.t ? window.t(k, v) : k; };
  var nn = function (v) { var x = Number(v); return isFinite(x) ? x : 0; };

  /* ------------------------------------------------------------ FoodLib */

  function basis(food) {
    var g = nn(food && food.ref_grams);
    return g > 0 ? g : 100;
  }

  // Nutrients for `grams` of `food` (values are per basis(food) grams).
  function portion(food, grams) {
    var ratio = nn(grams) / basis(food);

    return {
      calories: nn(food.calories) * ratio,
      protein: nn(food.protein) * ratio,
      carbs: nn(food.carbs) * ratio,
      fat: nn(food.fat) * ratio,
      fiber: nn(food.fiber) * ratio
    };
  }

  function normalizeSystem(row) {
    return Object.assign({}, row, {
      is_custom: false,
      ref_grams: 100,
      fiber: nn(row.fiber),
      serving_grams: nn(row.serving_grams)
    });
  }

  function normalizeCustom(row) {
    return {
      id: 'custom:' + row.id,
      custom_id: row.id,
      is_custom: true,
      name_ar: row.name,
      name_en: row.name,
      category: row.category || null,
      ref_grams: nn(row.ref_grams) > 0 ? nn(row.ref_grams) : 100,
      calories: nn(row.calories),
      protein: nn(row.protein),
      carbs: nn(row.carbs),
      fat: nn(row.fat),
      fiber: nn(row.fiber),
      serving_unit: row.serving_unit || '',
      serving_grams: nn(row.serving_grams),
      notes: row.notes || ''
    };
  }

  // The food a saved item was made from (system food by food_id, custom food by custom_food_id).
  function ofItem(item) {
    if (!item || typeof state === 'undefined') return null;

    if (item.custom_food_id) {
      var cid = 'custom:' + item.custom_food_id;
      return state.foods.find(function (f) { return f.id === cid; }) || null;
    }

    if (!item.food_id) return null;
    return state.foods.find(function (f) { return !f.is_custom && String(f.id) === String(item.food_id); }) || null;
  }

  function serving(food) {
    var g = nn(food && food.serving_grams);
    var unit = String((food && food.serving_unit) || '').trim();
    // Legacy rows carried "100g" here: that is not a household unit.
    if (g > 0 && unit && !/^100\s*g/i.test(unit)) return { unit: unit, grams: g };
    return null;
  }

  function categoryOf(food) {
    if (typeof CATEGORIES !== 'undefined' && CATEGORIES.indexOf(food.category) !== -1) return food.category;
    return 'other';
  }

  // cat: '' (all) | 'custom' | category slug | 'other'
  function matches(food, cat, query) {
    if (cat === 'custom' && !food.is_custom) return false;
    if (cat && cat !== 'custom' && categoryOf(food) !== cat) return false;

    if (query) {
      var hay = (food.name_ar + ' ' + (food.name_en || '')).toLowerCase();
      if (hay.indexOf(query) === -1) return false;
    }

    return true;
  }

  function basisText(food) {
    var g = basis(food);
    return g === 100 ? '' : ' · ' + tt('basis_per', { g: g });
  }

  window.FoodLib = {
    basis: basis,
    portion: portion,
    normalizeSystem: normalizeSystem,
    normalizeCustom: normalizeCustom,
    ofItem: ofItem,
    serving: serving,
    categoryOf: categoryOf,
    matches: matches,
    basisText: basisText
  };

  /* -------------------------------------------------------- data (custom) */

  function schemaMissing(err) {
    var text = String((err && (err.message || err.code)) || '');
    return /custom_foods|schema cache|PGRST20\d|42P01|42703/i.test(text);
  }

  var warnedSchema = false;

  async function loadCustomFoods() {
    var profile = window.currentProfile;
    if (!profile || !window.sb) return;

    try {
      var res = await sb
        .from('custom_foods')
        .select('*')
        .eq('trainer_id', profile.id)
        .order('name');

      if (res.error) throw res.error;

      state.customFoods = (res.data || []).map(normalizeCustom);
    } catch (err) {
      console.error(err);
      state.customFoods = [];

      if (schemaMissing(err) && !warnedSchema) {
        warnedSchema = true;
        toast(tt('err_run_schema'), 'error');
      }
    }

    if (typeof rebuildFoods === 'function') rebuildFoods();
    if (dlg && dlg.open) render();
  }

  /* ------------------------------------------------------------- dialog */

  var dlg = null;
  var view = 'list';
  var editing = null;

  function ensureDialog() {
    if (dlg) return dlg;

    dlg = document.createElement('dialog');
    dlg.id = 'customFoodsDialog';
    dlg.className = 'dialog cf-dialog';

    dlg.addEventListener('click', onClick);
    dlg.addEventListener('submit', onSubmit);
    dlg.addEventListener('close', function () { view = 'list'; editing = null; });

    document.body.appendChild(dlg);
    return dlg;
  }

  function catLabel(key) {
    return key === 'other' ? tt('cf_none_cat') : tt('cat_' + key);
  }

  function rowHTML(f) {
    var meta = tt('cf_per', { g: basis(f) }) + ': ' + Math.round(f.calories) + ' ' + tt('kcal') +
      ' · P ' + fmt(f.protein) + ' · C ' + fmt(f.carbs) + ' · F ' + fmt(f.fat) +
      (f.fiber ? ' · ' + tt('m_fiber') + ' ' + fmt(f.fiber) : '');

    return '' +
      '<div class="cf-row">' +
        '<div class="cf-row-main"><strong>' + esc(f.name_ar) + '</strong><small>' + esc(meta) + '</small></div>' +
        '<div class="cf-row-actions">' +
          '<button type="button" class="link-button" data-cf="edit" data-id="' + esc(f.custom_id) + '">' + esc(tt('edit')) + '</button>' +
          '<button type="button" class="link-button danger-link" data-cf="delete" data-id="' + esc(f.custom_id) + '">' + esc(tt('delete')) + '</button>' +
        '</div>' +
      '</div>';
  }

  function listHTML() {
    var list = (state.customFoods || []).slice().sort(function (a, b) {
      return a.name_ar.localeCompare(b.name_ar, window.appSettings ? window.appSettings.getLang() : 'ar');
    });

    return '' +
      '<div class="card dialog-card cf-card">' +
        '<div class="section-head"><h2>' + esc(tt('my_foods_title')) + '</h2>' +
          '<button type="button" class="icon-button" data-cf="close" aria-label="' + esc(tt('close')) + '">×</button></div>' +
        '<p class="hint">🔒 ' + esc(tt('cf_private')) + '</p>' +
        '<div class="cf-toolbar"><button type="button" class="main-button" data-cf="new">' + esc(tt('cf_new')) + '</button></div>' +
        '<div class="cf-list">' + (list.length ? list.map(rowHTML).join('') : '<div class="empty">' + esc(tt('cf_empty')) + '</div>') + '</div>' +
      '</div>';
  }

  function field(name, label, value, opts) {
    opts = opts || {};
    return '' +
      '<div class="input-group' + (opts.full ? ' full' : '') + '"><label for="cf_' + name + '">' + esc(label) + '</label>' +
        '<input id="cf_' + name + '" name="' + name + '" type="' + (opts.type || 'text') + '"' +
          (opts.type === 'number' ? ' step="any" min="0" inputmode="decimal"' : '') +
          (opts.ph ? ' placeholder="' + esc(opts.ph) + '"' : '') +
          (opts.max ? ' maxlength="' + opts.max + '"' : '') +
          ' value="' + esc(value == null ? '' : value) + '"></div>';
  }

  function formHTML() {
    var f = editing;
    var cats = (typeof CATEGORIES !== 'undefined' ? CATEGORIES : []).map(function (c) {
      return '<option value="' + c + '"' + (f && f.category === c ? ' selected' : '') + '>' + esc(tt('cat_' + c)) + '</option>';
    }).join('');

    return '' +
      '<form class="card dialog-card cf-card" data-cf-form novalidate>' +
        '<div class="section-head"><h2>' + esc(f ? tt('cf_edit_title') : tt('cf_new_title')) + '</h2>' +
          '<button type="button" class="icon-button" data-cf="close" aria-label="' + esc(tt('close')) + '">×</button></div>' +
        '<div class="form-grid">' +
          field('name', tt('cf_name'), f ? f.name_ar : '', { full: true, max: 80 }) +
          '<div class="input-group"><label for="cf_category">' + esc(tt('cf_category')) + '</label>' +
            '<select id="cf_category" name="category"><option value="">' + esc(tt('cf_none_cat')) + '</option>' + cats + '</select></div>' +
          field('ref', tt('cf_ref'), f ? f.ref_grams : 100, { type: 'number' }) +
          '<p class="hint full">' + esc(tt('cf_ref_hint')) + '</p>' +
          field('cal', tt('cf_cal'), f ? f.calories : '', { type: 'number' }) +
          field('protein', tt('cf_protein'), f ? f.protein : '', { type: 'number' }) +
          field('carbs', tt('cf_carbs'), f ? f.carbs : '', { type: 'number' }) +
          field('fat', tt('cf_fat'), f ? f.fat : '', { type: 'number' }) +
          field('fiber', tt('cf_fiber'), f ? f.fiber : '', { type: 'number' }) +
          field('unit', tt('cf_unit'), f ? f.serving_unit : '', { ph: tt('cf_unit_ph'), max: 40 }) +
          field('unitg', tt('cf_unit_g'), f && f.serving_grams ? f.serving_grams : '', { type: 'number' }) +
          '<div class="input-group full"><label for="cf_notes">' + esc(tt('cf_notes')) + '</label>' +
            '<textarea id="cf_notes" name="notes" rows="2" maxlength="300">' + esc(f ? f.notes : '') + '</textarea></div>' +
        '</div>' +
        (f ? '<p class="hint">' + esc(tt('cf_note_past')) + '</p>' : '') +
        '<div class="form-actions">' +
          '<button type="button" class="secondary-button" data-cf="back">' + esc(tt('cf_back')) + '</button>' +
          '<button type="submit" class="main-button">' + esc(tt('cf_save')) + '</button>' +
        '</div>' +
      '</form>';
  }

  function render() {
    if (!dlg) return;
    dlg.innerHTML = view === 'form' ? formHTML() : listHTML();
  }

  function open() {
    ensureDialog();
    view = 'list';
    editing = null;
    render();
    if (!dlg.open) dlg.showModal();
  }

  function openNew() {
    ensureDialog();
    view = 'form';
    editing = null;
    render();
    if (!dlg.open) dlg.showModal();
    var first = dlg.querySelector('[name="name"]');
    if (first) first.focus();
  }

  function close() {
    if (dlg && dlg.open) dlg.close();
  }

  /* ------------------------------------------------------------ actions */

  function readForm(form) {
    var el = form.elements;
    var raw = function (name) { return String(el[name].value || '').trim(); };
    var numOrNaN = function (name) { var v = raw(name); return v === '' ? NaN : Number(v); };
    var orZero = function (name) { var v = raw(name); return v === '' ? 0 : Number(v); };

    return {
      name: raw('name'),
      category: raw('category'),
      ref: numOrNaN('ref'),
      cal: numOrNaN('cal'),
      protein: orZero('protein'),
      carbs: orZero('carbs'),
      fat: orZero('fat'),
      fiber: orZero('fiber'),
      unit: raw('unit'),
      unitG: raw('unitg') === '' ? 0 : Number(raw('unitg')),
      notes: raw('notes')
    };
  }

  function validate(v) {
    if (!v.name) return tt('cf_err_name');
    if (!isFinite(v.ref) || v.ref < 1 || v.ref > 5000) return tt('cf_err_ref');

    var nums = [v.cal, v.protein, v.carbs, v.fat, v.fiber, v.unitG];
    if (nums.some(function (x) { return !isFinite(x) || x < 0; })) return tt('cf_err_num');
    if (v.cal > 20000 || v.protein > 5000 || v.carbs > 5000 || v.fat > 5000 || v.fiber > 5000) return tt('cf_err_num');

    if ((v.unit && !(v.unitG > 0)) || (!v.unit && v.unitG > 0)) return tt('cf_err_unit');
    return null;
  }

  async function save(form, button) {
    var profile = window.currentProfile;
    if (!profile || !profile.id) { toast(tt('err_trainer'), 'error'); return; }

    var v = readForm(form);
    var problem = validate(v);
    if (problem) { toast(problem, 'error'); return; }

    // Soft check: calories should roughly match 4P + 4C + 9F.
    var expected = 4 * v.protein + 4 * v.carbs + 9 * v.fat;
    if (Math.abs(v.cal - expected) > Math.max(40, 0.25 * Math.max(v.cal, expected))) {
      if (!confirm(tt('cf_confirm_kcal', { cal: Math.round(v.cal), exp: Math.round(expected) }))) return;
    }

    var payload = {
      name: v.name,
      category: v.category || null,
      ref_grams: v.ref,
      calories: v.cal,
      protein: v.protein,
      carbs: v.carbs,
      fat: v.fat,
      fiber: v.fiber,
      serving_unit: v.unit || null,
      serving_grams: v.unit ? v.unitG : null,
      notes: v.notes || null
    };

    await withBusy(button, tt('saving'), async function () {
      try {
        var savedId;
        var wasEdit = !!editing;

        if (editing) {
          var upd = await sb.from('custom_foods').update(payload)
            .eq('id', editing.custom_id).eq('trainer_id', profile.id).select('id');
          if (upd.error) throw upd.error;
          if (!upd.data || !upd.data.length) throw new Error(tt('err_save_none'));
          savedId = editing.custom_id;
        } else {
          var ins = await sb.from('custom_foods')
            .insert(Object.assign({ trainer_id: profile.id }, payload)).select('id').single();
          if (ins.error) throw ins.error;
          savedId = ins.data.id;
        }

        await loadCustomFoods();

        view = 'list';
        editing = null;
        render();

        window.dispatchEvent(new CustomEvent('foods:changed', { detail: { selectId: 'custom:' + savedId } }));
        toast(tt(wasEdit ? 'cf_updated' : 'cf_saved'));
      } catch (err) {
        if (schemaMissing(err)) toast(tt('err_run_schema'), 'error');
        else showError(err);
      }
    });
  }

  async function remove(id, button) {
    if (!confirm(tt('cf_confirm_delete'))) return;

    var profile = window.currentProfile;

    await withBusy(button, tt('deleting'), async function () {
      try {
        var res = await sb.from('custom_foods').delete()
          .eq('id', id).eq('trainer_id', profile.id).select('id');
        if (res.error) throw res.error;
        if (!res.data || !res.data.length) throw new Error(tt('err_delete_none'));

        await loadCustomFoods();
        render();

        window.dispatchEvent(new CustomEvent('foods:changed', { detail: { removedId: 'custom:' + id } }));
        toast(tt('cf_deleted'));
      } catch (err) {
        showError(err);
      }
    });
  }

  function onClick(event) {
    if (event.target === dlg) { close(); return; }

    var btn = event.target.closest ? event.target.closest('[data-cf]') : null;
    if (!btn) return;

    var action = btn.getAttribute('data-cf');

    if (action === 'close') close();
    else if (action === 'new') { editing = null; view = 'form'; render(); var n1 = dlg.querySelector('[name="name"]'); if (n1) n1.focus(); }
    else if (action === 'back') { view = 'list'; editing = null; render(); }
    else if (action === 'edit') {
      var id = btn.getAttribute('data-id');
      editing = (state.customFoods || []).find(function (f) { return f.custom_id === id; }) || null;
      if (editing) { view = 'form'; render(); var n2 = dlg.querySelector('[name="name"]'); if (n2) n2.focus(); }
    }
    else if (action === 'delete') remove(btn.getAttribute('data-id'), btn);
  }

  function onSubmit(event) {
    var form = event.target.closest ? event.target.closest('[data-cf-form]') : null;
    if (!form) return;
    event.preventDefault();
    save(form, form.querySelector('[type="submit"]'));
  }

  /* ---------------------------------------------------------- top bar button */

  function injectBarButton() {
    var nav = document.querySelector('#appUserBar nav');
    if (!nav || document.getElementById('customFoodsBtn')) return;

    var btn = document.createElement('button');
    btn.type = 'button';
    btn.id = 'customFoodsBtn';
    btn.className = 'bar-foods';
    btn.textContent = '🍽️ ' + tt('my_foods');
    btn.addEventListener('click', open);

    var settings = document.getElementById('settingsBtn');
    if (settings) nav.insertBefore(btn, settings); else nav.prepend(btn);
  }

  window.addEventListener('auth:ready', function () {
    injectBarButton();
    loadCustomFoods();
  });

  // auth.js rebuilds the bar in the new language; add the button again (auth.js listener runs first).
  window.addEventListener('lang:changed', function () {
    injectBarButton();
    if (dlg && dlg.open) render();
  });

  window.CustomFoods = { open: open, openNew: openNew, load: loadCustomFoods };
})();
