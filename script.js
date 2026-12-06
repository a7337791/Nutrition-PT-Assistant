const state = {
  clients: [],
  foods: [],          // systemFoods + customFoods (what the pickers use)
  systemFoods: [],    // public.foods (shared, read-only for coaches)
  customFoods: [],    // public.custom_foods of the signed-in coach only (see foods.js)
  selectedClient: null,
  inbodyHistory: [],
  selectedRecords: new Set(),
  lastSnapshot: null,
  inbodyMode: { key: 'mode_new', vars: null }
};

// The single Supabase client is created in auth.js.
const sb = window.sb;

// Guards against out-of-order responses when switching clients quickly.
let selectToken = 0;

// Injuries edited inside the client dialog (saved together with the client).
let dialogInjuries = { list: [], original: [], editor: null };

const $ = id => document.getElementById(id);

const esc = v =>
  String(v ?? '').replace(/[&<>'"]/g, c => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    "'": '&#39;',
    '"': '&quot;'
  }[c]));

const num = v => Number(v) || 0;

// 1 decimal, no trailing ".0"
const fmt = v => String(Math.round(num(v) * 10) / 10);

const currentLang = () => window.appSettings?.getLang?.() || 'ar';

/* ---------- selected month (months.js / store.js) ---------- */

const monthKey = () => window.MonthStore?.S.month || null;

// InBody records of the selected month only (all records when no month is selected yet).
function monthRecords() {
  const k = monthKey();
  return k ? state.inbodyHistory.filter(r => window.MonthUtil.keyOf(r.measured_at) === k) : state.inbodyHistory;
}

function dateToday() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function goalLabel(g) {
  return ({
    lose: t('goal_lose'),
    maintain: t('goal_maintain'),
    gain: t('goal_gain')
  })[g] || g || '';
}

function genderLabel(g) {
  return g === 'male' ? t('male') : g === 'female' ? t('female') : '';
}

// Food names follow the interface language (English falls back to Arabic).
function foodName(food) {
  if (!food) return '';
  return currentLang() === 'en' && food.name_en ? food.name_en : (food.name_ar || '');
}

// Saved items keep the name saved with them, but show the localized name when the food still exists.
function itemName(item) {
  const food = window.FoodLib ? window.FoodLib.ofItem(item) : null;
  return food ? foodName(food) : item.food_name;
}

/* =========================
   FEEDBACK (toasts / busy)
========================= */

function toast(text, type = 'success') {
  let stack = $('toastStack');

  if (!stack) {
    stack = document.createElement('div');
    stack.id = 'toastStack';
    stack.className = 'toast-stack';
    stack.setAttribute('role', 'status');
    stack.setAttribute('aria-live', 'polite');
    document.body.appendChild(stack);
  }

  // An open modal <dialog> lives in the browser's top layer, above everything in <body>.
  // Without this, toasts raised while a dialog is open (e.g. a failed client save) were invisible.
  const host =
    document.querySelector('#customFoodsDialog[open]') ||
    document.querySelector('dialog[open]') ||
    document.body;
  if (stack.parentElement !== host) host.appendChild(stack);

  const el = document.createElement('div');
  el.className = `toast ${type}`;
  el.textContent = text;
  stack.appendChild(el);

  setTimeout(() => el.remove(), type === 'error' ? 6000 : 3600);
}

function showError(e) {
  console.error(e);

  // Columns / tables added by the latest schema.sql are missing -> tell the user what to do.
  const raw = String(e?.message || e?.code || '');
  const outdated = /schema cache|PGRST20\d|42P01|42703/i.test(raw) &&
    /custom_food|fiber|visceral|custom_foods|serving_grams/i.test(raw);

  toast(outdated ? t('err_run_schema') : (e?.message || t('err_generic')), 'error');
}

async function withBusy(button, label, task) {
  if (!button) return task();
  if (button.disabled) return;

  const original = button.textContent;
  button.disabled = true;
  if (label) button.textContent = label;

  try {
    return await task();
  } finally {
    button.disabled = false;
    button.textContent = original;
  }
}

