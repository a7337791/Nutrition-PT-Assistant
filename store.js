/*
  store.js — data layer for the "Client → Month → Data" model (window.MonthStore).

  One selected client at a time. Everything that belongs to a month is keyed by
  (client_id, month_start) with month_start = first day of the month:

    client_months   monthly notes                (row created when first needed)
    food_plans      the month's Food Plan        (+ food_plan_items)
    training_plans  the month's Training Plan    (+ training_plan_days)
    client_injuries client-level injuries, shown in every month they overlap
    inbody_records  stay in script.js; a record belongs to the month of its measured_at date

  The cache below is reloaded on "client:selected". Every write updates the cache and fires
  "store:changed" so the panels re-render. All Supabase calls go through window.sb (RLS applies:
  a coach only ever reaches his own clients' rows).
*/
(function () {
  'use strict';

  var MU = window.MonthUtil;
  var tt = function (k, v) { return window.t ? window.t(k, v) : k; };

  var S = {
    clientId: null,
    month: null,
    ready: false,
    months: [],
    injuries: [],
    foodPlans: [],
    trainingPlans: []
  };

  var loadToken = 0;
  var warned = false;

  function emit(name, detail) { window.dispatchEvent(new CustomEvent(name, { detail: detail || {} })); }
  function changed() { emit('store:changed'); }

  function db() {
    if (!window.sb) throw new Error(tt('err_supabase'));
    return window.sb;
  }

  function missingSchema(err) {
    return /client_months|client_injuries|food_plan|training_plan|injury_status|schema cache|PGRST20\d|42P01|42703/i
      .test(String((err && (err.message || err.code)) || ''));
  }

  function fail(err) {
    if (missingSchema(err)) { if (!warned) { warned = true; toast(tt('err_run_schema'), 'error'); } return; }
    showError(err);
  }

  var monthOf = function (row) { return String(row.month_start).slice(0, 7); };
  var byOrder = function (a, b) { return (a.item_order || 0) - (b.item_order || 0) || String(a.created_at).localeCompare(String(b.created_at)); };
  var byDay = function (a, b) { return (a.day_order || 0) - (b.day_order || 0) || String(a.created_at).localeCompare(String(b.created_at)); };

  /* ------------------------------------------------------------------ load */

  async function load(clientId) {
    var token = ++loadToken;

    S.clientId = clientId;
    S.ready = false;
    S.months = []; S.injuries = []; S.foodPlans = []; S.trainingPlans = [];
    changed();

    if (!clientId) return;

    try {
      var c = db();
      var res = await Promise.all([
        c.from('client_months').select('*').eq('client_id', clientId),
        c.from('client_injuries').select('*').eq('client_id', clientId).order('created_at', { ascending: true }),
        c.from('food_plans').select('*, food_plan_items(*)').eq('client_id', clientId),
        c.from('training_plans').select('*, training_plan_days(*)').eq('client_id', clientId)
      ]);

      if (token !== loadToken) return;

      var bad = res.filter(function (r) { return r.error; })[0];
      if (bad) throw bad.error;

      S.months = res[0].data || [];
      S.injuries = res[1].data || [];
      S.foodPlans = (res[2].data || []).map(function (p) {
        p.items = (p.food_plan_items || []).slice().sort(byOrder); delete p.food_plan_items; return p;
      });
      S.trainingPlans = (res[3].data || []).map(function (p) {
        p.days = (p.training_plan_days || []).slice().sort(byDay); delete p.training_plan_days; return p;
      });
    } catch (err) {
      if (token === loadToken) fail(err);
    }

    if (token !== loadToken) return;

    S.ready = true;
    changed();
  }

  /* -------------------------------------------------------------- selectors */

  var foodPlanOf = function (key) { return S.foodPlans.filter(function (p) { return monthOf(p) === key; })[0] || null; };
  var trainingPlanOf = function (key) { return S.trainingPlans.filter(function (p) { return monthOf(p) === key; })[0] || null; };
  var monthRow = function (key) { return S.months.filter(function (m) { return monthOf(m) === key; })[0] || null; };
  var injuriesOf = function (key) { return S.injuries.filter(function (i) { return MU.injuryOverlaps(i, key); }); };
  var activeInjuries = function () { return S.injuries.filter(function (i) { return !i.healed_date; }); };

  function foodTotals(plan) {
    var o = { calories: 0, protein: 0, carbs: 0, fat: 0, fiber: 0, count: 0 };
    ((plan && plan.items) || []).forEach(function (i) {
      o.calories += Number(i.calories) || 0; o.protein += Number(i.protein) || 0;
      o.carbs += Number(i.carbs) || 0; o.fat += Number(i.fat) || 0; o.fiber += Number(i.fiber) || 0; o.count++;
    });
    return o;
  }

  // All months of the selected client that hold anything (sorted oldest -> newest), plus the current one.
  function monthKeys(extra) {
    var set = {};
    var add = function (k) { if (MU.valid(k)) set[k] = true; };

    S.months.forEach(function (m) { add(monthOf(m)); });
    S.foodPlans.forEach(function (p) { add(monthOf(p)); });
    S.trainingPlans.forEach(function (p) { add(monthOf(p)); });
    ((typeof state !== 'undefined' && state.inbodyHistory) || []).forEach(function (r) { add(MU.keyOf(r.measured_at)); });
    (extra || []).forEach(add);

    // Month 1 of the client (clients.start_month) always exists; nothing before it is ever listed.
    var c = typeof state !== 'undefined' ? state.selectedClient : null;
    var start = c && c.start_month ? String(c.start_month).slice(0, 7) : null;
    if (start) add(start);

    return Object.keys(set).sort().filter(function (k) { return !start || MU.cmp(k, start) >= 0; });
  }

  // Which parts of a month contain data (used for the month chips and the "has data" hints).
  function monthHas(key) {
    var inbody = ((typeof state !== 'undefined' && state.inbodyHistory) || []).some(function (r) { return MU.keyOf(r.measured_at) === key; });
    var fp = foodPlanOf(key), tp = trainingPlanOf(key), row = monthRow(key);
    return {
      inbody: inbody,
      food: !!(fp && fp.items.length),
      training: !!(tp && tp.days.length),
      injuries: injuriesOf(key).length > 0,
      notes: !!(row && String(row.notes || '').trim())
    };
  }

  // A month is "complete" when the required follow-up exists: an InBody measurement (analysis), a food plan and a training plan.
  // Injuries and notes are optional. The colour of the dot is computed from this every time, never set by hand.
  function monthStatus(key) {
    var h = monthHas(key);
    var missing = ['inbody', 'food', 'training'].filter(function (x) { return !h[x]; });
    return { complete: missing.length === 0, missing: missing };
  }

  /* ---------------------------------------------------------------- months */

  function setMonth(key) {
    if (!MU.valid(key)) return;
    S.month = key;
    emit('month:changed', { month: key });
  }

  async function saveMonthNotes(key, notes) {
    try {
      var value = String(notes || '').trim() || null;
      var row = monthRow(key);

      if (!row && !value) return;   // nothing to save

      var res = await db().from('client_months')
        .upsert({ client_id: S.clientId, month_start: MU.start(key), notes: value }, { onConflict: 'client_id,month_start' })
        .select().single();

      if (res.error) throw res.error;

      S.months = S.months.filter(function (m) { return monthOf(m) !== key; }).concat([res.data]);
      changed();
      toast(tt('mo_notes_saved'));
    } catch (err) { fail(err); }
  }

  // Makes the month exist (a subscription month that has no data yet).
  async function createMonth(key) {
    if (monthRow(key)) return;
    try {
      var res = await db().from('client_months')
        .upsert({ client_id: S.clientId, month_start: MU.start(key) }, { onConflict: 'client_id,month_start' })
        .select().single();
      if (res.error) throw res.error;
      S.months.push(res.data);
      changed();
    } catch (err) { fail(err); }
  }

  /* -------------------------------------------------------------- injuries */

  function injuryPayload(d) {
    return {
      category: d.category || null,
      injury_key: d.injury_key || null,
      custom_name: d.injury_key ? null : (String(d.custom_name || '').trim() || null),
      side: d.side || null,
      injury_date: d.injury_date || null,
      healed_date: d.healed_date || null,
      notes: String(d.notes || '').trim() || null
    };
  }

  async function addInjury(d, clientId) {
    var res = await db().from('client_injuries')
      .insert(Object.assign({ client_id: clientId || S.clientId }, injuryPayload(d))).select().single();
    if (res.error) throw res.error;
    if ((clientId || S.clientId) === S.clientId) { S.injuries.push(res.data); changed(); }
    return res.data;
  }

  async function updateInjury(id, d) {
    var res = await db().from('client_injuries').update(injuryPayload(d)).eq('id', id).select().single();
    if (res.error) throw res.error;
    S.injuries = S.injuries.map(function (i) { return i.id === id ? res.data : i; });
    changed();
    return res.data;
  }

  async function removeInjury(id) {
    var res = await db().from('client_injuries').delete().eq('id', id).select('id');
    if (res.error) throw res.error;
    if (!res.data || !res.data.length) throw new Error(tt('err_delete_none'));
    S.injuries = S.injuries.filter(function (i) { return i.id !== id; });
    changed();
  }

  // Used by the client dialog: make the saved injuries of a client equal to `list`.
  async function syncInjuries(clientId, original, list) {
    var keep = {};
    list.forEach(function (i) { if (i.id && String(i.id).indexOf('tmp') !== 0) keep[i.id] = true; });

    for (var k = 0; k < original.length; k++) {
      if (!keep[original[k].id]) await removeInjury(original[k].id);
    }

    for (var n = 0; n < list.length; n++) {
      var it = list[n];
      var isNew = !it.id || String(it.id).indexOf('tmp') === 0;
      if (isNew) { await addInjury(it, clientId); continue; }

      var old = original.filter(function (o) { return o.id === it.id; })[0];
      if (old && JSON.stringify(injuryPayload(old)) !== JSON.stringify(injuryPayload(it))) await updateInjury(it.id, it);
    }
  }

  /* ------------------------------------------------------------ food plans */

  async function ensureFoodPlan(key) {
    var plan = foodPlanOf(key);
    if (plan) return plan;

    var res = await db().from('food_plans')
      .insert({ client_id: S.clientId, month_start: MU.start(key), title: tt('fp_default_title') }).select().single();
    if (res.error) throw res.error;

    plan = Object.assign(res.data, { items: [] });
    S.foodPlans.push(plan);
    return plan;
  }

  async function updateFoodPlan(id, fields) {
    var res = await db().from('food_plans').update(fields).eq('id', id).select().single();
    if (res.error) throw res.error;
    S.foodPlans = S.foodPlans.map(function (p) { return p.id === id ? Object.assign(res.data, { items: p.items }) : p; });
    changed();
  }

  function itemPayload(it) {
    return {
      food_id: it.food_id || null,
      custom_food_id: it.custom_food_id || null,
      food_name: String(it.food_name || '').trim(),
      amount: Number(it.amount),
      unit: it.unit || 'g',
      grams: it.grams ? Number(it.grams) : null,
      calories: Number(it.calories) || 0,
      protein: Number(it.protein) || 0,
      carbs: Number(it.carbs) || 0,
      fat: Number(it.fat) || 0,
      fiber: Number(it.fiber) || 0,
      notes: String(it.notes || '').trim() || null
    };
  }

  async function addFoodItem(key, it) {
    var plan = await ensureFoodPlan(key);
    var order = plan.items.reduce(function (m, x) { return Math.max(m, x.item_order || 0); }, 0) + 1;

    var res = await db().from('food_plan_items')
      .insert(Object.assign({ plan_id: plan.id, item_order: order }, itemPayload(it))).select().single();
    if (res.error) throw res.error;

    plan.items.push(res.data);
    changed();
  }

  async function updateFoodItem(planId, id, it) {
    var res = await db().from('food_plan_items').update(itemPayload(it)).eq('id', id).select().single();
    if (res.error) throw res.error;
    S.foodPlans.forEach(function (p) {
      if (p.id === planId) p.items = p.items.map(function (x) { return x.id === id ? res.data : x; });
    });
    changed();
  }

  async function removeFoodItem(planId, id) {
    var res = await db().from('food_plan_items').delete().eq('id', id).select('id');
    if (res.error) throw res.error;
    if (!res.data || !res.data.length) throw new Error(tt('err_delete_none'));
    S.foodPlans.forEach(function (p) { if (p.id === planId) p.items = p.items.filter(function (x) { return x.id !== id; }); });
    changed();
  }

  async function deleteFoodPlan(id) {
    var res = await db().from('food_plans').delete().eq('id', id).select('id');
    if (res.error) throw res.error;
    if (!res.data || !res.data.length) throw new Error(tt('err_delete_none'));
    S.foodPlans = S.foodPlans.filter(function (p) { return p.id !== id; });
    changed();
  }

  /* ------------------------------------------------------- training plans */

  var dayPayload = function (d) {
    return {
      name: String(d.name || '').trim(),
      muscles: Array.isArray(d.muscles) ? d.muscles : [],
      exercises: Array.isArray(d.exercises) ? d.exercises : [],
      notes: String(d.notes || '').trim() || null
    };
  };

  // Creates (or replaces the days of) the month's plan.
  async function createTrainingPlan(key, template, title, days) {
    var c = db();
    var plan = trainingPlanOf(key);

    if (plan) {
      var upd = await c.from('training_plans').update({ template: template, title: title || null }).eq('id', plan.id).select().single();
      if (upd.error) throw upd.error;
      var del = await c.from('training_plan_days').delete().eq('plan_id', plan.id);
      if (del.error) throw del.error;
      plan = Object.assign(upd.data, { days: [] });
      S.trainingPlans = S.trainingPlans.map(function (p) { return p.id === plan.id ? plan : p; });
    } else {
      var ins = await c.from('training_plans')
        .insert({ client_id: S.clientId, month_start: MU.start(key), template: template, title: title || null }).select().single();
      if (ins.error) throw ins.error;
      plan = Object.assign(ins.data, { days: [] });
      S.trainingPlans.push(plan);
    }

    if (days && days.length) {
      var rows = days.map(function (d, i) { return Object.assign({ plan_id: plan.id, day_order: i + 1 }, dayPayload(d)); });
      var di = await c.from('training_plan_days').insert(rows).select();
      if (di.error) throw di.error;
      plan.days = (di.data || []).sort(byDay);
    }

    changed();
    return plan;
  }

  async function updateTrainingPlan(id, fields) {
    var res = await db().from('training_plans').update(fields).eq('id', id).select().single();
    if (res.error) throw res.error;
    S.trainingPlans = S.trainingPlans.map(function (p) { return p.id === id ? Object.assign(res.data, { days: p.days }) : p; });
    changed();
  }

  async function deleteTrainingPlan(id) {
    var res = await db().from('training_plans').delete().eq('id', id).select('id');
    if (res.error) throw res.error;
    if (!res.data || !res.data.length) throw new Error(tt('err_delete_none'));
    S.trainingPlans = S.trainingPlans.filter(function (p) { return p.id !== id; });
    changed();
  }

  async function addDay(planId, d) {
    var plan = S.trainingPlans.filter(function (p) { return p.id === planId; })[0];
    var order = plan.days.reduce(function (m, x) { return Math.max(m, x.day_order || 0); }, 0) + 1;
    var res = await db().from('training_plan_days').insert(Object.assign({ plan_id: planId, day_order: order }, dayPayload(d))).select().single();
    if (res.error) throw res.error;
    plan.days.push(res.data);
    changed();
    return res.data;
  }

  // Saves silently (no re-render): the day editor keeps the focus while the coach types.
  async function saveDay(planId, id, d) {
    var res = await db().from('training_plan_days').update(dayPayload(d)).eq('id', id).select().single();
    if (res.error) throw res.error;
    S.trainingPlans.forEach(function (p) {
      if (p.id === planId) p.days = p.days.map(function (x) { return x.id === id ? res.data : x; });
    });
    emit('store:saved');
  }

  async function removeDay(planId, id) {
    var res = await db().from('training_plan_days').delete().eq('id', id).select('id');
    if (res.error) throw res.error;
    if (!res.data || !res.data.length) throw new Error(tt('err_delete_none'));
    S.trainingPlans.forEach(function (p) { if (p.id === planId) p.days = p.days.filter(function (x) { return x.id !== id; }); });
    changed();
  }

  /* --------------------------------------------------------------- events */

  window.addEventListener('client:selected', function (e) {
    var client = e.detail && e.detail.client;
    S.month = null;
    load(client ? client.id : null);
  });

  window.addEventListener('client:cleared', function () { S.month = null; load(null); });

  window.MonthStore = {
    S: S, load: load, fail: fail, setMonth: setMonth,
    foodPlanOf: foodPlanOf, trainingPlanOf: trainingPlanOf, monthRow: monthRow, injuriesOf: injuriesOf,
    activeInjuries: activeInjuries, foodTotals: foodTotals, monthKeys: monthKeys, monthHas: monthHas, monthStatus: monthStatus,
    saveMonthNotes: saveMonthNotes, createMonth: createMonth,
    addInjury: addInjury, updateInjury: updateInjury, removeInjury: removeInjury, syncInjuries: syncInjuries,
    ensureFoodPlan: ensureFoodPlan, updateFoodPlan: updateFoodPlan, addFoodItem: addFoodItem,
    updateFoodItem: updateFoodItem, removeFoodItem: removeFoodItem, deleteFoodPlan: deleteFoodPlan,
    createTrainingPlan: createTrainingPlan, updateTrainingPlan: updateTrainingPlan, deleteTrainingPlan: deleteTrainingPlan,
    addDay: addDay, saveDay: saveDay, removeDay: removeDay
  };
})();
