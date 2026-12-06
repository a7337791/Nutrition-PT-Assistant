/*
  meals.js — Meal Planner (daily / weekly / monthly schedules) for the selected client.

  Independent from the existing "Nutrition plan" builder in script.js:
    - own tables:  meal_schedules -> schedule_meals -> schedule_meal_items   (see schema.sql)
    - own DOM:     [data-planner="daily|weekly|monthly"] panels + #mealDialog
    - own events:  every handler uses data-mp* attributes / mp-* classes, so nothing here can
                   trigger a handler in script.js (and vice versa).

  Uses from script.js (global scope): state, sb, num, esc, fmt, toast, showError, withBusy,
  foodName, itemName, CATEGORIES, macroLine, currentLang, and FoodLib / CustomFoods (foods.js).
  Foods come from state.foods = shared foods + THIS coach's custom foods (private, see foods.js).

  Client isolation: every schedule row carries client_id and is queried with .eq('client_id'),
  RLS (can_access_client) protects it server-side, and all module state is reset whenever the
  selected client changes (M.clientId guards every async result).
*/
(function () {
  'use strict';

  // The old "daily meals" tab was replaced by the Food Plan (foodplan.js). Existing daily schedules stay in the
  // database untouched; only the weekly and monthly planners are shown here.
  var TYPES = ['weekly', 'monthly'];

  // duration = days (daily) / weeks (weekly) / months (monthly, 30 days each)
  var LIMITS = {
    daily: { min: 1, max: 31, def: 1, mult: 1 },
    weekly: { min: 1, max: 12, def: 4, mult: 7 },
    monthly: { min: 1, max: 6, def: 1, mult: 30 }
  };
  var PER_DAY = { min: 1, max: 8, def: 3 };
  var CHUNK = 500;

  var el = function (id) { return document.getElementById(id); };
  var q1 = function (sel) { return document.querySelector(sel); };

  /* ---------------- module state ---------------- */

  var M = fresh(null);
  var E = null;               // meal editor state (null when the dialog is closed)
  var NAMES = { loaded: false, list: [] };       // meal names this coach used before (for suggestions)
  var FAV = { loaded: false, list: [] };         // favorite meals (table favorite_meals, private to the coach)
  var openWeeks = {};         // "scheduleId:week" -> true/false (remembered across re-renders)
  var dialog = null;

  function fresh(clientId) {
    return {
      clientId: clientId,
      loaded: false,
      error: null,
      schedules: [],
      meals: new Map(),                 // scheduleId -> [meal + items]
      active: { daily: null, weekly: null, monthly: null },
      creating: { daily: false, weekly: false, monthly: false },
      busy: new Set(),
      failed: new Set()
    };
  }

  /* ---------------- helpers ---------------- */

  function sumItems(items) {
    var out = { calories: 0, protein: 0, carbs: 0, fat: 0, fiber: 0 };
    (items || []).forEach(function (i) {
      out.calories += num(i.calories);
      out.protein += num(i.protein);
      out.carbs += num(i.carbs);
      out.fat += num(i.fat);
      out.fiber += num(i.fiber);
    });
    return out;
  }

  function addDays(iso, days) {
    if (!iso) return null;
    var p = String(iso).split('-').map(Number);
    if (p.length !== 3 || p.some(isNaN)) return null;
    return new Date(Date.UTC(p[0], p[1] - 1, p[2] + days)).toISOString().slice(0, 10);
  }

  function ordinalWord(n) {
    var list = String(t('ordinals')).split('|');
    return list[n - 1] || '';
  }

  function dayLabel(d) {
    var o = ordinalWord(d);
    return o ? t('day_ord', { o: o }) : t('day_n', { n: d });
  }

  function weekLabel(w) {
    var o = ordinalWord(w);
    return o ? t('week_ord', { o: o }) : t('week_n', { n: w });
  }

  function macroText(tot) {
    return 'P ' + fmt(tot.protein) + ' · C ' + fmt(tot.carbs) + ' · F ' + fmt(tot.fat);
  }

  function isInt(v, min, max) {
    var n = Number(v);
    return Number.isInteger(n) && n >= min && n <= max;
  }

  function sortMeals(list) {
    list.sort(function (a, b) {
      return (num(a.day_number) - num(b.day_number)) ||
             (num(a.meal_number) - num(b.meal_number)) ||
             String(a.id).localeCompare(String(b.id));
    });
  }

  function clientOk() {
    return state.selectedClient && M.clientId === state.selectedClient.id;
  }

  /* ---------------- data ---------------- */

  // Supabase returns at most 1000 rows per request: read in pages.
  async function fetchPaged(makeQuery) {
    var size = 1000, from = 0, out = [];
    for (;;) {
      var res = await makeQuery().range(from, from + size - 1);
      if (res.error) throw res.error;
      var rows = res.data || [];
      out.push.apply(out, rows);
      if (rows.length < size) break;
      from += size;
    }
    return out;
  }

  async function loadSchedules(clientId) {
    var res = await sb
      .from('meal_schedules')
      .select('*')
      .eq('client_id', clientId)
      .order('created_at', { ascending: false });

    if (res.error) throw res.error;
    return res.data || [];
  }

  async function loadScheduleData(scheduleId) {
    var results = await Promise.all([
      fetchPaged(function () {
        return sb.from('schedule_meals').select('*').eq('schedule_id', scheduleId)
          .order('day_number').order('meal_number').order('id');
      }),
      fetchPaged(function () {
        return sb.from('schedule_meal_items').select('*').eq('schedule_id', scheduleId).order('id');
      })
    ]);

    var byMeal = new Map();
    results[1].forEach(function (item) {
      if (!byMeal.has(item.meal_id)) byMeal.set(item.meal_id, []);
      byMeal.get(item.meal_id).push(item);
    });

    return results[0].map(function (meal) {
      var items = (byMeal.get(meal.id) || []).sort(function (a, b) {
        return num(a.item_order) - num(b.item_order);
      });
      return Object.assign({}, meal, { items: items });
    });
  }

  async function ensureLoaded(scheduleId) {
    if (!scheduleId || M.meals.has(scheduleId) || M.busy.has(scheduleId)) return;

    var cid = M.clientId;
    M.busy.add(scheduleId);
    M.failed.delete(scheduleId);

    try {
      var meals = await loadScheduleData(scheduleId);
      if (M.clientId !== cid) return;
      M.meals.set(scheduleId, meals);
    } catch (err) {
      if (M.clientId === cid) {
        M.failed.add(scheduleId);
        showError(err);
      }
    } finally {
      M.busy.delete(scheduleId);
    }

    if (M.clientId === cid) renderAll();
  }

  /* ---------------- client lifecycle ---------------- */

  window.addEventListener('client:selected', async function (e) {
    var client = e.detail && e.detail.client;
    if (!client) return;

    closeEditor();
    M = fresh(client.id);
    renderAll();

    try {
      var list = await loadSchedules(client.id);
      if (M.clientId !== client.id) return;

      M.schedules = list;
      TYPES.forEach(function (type) {
        var first = list.find(function (s) { return s.schedule_type === type; });
        M.active[type] = first ? first.id : null;
      });
      M.loaded = true;
      renderAll();

      TYPES.forEach(function (type) { ensureLoaded(M.active[type]); });
    } catch (err) {
      if (M.clientId !== client.id) return;
      console.error(err);
      M.error = err;
      M.loaded = true;
      renderAll();
    }
  });

  window.addEventListener('client:cleared', function () {
    closeEditor();
    M = fresh(null);
    renderAll();
  });

  /* ---------------- rendering: panels ---------------- */

  function renderAll() {
    TYPES.forEach(renderPanel);
  }

  function schemaMissing(err) {
    var text = String((err && (err.message || err.code)) || '');
    return /meal_schedules|schedule_meals|PGRST205|42P01/i.test(text);
  }

  function renderPanel(type) {
    var box = q1('[data-planner="' + type + '"]');
    if (!box) return;

    if (!state.selectedClient) { box.innerHTML = ''; return; }

    if (!M.loaded) {
      box.innerHTML = '<div class="card"><div class="empty">' + esc(t('loading')) + '</div></div>';
      return;
    }

    if (M.error) {
      box.innerHTML =
        '<div class="card"><p class="notice">' +
        esc(schemaMissing(M.error) ? t('mp_err_schema') : (M.error.message || t('err_generic'))) +
        '</p></div>';
      return;
    }

    var list = M.schedules.filter(function (s) { return s.schedule_type === type; });
    var sched = list.find(function (s) { return s.id === M.active[type]; }) || null;
    var showForm = M.creating[type] || !list.length;

    var head = '';

    if (list.length) {
      var options = list.map(function (s) {
        var label = s.title + ' · ' + t('mp_stat_days', { n: s.days_count }) + ' · ' +
                    String(s.created_at || '').slice(0, 10);
        return '<option value="' + esc(s.id) + '"' + (s.id === M.active[type] ? ' selected' : '') + '>' + esc(label) + '</option>';
      }).join('');

      head =
        '<div class="mp-head-actions">' +
          '<select class="mp-select" data-mp-select="' + type + '" aria-label="' + esc(t('mp_schedule_aria')) + '">' + options + '</select>' +
          '<button type="button" class="secondary-button" data-mp="print-schedule">' + esc(t('print_btn')) + '</button>' +
          '<button type="button" class="secondary-button" data-mp="new-schedule">' + esc(t('mp_new_schedule')) + '</button>' +
          '<button type="button" class="danger-button" data-mp="delete-schedule">' + esc(t('mp_delete_schedule')) + '</button>' +
        '</div>';
    }

    box.innerHTML =
      '<section class="card mp-card">' +
        '<div class="section-head"><h2>' + esc(t('tab_' + type)) + '</h2>' + head + '</div>' +
        '<p class="hint">' + esc(t('mp_hint_' + type)) + '</p>' +
        (showForm ? createFormHTML(type, list.length > 0) : '') +
        (sched ? sheetHTML(sched) : '') +
      '</section>';
  }

  function createFormHTML(type, canCancel) {
    var L = LIMITS[type];

    return '' +
      '<form class="mp-create form-grid" data-mp-form="create" data-type="' + type + '" novalidate>' +
        '<div class="input-group full"><label>' + esc(t('mp_sched_name')) + '</label>' +
          '<input name="title" value="' + esc(t('mp_default_title_' + type)) + '" maxlength="80"></div>' +
        '<div class="input-group"><label>' + esc(t('mp_len_' + type)) + '</label>' +
          '<input name="duration" type="number" inputmode="numeric" min="' + L.min + '" max="' + L.max + '" value="' + L.def + '"></div>' +
        '<div class="input-group"><label>' + esc(t('mp_per_day')) + '</label>' +
          '<input name="perDay" type="number" inputmode="numeric" min="' + PER_DAY.min + '" max="' + PER_DAY.max + '" value="' + PER_DAY.def + '"></div>' +
        '<div class="input-group"><label>' + esc(t('mp_start_date')) + '</label>' +
          '<input name="start" type="date"></div>' +
        '<div class="form-actions full">' +
          '<button class="main-button" type="submit">' + esc(t('mp_create_btn')) + '</button>' +
          (canCancel ? '<button class="secondary-button" type="button" data-mp="cancel-create">' + esc(t('cancel')) + '</button>' : '') +
        '</div>' +
      '</form>';
  }

  function sheetHTML(sched) {
    var meals = M.meals.get(sched.id);

    if (!meals) {
      if (M.failed.has(sched.id)) {
        return '<div class="empty">' + esc(t('err_generic')) +
               ' <button type="button" class="link-button" data-mp="retry">' + esc(t('retry')) + '</button></div>';
      }
      return '<div class="empty">' + esc(t('loading')) + '</div>';
    }

    var byDay = new Map();
    meals.forEach(function (m) {
      if (!byDay.has(m.day_number)) byDay.set(m.day_number, []);
      byDay.get(m.day_number).push(m);
    });

    // Summary
    var filled = meals.filter(function (m) { return m.items.length; }).length;
    var daysWithFood = 0, kcalSum = 0;
    byDay.forEach(function (list) {
      var k = 0;
      list.forEach(function (m) { k += sumItems(m.items).calories; });
      if (k > 0) { daysWithFood++; kcalSum += k; }
    });

    var stats =
      '<div class="mp-stats">' +
        '<span class="mp-stat">' + esc(t('mp_stat_days', { n: sched.days_count })) + '</span>' +
        '<span class="mp-stat">' + esc(t('mp_stat_meals', { a: filled, b: meals.length })) + '</span>' +
        (daysWithFood ? '<span class="mp-stat">' + esc(t('mp_stat_avg', { n: Math.round(kcalSum / daysWithFood) })) + '</span>' : '') +
      '</div>';

    function dayHTML(d) {
      var list = byDay.get(d) || [];
      var tot = sumItems([].concat.apply([], list.map(function (m) { return m.items; })));
      var date = addDays(sched.start_date, d - 1);

      var cards = list.length
        ? list.map(function (m, idx) { return mealCardHTML(m, idx + 1, d); }).join('')
        : '<div class="empty">' + esc(t('mp_no_meals_day')) + '</div>';

      return '' +
        '<article class="mp-day">' +
          '<header class="mp-day-head">' +
            '<div class="mp-day-title"><h3>' + esc(dayLabel(d)) + '</h3>' + (date ? '<small>' + esc(date) + '</small>' : '') + '</div>' +
            '<div class="mp-day-total">' + (tot.calories > 0
              ? '<strong>' + Math.round(tot.calories) + '</strong> ' + esc(t('kcal')) + '<small>' + esc(macroText(tot)) + '</small>'
              : '') + '</div>' +
            '<button type="button" class="secondary-button mp-add" data-mp="add-meal" data-day="' + d + '">' + esc(t('mp_add_meal')) + '</button>' +
          '</header>' +
          '<div class="mp-meals">' + cards + '</div>' +
        '</article>';
    }

    var body = '';

    if (sched.schedule_type === 'daily') {
      for (var d = 1; d <= sched.days_count; d++) body += dayHTML(d);
    } else {
      var weeks = Math.ceil(sched.days_count / 7);

      for (var w = 1; w <= weeks; w++) {
        var from = (w - 1) * 7 + 1;
        var to = Math.min(w * 7, sched.days_count);
        var key = sched.id + ':' + w;
        var open = key in openWeeks ? openWeeks[key] : (w === 1 || weeks <= 2);
        var days = '';

        for (var x = from; x <= to; x++) days += dayHTML(x);

        body +=
          '<details class="mp-week" data-week-key="' + esc(key) + '"' + (open ? ' open' : '') + '>' +
            '<summary><strong>' + esc(weekLabel(w)) + '</strong><small>' + esc(t('mp_week_days', { a: from, b: to })) + '</small></summary>' +
            '<div class="mp-week-days">' + days + '</div>' +
          '</details>';
      }
    }

    return stats + '<div class="mp-sheet">' + body + '</div>';
  }

  function mealCardHTML(meal, pos, day) {
    var tot = sumItems(meal.items);
    var empty = !meal.items.length;

    return '' +
      '<button type="button" class="mp-meal' + (empty ? ' is-empty' : '') + '" data-mp="open-meal" data-id="' + esc(meal.id) + '">' +
        '<span class="mp-meal-ico" aria-hidden="true">🍽️</span>' +
        '<span class="mp-meal-main">' +
          '<strong>' + esc(meal.name) + ' — ' + esc(dayLabel(day)) + '</strong>' +
          '<small>' + esc(t('meal_n', { n: pos })) + '</small>' +
        '</span>' +
        '<span class="mp-meal-macros">' + (empty
          ? esc(t('mp_empty_meal'))
          : '<b>' + Math.round(tot.calories) + '</b> ' + esc(t('kcal')) + '<small>' + esc(macroText(tot)) + '</small>') +
        '</span>' +
      '</button>';
  }

  /* ---------------- schedules: create / delete ---------------- */

  async function createSchedule(form, button) {
    var type = form.getAttribute('data-type');
    var L = LIMITS[type];

    var title = (form.elements.title.value || '').trim() || t('mp_default_title_' + type);
    var duration = form.elements.duration.value;
    var perDay = form.elements.perDay.value;
    var start = form.elements.start.value || null;

    if (!isInt(duration, L.min, L.max)) { toast(t('mp_err_range', { min: L.min, max: L.max }), 'error'); return; }
    if (!isInt(perDay, PER_DAY.min, PER_DAY.max)) { toast(t('mp_err_range', { min: PER_DAY.min, max: PER_DAY.max }), 'error'); return; }
    if (!clientOk()) { toast(t('err_pick_client'), 'error'); return; }

    duration = Number(duration);
    perDay = Number(perDay);

    var cid = M.clientId;
    var days = duration * L.mult;

    await withBusy(button, t('mp_creating'), async function () {
      var sched = null;

      try {
        var res = await sb.from('meal_schedules').insert({
          client_id: cid,
          schedule_type: type,
          title: title,
          duration: duration,
          days_count: days,
          start_date: start
        }).select().single();

        if (res.error) throw res.error;
        sched = res.data;

        var rows = [];
        for (var d = 1; d <= days; d++) {
          for (var m = 1; m <= perDay; m++) {
            rows.push({
              schedule_id: sched.id,
              day_number: d,
              meal_number: m,
              name: t('meal_n', { n: m }),
              meal_date: addDays(start, d - 1)
            });
          }
        }

        var saved = [];
        for (var i = 0; i < rows.length; i += CHUNK) {
          var part = await sb.from('schedule_meals').insert(rows.slice(i, i + CHUNK)).select();
          if (part.error) throw part.error;
          saved.push.apply(saved, part.data || []);
        }

        if (M.clientId !== cid) return;

        var meals = saved.map(function (r) { return Object.assign({}, r, { items: [] }); });
        sortMeals(meals);

        M.schedules.unshift(sched);
        M.meals.set(sched.id, meals);
        M.active[type] = sched.id;
        M.creating[type] = false;

        renderPanel(type);
        toast(t('mp_created'));
      } catch (err) {
        // Do not leave a half-built schedule behind.
        if (sched) { try { await sb.from('meal_schedules').delete().eq('id', sched.id); } catch (e) { /* ignore */ } }
        showError(err);
      }
    });
  }

  async function deleteSchedule(type, button) {
    var id = M.active[type];
    var sched = M.schedules.find(function (s) { return s.id === id; });
    if (!sched) return;

    if (!confirm(t('mp_confirm_delete_schedule', { title: sched.title }))) return;

    var cid = M.clientId;

    await withBusy(button, t('deleting'), async function () {
      try {
        var res = await sb.from('meal_schedules').delete().eq('id', id).select('id');
        if (res.error) throw res.error;
        if (!res.data || !res.data.length) throw new Error(t('err_delete_none'));
        if (M.clientId !== cid) return;

        M.schedules = M.schedules.filter(function (s) { return s.id !== id; });
        M.meals.delete(id);

        var next = M.schedules.find(function (s) { return s.schedule_type === type; });
        M.active[type] = next ? next.id : null;

        renderPanel(type);
        ensureLoaded(M.active[type]);
        toast(t('mp_schedule_deleted'));
      } catch (err) {
        showError(err);
      }
    });
  }

  /* ---------------- meal editor (dialog) ---------------- */

  function findMeal(id) {
    for (var entry of M.meals) {
      var meal = entry[1].find(function (m) { return m.id === id; });
      if (meal) return { meal: meal, scheduleId: entry[0] };
    }
    return null;
  }

  function newPicker() {
    return { cat: '', q: '', foodId: '', grams: 100 };
  }

  function openMeal(id) {
    var found = findMeal(id);
    if (!found) return;

    var meal = found.meal;
    var list = (M.meals.get(found.scheduleId) || []).filter(function (m) { return m.day_number === meal.day_number; });

    E = {
      mode: 'edit',
      scheduleId: found.scheduleId,
      mealId: meal.id,
      day: meal.day_number,
      pos: list.indexOf(meal) + 1,
      name: meal.name || '',
      notes: meal.notes || '',
      items: meal.items.map(function (i) { return Object.assign({}, i); }),
      usedPrev: true,          // editing an existing meal: the shortcut is not offered
      picker: newPicker()
    };

    showEditor();
  }

  function openNewMeal(type, day) {
    var sched = M.schedules.find(function (s) { return s.id === M.active[type]; });
    if (!sched) return;

    var count = (M.meals.get(sched.id) || []).filter(function (m) { return m.day_number === day; }).length;

    E = {
      mode: 'new',
      scheduleId: sched.id,
      mealId: null,
      day: day,
      pos: count + 1,
      name: t('meal_n', { n: count + 1 }),
      notes: '',
      items: [],
      usedPrev: false,
      picker: newPicker()
    };

    showEditor();
  }

  function ensureDialog() {
    if (dialog) return dialog;

    dialog = document.createElement('dialog');
    dialog.id = 'mealDialog';
    dialog.className = 'dialog mp-dialog';

    // Closing with Esc / the × button drops the editor state.
    dialog.addEventListener('close', function () { E = null; });

    document.body.appendChild(dialog);
    return dialog;
  }

  function showEditor() {
    var d = ensureDialog();
    d.innerHTML = editorHTML();
    if (!d.open) d.showModal();
    loadNames();        // suggestions for the meal-name field (once)
    loadFavorites();    // favorite meals of this coach (once)
  }

  function closeEditor() {
    if (dialog && dialog.open) dialog.close();
    E = null;
  }

  function editorHTML() {
    return '' +
      '<div class="card dialog-card mp-editor">' +
        '<div class="section-head">' +
          '<h2><span aria-hidden="true">🍽️</span> ' + esc(E.mode === 'new' ? t('mp_new_meal') : t('mp_meal_details')) +
            '<small class="mp-editor-sub">' + esc(dayLabel(E.day)) + ' · ' + esc(t('meal_n', { n: E.pos })) + '</small></h2>' +
          '<button type="button" class="icon-button" data-mp="close-editor" aria-label="' + esc(t('close')) + '">×</button>' +
        '</div>' +

        '<div class="input-group"><label for="mpName">' + esc(t('mp_meal_name')) + '</label>' +
          '<div class="mp-name-row"><input id="mpName" data-mp-input="name" maxlength="80" list="mpNameList" autocomplete="off" value="' + esc(E.name) + '">' +
          '<button type="button" class="fav-star" data-mp="fav-save" data-mp-region="star" title="' + esc(t('fav_save')) + '" aria-label="' + esc(t('fav_save')) + '">' + starHTML() + '</button></div>' +
          '<datalist id="mpNameList" data-mp-region="names">' + namesHTML() + '</datalist></div>' +

        '<div class="mp-prev" data-mp-region="prev">' + prevHTML() + '</div>' +
        '<div class="mp-favs" data-mp-region="favs">' + favsHTML() + '</div>' +

        '<div class="meal-items" data-mp-region="items">' + itemsHTML() + '</div>' +
        '<div class="food-picker" data-mp-region="picker">' + pickerHTML() + '</div>' +
        '<div class="meal-total" data-mp-region="totals">' + totalsHTML() + '</div>' +

        '<div class="input-group mp-notes"><label for="mpNotes">' + esc(t('mp_meal_notes')) + '</label>' +
          '<textarea id="mpNotes" rows="2" data-mp-input="notes">' + esc(E.notes) + '</textarea></div>' +

        '<div class="mp-editor-actions">' +
          (E.mode === 'edit'
            ? '<button type="button" class="danger-button" data-mp="delete-meal">' + esc(t('remove_meal')) + '</button>'
            : '<span></span>') +
          '<div class="mp-editor-actions-end">' +
            '<button type="button" class="secondary-button" data-mp="close-editor">' + esc(t('cancel')) + '</button>' +
            '<button type="button" class="main-button" data-mp="save-meal">' + esc(t('mp_save_meal')) + '</button>' +
          '</div>' +
        '</div>' +
      '</div>';
  }

  /* ------------------------------------------------ meal names (suggestions, no duplicates) */

  var AUTO_NAME = /^(الوجبة|وجبة|meal)\s*\d+$/i;
  var DEFAULT_NAMES = {
    ar: ['الإفطار', 'الغداء', 'العشاء', 'سناك', 'بعد التمرين'],
    en: ['Breakfast', 'Lunch', 'Dinner', 'Snack', 'Post Workout']
  };

  function allNames() {
    var seen = {}, out = [];
    var push = function (n) {
      n = String(n || '').trim();
      var k = n.toLowerCase();
      if (!n || AUTO_NAME.test(n) || seen[k]) return;
      seen[k] = true; out.push(n);
    };
    NAMES.list.forEach(push);
    M.meals.forEach(function (list) { list.forEach(function (m) { push(m.name); }); });
    FAV.list.forEach(function (f) { push(f.name); });
    (DEFAULT_NAMES[currentLang()] || DEFAULT_NAMES.ar).forEach(push);
    return out;
  }

  function namesHTML() {
    return allNames().map(function (n) { return '<option value="' + esc(n) + '"></option>'; }).join('');
  }

  // Same name typed with another letter case -> reuse the saved spelling (no near-duplicate names).
  function canonicalName(name) {
    var k = String(name || '').trim().toLowerCase();
    var hit = allNames().filter(function (n) { return n.toLowerCase() === k; })[0];
    return hit || String(name || '').trim();
  }

  async function loadNames() {
    if (NAMES.loaded) return;
    NAMES.loaded = true;
    try {
      var res = await sb.from('schedule_meals').select('name').order('created_at', { ascending: false }).limit(1000);
      if (res.error) throw res.error;
      NAMES.list = (res.data || []).map(function (r) { return r.name; });
      if (E) refresh('names');
    } catch (err) { NAMES.loaded = false; console.error(err); }
  }

  /* ------------------------------------------------ "same as the previous meal" (offered once) */

  function previousMeal() {
    if (!E) return null;
    var list = (M.meals.get(E.scheduleId) || []).slice();
    var same = list.filter(function (m) { return m.day_number === E.day && m.id !== E.mealId; });
    var cur = E.pos - 2;                                   // meals of the day are 1-based in E.pos
    if (E.pos > 1 && same[cur]) return same[cur];
    if (E.pos > 1 && same.length) return same[same.length - 1];
    if (E.day > 1) {
      var before = list.filter(function (m) { return m.day_number === E.day - 1; });
      return before[before.length - 1] || null;
    }
    return null;
  }

  function prevHTML() {
    if (!E || E.usedPrev || E.items.length) return '';
    var prev = previousMeal();
    if (!prev || !(prev.items || []).length) return '';
    return '<div class="mp-prev-box"><span>' + esc(t('prev_meal_text', { name: prev.name || '', n: prev.items.length })) + '</span>' +
      '<button type="button" class="secondary-button" data-mp="use-prev">' + esc(t('prev_meal_add')) + '</button></div>';
  }

  function cloneItem(i) {
    var food = window.FoodLib ? window.FoodLib.ofItem(i) : null;
    return {
      food_id: food ? (i.food_id || null) : null,                // a deleted food must not leave a dangling reference
      custom_food_id: food ? (i.custom_food_id || null) : null,
      food_name: i.food_name, grams: i.grams,
      calories: i.calories, protein: i.protein, carbs: i.carbs, fat: i.fat, fiber: i.fiber || 0
    };
  }

  /* ------------------------------------------------ favorite meals ⭐ */

  async function loadFavorites() {
    if (FAV.loaded) return;
    FAV.loaded = true;
    try {
      var res = await sb.from('favorite_meals').select('*').order('name');
      if (res.error) throw res.error;
      FAV.list = res.data || [];
      if (E) { refresh('favs'); refresh('star'); refresh('names'); }
    } catch (err) {
      FAV.loaded = false;
      if (/favorite_meals|schema cache|42P01/i.test(String(err && err.message))) toast(t('err_run_schema'), 'error'); else console.error(err);
    }
  }

  function favByName(name) {
    var k = String(name || '').trim().toLowerCase();
    return FAV.list.filter(function (f) { return f.name.toLowerCase() === k; })[0] || null;
  }

  function starHTML() { return E && favByName(E.name) ? '★' : '☆'; }

  function favsHTML() {
    if (!FAV.list.length) return '<p class="hint mp-favs-empty">' + esc(t('fav_empty')) + '</p>';
    return '<div class="mp-favs-head">⭐ ' + esc(t('fav_title')) + '</div><div class="mp-favs-list">' + FAV.list.map(function (f) {
      return '<span class="fav-chip"><button type="button" data-mp="fav-use" data-id="' + esc(f.id) + '" title="' + esc(t('fav_use')) + '">' + esc(f.name) +
        ' <small>(' + (f.items || []).length + ')</small></button>' +
        '<button type="button" class="fav-del" data-mp="fav-del" data-id="' + esc(f.id) + '" aria-label="' + esc(t('delete')) + '">×</button></span>';
    }).join('') + '</div>';
  }

  async function saveFavorite(button) {
    if (!E) return;
    var name = canonicalName(E.name);
    if (!name || AUTO_NAME.test(name)) { toast(t('fav_err_name'), 'error'); return; }
    if (!E.items.length) { toast(t('fav_err_items'), 'error'); return; }

    var profile = window.currentProfile;
    if (!profile || !profile.id) { toast(t('err_trainer'), 'error'); return; }

    var items = E.items.map(cloneItem);
    await withBusy(button, t('saving'), async function () {
      try {
        var existing = favByName(name);
        if (existing) {
          var upd = await sb.from('favorite_meals').update({ items: items }).eq('id', existing.id).select().single();
          if (upd.error) throw upd.error;
          FAV.list = FAV.list.map(function (f) { return f.id === existing.id ? upd.data : f; });
        } else {
          var ins = await sb.from('favorite_meals').insert({ trainer_id: profile.id, name: name, items: items }).select().single();
          if (ins.error) throw ins.error;
          FAV.list.push(ins.data);
          FAV.list.sort(function (a, b) { return a.name.localeCompare(b.name, currentLang()); });
        }
        E.name = name;
        refresh('favs'); refresh('star'); refresh('names');
        var input = document.getElementById('mpName'); if (input) input.value = name;
        toast(t(existing ? 'fav_updated' : 'fav_saved'));
      } catch (err) { showError(err); }
    });
  }

  function itemsHTML() {
    if (!E.items.length) return '<div class="empty">' + esc(t('mp_no_items')) + '</div>';

    return E.items.map(function (item, i) {
      return '' +
        '<div class="meal-item">' +
          '<span class="mp-item-name">' + esc(itemName(item)) + '</span>' +
          '<input type="number" class="mp-item-grams" min="1" step="1" value="' + num(item.grams) + '"' +
            ' data-mp-input="grams" data-i="' + i + '" aria-label="' + esc(t('grams_aria')) + '">' +
          '<strong class="mp-item-kcal">' + Math.round(num(item.calories)) + ' kcal</strong>' +
          '<button type="button" class="link-button mp-item-remove" data-mp="rm-item" data-i="' + i + '"' +
            ' aria-label="' + esc(t('remove_item_aria')) + '">×</button>' +
        '</div>';
    }).join('');
  }

  function totalsHTML() {
    var tot = sumItems(E.items);

    return '' +
      '<div class="total-item t-kcal"><span>' + esc(t('m_calories')) + '</span><strong>' + tot.calories.toFixed(0) + '</strong><small>kcal</small></div>' +
      '<div class="total-item t-protein"><span>' + esc(t('m_protein')) + '</span><strong>' + tot.protein.toFixed(1) + '</strong><small>g</small></div>' +
      '<div class="total-item t-carbs"><span>' + esc(t('m_carbs')) + '</span><strong>' + tot.carbs.toFixed(1) + '</strong><small>g</small></div>' +
      '<div class="total-item t-fat"><span>' + esc(t('m_fat')) + '</span><strong>' + tot.fat.toFixed(1) + '</strong><small>g</small></div>' +
      '<div class="total-item t-fiber"><span>' + esc(t('m_fiber')) + '</span><strong>' + tot.fiber.toFixed(1) + '</strong><small>g</small></div>';
  }

  function pickerListHTML() {
    var p = E.picker;
    var query = p.q.trim().toLowerCase();

    if (!p.cat && !query) {
      return '<div class="empty picker-hint">' + esc(t('pick_category_hint')) + '</div>';
    }

    var list = state.foods
      .filter(function (f) { return FoodLib.matches(f, p.cat, query); })
      .sort(function (a, b) { return foodName(a).localeCompare(foodName(b), currentLang()); });

    if (p.cat === 'custom' && !list.length && !query) {
      return '<div class="empty">' + esc(t('cf_empty')) + '</div>';
    }

    if (!list.length) return '<div class="empty">' + esc(t('no_foods')) + '</div>';

    return '<div class="food-grid">' + list.map(function (f) {
      return '' +
        '<button type="button" class="food-chip' + (String(f.id) === String(p.foodId) ? ' selected' : '') + '"' +
          ' data-mp="food" data-id="' + esc(f.id) + '">' +
          '<strong>' + esc(foodName(f)) + '</strong>' +
          '<small>' + Math.round(num(f.calories)) + ' ' + esc(t('kcal')) + esc(FoodLib.basisText(f)) + '</small>' +
          '<small>' + macroLine(f) + '</small>' +
        '</button>';
    }).join('') + '</div>';
  }

  function pickerHTML() {
    var p = E.picker;
    var counts = {};

    state.foods.forEach(function (f) {
      var c = FoodLib.categoryOf(f);
      counts[c] = (counts[c] || 0) + 1;
      if (f.is_custom) counts.custom = (counts.custom || 0) + 1;
    });

    var cats = CATEGORIES.concat(['custom']);
    if (counts.other) cats.push('other');

    var buttons = cats.map(function (c) {
      return '' +
        '<button type="button" class="cat-btn' + (c === 'custom' ? ' cat-custom' : '') + (p.cat === c ? ' active' : '') + '" data-mp="cat" data-cat="' + c + '" aria-pressed="' + (p.cat === c) + '">' +
          esc(t('cat_' + c)) + '<small>' + (counts[c] || 0) + '</small>' +
        '</button>';
    }).join('');

    var picked = state.foods.find(function (f) { return String(f.id) === String(p.foodId); });

    var srv = picked ? FoodLib.serving(picked) : null;
    var srvBtn = srv
      ? '<button type="button" class="secondary-button serving-btn" data-mp="serving" data-g="' + srv.grams + '">' + esc(t('serving_btn', { unit: srv.unit, g: srv.grams })) + '</button>'
      : '';

    return '' +
      '<div class="picker-cats" role="group" aria-label="' + esc(t('food_categories')) + '">' + buttons + '</div>' +
      '<input type="search" class="picker-search" data-mp-input="search" value="' + esc(p.q) + '"' +
        ' placeholder="' + esc(t('food_search_ph')) + '" aria-label="' + esc(t('food_search_ph')) + '">' +
      '<div class="picker-list" data-mp-region="plist">' + pickerListHTML() + '</div>' +
      '<div class="add-food-row">' +
        '<div class="picked-food' + (picked ? ' has-food' : '') + '">' + (picked
          ? '<strong>' + esc(foodName(picked)) + '</strong><small>' + Math.round(num(picked.calories)) + ' ' + esc(t('kcal')) + esc(FoodLib.basisText(picked)) + ' · ' + macroLine(picked) + '</small>'
          : '<span>' + esc(t('picked_none')) + '</span>') + '</div>' +
        '<input type="number" min="1" value="' + esc(p.grams) + '" data-mp-input="pgrams"' +
          ' placeholder="' + esc(t('grams_ph')) + '" aria-label="' + esc(t('grams_input_aria')) + '">' +
        '<button type="button" class="secondary-button" data-mp="add-item">' + esc(t('add')) + '</button>' +
      '</div>' +
      (srvBtn ? '<div class="serving-row">' + srvBtn + '</div>' : '') +
      '<div class="cf-picker-actions">' +
        '<button type="button" class="link-button" data-mp="custom-new">' + esc(t('pick_custom_add')) + '</button>' +
        '<button type="button" class="link-button" data-mp="custom-manage">' + esc(t('pick_custom_manage')) + '</button>' +
      '</div>' +
      '<p class="hint picker-source">' + esc(t('foods_source')) + '</p>';
  }

  function region(name) {
    return dialog ? dialog.querySelector('[data-mp-region="' + name + '"]') : null;
  }

  function refresh(name) {
    if (!E) return;
    var box = region(name);
    if (!box) return;

    if (name === 'items') box.innerHTML = itemsHTML();
    else if (name === 'picker') box.innerHTML = pickerHTML();
    else if (name === 'plist') box.innerHTML = pickerListHTML();
    else if (name === 'totals') box.innerHTML = totalsHTML();
    else if (name === 'prev') box.innerHTML = prevHTML();
    else if (name === 'favs') box.innerHTML = favsHTML();
    else if (name === 'names') box.innerHTML = namesHTML();
    else if (name === 'star') box.innerHTML = starHTML();
  }

  function addItem() {
    var p = E.picker;
    var food = state.foods.find(function (f) { return String(f.id) === String(p.foodId); });
    var grams = num(p.grams);

    if (!food) { toast(t('err_pick_food'), 'error'); return; }
    if (grams <= 0) { toast(t('err_grams'), 'error'); return; }

    var part = FoodLib.portion(food, grams);

    E.items.push({
      food_id: food.is_custom ? null : food.id,
      custom_food_id: food.is_custom ? food.custom_id : null,
      food_name: food.name_ar,
      grams: grams,
      calories: part.calories,
      protein: part.protein,
      carbs: part.carbs,
      fat: part.fat,
      fiber: part.fiber
    });

    p.foodId = ''; // keep the category open for the next food

    refresh('items');
    refresh('picker');
    refresh('totals');
  }

  function recalcItem(index, gramsValue) {
    var item = E.items[index];
    var g = num(gramsValue);
    if (!item || g <= 0) return;

    var food = FoodLib.ofItem(item);

    if (food) {
      var part = FoodLib.portion(food, g);
      item.calories = part.calories;
      item.protein = part.protein;
      item.carbs = part.carbs;
      item.fat = part.fat;
      item.fiber = part.fiber;
    } else {
      // Food no longer available (deleted / inactive): scale from the saved values.
      var scale = g / (num(item.grams) || g);
      item.calories = num(item.calories) * scale;
      item.protein = num(item.protein) * scale;
      item.carbs = num(item.carbs) * scale;
      item.fat = num(item.fat) * scale;
      item.fiber = num(item.fiber) * scale;
    }

    item.grams = g;

    // Update only the numbers: re-rendering the list would drop focus while typing.
    var row = dialog.querySelector('.mp-item-grams[data-i="' + index + '"]');
    var kcal = row && row.closest('.meal-item') && row.closest('.meal-item').querySelector('.mp-item-kcal');
    if (kcal) kcal.textContent = Math.round(item.calories) + ' kcal';

    refresh('totals');
  }

  async function saveMeal(button) {
    if (!E) return;

    await withBusy(button, t('saving'), async function () {
      var ctx = E;
      var type = null;

      try {
        var sched = M.schedules.find(function (s) { return s.id === ctx.scheduleId; });
        if (!sched || !clientOk()) throw new Error(t('err_pick_client'));
        type = sched.schedule_type;

        var list = M.meals.get(sched.id) || [];
        var tot = sumItems(ctx.items);

        var fields = {
          name: canonicalName(ctx.name) || t('meal_n', { n: ctx.pos }),
          notes: (ctx.notes || '').trim() || null,
          calories: tot.calories,
          protein: tot.protein,
          carbs: tot.carbs,
          fat: tot.fat,
          fiber: tot.fiber
        };

        var meal;

        if (ctx.mode === 'new') {
          var dayMeals = list.filter(function (m) { return m.day_number === ctx.day; });
          var nextNumber = dayMeals.reduce(function (mx, m) { return Math.max(mx, num(m.meal_number)); }, 0) + 1;

          var ins = await sb.from('schedule_meals').insert(Object.assign({
            schedule_id: sched.id,
            day_number: ctx.day,
            meal_number: nextNumber,
            meal_date: addDays(sched.start_date, ctx.day - 1)
          }, fields)).select().single();

          if (ins.error) throw ins.error;

          meal = Object.assign({}, ins.data, { items: [] });
          list.push(meal);
          sortMeals(list);
          M.meals.set(sched.id, list);

          // From here on a retry updates this row instead of creating a duplicate.
          ctx.mode = 'edit';
          ctx.mealId = meal.id;
        } else {
          var upd = await sb.from('schedule_meals').update(fields).eq('id', ctx.mealId).select();
          if (upd.error) throw upd.error;
          if (!upd.data || !upd.data.length) throw new Error(t('err_save_none'));

          meal = list.find(function (m) { return m.id === ctx.mealId; });
          if (!meal) throw new Error(t('err_generic'));
          Object.assign(meal, upd.data[0]);
        }

        // Items: insert the new set first, delete the old one only after that succeeded.
        var oldIds = [];
        var oldRes = await sb.from('schedule_meal_items').select('id').eq('meal_id', meal.id);
        if (oldRes.error) throw oldRes.error;
        oldIds = (oldRes.data || []).map(function (r) { return r.id; });

        var saved = [];

        if (ctx.items.length) {
          var rows = ctx.items.map(function (it, idx) {
            return {
              meal_id: meal.id,
              schedule_id: sched.id,
              food_id: it.food_id || null,
              custom_food_id: it.custom_food_id || null,
              food_name: it.food_name,
              grams: num(it.grams),
              calories: num(it.calories),
              protein: num(it.protein),
              carbs: num(it.carbs),
              fat: num(it.fat),
              fiber: num(it.fiber),
              item_order: idx
            };
          });

          var insItems = await sb.from('schedule_meal_items').insert(rows).select();
          if (insItems.error) throw insItems.error;
          saved = (insItems.data || []).sort(function (a, b) { return num(a.item_order) - num(b.item_order); });
        }

        if (oldIds.length) {
          var del = await sb.from('schedule_meal_items').delete().in('id', oldIds);

          if (del.error) {
            // Roll back the copy just inserted so the meal never shows duplicated items.
            if (saved.length) {
              try { await sb.from('schedule_meal_items').delete().in('id', saved.map(function (r) { return r.id; })); } catch (e) { /* ignore */ }
            }
            throw del.error;
          }
        }

        meal.items = saved;

        closeEditor();
        renderPanel(type);
        toast(t('mp_meal_saved'));
      } catch (err) {
        // A new meal that was already inserted must show up even though the items failed.
        if (type) renderPanel(type);
        showError(err);
      }
    });
  }

  async function deleteMeal(button) {
    if (!E || E.mode !== 'edit') return;
    if (!confirm(t('mp_confirm_delete_meal'))) return;

    var ctx = E;

    await withBusy(button, t('deleting'), async function () {
      try {
        var res = await sb.from('schedule_meals').delete().eq('id', ctx.mealId).select('id');
        if (res.error) throw res.error;
        if (!res.data || !res.data.length) throw new Error(t('err_delete_none'));

        var list = (M.meals.get(ctx.scheduleId) || []).filter(function (m) { return m.id !== ctx.mealId; });
        M.meals.set(ctx.scheduleId, list);

        var sched = M.schedules.find(function (s) { return s.id === ctx.scheduleId; });

        closeEditor();
        if (sched) renderPanel(sched.schedule_type);
        toast(t('mp_meal_deleted'));
      } catch (err) {
        showError(err);
      }
    });
  }

  /* ---------------- events ---------------- */

  document.addEventListener('click', async function (event) {
    var target = event.target.closest ? event.target.closest('[data-mp]') : null;
    if (!target) return;

    var action = target.getAttribute('data-mp');
    var planner = target.closest('[data-planner]');
    var type = planner ? planner.getAttribute('data-planner') : null;

    switch (action) {
      case 'open-meal':
        openMeal(target.getAttribute('data-id'));
        break;

      case 'add-meal':
        if (type) openNewMeal(type, Number(target.getAttribute('data-day')));
        break;

      case 'new-schedule':
        if (type) { M.creating[type] = true; renderPanel(type); }
        break;

      case 'cancel-create':
        if (type) { M.creating[type] = false; renderPanel(type); }
        break;

      case 'delete-schedule':
        if (type) await deleteSchedule(type, target);
        break;

      case 'print-schedule':
        if (type) printSchedule(type);
        break;

      case 'retry':
        if (type) { M.failed.delete(M.active[type]); ensureLoaded(M.active[type]); renderPanel(type); }
        break;

      /* ----- editor ----- */
      case 'close-editor':
        closeEditor();
        break;

      case 'cat':
        if (E) {
          var cat = target.getAttribute('data-cat');
          E.picker.cat = E.picker.cat === cat ? '' : cat; // click again to collapse
          refresh('picker');
        }
        break;

      case 'food':
        if (E) {
          E.picker.foodId = target.getAttribute('data-id');
          refresh('picker');
        }
        break;

      case 'add-item':
        if (E) addItem();
        break;

      case 'use-prev':
        if (E && !E.usedPrev && !E.items.length) {
          var pm = previousMeal();
          if (pm) {
            E.items = (pm.items || []).map(cloneItem);
            E.usedPrev = true;                       // offered only once; it never shows again in this editor
            refresh('items'); refresh('totals'); refresh('prev');
          }
        }
        break;

      case 'fav-save':
        if (E) saveFavorite(target);
        break;

      case 'fav-use':
        if (E) {
          var fav = FAV.list.filter(function (f) { return f.id === target.getAttribute('data-id'); })[0];
          if (fav) {
            (fav.items || []).forEach(function (i) { E.items.push(cloneItem(i)); });
            E.usedPrev = true;
            if (!E.name || AUTO_NAME.test(E.name)) { E.name = fav.name; var ni = document.getElementById('mpName'); if (ni) ni.value = fav.name; }
            refresh('items'); refresh('totals'); refresh('prev'); refresh('star');
          }
        }
        break;

      case 'fav-del':
        (function () {
          var id = target.getAttribute('data-id');
          if (!confirm(t('fav_confirm_delete'))) return;
          sb.from('favorite_meals').delete().eq('id', id).select('id').then(function (res) {
            if (res.error) { showError(res.error); return; }
            FAV.list = FAV.list.filter(function (f) { return f.id !== id; });
            if (E) { refresh('favs'); refresh('star'); }
            toast(t('fav_deleted'));
          });
        })();
        break;

      case 'serving':
        if (E) {
          E.picker.grams = Number(target.getAttribute('data-g')) || E.picker.grams;
          refresh('picker');
        }
        break;

      case 'custom-manage':
        if (window.CustomFoods) window.CustomFoods.open();
        break;

      case 'custom-new':
        if (window.CustomFoods) window.CustomFoods.openNew();
        break;

      case 'rm-item':
        if (E) {
          E.items.splice(Number(target.getAttribute('data-i')), 1);
          refresh('items');
          refresh('totals');
        }
        break;

      case 'save-meal':
        await saveMeal(target);
        break;

      case 'delete-meal':
        await deleteMeal(target);
        break;
    }
  });

  document.addEventListener('submit', async function (event) {
    var form = event.target.closest ? event.target.closest('[data-mp-form="create"]') : null;
    if (!form) return;

    event.preventDefault();
    await createSchedule(form, form.querySelector('[type="submit"]'));
  });

  document.addEventListener('change', function (event) {
    var select = event.target.closest ? event.target.closest('[data-mp-select]') : null;
    if (!select) return;

    var type = select.getAttribute('data-mp-select');
    M.active[type] = select.value;
    M.creating[type] = false;
    renderPanel(type);
    ensureLoaded(select.value);
  });

  document.addEventListener('input', function (event) {
    if (!E || !dialog || !dialog.contains(event.target)) return;

    var input = event.target;
    var key = input.getAttribute('data-mp-input');
    if (!key) return;

    if (key === 'name') { E.name = input.value; refresh('star'); }
    else if (key === 'notes') E.notes = input.value;
    else if (key === 'search') { E.picker.q = input.value; refresh('plist'); } // list only: the box keeps focus
    else if (key === 'pgrams') E.picker.grams = input.value;
    else if (key === 'grams') recalcItem(Number(input.getAttribute('data-i')), input.value);
  });

  // Enter in the grams box adds the selected food.
  document.addEventListener('keydown', function (event) {
    if (event.key !== 'Enter' || !E) return;
    var input = event.target;

    if (input.getAttribute && input.getAttribute('data-mp-input') === 'pgrams') {
      event.preventDefault();
      addItem();
    }
  });

  // <details> "toggle" does not bubble: listen in the capture phase to remember open weeks.
  document.addEventListener('toggle', function (event) {
    var d = event.target;
    if (d && d.classList && d.classList.contains('mp-week')) {
      openWeeks[d.getAttribute('data-week-key')] = d.open;
    }
  }, true);

  // A custom food was added / edited / deleted (foods.js) or foods finished loading.
  window.addEventListener('foods:changed', function (event) {
    if (!E) return;

    var d = event.detail || {};

    if (d.selectId) { E.picker.foodId = d.selectId; E.picker.cat = 'custom'; }
    if (d.removedId && E.picker.foodId === d.removedId) E.picker.foodId = '';

    refresh('picker');
  });

  window.addEventListener('lang:changed', function () {
    renderAll();

    if (E && dialog && dialog.open) {
      dialog.innerHTML = editorHTML();
    }
  });

  /* ---------------- public API (progress.js / print.js) ---------------- */

  // Average calories per day of the newest schedule that has at least one food.
  function avgDailyKcal() {
    var best = null;

    M.schedules.forEach(function (s) {
      var meals = M.meals.get(s.id);
      if (!meals) return;

      var byDay = {};
      meals.forEach(function (m) { byDay[m.day_number] = (byDay[m.day_number] || 0) + sumItems(m.items).calories; });

      var days = Object.keys(byDay).filter(function (d) { return byDay[d] > 0; });
      if (!days.length) return;

      var avg = days.reduce(function (a, d) { return a + byDay[d]; }, 0) / days.length;
      if (!best || String(s.created_at) > String(best.created)) best = { created: s.created_at, kcal: avg };
    });

    return best ? best.kcal : 0;
  }

  function printSchedule(type) {
    var sched = M.schedules.find(function (s) { return s.id === M.active[type]; });
    var meals = sched ? M.meals.get(sched.id) : null;

    if (!sched || !meals) { toast(t('loading'), 'error'); return; }
    if (window.PrintReports) window.PrintReports.schedule(sched, meals);
  }

  if (window.appSettings && window.appSettings.extend) {
    window.appSettings.extend({
      ar: {
        fav_title: 'أكلاتي المفضلة', fav_save: 'حفظ كوجبة مفضلة', fav_use: 'إضافة أصناف هذه الوجبة', fav_empty: 'لا توجد وجبات مفضلة بعد. أضف أصنافًا ثم اضغط ☆ بجانب الاسم.',
        fav_saved: 'تم الحفظ في أكلاتي المفضلة ⭐', fav_updated: 'تم تحديث الوجبة المفضلة ⭐', fav_deleted: 'تم حذف الوجبة المفضلة.',
        fav_confirm_delete: 'حذف هذه الوجبة من المفضلة؟', fav_err_name: 'اكتب اسمًا للوجبة (غير «الوجبة 1») قبل حفظها كمفضلة.', fav_err_items: 'أضف صنفًا واحدًا على الأقل أولًا.',
        prev_meal_text: 'نفس أكلة الوجبة السابقة «{name}» ({n} أصناف)', prev_meal_add: 'إضافة'
      },
      en: {
        fav_title: 'My favorite meals', fav_save: 'Save as favorite meal', fav_use: 'Add the foods of this meal', fav_empty: 'No favorite meals yet. Add foods, then press ☆ next to the name.',
        fav_saved: 'Saved to my favorite meals ⭐', fav_updated: 'Favorite meal updated ⭐', fav_deleted: 'Favorite meal deleted.',
        fav_confirm_delete: 'Remove this meal from favorites?', fav_err_name: 'Type a meal name (not “Meal 1”) before saving it as a favorite.', fav_err_items: 'Add at least one food first.',
        prev_meal_text: 'Same foods as the previous meal “{name}” ({n} items)', prev_meal_add: 'Add'
      }
    });
  }

  window.mealPlanner = { avgDailyKcal: avgDailyKcal };

})();
