/*
  injuries.js — sports-injury catalog, the injury editor and the blue "injury" dot.

  INJURY_CATALOG is plain data: add a region or an injury here and it appears everywhere
  (client dialog, injuries dialog) with no other change. Each injury: [key, Arabic, English].
  The database stores only the key (or a free-text name), never the translation.

  InjuryEditor(container, api, opts): one editor, two back-ends
    - buffered (client dialog): api works on an in-memory list, saved together with the client
    - live (blue-dot dialog):    api talks to MonthStore / Supabase immediately
  Injuries are always optional; the only thing an injury needs is a name (catalog or free text).
*/
(function () {
  'use strict';

  var tt = function (k, v) { return window.t ? window.t(k, v) : k; };
  var lang = function () { return (window.appSettings && window.appSettings.getLang && window.appSettings.getLang()) || 'ar'; };
  var E = function (v) { return String(v == null ? '' : v).replace(/[&<>'"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' }[c]; }); };
  var MU = window.MonthUtil;

  var INJURY_CATALOG = [
    { key: 'knee', ar: 'الركبة', en: 'Knee', items: [
      ['acl_tear', 'تمزق الرباط الصليبي الأمامي (ACL)', 'ACL tear'],
      ['pcl_tear', 'تمزق الرباط الصليبي الخلفي (PCL)', 'PCL tear'],
      ['mcl_sprain', 'التواء الرباط الجانبي الإنسي (MCL)', 'MCL sprain'],
      ['lcl_sprain', 'التواء الرباط الجانبي الوحشي (LCL)', 'LCL sprain'],
      ['meniscus_tear', 'تمزق الغضروف الهلالي', 'Meniscus tear'],
      ['knee_cartilage', 'إصابة غضروف الركبة', 'Knee cartilage damage'],
      ['patellar_tendinitis', 'التهاب وتر الرضفة (ركبة القافز)', 'Patellar tendinitis (jumper’s knee)'],
      ['patellofemoral', 'متلازمة الألم الرضفي الفخذي (ركبة العدّاء)', 'Patellofemoral pain syndrome'],
      ['chondromalacia', 'لين غضروف الرضفة', 'Chondromalacia patellae'],
      ['itb_syndrome', 'متلازمة الشريط الحرقفي الظنبوبي', 'IT band syndrome'],
      ['patella_dislocation', 'خلع الرضفة', 'Patellar dislocation'],
      ['knee_bursitis', 'التهاب كيس الركبة', 'Knee bursitis'],
      ['osgood', 'مرض أوزجود-شلاتر', 'Osgood-Schlatter disease']
    ] },
    { key: 'shoulder', ar: 'الكتف', en: 'Shoulder', items: [
      ['rotator_cuff_tear', 'تمزق الكفة المدورة', 'Rotator cuff tear'],
      ['rotator_cuff_tendinitis', 'التهاب أوتار الكفة المدورة', 'Rotator cuff tendinitis'],
      ['shoulder_impingement', 'متلازمة الاصطدام الكتفي', 'Shoulder impingement'],
      ['shoulder_dislocation', 'خلع الكتف', 'Shoulder dislocation'],
      ['slap_tear', 'تمزق الشفا الحقاني (SLAP)', 'Labral (SLAP) tear'],
      ['ac_sprain', 'التواء المفصل الأخرمي الترقوي', 'AC joint sprain'],
      ['frozen_shoulder', 'تجمّد الكتف', 'Frozen shoulder'],
      ['biceps_tendinitis', 'التهاب وتر البايسبس (الرأس الطويل)', 'Biceps tendinitis (long head)'],
      ['shoulder_bursitis', 'التهاب كيس الكتف', 'Subacromial bursitis'],
      ['clavicle_fracture', 'كسر الترقوة', 'Clavicle fracture']
    ] },
    { key: 'elbow', ar: 'الكوع', en: 'Elbow', items: [
      ['tennis_elbow', 'مرفق التنس (التهاب اللقيمة الوحشية)', 'Tennis elbow'],
      ['golfer_elbow', 'مرفق الغولف (التهاب اللقيمة الإنسية)', 'Golfer’s elbow'],
      ['triceps_tendinitis', 'التهاب وتر الترايسبس', 'Triceps tendinitis'],
      ['distal_biceps_tear', 'تمزق وتر البايسبس عند الكوع', 'Distal biceps tendon tear'],
      ['ucl_sprain', 'التواء الرباط الجانبي الزندي (UCL)', 'UCL sprain'],
      ['olecranon_bursitis', 'التهاب كيس الكوع', 'Olecranon bursitis'],
      ['elbow_dislocation', 'خلع الكوع', 'Elbow dislocation']
    ] },
    { key: 'wrist_hand', ar: 'الرسغ واليد', en: 'Wrist & hand', items: [
      ['wrist_sprain', 'التواء الرسغ', 'Wrist sprain'],
      ['carpal_tunnel', 'متلازمة النفق الرسغي', 'Carpal tunnel syndrome'],
      ['tfcc_tear', 'تمزق الغضروف المثلثي الليفي (TFCC)', 'TFCC tear'],
      ['de_quervain', 'التهاب غمد الوتر (دي كيرفان)', 'De Quervain tenosynovitis'],
      ['scaphoid_fracture', 'كسر العظم الزورقي', 'Scaphoid fracture'],
      ['wrist_tendinitis', 'التهاب أوتار الرسغ', 'Wrist tendinitis'],
      ['finger_sprain', 'التواء / خلع الأصابع', 'Finger sprain / dislocation'],
      ['trigger_finger', 'الإصبع الزنادي', 'Trigger finger']
    ] },
    { key: 'neck', ar: 'الرقبة', en: 'Neck', items: [
      ['neck_strain', 'شد عضلات الرقبة', 'Neck strain'],
      ['whiplash', 'إصابة السوط الرقبية', 'Whiplash'],
      ['cervical_disc', 'انزلاق غضروفي عنقي', 'Cervical disc herniation'],
      ['cervical_radiculopathy', 'اعتلال جذور عصبية عنقية', 'Cervical radiculopathy'],
      ['trapezius_strain', 'شد العضلة شبه المنحرفة', 'Trapezius strain']
    ] },
    { key: 'upper_back', ar: 'الظهر العلوي', en: 'Upper back', items: [
      ['thoracic_strain', 'شد عضلات الظهر العلوي', 'Thoracic strain'],
      ['rhomboid_strain', 'شد العضلة المعينية', 'Rhomboid strain'],
      ['thoracic_spasm', 'تشنج عضلات الظهر العلوي', 'Upper back spasm']
    ] },
    { key: 'lower_back', ar: 'أسفل الظهر', en: 'Lower back', items: [
      ['lumbar_strain', 'شد عضلات أسفل الظهر', 'Lumbar strain'],
      ['lumbar_disc', 'انزلاق غضروفي قطني', 'Lumbar disc herniation'],
      ['sciatica', 'عرق النسا', 'Sciatica'],
      ['spondylolysis', 'تشقق / انزلاق الفقرات (Spondylolysis)', 'Spondylolysis / spondylolisthesis'],
      ['si_joint', 'خلل المفصل العجزي الحرقفي', 'Sacroiliac joint dysfunction'],
      ['facet_syndrome', 'متلازمة المفاصل الفقارية', 'Facet joint syndrome'],
      ['nonspecific_lbp', 'ألم أسفل الظهر غير محدد', 'Non-specific low back pain']
    ] },
    { key: 'hip_groin', ar: 'الورك والحوض', en: 'Hip & groin', items: [
      ['hip_flexor_strain', 'شد العضلة القابضة للورك', 'Hip flexor strain'],
      ['groin_strain', 'شد العضلات الضامة (الفخذ الداخلي)', 'Groin (adductor) strain'],
      ['hip_labral_tear', 'تمزق الشفا الحقي للورك', 'Hip labral tear'],
      ['fai', 'الاصطدام الفخذي الحقي (FAI)', 'Femoroacetabular impingement'],
      ['gtps', 'متلازمة ألم المدور الكبير', 'Greater trochanteric pain syndrome'],
      ['piriformis', 'متلازمة الكمثرية', 'Piriformis syndrome'],
      ['hip_bursitis', 'التهاب كيس الورك', 'Hip bursitis'],
      ['sports_hernia', 'الفتق الرياضي', 'Sports hernia'],
      ['osteitis_pubis', 'التهاب عظم العانة', 'Osteitis pubis']
    ] },
    { key: 'thigh_leg', ar: 'الفخذ والساق', en: 'Thigh & lower leg', items: [
      ['hamstring_strain', 'شد العضلة الخلفية للفخذ', 'Hamstring strain'],
      ['hamstring_tear', 'تمزق العضلة الخلفية للفخذ', 'Hamstring tear'],
      ['quad_strain', 'شد العضلة الرباعية', 'Quadriceps strain'],
      ['quad_contusion', 'كدمة الفخذ الأمامي', 'Quadriceps contusion'],
      ['calf_strain', 'شد عضلة السمانة', 'Calf strain'],
      ['shin_splints', 'التهاب سمحاق الظنبوب (Shin splints)', 'Shin splints'],
      ['tibial_stress_fracture', 'كسر إجهادي في الظنبوب', 'Tibial stress fracture'],
      ['compartment_syndrome', 'متلازمة الحيز العضلي', 'Compartment syndrome']
    ] },
    { key: 'ankle_foot', ar: 'الكاحل والقدم', en: 'Ankle & foot', items: [
      ['ankle_sprain', 'التواء الكاحل', 'Ankle sprain'],
      ['high_ankle_sprain', 'التواء الكاحل العلوي', 'High ankle sprain'],
      ['ankle_instability', 'عدم استقرار الكاحل المزمن', 'Chronic ankle instability'],
      ['ankle_fracture', 'كسر الكاحل', 'Ankle fracture'],
      ['achilles_tendinitis', 'التهاب وتر أخيل', 'Achilles tendinitis'],
      ['achilles_rupture', 'تمزق وتر أخيل', 'Achilles tendon rupture'],
      ['plantar_fasciitis', 'التهاب اللفافة الأخمصية', 'Plantar fasciitis'],
      ['metatarsal_stress', 'كسر إجهادي في مشط القدم', 'Metatarsal stress fracture'],
      ['peroneal_tendinitis', 'التهاب الأوتار الشظوية', 'Peroneal tendinitis'],
      ['post_tibial_tendinopathy', 'اعتلال وتر الظنبوب الخلفي', 'Posterior tibial tendinopathy'],
      ['morton_neuroma', 'ورم مورتون العصبي', 'Morton’s neuroma'],
      ['turf_toe', 'إصابة إبهام القدم (Turf toe)', 'Turf toe']
    ] },
    { key: 'muscle_tendon', ar: 'عضلات وأوتار (عام)', en: 'Muscles & tendons (general)', items: [
      ['muscle_strain', 'الشد العضلي', 'Muscle strain'],
      ['muscle_tear_partial', 'تمزق عضلي جزئي (درجة 2)', 'Partial muscle tear (grade 2)'],
      ['muscle_tear_complete', 'تمزق عضلي كامل (درجة 3)', 'Complete muscle tear (grade 3)'],
      ['muscle_contusion', 'كدمة عضلية', 'Muscle contusion'],
      ['tendinitis', 'التهاب الأوتار', 'Tendinitis'],
      ['tendinosis', 'اعتلال وتري مزمن', 'Tendinosis'],
      ['rhabdomyolysis', 'انحلال العضلات (Rhabdomyolysis)', 'Rhabdomyolysis']
    ] },
    { key: 'chest_ribs', ar: 'الصدر والأضلاع', en: 'Chest & ribs', items: [
      ['pec_strain', 'شد العضلة الصدرية', 'Pectoral strain'],
      ['pec_tear', 'تمزق العضلة الصدرية', 'Pectoral tear'],
      ['rib_fracture', 'كسر / كدمة في الأضلاع', 'Rib fracture / contusion'],
      ['costochondritis', 'التهاب الغضاريف الضلعية', 'Costochondritis'],
      ['intercostal_strain', 'شد العضلات بين الأضلاع', 'Intercostal strain']
    ] },
    { key: 'other_body', ar: 'رأس وأخرى', en: 'Head & other', items: [
      ['concussion', 'ارتجاج', 'Concussion'],
      ['fracture_general', 'كسر (عام)', 'Fracture (general)'],
      ['dislocation_general', 'خلع (عام)', 'Dislocation (general)'],
      ['hernia', 'فتق', 'Hernia'],
      ['post_surgery', 'فترة ما بعد عملية جراحية', 'Post-surgery recovery']
    ] }
  ];

  var SIDES = ['right', 'left', 'both'];

  var flat = {};
  INJURY_CATALOG.forEach(function (g) { g.items.forEach(function (i) { flat[i[0]] = { group: g.key, ar: i[1], en: i[2] }; }); });

  var groupOf = function (key) { return INJURY_CATALOG.filter(function (g) { return g.key === key; })[0] || null; };
  var groupName = function (key) { var g = groupOf(key); return g ? g[lang() === 'en' ? 'en' : 'ar'] : ''; };

  function nameOf(inj) {
    if (inj.injury_key && flat[inj.injury_key]) return flat[inj.injury_key][lang() === 'en' ? 'en' : 'ar'];
    return inj.custom_name || inj.injury_key || '';
  }

  // "ACL tear — Knee (right)"
  function labelOf(inj) {
    var region = groupName(inj.category || (flat[inj.injury_key] && flat[inj.injury_key].group));
    var side = inj.side ? tt('inj_side_' + inj.side) : '';
    var where = [region, side ? '(' + side + ')' : ''].filter(Boolean).join(' ');
    return nameOf(inj) + (where ? ' — ' + where : '');
  }

  var isActive = function (inj) { return !inj.healed_date; };

  /* ------------------------------------------------------------------ editor */

  var seq = 0;

  function bufferApi(list) {
    return {
      list: function () { return list; },
      add: async function (d) { list.push(Object.assign({}, d, { id: 'tmp' + (++seq) })); },
      update: async function (id, d) { for (var i = 0; i < list.length; i++) if (list[i].id === id) list[i] = Object.assign({}, list[i], d); },
      remove: async function (id) { for (var i = list.length - 1; i >= 0; i--) if (list[i].id === id) list.splice(i, 1); }
    };
  }

  function liveApi() {
    var S = window.MonthStore;
    return {
      list: function () { return S.S.injuries; },
      add: function (d) { return S.addInjury(d); },
      update: function (id, d) { return S.updateInjury(id, d); },
      remove: function (id) { return S.removeInjury(id); }
    };
  }

  function InjuryEditor(container, api, opts) {
    opts = opts || {};
    var form = null;   // null | { id?, ...draft }

    function optionsFor(groupKey, selected) {
      var g = groupOf(groupKey);
      var out = '<option value="">' + E(tt('inj_pick')) + '</option>';
      if (g) g.items.forEach(function (i) { out += '<option value="' + i[0] + '"' + (selected === i[0] ? ' selected' : '') + '>' + E(i[lang() === 'en' ? 2 : 1]) + '</option>'; });
      return out + '<option value="__other"' + (selected === '__other' ? ' selected' : '') + '>' + E(tt('inj_other')) + '</option>';
    }

    function rowHTML(inj) {
      var dates = [
        inj.injury_date ? tt('inj_from') + ' ' + inj.injury_date : '',
        inj.healed_date ? tt('inj_healed_on') + ' ' + inj.healed_date : ''
      ].filter(Boolean).join(' • ');
      var active = isActive(inj);

      return '<li class="inj-row' + (active ? '' : ' is-healed') + '" data-inj="' + E(inj.id) + '">' +
        '<div class="inj-main"><strong>' + E(labelOf(inj)) + '</strong>' +
          '<span class="inj-chip ' + (active ? 'active' : 'healed') + '">' + E(tt(active ? 'inj_active' : 'inj_healed')) + '</span>' +
          (dates ? '<small>' + E(dates) + '</small>' : '') +
          (inj.notes ? '<small class="inj-notes">' + E(inj.notes) + '</small>' : '') +
        '</div>' +
        '<div class="inj-actions">' +
          '<button type="button" class="link-button" data-inj-act="edit">' + E(tt('edit')) + '</button>' +
          (active
            ? '<button type="button" class="link-button" data-inj-act="heal">' + E(tt('inj_mark_healed')) + '</button>'
            : '<button type="button" class="link-button" data-inj-act="reopen">' + E(tt('inj_reopen')) + '</button>') +
          '<button type="button" class="link-button danger-link" data-inj-act="delete">' + E(tt('delete')) + '</button>' +
        '</div></li>';
    }

    function formHTML() {
      var f = form;
      var groups = INJURY_CATALOG.map(function (g) {
        return '<option value="' + g.key + '"' + (f.category === g.key ? ' selected' : '') + '>' + E(g[lang() === 'en' ? 'en' : 'ar']) + '</option>';
      }).join('');

      var sides = '<option value="">' + E(tt('inj_side_none')) + '</option>' + SIDES.map(function (s) {
        return '<option value="' + s + '"' + (f.side === s ? ' selected' : '') + '>' + E(tt('inj_side_' + s)) + '</option>';
      }).join('');

      return '<div class="inj-form" data-inj-form>' +
        '<div class="form-grid">' +
          '<div class="input-group"><label>' + E(tt('inj_region')) + '</label><select data-f="category"><option value="">' + E(tt('inj_pick_region')) + '</option>' + groups + '</select></div>' +
          '<div class="input-group"><label>' + E(tt('inj_type')) + '</label><select data-f="pick"' + (f.category ? '' : ' disabled') + '>' + optionsFor(f.category, f.pick) + '</select></div>' +
          (f.pick === '__other' ? '<div class="input-group full"><label>' + E(tt('inj_custom_name')) + '</label><input data-f="custom_name" maxlength="80" value="' + E(f.custom_name || '') + '"></div>' : '') +
          '<div class="input-group"><label>' + E(tt('inj_side')) + '</label><select data-f="side">' + sides + '</select></div>' +
          '<div class="input-group"><label>' + E(tt('inj_date')) + '</label><input type="date" data-f="injury_date" value="' + E(f.injury_date || '') + '"></div>' +
          '<div class="input-group"><label>' + E(tt('inj_healed_date')) + '</label><input type="date" data-f="healed_date" value="' + E(f.healed_date || '') + '"></div>' +
          '<div class="input-group full"><label>' + E(tt('inj_notes')) + '</label><textarea data-f="notes" rows="2" maxlength="300">' + E(f.notes || '') + '</textarea></div>' +
        '</div>' +
        '<p class="hint">' + E(tt('inj_optional_hint')) + '</p>' +
        '<div class="form-actions">' +
          '<button type="button" class="secondary-button" data-inj-act="cancel">' + E(tt('cancel')) + '</button>' +
          '<button type="button" class="main-button" data-inj-act="save">' + E(tt('inj_save')) + '</button>' +
        '</div></div>';
    }

    function render() {
      var list = api.list().slice();
      var active = list.filter(isActive), healed = list.filter(function (i) { return !isActive(i); });

      var html = '';
      html += active.length
        ? '<ul class="inj-list">' + active.map(rowHTML).join('') + '</ul>'
        : (form ? '' : '<div class="empty inj-empty">' + E(tt('inj_none')) + '</div>');

      if (healed.length) html += '<h4 class="inj-sub">' + E(tt('inj_history')) + '</h4><ul class="inj-list">' + healed.map(rowHTML).join('') + '</ul>';

      html += form ? formHTML() : '<div class="inj-add"><button type="button" class="secondary-button" data-inj-act="add">' + E(tt('inj_add')) + '</button></div>';

      container.innerHTML = html;
    }

    function draftFrom(inj) {
      var known = inj.injury_key && flat[inj.injury_key];
      return {
        id: inj.id,
        category: inj.category || (known ? known.group : ''),
        pick: known ? inj.injury_key : (inj.custom_name ? '__other' : ''),
        custom_name: inj.custom_name || '',
        side: inj.side || '', injury_date: inj.injury_date || '', healed_date: inj.healed_date || '', notes: inj.notes || ''
      };
    }

    function collect() {
      var f = form;
      var isOther = f.pick === '__other';
      return {
        category: f.category || null,
        injury_key: !isOther && f.pick ? f.pick : null,
        custom_name: isOther ? String(f.custom_name || '').trim() : null,
        side: f.side || null,
        injury_date: f.injury_date || null,
        healed_date: f.healed_date || null,
        notes: f.notes || ''
      };
    }

    async function run(task) {
      try { await task(); if (opts.onChange) opts.onChange(); } catch (err) { if (window.MonthStore) window.MonthStore.fail(err); else console.error(err); }
      render();
    }

    // Enter inside the injury form must not submit the surrounding client form.
    container.addEventListener('keydown', function (e) { if (e.key === 'Enter' && e.target.tagName !== 'TEXTAREA') e.preventDefault(); });

    container.addEventListener('input', function (e) {
      var el = e.target.closest ? e.target.closest('[data-f]') : null;
      if (!el || !form) return;
      form[el.getAttribute('data-f')] = el.value;
    });

    container.addEventListener('change', function (e) {
      var el = e.target.closest ? e.target.closest('[data-f]') : null;
      if (!el || !form) return;
      var k = el.getAttribute('data-f');
      form[k] = el.value;
      if (k === 'category') { form.pick = ''; render(); }
      if (k === 'pick') render();
    });

    container.addEventListener('click', function (e) {
      var btn = e.target.closest ? e.target.closest('[data-inj-act]') : null;
      if (!btn) return;

      var act = btn.getAttribute('data-inj-act');
      var row = btn.closest('[data-inj]');
      var id = row ? row.getAttribute('data-inj') : null;
      var inj = id ? api.list().filter(function (x) { return String(x.id) === id; })[0] : null;

      if (act === 'add') { form = { category: '', pick: '', side: '', injury_date: '', healed_date: '', notes: '', custom_name: '' }; render(); return; }
      if (act === 'cancel') { form = null; render(); return; }
      if (act === 'edit' && inj) { form = draftFrom(inj); render(); return; }

      if (act === 'save') {
        var d = collect();
        if (!d.injury_key && !d.custom_name) { toast(tt('inj_err_name'), 'error'); return; }
        if (d.injury_date && d.healed_date && d.healed_date < d.injury_date) { toast(tt('inj_err_dates'), 'error'); return; }
        var editing = form.id;
        run(async function () {
          if (editing) await api.update(editing, d); else await api.add(d);
          form = null;
        });
        return;
      }

      if (!inj) return;

      if (act === 'heal') run(function () { return api.update(inj.id, Object.assign({}, inj, { healed_date: MU.todayDate() })); });
      else if (act === 'reopen') run(function () { return api.update(inj.id, Object.assign({}, inj, { healed_date: null })); });
      else if (act === 'delete') { if (confirm(tt('inj_confirm_delete'))) run(function () { return api.remove(inj.id); }); }
    });

    render();
    return { render: render, reset: function () { form = null; render(); } };
  }

  /* --------------------------------------------- blue dot + injuries dialog */

  var dlg = null, editor = null;

  function ensureDialog() {
    if (dlg) return dlg;
    dlg = document.createElement('dialog');
    dlg.id = 'injuriesDialog';
    dlg.className = 'dialog inj-dialog';
    dlg.innerHTML = '<div class="card dialog-card"><div class="section-head"><h2 id="injDlgTitle"></h2>' +
      '<button type="button" class="icon-button" data-inj-close aria-label="' + E(tt('close')) + '">×</button></div>' +
      '<p class="hint" id="injDlgHint"></p><div id="injDlgBody"></div></div>';
    dlg.addEventListener('click', function (e) {
      if (e.target === dlg || (e.target.closest && e.target.closest('[data-inj-close]'))) dlg.close();
    });
    document.body.appendChild(dlg);
    editor = InjuryEditor(dlg.querySelector('#injDlgBody'), liveApi(), { onChange: refreshDots });
    return dlg;
  }

  function openDialog() {
    if (!state.selectedClient) return;
    ensureDialog();
    dlg.querySelector('#injDlgTitle').textContent = '🔵 ' + tt('inj_title');
    dlg.querySelector('#injDlgHint').textContent = state.selectedClient.full_name + (window.MonthStore.S.month ? ' — ' + MU.label(window.MonthStore.S.month, lang()) : '');
    editor.reset();
    if (!dlg.open) dlg.showModal();
  }

  function refreshDots() {
    var S = window.MonthStore;
    var month = S.S.month;
    var list = month ? S.injuriesOf(month).filter(isActive).concat(S.injuriesOf(month).filter(function (i) { return !isActive(i) && i.healed_date >= MU.start(month); })) : [];
    // The dot means "an injury is registered for this client in this month".
    var n = list.length;

    document.querySelectorAll('[data-injury-dot]').forEach(function (el) {
      el.hidden = n === 0;
      el.setAttribute('aria-label', tt('inj_dot_label', { n: n }));
      el.title = tt('inj_dot_label', { n: n });
      var c = el.querySelector('.inj-count'); if (c) c.textContent = String(n);
    });

    document.querySelectorAll('[data-injury-dot-passive]').forEach(function (el) { el.hidden = n === 0; });
  }

  document.addEventListener('click', function (e) {
    var dot = e.target.closest ? e.target.closest('[data-injury-dot],[data-inj-open]') : null;
    if (dot) { e.preventDefault(); openDialog(); }
  });

  window.addEventListener('store:changed', function () { refreshDots(); if (dlg && dlg.open && editor) editor.render(); });
  window.addEventListener('month:changed', refreshDots);
  window.addEventListener('lang:changed', function () { refreshDots(); if (dlg && editor) editor.render(); });

  window.Injuries = { CATALOG: INJURY_CATALOG, nameOf: nameOf, labelOf: labelOf, groupName: groupName, isActive: isActive, editor: InjuryEditor, bufferApi: bufferApi, open: openDialog, refreshDots: refreshDots };

  /* ---------------------------------------------------------------- messages */

  var MSG = {
    ar: {
      inj_title: 'الإصابات', inj_add: '+ إضافة إصابة', inj_none: 'لا توجد إصابات مسجلة.',
      inj_history: 'إصابات تم الشفاء منها', inj_region: 'منطقة الإصابة', inj_pick_region: 'اختر المنطقة',
      inj_type: 'الإصابة', inj_pick: 'اختر الإصابة', inj_other: 'أخرى (اكتبها)', inj_custom_name: 'اسم الإصابة',
      inj_side: 'الجهة', inj_side_none: 'غير محدد', inj_side_right: 'يمين', inj_side_left: 'يسار', inj_side_both: 'الجانبين',
      inj_date: 'تاريخ الإصابة (اختياري)', inj_healed_date: 'تاريخ الشفاء (اختياري)', inj_notes: 'ملاحظات (اختياري)',
      inj_optional_hint: 'كل الحقول اختيارية ما عدا اسم الإصابة.', inj_save: 'حفظ الإصابة',
      inj_active: 'نشطة', inj_healed: 'تم الشفاء', inj_mark_healed: 'تم الشفاء', inj_reopen: 'إعادة فتح',
      inj_from: 'منذ', inj_healed_on: 'شُفي في',
      inj_confirm_delete: 'حذف هذه الإصابة نهائيًا؟ (إن كان العميل شُفي فاستخدم «تم الشفاء» للاحتفاظ بالسجل).',
      inj_err_name: 'اختر الإصابة من القائمة أو اكتب اسمها.', inj_err_dates: 'تاريخ الشفاء لا يمكن أن يسبق تاريخ الإصابة.',
      inj_dot_label: 'إصابات مسجلة لهذا الشهر: {n}',
      inj_status: 'هل لدى العميل إصابة؟', inj_status_unset: 'لم يتم التحديد', inj_status_no: 'لا', inj_status_yes: 'نعم',
      inj_status_hint: 'اختياري — يمكنك ترك الإصابات فارغة وحفظ العميل.',
      inj_keep_yes: 'توجد إصابات نشطة مسجلة، لذلك ستُحفظ الحالة «نعم».',
      inj_save_failed: 'تم حفظ العميل لكن تعذر حفظ الإصابات. أعد فتح نافذة العميل وحاول مرة أخرى.',
      err_date_month: 'تاريخ القياس يجب أن يكون داخل شهر {m}. غيّر الشهر من شريط الأشهر لتسجيل قياس في شهر آخر.'
    },
    en: {
      inj_title: 'Injuries', inj_add: '+ Add injury', inj_none: 'No injuries recorded.',
      inj_history: 'Healed injuries', inj_region: 'Body region', inj_pick_region: 'Choose region',
      inj_type: 'Injury', inj_pick: 'Choose injury', inj_other: 'Other (write it)', inj_custom_name: 'Injury name',
      inj_side: 'Side', inj_side_none: 'Not specified', inj_side_right: 'Right', inj_side_left: 'Left', inj_side_both: 'Both sides',
      inj_date: 'Injury date (optional)', inj_healed_date: 'Healed date (optional)', inj_notes: 'Notes (optional)',
      inj_optional_hint: 'Every field is optional except the injury name.', inj_save: 'Save injury',
      inj_active: 'Active', inj_healed: 'Healed', inj_mark_healed: 'Mark healed', inj_reopen: 'Reopen',
      inj_from: 'since', inj_healed_on: 'healed on',
      inj_confirm_delete: 'Delete this injury permanently? (If the client has healed, use “Mark healed” to keep the record.)',
      inj_err_name: 'Pick the injury from the list or type its name.', inj_err_dates: 'The healed date cannot be before the injury date.',
      inj_dot_label: 'Injuries registered for this month: {n}',
      inj_status: 'Does the client have an injury?', inj_status_unset: 'Not specified', inj_status_no: 'No', inj_status_yes: 'Yes',
      inj_status_hint: 'Optional — you can leave injuries empty and save the client.',
      inj_keep_yes: 'There are active injuries, so the status will be saved as “Yes”.',
      inj_save_failed: 'The client was saved but the injuries could not be. Reopen the client dialog and try again.',
      err_date_month: 'The measurement date must be inside {m}. Change the month in the month bar to record a measurement in another month.'
    }
  };
  if (window.appSettings && window.appSettings.extend) window.appSettings.extend(MSG);
})();
