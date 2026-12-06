/*
  training.js — "Training" tab: one training plan per client + month.

  TEMPLATES is plain data (add a split by adding one entry). Choosing a template creates the plan's days,
  which the coach can then rename, re-target, extend or delete; CUSTOM starts with a single empty day.
  Each day = name + muscle groups + exercises [{name, sets, reps, notes}] (everything editable, all optional).

  Saved through MonthStore -> training_plans / training_plan_days (RLS: can_access_client).
  Globals: state, esc, toast, withBusy (script.js); MonthStore, MonthUtil, Injuries.
*/
(function () {
  'use strict';

  var tt = function (k, v) { return window.t ? window.t(k, v) : k; };
  var lang = function () { return (window.appSettings && window.appSettings.getLang && window.appSettings.getLang()) || 'ar'; };
  var E = function (v) { return String(v == null ? '' : v).replace(/[&<>'"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' }[c]; }); };
  var MU = window.MonthUtil;
  var el = function (id) { return document.getElementById(id); };

  /* muscle groups: key -> [ar, en] */
  var MUSCLES = {
    chest: ['صدر', 'Chest'], back: ['ظهر', 'Back'], shoulders: ['كتف', 'Shoulders'], biceps: ['بايسبس', 'Biceps'],
    triceps: ['ترايسبس', 'Triceps'], forearms: ['ساعد', 'Forearms'], legs: ['رجل', 'Legs'], glutes: ['مؤخرة', 'Glutes'],
    calves: ['سمانة', 'Calves'], core: ['Core (بطن)', 'Core'], cardio: ['كارديو', 'Cardio']
  };
  var MUSCLE_KEYS = Object.keys(MUSCLES);

  /* starting exercises per muscle group: [name ar, name en, sets, reps] */
  var EXERCISES = {
    chest: [['ضغط بار مستوي', 'Barbell bench press', 4, '6-10'], ['ضغط دمبل مائل', 'Incline dumbbell press', 3, '8-12'], ['فتح دمبل / كيبل', 'Fly (dumbbell / cable)', 3, '12-15']],
    back: [['سحب علوي (Lat pulldown)', 'Lat pulldown', 4, '8-12'], ['تجديف بار / كيبل', 'Barbell / cable row', 4, '8-10'], ['سحب أرضي (Deadlift)', 'Deadlift', 3, '5']],
    shoulders: [['ضغط كتف دمبل', 'Dumbbell shoulder press', 4, '8-10'], ['رفرفة جانبية', 'Lateral raise', 3, '12-15'], ['رفرفة خلفية', 'Rear delt fly', 3, '12-15']],
    biceps: [['تبادل دمبل', 'Dumbbell curl', 3, '10-12'], ['بار عقلة (EZ)', 'EZ-bar curl', 3, '8-12']],
    triceps: [['ترايسبس كيبل (Pushdown)', 'Triceps pushdown', 3, '10-12'], ['فرنسي (Skull crusher)', 'Skull crusher', 3, '8-12']],
    forearms: [['رست كيرل', 'Wrist curl', 3, '15']],
    legs: [['سكوات', 'Squat', 4, '6-10'], ['ضغط رجل (Leg press)', 'Leg press', 3, '10-12'], ['رومانيان ديدلفت', 'Romanian deadlift', 3, '8-10'], ['تمديد / ثني رجل', 'Leg extension / curl', 3, '12-15']],
    glutes: [['هيب ثرست', 'Hip thrust', 3, '8-12']],
    calves: [['رفع سمانة واقفًا', 'Standing calf raise', 4, '12-20']],
    core: [['بلانك', 'Plank', 3, '45-60 s'], ['رفع أرجل معلقًا', 'Hanging leg raise', 3, '10-15'], ['كرنش كيبل', 'Cable crunch', 3, '12-15']],
    cardio: [['مشي سريع / دراجة', 'Brisk walk / bike', 1, '20-30 min']]
  };

  // day: [name ar, name en, [muscles]]
  var TEMPLATES = [
    { key: 'ppl', ar: 'Push Pull Legs (PPL)', en: 'Push Pull Legs (PPL)', d: '3–6', days: [
      ['Push (دفع)', 'Push', ['chest', 'shoulders', 'triceps']], ['Pull (سحب)', 'Pull', ['back', 'biceps', 'forearms']], ['Legs (أرجل)', 'Legs', ['legs', 'glutes', 'calves']]] },
    { key: 'upper_lower', ar: 'Upper / Lower', en: 'Upper / Lower', d: '4', days: [
      ['Upper A (علوي)', 'Upper A', ['chest', 'back', 'shoulders', 'biceps', 'triceps']], ['Lower A (سفلي)', 'Lower A', ['legs', 'glutes', 'calves', 'core']],
      ['Upper B (علوي)', 'Upper B', ['back', 'chest', 'shoulders', 'biceps', 'triceps']], ['Lower B (سفلي)', 'Lower B', ['legs', 'glutes', 'calves', 'core']]] },
    { key: 'full_body', ar: 'Full Body (جسم كامل)', en: 'Full Body', d: '3', days: [
      ['Full Body A', 'Full Body A', ['legs', 'chest', 'back', 'core']], ['Full Body B', 'Full Body B', ['legs', 'shoulders', 'back', 'biceps', 'triceps']],
      ['Full Body C', 'Full Body C', ['legs', 'chest', 'back', 'core']]] },
    { key: 'bro_split', ar: 'Bro Split (عضلة في اليوم)', en: 'Bro Split', d: '5', days: [
      ['Chest (صدر)', 'Chest', ['chest']], ['Back (ظهر)', 'Back', ['back']], ['Shoulders (كتف)', 'Shoulders', ['shoulders']],
      ['Arms (ذراعين)', 'Arms', ['biceps', 'triceps', 'forearms']], ['Legs (أرجل)', 'Legs', ['legs', 'glutes', 'calves']]] },
    { key: 'push_pull', ar: 'Push / Pull', en: 'Push / Pull', d: '4', days: [
      ['Push (دفع + رجل أمامية)', 'Push', ['chest', 'shoulders', 'triceps', 'legs']], ['Pull (سحب + رجل خلفية)', 'Pull', ['back', 'biceps', 'glutes', 'forearms']]] },
    { key: 'arnold', ar: 'Arnold Split', en: 'Arnold Split', d: '6', days: [
      ['Chest + Back', 'Chest + Back', ['chest', 'back']], ['Shoulders + Arms', 'Shoulders + Arms', ['shoulders', 'biceps', 'triceps']], ['Legs', 'Legs', ['legs', 'glutes', 'calves']]] },
    { key: 'ppl_arms', ar: 'PPL + Arms/Shoulders (5 أيام)', en: 'PPL + Arms/Shoulders (5 days)', d: '5', days: [
      ['Push', 'Push', ['chest', 'shoulders', 'triceps']], ['Pull', 'Pull', ['back', 'biceps']], ['Legs', 'Legs', ['legs', 'glutes', 'calves']],
      ['Upper (كتف + ذراعين)', 'Shoulders + Arms', ['shoulders', 'biceps', 'triceps']], ['Lower + Core', 'Lower + Core', ['legs', 'core']]] },
    { key: 'strength_ab', ar: 'قوة A/B (5×5)', en: 'Strength A/B (5×5)', d: '3', days: [
      ['Workout A', 'Workout A', ['legs', 'chest', 'back']], ['Workout B', 'Workout B', ['legs', 'shoulders', 'back']]] },
    { key: 'home', ar: 'منزلي / بدون أجهزة', en: 'Home / bodyweight', d: '3', days: [
      ['Upper (ضغط وعقلة)', 'Upper', ['chest', 'back', 'shoulders', 'triceps', 'biceps']], ['Lower + Core', 'Lower + Core', ['legs', 'glutes', 'core']],
      ['Full Body + Cardio', 'Full Body + Cardio', ['legs', 'chest', 'core', 'cardio']]] },
    { key: 'custom', ar: 'CUSTOM (تقسيمة خاصة)', en: 'CUSTOM', d: '', days: [] }
  ];

  var tmpl = function (key) { return TEMPLATES.filter(function (x) { return x.key === key; })[0] || null; };
  var tName = function (key) { var x = tmpl(key); return x ? x[lang() === 'en' ? 'en' : 'ar'] : (key || ''); };
  var mName = function (k) { return MUSCLES[k] ? MUSCLES[k][lang() === 'en' ? 1 : 0] : k; };
  var dayName = function (d) { return d[lang() === 'en' ? 1 : 0]; };

  function suggestExercises(muscles) {
    var out = [], take = muscles.length > 3 ? 1 : 2;
    muscles.forEach(function (m) {
      (EXERCISES[m] || []).slice(0, take).forEach(function (x) { out.push({ name: x[lang() === 'en' ? 1 : 0], sets: String(x[2]), reps: x[3], notes: '' }); });
    });
    return out;
  }

  function daysFromTemplate(key) {
    var x = tmpl(key);
    if (!x) return [];
    if (key === 'custom') return [{ name: '', muscles: [], exercises: [], notes: '' }];
    return x.days.map(function (d) { return { name: dayName(d), muscles: d[2].slice(), exercises: suggestExercises(d[2]), notes: '' }; });
  }

  /* --------------------------------------------------------------- render */

  var busy = false;
  var pendingAdd = false;   // "create from template" confirmation for an existing plan

  function planKey() { return window.MonthStore.S.month; }

  function chips(day) {
    return MUSCLE_KEYS.map(function (m) {
      var on = (day.muscles || []).indexOf(m) !== -1;
      return '<button type="button" class="chip' + (on ? ' on' : '') + '" data-tr="muscle" data-m="' + m + '" aria-pressed="' + on + '">' + E(mName(m)) + '</button>';
    }).join('');
  }

  function exerciseRow(ex, i) {
    return '<div class="ex-row" data-ex="' + i + '">' +
      '<input class="ex-name" data-exf="name" value="' + E(ex.name || '') + '" placeholder="' + E(tt('tr_ex_name')) + '" maxlength="80" aria-label="' + E(tt('tr_ex_name')) + '">' +
      '<input class="ex-num" data-exf="sets" value="' + E(ex.sets || '') + '" placeholder="' + E(tt('tr_sets')) + '" maxlength="6" inputmode="numeric" aria-label="' + E(tt('tr_sets')) + '">' +
      '<input class="ex-num" data-exf="reps" value="' + E(ex.reps || '') + '" placeholder="' + E(tt('tr_reps')) + '" maxlength="12" aria-label="' + E(tt('tr_reps')) + '">' +
      '<input class="ex-note" data-exf="notes" value="' + E(ex.notes || '') + '" placeholder="' + E(tt('tr_ex_notes')) + '" maxlength="120" aria-label="' + E(tt('tr_ex_notes')) + '">' +
      '<button type="button" class="icon-button" data-tr="ex-del" aria-label="' + E(tt('delete')) + '">×</button></div>';
  }

  function dayCard(day, idx) {
    var ex = Array.isArray(day.exercises) ? day.exercises : [];
    return '<article class="day-card" data-day="' + E(day.id) + '">' +
      '<header class="day-head"><span class="day-num">' + (idx + 1) + '</span>' +
        '<input class="day-name" data-df="name" value="' + E(day.name || '') + '" placeholder="' + E(tt('tr_day_name')) + '" maxlength="60" aria-label="' + E(tt('tr_day_name')) + '">' +
        '<button type="button" class="link-button danger-link" data-tr="day-del">' + E(tt('delete')) + '</button></header>' +
      '<div class="chip-row" role="group" aria-label="' + E(tt('tr_muscles')) + '">' + chips(day) + '</div>' +
      '<div class="ex-list">' + (ex.length ? ex.map(exerciseRow).join('') : '<div class="empty">' + E(tt('tr_no_ex')) + '</div>') + '</div>' +
      '<div class="day-tools"><button type="button" class="secondary-button" data-tr="ex-add">' + E(tt('tr_add_ex')) + '</button>' +
        '<button type="button" class="link-button" data-tr="ex-suggest">' + E(tt('tr_suggest')) + '</button></div>' +
      '<textarea class="day-notes" data-df="notes" rows="1" maxlength="300" placeholder="' + E(tt('tr_day_notes')) + '" aria-label="' + E(tt('tr_day_notes')) + '">' + E(day.notes || '') + '</textarea></article>';
  }

  function galleryHTML(prevPlan) {
    var cards = TEMPLATES.map(function (x) {
      var days = x.days.map(function (d) { return dayName(d); });
      return '<button type="button" class="tpl-card' + (x.key === 'custom' ? ' custom' : '') + '" data-tr="tpl" data-key="' + x.key + '">' +
        '<strong>' + E(x[lang() === 'en' ? 'en' : 'ar']) + '</strong>' +
        '<small>' + E(x.key === 'custom' ? tt('tr_custom_hint') : (x.d ? tt('tr_days_week', { d: x.d }) + ' • ' : '') + days.join(' / ')) + '</small></button>';
    }).join('');

    var copy = prevPlan
      ? '<button type="button" class="secondary-button" data-tr="copy-prev">' + E(tt('tr_copy_prev', { m: MU.label(prevPlan.key, lang()) })) + '</button>' : '';

    return '<p class="hint">' + E(tt('tr_pick_hint')) + '</p>' + (copy ? '<div class="tpl-copy">' + copy + '</div>' : '') + '<div class="tpl-grid">' + cards + '</div>';
  }

  function previousPlan(key) {
    var S = window.MonthStore;
    var best = null;
    S.S.trainingPlans.forEach(function (p) {
      var k = String(p.month_start).slice(0, 7);
      if (MU.cmp(k, key) < 0 && p.days.length && (!best || MU.cmp(k, best.key) > 0)) best = { key: k, plan: p };
    });
    return best;
  }

  function render() {
    var box = el('trainingPanel');
    if (!box) return;

    var S = window.MonthStore;
    if (!state.selectedClient || !S.S.month) { box.innerHTML = ''; return; }

    var key = S.S.month;
    var plan = S.trainingPlanOf(key);
    var head = '<div class="tr-month">' + E(MU.label(key, lang())) + '</div>';

    if (!plan || pendingAdd) {
      var prev = previousPlan(key);
      box.innerHTML = head + (pendingAdd ? '<p class="notice">' + E(tt('tr_replace_warn')) + '</p>' : '') + galleryHTML(prev);
      return;
    }

    var t = tmpl(plan.template);
    var focus = {};
    plan.days.forEach(function (d) { (d.muscles || []).forEach(function (m) { focus[m] = true; }); });

    box.innerHTML = head +
      '<div class="tr-summary"><div><span class="tr-badge">' + E(tName(plan.template)) + '</span> ' +
        '<span class="hint">' + E(tt('tr_n_days', { n: plan.days.length })) + '</span></div>' +
        '<div class="tr-actions"><button type="button" class="secondary-button" data-tr="change-tpl">' + E(tt('tr_change')) + '</button>' +
        '<button type="button" class="danger-button" data-tr="plan-del">' + E(tt('tr_delete_plan')) + '</button></div></div>' +
      '<div class="day-grid">' + plan.days.map(dayCard).join('') + '</div>' +
      '<div class="tr-foot"><button type="button" class="secondary-button" data-tr="day-add">' + E(tt('tr_add_day')) + '</button></div>' +
      '<div class="input-group"><label for="trNotes">' + E(tt('tr_plan_notes')) + '</label>' +
        '<textarea id="trNotes" data-tr-notes rows="2" maxlength="600">' + E(plan.notes || '') + '</textarea></div>';
    void t; void focus;
  }

  /* --------------------------------------------------------------- actions */

  async function guard(task) {
    if (busy) return;
    busy = true;
    try { await task(); } catch (err) { window.MonthStore.fail(err); } finally { busy = false; }
  }

  function readDay(card) {
    var S = window.MonthStore;
    var plan = S.trainingPlanOf(S.S.month);
    var id = card.getAttribute('data-day');
    var day = plan.days.filter(function (d) { return d.id === id; })[0];
    return { plan: plan, day: day, id: id };
  }

  function collectDay(card, day) {
    var exercises = [].slice.call(card.querySelectorAll('.ex-row')).map(function (row) {
      var g = function (f) { var i = row.querySelector('[data-exf="' + f + '"]'); return i ? i.value.trim() : ''; };
      return { name: g('name'), sets: g('sets'), reps: g('reps'), notes: g('notes') };
    });
    var name = card.querySelector('[data-df="name"]');
    var notes = card.querySelector('[data-df="notes"]');
    return { name: name ? name.value : day.name, muscles: day.muscles || [], exercises: exercises, notes: notes ? notes.value : day.notes };
  }

  async function saveCard(card) {
    var r = readDay(card);
    if (!r.day) return;
    await window.MonthStore.saveDay(r.plan.id, r.id, collectDay(card, r.day));
  }

  async function createFromTemplate(key) {
    var S = window.MonthStore;
    await S.createTrainingPlan(S.S.month, key, tName(key), daysFromTemplate(key));
    pendingAdd = false;
    toast(tt('tr_created'));
  }

  // after a re-render, put the cursor in the new exercise row
  function focusLastExercise(dayId) {
    var cards = document.querySelectorAll('#trainingPanel [data-day]');
    for (var i = 0; i < cards.length; i++) {
      if (cards[i].getAttribute('data-day') === dayId) {
        var rows = cards[i].querySelectorAll('.ex-row [data-exf="name"]');
        if (rows.length) rows[rows.length - 1].focus();
      }
    }
  }

  document.addEventListener('click', function (e) {
    var btn = e.target.closest ? e.target.closest('[data-tr]') : null;
    if (!btn || !btn.closest('#trainingPanel')) return;

    var S = window.MonthStore;
    var act = btn.getAttribute('data-tr');
    var card = btn.closest('[data-day]');

    if (act === 'tpl') {
      var key = btn.getAttribute('data-key');
      var existing = S.trainingPlanOf(S.S.month);
      if (existing && existing.days.length && !confirm(tt('tr_confirm_replace'))) return;
      guard(function () { return createFromTemplate(key); });
    }
    else if (act === 'copy-prev') {
      var prev = previousPlan(S.S.month);
      if (!prev) return;
      guard(async function () {
        var days = prev.plan.days.map(function (d) { return { name: d.name, muscles: (d.muscles || []).slice(), exercises: JSON.parse(JSON.stringify(d.exercises || [])), notes: d.notes }; });
        await S.createTrainingPlan(S.S.month, prev.plan.template, prev.plan.title, days);
        toast(tt('tr_copied'));
      });
    }
    else if (act === 'change-tpl') { pendingAdd = true; render(); }
    else if (act === 'plan-del') {
      var plan = S.trainingPlanOf(S.S.month);
      if (plan && confirm(tt('tr_confirm_delete'))) guard(async function () { await S.deleteTrainingPlan(plan.id); toast(tt('tr_deleted')); });
    }
    else if (act === 'day-add') {
      var p = S.trainingPlanOf(S.S.month);
      if (p) guard(function () { return S.addDay(p.id, { name: '', muscles: [], exercises: [], notes: '' }); });
    }
    else if (card && act === 'day-del') {
      var r = readDay(card);
      if (r.day && confirm(tt('tr_confirm_day'))) guard(function () { return S.removeDay(r.plan.id, r.id); });
    }
    else if (card && act === 'muscle') {
      var r2 = readDay(card), m = btn.getAttribute('data-m');
      if (!r2.day) return;
      var set = (r2.day.muscles || []).slice();
      var at = set.indexOf(m);
      if (at === -1) set.push(m); else set.splice(at, 1);
      r2.day.muscles = set;
      btn.classList.toggle('on', at === -1);
      btn.setAttribute('aria-pressed', String(at === -1));
      guard(function () { return window.MonthStore.saveDay(r2.plan.id, r2.id, collectDay(card, r2.day)); });
    }
    else if (card && act === 'ex-add') {
      var r3 = readDay(card);
      if (!r3.day) return;
      var list = collectDay(card, r3.day).exercises;
      list.push({ name: '', sets: '', reps: '', notes: '' });
      r3.day.exercises = list;
      // the new blank row exists only in `list` (not in the DOM yet), so it must be passed explicitly
      guard(async function () { await S.saveDay(r3.plan.id, r3.id, Object.assign(collectDay(card, r3.day), { exercises: list })); render(); focusLastExercise(r3.id); });
    }
    else if (card && act === 'ex-del') {
      var r4 = readDay(card), row = btn.closest('[data-ex]');
      if (!r4.day || !row) return;
      var arr = collectDay(card, r4.day).exercises;
      arr.splice(Number(row.getAttribute('data-ex')), 1);
      r4.day.exercises = arr;
      guard(async function () { await S.saveDay(r4.plan.id, r4.id, Object.assign(collectDay(card, r4.day), { exercises: arr })); render(); });
    }
    else if (card && act === 'ex-suggest') {
      var r5 = readDay(card);
      if (!r5.day) return;
      if (!(r5.day.muscles || []).length) { toast(tt('tr_pick_muscle_first'), 'error'); return; }
      var cur = collectDay(card, r5.day).exercises.filter(function (x) { return x.name; });
      var extra = suggestExercises(r5.day.muscles).filter(function (s) { return !cur.some(function (c) { return c.name === s.name; }); });
      guard(async function () {
        await S.saveDay(r5.plan.id, r5.id, Object.assign(collectDay(card, r5.day), { exercises: cur.concat(extra) }));
        render();
      });
    }
  });

  // Text fields save when the coach leaves the field (one small update per change).
  document.addEventListener('change', function (e) {
    var t = e.target;
    if (!t.closest || !t.closest('#trainingPanel')) return;

    if (t.matches('[data-tr-notes]')) {
      var S = window.MonthStore, plan = S.trainingPlanOf(S.S.month);
      if (plan) guard(function () { return S.updateTrainingPlan(plan.id, { notes: t.value.trim() || null }); });
      return;
    }

    var card = t.closest('[data-day]');
    if (card && (t.matches('[data-df]') || t.matches('[data-exf]'))) guard(function () { return saveCard(card); });
  });

  window.addEventListener('store:changed', render);
  window.addEventListener('month:changed', function () { pendingAdd = false; render(); });
  window.addEventListener('lang:changed', render);

  window.Training = { TEMPLATES: TEMPLATES, MUSCLES: MUSCLES, daysFromTemplate: daysFromTemplate, tName: tName, mName: mName, render: render };

  /* ------------------------------------------------------------- messages */

  var MSG = {
    ar: {
      tab_training: 'التدريب', tr_title: 'خطة التدريب', tr_pick_hint: 'اختر نظام تدريب جاهزًا، أو CUSTOM لبناء تقسيمة خاصة بالعميل. كل شيء قابل للتعديل بعد الإنشاء.',
      tr_custom_hint: 'حدّد الأيام والعضلات بنفسك', tr_days_week: '{d} أيام/أسبوع', tr_copy_prev: 'نسخ خطة {m}',
      tr_n_days: '{n} يوم تدريب', tr_change: 'تغيير النظام', tr_delete_plan: 'حذف الخطة', tr_add_day: '+ إضافة يوم', tr_add_ex: '+ تمرين',
      tr_suggest: 'اقتراح تمارين حسب العضلات', tr_day_name: 'اسم اليوم (مثل: Push)', tr_muscles: 'العضلات', tr_no_ex: 'لا توجد تمارين بعد (اختياري).',
      tr_ex_name: 'التمرين', tr_sets: 'مجموعات', tr_reps: 'عدّات', tr_ex_notes: 'ملاحظة', tr_day_notes: 'ملاحظات اليوم (اختياري)', tr_plan_notes: 'ملاحظات الخطة (اختياري)',
      tr_created: 'تم إنشاء خطة التدريب ✅', tr_copied: 'تم نسخ الخطة من الشهر السابق ✅', tr_deleted: 'تم حذف خطة التدريب.',
      tr_confirm_replace: 'سيتم استبدال أيام خطة هذا الشهر بالنظام المختار. متابعة؟', tr_confirm_delete: 'حذف خطة التدريب لهذا الشهر؟',
      tr_confirm_day: 'حذف هذا اليوم؟', tr_replace_warn: 'اختيار نظام جديد سيستبدل أيام الخطة الحالية لهذا الشهر.',
      tr_pick_muscle_first: 'اختر عضلة واحدة على الأقل لهذا اليوم أولًا.', print_training: '🖨 طباعة'
    },
    en: {
      tab_training: 'Training', tr_title: 'Training plan', tr_pick_hint: 'Pick a ready-made split, or CUSTOM to build the client’s own. Everything stays editable after creation.',
      tr_custom_hint: 'Choose the days and muscles yourself', tr_days_week: '{d} days/week', tr_copy_prev: 'Copy plan of {m}',
      tr_n_days: '{n} training days', tr_change: 'Change split', tr_delete_plan: 'Delete plan', tr_add_day: '+ Add day', tr_add_ex: '+ Exercise',
      tr_suggest: 'Suggest exercises for these muscles', tr_day_name: 'Day name (e.g. Push)', tr_muscles: 'Muscles', tr_no_ex: 'No exercises yet (optional).',
      tr_ex_name: 'Exercise', tr_sets: 'Sets', tr_reps: 'Reps', tr_ex_notes: 'Note', tr_day_notes: 'Day notes (optional)', tr_plan_notes: 'Plan notes (optional)',
      tr_created: 'Training plan created ✅', tr_copied: 'Plan copied from the previous month ✅', tr_deleted: 'Training plan deleted.',
      tr_confirm_replace: 'The days of this month’s plan will be replaced by the chosen split. Continue?', tr_confirm_delete: 'Delete this month’s training plan?',
      tr_confirm_day: 'Delete this day?', tr_replace_warn: 'Choosing a new split replaces the current days of this month’s plan.',
      tr_pick_muscle_first: 'Select at least one muscle for this day first.', print_training: '🖨 Print'
    }
  };
  if (window.appSettings && window.appSettings.extend) window.appSettings.extend(MSG);
})();