/* =========================
   CLIENTS
========================= */

// Admin viewing one trainer's data: index.html?trainer=<uuid>. Only an admin session can read other trainers' rows
// (enforced by RLS); for anyone else the parameter is ignored.
function viewedTrainerId() {
  const id = new URLSearchParams(location.search).get('trainer');
  return id && /^[0-9a-f-]{36}$/i.test(id) && window.currentProfile?.role === 'admin' ? id : null;
}

function showTrainerBanner() {
  const id = viewedTrainerId();
  if (!id || document.getElementById('trainerBanner')) return;

  const banner = document.createElement('div');
  banner.id = 'trainerBanner';
  banner.className = 'trainer-banner';
  banner.innerHTML = `<span>${esc(t('viewing_trainer'))}</span> <a href="admin.html">${esc(t('back_to_trainers'))}</a>`;
  document.querySelector('main')?.prepend(banner);
}

async function loadClients() {
  let query = sb.from('clients').select('*');
  const viewed = viewedTrainerId();

  if (viewed) query = query.eq('trainer_id', viewed);

  const { data, error } = await query.order('created_at', { ascending: false });

  if (viewed) showTrainerBanner();

  if (error) throw error;

  state.clients = data || [];
  renderClients();
}

function renderClients() {
  const search = ($('clientSearch')?.value || '')
    .trim()
    .toLowerCase();

  const list = state.clients.filter(c =>
    `${c.full_name || ''} ${c.phone || ''}`
      .toLowerCase()
      .includes(search)
  );

  $('clientsList').innerHTML = list.length
    ? list.map(c => `
        <button
          type="button"
          class="client-row ${state.selectedClient?.id === c.id ? 'selected' : ''}"
          data-client="${esc(c.id)}"
        >
          <span class="avatar">${esc((c.full_name || '?').slice(0, 1))}</span>
          <span>
            <strong>${esc(c.full_name)}</strong>
            <small>${esc(c.phone || t('no_phone'))}</small>
          </span>
        </button>
      `).join('')
    : `<div class="empty">${esc(search ? t('no_results') : t('no_clients'))}</div>`;
}

function renderClientHeader() {
  const c = state.selectedClient;
  if (!c) return;

  $('clientName').textContent = c.full_name || '';

  $('clientMeta').textContent = [
    c.phone,
    genderLabel(c.gender),
    c.birth_date
  ]
    .filter(Boolean)
    .join(' • ') || t('client_meta_default');

  // social accounts are optional: nothing is shown when there are none
  const links = $('clientSocialLinks');
  if (links) links.innerHTML = window.Social ? window.Social.linksHTML(c.social) : '';
}

async function selectClient(id, force = false) {
  const client =
    state.clients.find(c => String(c.id) === String(id)) || null;

  if (!client) return;

  // Re-clicking the open client must not wipe unsaved edits.
  if (!force && state.selectedClient?.id === client.id) return;

  const token = ++selectToken;

  state.selectedClient = client;
  state.selectedRecords.clear();
  renderClients();

  $('noClient').classList.add('hidden');
  $('clientWorkspace').classList.remove('hidden');

  renderClientHeader();

  // New sections (meals.js / progress.js / tabs.js) listen to these events.
  window.dispatchEvent(new CustomEvent('client:selected', { detail: { client, token } }));

  if (window.matchMedia('(max-width:860px)').matches) {
    $('clientWorkspace').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  try {
    await loadInbodyHistory(token);

    if (token !== selectToken) return;

    resetInbody();

    window.dispatchEvent(new CustomEvent('client:ready', { detail: { client, token } }));
  } catch (error) {
    if (token === selectToken) showError(error);
  }
}

/* =========================
   INBODY
========================= */

async function loadInbodyHistory(token = selectToken) {
  const client = state.selectedClient;
  if (!client) return;

  const { data, error } = await sb
    .from('inbody_records')
    .select('*')
    .eq('client_id', client.id)
    .order('measured_at', { ascending: false })
    .order('created_at', { ascending: false });

  if (error) throw error;
  if (token !== selectToken) return;

  state.inbodyHistory = data || [];
  renderProgress();

  window.dispatchEvent(new CustomEvent('progress:changed'));
}

/* ---------- progress history (select / delete) ---------- */

function renderProgress() {
  // Drop selections that no longer exist.
  const list = monthRecords();
  const ids = new Set(list.map(r => String(r.id)));
  state.selectedRecords.forEach(id => {
    if (!ids.has(id)) state.selectedRecords.delete(id);
  });

  if (!list.length) {
    $('progressTable').innerHTML =
      `<div class="empty">${esc(t(monthKey() ? 'no_records_month' : 'no_records'))}</div>`;
    updateProgressToolbar();
    return;
  }

  const rows = list
    .map(r => {
      const id = String(r.id);

      return `
        <tr>
          <td class="cell-check" data-label="${esc(t('select_record'))}">
            <input
              type="checkbox"
              data-select-inbody="${esc(id)}"
              ${state.selectedRecords.has(id) ? 'checked' : ''}
              aria-label="${esc(t('select_record'))} ${esc(r.measured_at)}"
            >
          </td>
          <td data-label="${esc(t('th_date'))}">${esc(r.measured_at)}</td>
          <td data-label="${esc(t('th_weight'))}">${num(r.weight).toFixed(1)}</td>
          <td data-label="${esc(t('th_fat'))}">${num(r.body_fat).toFixed(1)}%</td>
          <td data-label="${esc(t('th_muscle'))}">${num(r.muscle_mass).toFixed(1)}</td>
          <td data-label="${esc(t('th_water'))}">${num(r.body_water).toFixed(1)}%</td>
          <td data-label="${esc(t('th_goal'))}">${esc(goalLabel(r.goal))}</td>
          <td class="cell-actions">
            <button type="button" class="link-button" data-inbody="${esc(id)}">${esc(t('edit'))}</button>
            <button type="button" class="link-button danger-link" data-delete-inbody="${esc(id)}">${esc(t('delete'))}</button>
          </td>
        </tr>
      `;
    })
    .join('');

  $('progressTable').innerHTML = `
    <table class="progress-table">
      <thead>
        <tr>
          <th class="cell-check">
            <input type="checkbox" data-select-all-inbody aria-label="${esc(t('select_all'))}">
          </th>
          <th>${esc(t('th_date'))}</th>
          <th>${esc(t('th_weight'))}</th>
          <th>${esc(t('th_fat'))}</th>
          <th>${esc(t('th_muscle'))}</th>
          <th>${esc(t('th_water'))}</th>
          <th>${esc(t('th_goal'))}</th>
          <th></th>
        </tr>
      </thead>
      <tbody>${rows}</tbody>
    </table>
  `;

  updateProgressToolbar();
}

function updateProgressToolbar() {
  const bar = $('progressToolbar');
  if (!bar) return;

  const n = state.selectedRecords.size;
  const total = state.inbodyHistory.length;

  bar.classList.toggle('hidden', n === 0);
  $('progressSelected').textContent = t('selected_count', { n });

  const all = document.querySelector('[data-select-all-inbody]');

  if (all) {
    all.checked = n > 0 && n === total;
    all.indeterminate = n > 0 && n < total;
  }
}

async function deleteInbodyRecords(ids, button) {
  ids = [...new Set(ids.map(String))].filter(Boolean);
  if (!ids.length) return;

  const confirmed = confirm(
    ids.length === 1
      ? t('confirm_delete_record')
      : t('confirm_delete_records', { n: ids.length })
  );

  if (!confirmed) return;

  await withBusy(button, t('deleting'), async () => {
    try {
      // .select() returns the rows that were really deleted. Row-level security can
      // silently match zero rows, so an empty result must be reported as a failure.
      const { data, error } = await sb
        .from('inbody_records')
        .delete()
        .in('id', ids)
        .select('id');

      if (error) throw error;
      if (!data || !data.length) throw new Error(t('err_delete_none'));

      const deletedIds = data.map(r => String(r.id));
      const editingDeleted = deletedIds.includes(String($('inbodyId').value));

      deletedIds.forEach(id => state.selectedRecords.delete(id));

      await loadInbodyHistory();

      // The record open in the form no longer exists: go back to a fresh measurement.
      if (editingDeleted) resetInbody();

      toast(
        deletedIds.length === 1
          ? t('record_deleted')
          : t('records_deleted', { n: deletedIds.length })
      );
    } catch (err) {
      showError(err);
    }
  });
}

/* ---------- InBody form ---------- */

function setInbodyMode(key, vars = null) {
  state.inbodyMode = { key, vars };

  const el = $('inbodyMode');
  if (el) el.textContent = t(key, vars || undefined);
}

function fillInbodyForm(r, { id = '', date = null } = {}) {
  $('inbodyId').value = id;
  $('age').value = r?.age ?? '';
  $('gender').value = r?.gender ?? state.selectedClient?.gender ?? '';
  $('height').value = r?.height ?? '';
  $('weight').value = r?.weight ?? '';
  $('bodyFat').value = r?.body_fat ?? '';
  $('muscleMass').value = r?.muscle_mass ?? '';
  $('bodyWater').value = r?.body_water ?? '';
  $('bmr').value = r?.bmr ?? '';
  $('visceralFat').value = r?.visceral_fat ?? '';
  $('activity').value = r?.activity ?? '1.55';
  $('goal').value = r?.goal ?? 'lose';
  $('measuredAt').value = date ?? r?.measured_at ?? dateToday();
  limitDateToMonth();
}

// A measurement belongs to the month of its date: the date picker stays inside the selected month.
function limitDateToMonth() {
  const k = monthKey();
  const input = $('measuredAt');
  if (!input) return;

  if (!k) { input.removeAttribute('min'); input.removeAttribute('max'); return; }

  input.min = window.MonthUtil.start(k);
  input.max = window.MonthUtil.end(k);
  if (input.value && (input.value < input.min || input.value > input.max)) {
    input.value = window.MonthUtil.clampDate(input.value, k);
  }
}

// New measurement, pre-filled from the latest one (date = today).
function resetInbody() {
  const r = state.inbodyHistory[0] || null;

  fillInbodyForm(r, { date: window.MonthUtil.clampDate(dateToday(), monthKey() || window.MonthUtil.keyOf(dateToday())) });

  setInbodyMode(r ? 'mode_new_from_last' : 'mode_new');

  if (r) {
    renderAnalysis(targetsFromRecord(r));
  } else {
    renderAnalysis(null);
  }
}

// «مسح»: empty form for a fresh measurement.
function clearInbody() {
  fillInbodyForm(null);
  setInbodyMode('mode_new');
  renderAnalysis(null);
}

function openInbodyRecord(recordId) {
  const record = state.inbodyHistory.find(
    x => String(x.id) === String(recordId)
  );

  if (!record) return;

  fillInbodyForm(record, { id: record.id });
  setInbodyMode('mode_edit', { date: record.measured_at });
  renderAnalysis(targetsFromRecord(record));

  $('inbodyForm').scrollIntoView({ behavior: 'smooth', block: 'center' });
}

// Pure calculation, shared by the form and by old records that have no saved snapshot.
function computeTargets({ bmr, activity, weight, goal }) {
  const tdee = bmr * activity;

  const calories =
    goal === 'lose'
      ? tdee * 0.85
      : goal === 'gain'
        ? tdee * 1.10
        : tdee;

  const protein = weight * 1.8;
  const fat = weight * 0.8;

  const carbs = Math.max(
    0,
    (calories - protein * 4 - fat * 9) / 4
  );

  return { tdee, calories, protein, carbs, fat };
}

function calculateTargets() {
  const bmr = num($('bmr').value);
  const activity = num($('activity').value);
  const weight = num($('weight').value);
  const goal = $('goal').value;

  if (bmr <= 0) throw new Error(t('err_bmr'));
  if (activity <= 0) throw new Error(t('err_activity'));
  if (weight <= 0) throw new Error(t('err_weight'));

  return computeTargets({ bmr, activity, weight, goal });
}

// Saved result if present, otherwise recomputed from the record's own InBody values.
function targetsFromRecord(r) {
  if (!r) return null;

  const s = r.result_snapshot;
  if (s && num(s.calories) > 0) return s;

  if (num(r.bmr) > 0 && num(r.activity) > 0 && num(r.weight) > 0) {
    return computeTargets({
      bmr: num(r.bmr),
      activity: num(r.activity),
      weight: num(r.weight),
      goal: r.goal
    });
  }

  return null;
}

function renderAnalysis(s) {
  state.lastSnapshot = s || null;

  if (!s || !s.calories) {
    $('analysisResult').classList.add('hidden');
    $('analysisResultActions')?.classList.add('hidden');
    return;
  }

  const metrics = [
    [t('m_tdee'), s.tdee, 'kcal', 'metric-kcal'],
    [t('m_calories'), s.calories, 'kcal', 'metric-kcal'],
    [t('m_protein'), s.protein, 'g', 'metric-protein'],
    [t('m_carbs'), s.carbs, 'g', 'metric-carbs'],
    [t('m_fat'), s.fat, 'g', 'metric-fat']
  ];

  $('analysisResult').innerHTML =
    metrics
      .map(x => `
        <div class="metric ${x[3]}">
          <small>${esc(x[0])}</small>
          <strong>${num(x[1]).toFixed(0)}</strong>
          <span>${x[2]}</span>
        </div>
      `)
      .join('');

  $('analysisResult').classList.remove('hidden');
  $('analysisResultActions')?.classList.remove('hidden');
}

async function saveInbody(e) {
  e.preventDefault();

  const button =
    e.submitter || document.querySelector('#inbodyForm [type="submit"]');

  await withBusy(button, t('saving'), async () => {
    try {
      if (!state.selectedClient) {
        throw new Error(t('err_pick_client'));
      }

      const dateValue = $('measuredAt').value || dateToday();

      if (monthKey() && window.MonthUtil.keyOf(dateValue) !== monthKey()) {
        throw new Error(t('err_date_month', { m: window.MonthUtil.label(monthKey(), currentLang()) }));
      }

      const targets = calculateTargets();

      const record = {
        client_id: state.selectedClient.id,
        age: num($('age').value),
        gender: $('gender').value || null,
        height: num($('height').value),
        weight: num($('weight').value),
        body_fat: num($('bodyFat').value),
        muscle_mass: num($('muscleMass').value),
        body_water: num($('bodyWater').value),
        bmr: num($('bmr').value),
        activity: num($('activity').value),
        goal: $('goal').value,
        measured_at: dateValue,

        result_snapshot: {
          ...targets,
          formula:
            'BMR × activity; goal adjustment; protein 1.8g/kg; fat 0.8g/kg; carbs remainder',
          generated_at: new Date().toISOString()
        }
      };

      const id = $('inbodyId').value;
      let savedId = id;

      // Visceral fat is optional. It is sent only when filled in (or when clearing a saved value),
      // so measurements still save on a database that has not received the new column yet.
      const visceral = $('visceralFat').value.trim();
      const editingRecord = id
        ? state.inbodyHistory.find(r => String(r.id) === String(id))
        : null;

      if (visceral !== '') record.visceral_fat = num(visceral);
      else if (editingRecord && editingRecord.visceral_fat != null) record.visceral_fat = null;

      if (id) {
        const { error } = await sb
          .from('inbody_records')
          .update(record)
          .eq('id', id);

        if (error) throw error;
      } else {
        const { data, error } = await sb
          .from('inbody_records')
          .insert(record)
          .select()
          .single();

        if (error) throw error;

        savedId = data.id;
      }

      // Keep the form bound to the saved record so a second click
      // updates it instead of creating a duplicate.
      $('inbodyId').value = savedId;
      setInbodyMode('mode_edit', { date: record.measured_at });

      renderAnalysis(record.result_snapshot);

      await loadInbodyHistory();

      toast(t('inbody_saved'));
    } catch (err) {
      showError(err);
    }
  });
}

/* =========================
   FOODS
========================= */

async function loadFoods() {
  const { data, error } = await sb
    .from('foods')
    .select('*')
    .eq('active', true)
    .order('name_ar');

  if (error) throw error;

  state.systemFoods = (data || []).map(f => window.FoodLib ? window.FoodLib.normalizeSystem(f) : f);
  rebuildFoods();
}

// state.foods = shared foods + the coach's own custom foods (loaded by foods.js).
function rebuildFoods() {
  state.foods = [...state.systemFoods, ...state.customFoods];
  window.dispatchEvent(new CustomEvent('foods:changed'));
}

const CATEGORIES = [
  'protein',
  'carbs',
  'fats',
  'dairy',
  'legumes',
  'vegetables',
  'fruits',
  'seeds'
];

// Foods without a (known) category — e.g. before the schema update — go to "other".
const foodCategory = f =>
  CATEGORIES.includes(f.category) ? f.category : 'other';

function macroLine(food) {
  return `P ${fmt(food.protein)} · C ${fmt(food.carbs)} · F ${fmt(food.fat)}`;
}

/* =========================
   CLIENT DIALOG
========================= */

function createOrEditClient(edit = false) {
  const dialog = $('clientDialog');

  if (edit && !state.selectedClient) return;

  $('clientDialogTitle').textContent =
    edit ? t('dialog_edit_client') : t('dialog_add_client');

  if (edit) {
    const client = state.selectedClient;

    $('clientId').value = client.id;
    $('clientFullName').value = client.full_name || '';
    $('clientPhone').value = client.phone || '';
    $('clientGender').value = client.gender || '';
    $('clientBirthDate').value = client.birth_date || '';
    $('clientNotes').value = client.notes || '';
    $('clientInjuryStatus').value = client.injury_status || '';
  } else {
    $('clientForm').reset();
    $('clientId').value = '';
    $('clientInjuryStatus').value = '';
  }

  $('clientSocial').innerHTML = window.Social ? window.Social.fieldsHTML(edit ? state.selectedClient.social : null, 'cs') : '';

  setupDialogInjuries(edit ? state.selectedClient.id : null);

  dialog.showModal();
  $('clientFullName').focus();
}

function setupDialogInjuries(clientId) {
  const saved = clientId && window.MonthStore?.S.clientId === clientId ? window.MonthStore.S.injuries : [];

  dialogInjuries.original = saved.map(i => ({ ...i }));
  dialogInjuries.list = saved.map(i => ({ ...i }));

  const box = $('clientInjuries');
  if (!box || !window.Injuries) return;

  if (!dialogInjuries.editor) {
    dialogInjuries.editor = window.Injuries.editor(
      box,
      { list: () => dialogInjuries.list, ...bufferOps() },
      { onChange: syncInjuryStatus }
    );
  }

  dialogInjuries.editor.reset();
  updateInjurySection();
}

// In-memory operations for the dialog (nothing is written until the client is saved).
function bufferOps() {
  let seq = 0;
  return {
    add: async d => { dialogInjuries.list.push({ ...d, id: `tmp${++seq}_${Date.now()}` }); },
    update: async (id, d) => { dialogInjuries.list = dialogInjuries.list.map(i => (i.id === id ? { ...i, ...d } : i)); },
    remove: async id => { dialogInjuries.list = dialogInjuries.list.filter(i => i.id !== id); }
  };
}

function updateInjurySection() {
  const box = $('clientInjuries');
  const status = $('clientInjuryStatus').value;
  if (box) box.classList.toggle('hidden', status !== 'yes' && !dialogInjuries.list.length);
}

// Adding an injury while the answer is "not specified / no" switches the answer to "yes".
function syncInjuryStatus() {
  if (dialogInjuries.list.length && $('clientInjuryStatus').value !== 'yes') $('clientInjuryStatus').value = 'yes';
  updateInjurySection();
}

async function submitClient(e) {
  e.preventDefault();

  const button =
    e.submitter || document.querySelector('#clientForm [type="submit"]');

  await withBusy(button, t('saving'), async () => {
    try {
      if (!window.currentProfile?.id) {
        throw new Error(t('err_trainer'));
      }

      // Notes are optional: an empty box is saved as NULL.
      let socialValue = null;

      try {
        socialValue = window.Social ? window.Social.collect($('clientSocial')) : null;
      } catch (err) {
        toast(err.message, 'error');
        return;
      }

      const payload = {
        full_name: $('clientFullName').value.trim(),
        phone: $('clientPhone').value.trim() || null,
        gender: $('clientGender').value || null,
        birth_date: $('clientBirthDate').value || null,
        notes: $('clientNotes').value.trim() || null,
        injury_status: $('clientInjuryStatus').value || null,
        social: socialValue
      };

      // Injuries are optional, but if some are listed the answer must be "yes".
      if (dialogInjuries.list.length && payload.injury_status !== 'yes') payload.injury_status = 'yes';

      if (!payload.full_name) {
        throw new Error(t('err_client_name'));
      }

      const id = $('clientId').value;

      if (id) {
        const { error } = await sb
          .from('clients')
          .update(payload)
          .eq('id', id);

        if (error) throw error;

        await syncDialogInjuries(id);

        $('clientDialog').close();

        await loadClients();

        // Refresh header only, so unsaved InBody / plan edits stay intact.
        state.selectedClient =
          state.clients.find(c => String(c.id) === String(id)) ||
          state.selectedClient;

        renderClients();
        renderClientHeader();

        toast(t('client_updated'));
        return;
      }

      payload.trainer_id = window.currentProfile.id;

      const { data, error } = await sb
        .from('clients')
        .insert(payload)
        .select()
        .single();

      if (error) throw error;

      await syncDialogInjuries(data.id, true);

      $('clientDialog').close();

      // Confirm right away: the list reload / client switch below can take a moment.
      toast(t('client_added', { name: payload.full_name }));

      await loadClients();
      await selectClient(data.id, true);
    } catch (err) {
      showError(err);
    }
  });
}

async function syncDialogInjuries(clientId, isNew = false) {
  if (!window.MonthStore || (!dialogInjuries.list.length && !dialogInjuries.original.length)) return;

  try {
    await window.MonthStore.syncInjuries(clientId, isNew ? [] : dialogInjuries.original, dialogInjuries.list);
  } catch (err) {
    // The client itself is already saved; tell the coach the injuries part failed.
    console.error(err);
    toast(t('inj_save_failed'), 'error');
  }
}

async function deleteClient(button) {
  if (!state.selectedClient) return;

  const confirmed = confirm(t('confirm_delete_client'));

  if (!confirmed) return;

  await withBusy(button, t('deleting'), async () => {
    try {
      const { error } = await sb
        .from('clients')
        .delete()
        .eq('id', state.selectedClient.id);

      if (error) throw error;

      selectToken++;

      state.selectedClient = null;
      state.inbodyHistory = [];
      state.selectedRecords.clear();

      $('clientWorkspace').classList.add('hidden');
      $('noClient').classList.remove('hidden');

      window.dispatchEvent(new CustomEvent('client:cleared'));

      await loadClients();

      toast(t('client_deleted'));
    } catch (err) {
      showError(err);
    }
  });
}

/* =========================
   EVENTS
========================= */

function bind() {
  document.addEventListener('click', async e => {
    const target = e.target;

    const clientRow = target.closest('[data-client]');

    if (clientRow) {
      await selectClient(clientRow.dataset.client);
      return;
    }

    const inbodyButton = target.closest('[data-inbody]');

    if (inbodyButton) {
      openInbodyRecord(inbodyButton.dataset.inbody);
      return;
    }

    const deleteInbody = target.closest('[data-delete-inbody]');

    if (deleteInbody) {
      await deleteInbodyRecords([deleteInbody.dataset.deleteInbody], deleteInbody);
      return;
    }

    const button = target.closest('button');

    switch (button?.id) {
      case 'newClientBtn':
        createOrEditClient(false);
        break;

      case 'editClientBtn':
        createOrEditClient(true);
        break;

      case 'deleteClientBtn':
        await deleteClient(button);
        break;

      case 'closeClientDialog':
      case 'cancelClient':
        $('clientDialog').close();
        break;

      case 'resetInbody':
        clearInbody();
        break;

      case 'deleteSelectedBtn':
        await deleteInbodyRecords([...state.selectedRecords], button);
        break;

      case 'clearSelectionBtn':
        state.selectedRecords.clear();
        document
          .querySelectorAll('[data-select-inbody]')
          .forEach(cb => { cb.checked = false; });
        updateProgressToolbar();
        break;
    }
  });

  document.addEventListener('change', e => {
    const one = e.target.closest?.('[data-select-inbody]');

    if (one) {
      const id = String(one.dataset.selectInbody);

      if (one.checked) state.selectedRecords.add(id);
      else state.selectedRecords.delete(id);

      updateProgressToolbar();
      return;
    }

    if (e.target.matches?.('[data-select-all-inbody]')) {
      const on = e.target.checked;

      state.selectedRecords.clear();

      if (on) {
        monthRecords().forEach(r => state.selectedRecords.add(String(r.id)));
      }

      document
        .querySelectorAll('[data-select-inbody]')
        .forEach(cb => { cb.checked = on; });

      updateProgressToolbar();
    }
  });

  document.addEventListener('input', e => {
    if (e.target.id === 'clientSearch') renderClients();
  });

  $('clientForm').addEventListener('submit', submitClient);
  $('clientInjuryStatus')?.addEventListener('change', updateInjurySection);
  $('inbodyForm').addEventListener('submit', saveInbody);

  // Clicking the dimmed backdrop closes the dialog.
  $('clientDialog').addEventListener('click', e => {
    if (e.target === e.currentTarget) e.currentTarget.close();
  });
}

/* =========================
   LANGUAGE CHANGE
========================= */

// Static text is handled by settings.js; this re-renders everything built in JS.
window.addEventListener('month:changed', () => {
  if (!state.selectedClient) return;
  state.selectedRecords.clear();
  renderProgress();
  resetInbody();
});

window.addEventListener('lang:changed', () => {
  if (!initialized) return;

  renderClients();

  if (!state.selectedClient) return;

  renderClientHeader();
  renderProgress();
  renderAnalysis(state.lastSnapshot);
  setInbodyMode(state.inbodyMode.key, state.inbodyMode.vars);
});

/* =========================
   AUTH READY
========================= */

let initialized = false;

window.addEventListener('auth:ready', async () => {
  if (initialized) return;

  initialized = true;

  try {
    if (!window.currentProfile?.id) {
      throw new Error(t('err_user_load'));
    }

    bind();

    // Independent loads: a failure in one must not hide the other.
    await Promise.all([
      loadClients().catch(showError),
      loadFoods().catch(showError)
    ]);
  } catch (error) {
    showError(error);
  }
});

if (window.appSettings && window.appSettings.extend) {
  window.appSettings.extend({
    ar: { viewing_trainer: 'أنت تشاهد بيانات مدرب (عرض المسؤول).', back_to_trainers: '← العودة إلى المدربين' },
    en: { viewing_trainer: 'You are viewing a trainer’s data (admin view).', back_to_trainers: '← Back to trainers' }
  });
}
