/*
  account.js — Settings sections for the signed-in user: Profile, Account, Security, Social media, Logout.

  - Name / phone / social links are saved with the database function update_my_profile(), which can only touch the caller's
    own row and can never change role or active.
  - Email / password changes go through Supabase Auth (auth.updateUser) after the current password is re-checked.
    Passwords are never stored in any table and never displayed; an admin can only SET a new one for a trainer
    (Edge Function admin-users, action set_password).
*/
(function () {
  'use strict';

  var tt = function (k, v) { return window.t ? window.t(k, v) : k; };
  var E = function (v) { return String(v == null ? '' : v).replace(/[&<>'"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' }[c]; }); };
  var prof = function () { return window.currentProfile || {}; };

  function say(root, text, error) {
    var box = root.querySelector('[data-acc-msg]');
    if (!box) return;
    box.textContent = text || '';
    box.className = 'auth-message ' + (text ? (error ? 'error' : 'success') : '');
  }

  function busy(btn, on) { if (btn) btn.disabled = !!on; }

  async function saveProfile(patch) {
    var p = prof();
    var res = await window.sb.rpc('update_my_profile', {
      p_full_name: patch.full_name !== undefined ? patch.full_name : p.full_name,
      p_phone: patch.phone !== undefined ? patch.phone : (p.phone || ''),
      p_social: patch.social !== undefined ? patch.social : (p.social || null)
    });
    if (res.error) throw res.error;
    window.currentProfile = Object.assign({}, window.currentProfile, res.data);
    if (window.auth && window.auth.refreshBar) window.auth.refreshBar();
  }

  // Re-checks the current password (a stolen open session must not be able to change email / password).
  async function verifyPassword(password) {
    var email = window.currentSession && window.currentSession.user && window.currentSession.user.email;
    if (!email) throw new Error(tt('err_session_expired'));
    var res = await window.sb.auth.signInWithPassword({ email: email, password: password });
    if (res.error) throw new Error(tt('acc_wrong_password'));
  }

  var reg = function (def) { if (!window.currentSession) return; if (window.appSettings && window.appSettings.registerSection) window.appSettings.registerSection(Object.assign({ authOnly: true }, def)); };

  /* ---------------- Profile ---------------- */
  reg({
    id: 'profile', order: 10, label: 'acc_profile', icon: '👤',
    html: function () {
      var p = prof();
      return '<form class="acc-form" novalidate>' +
        '<div class="input-group"><label for="accName">' + E(tt('acc_name')) + '</label><input id="accName" maxlength="80" value="' + E(p.full_name) + '"></div>' +
        '<div class="input-group"><label for="accPhone">' + E(tt('phone_optional')) + '</label><input id="accPhone" type="tel" inputmode="tel" dir="ltr" maxlength="30" value="' + E(p.phone) + '"></div>' +
        '<p class="hint">' + E(tt('acc_role')) + ': <strong>' + E(p.role === 'admin' ? tt('role_admin') : tt('role_trainer')) + '</strong></p>' +
        '<div data-acc-msg class="auth-message" role="status"></div>' +
        '<div class="form-actions"><button type="submit" class="main-button">' + E(tt('save')) + '</button></div></form>';
    },
    init: function (root) {
      root.querySelector('form').addEventListener('submit', async function (e) {
        e.preventDefault();
        var btn = e.target.querySelector('[type="submit"]');
        var name = root.querySelector('#accName').value.trim();
        if (!name) { say(root, tt('err_name_req'), true); return; }
        busy(btn, true);
        try { await saveProfile({ full_name: name, phone: root.querySelector('#accPhone').value.trim() }); say(root, tt('acc_saved')); }
        catch (err) { say(root, err.message || tt('err_op'), true); }
        busy(btn, false);
      });
    }
  });

  /* ---------------- Account (email) ---------------- */
  reg({
    id: 'account', order: 20, label: 'acc_account', icon: '✉️',
    html: function () {
      var email = (window.currentSession && window.currentSession.user && window.currentSession.user.email) || '';
      return '<form class="acc-form" novalidate>' +
        '<p class="hint">' + E(tt('acc_current_email')) + ': <strong dir="ltr">' + E(email) + '</strong></p>' +
        '<div class="input-group"><label for="accNewEmail">' + E(tt('acc_new_email')) + '</label><input id="accNewEmail" type="email" dir="ltr" autocomplete="email" maxlength="120"></div>' +
        '<div class="input-group"><label for="accEmailPass">' + E(tt('acc_current_password')) + '</label><input id="accEmailPass" type="password" dir="ltr" autocomplete="current-password" maxlength="72"></div>' +
        '<p class="hint">' + E(tt('acc_email_note')) + '</p>' +
        '<div data-acc-msg class="auth-message" role="status"></div>' +
        '<div class="form-actions"><button type="submit" class="main-button">' + E(tt('acc_change_email')) + '</button></div></form>';
    },
    init: function (root) {
      root.querySelector('form').addEventListener('submit', async function (e) {
        e.preventDefault();
        var btn = e.target.querySelector('[type="submit"]');
        var email = root.querySelector('#accNewEmail').value.trim().toLowerCase();
        var pass = root.querySelector('#accEmailPass').value;
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { say(root, tt('acc_err_email'), true); return; }
        if (!pass) { say(root, tt('acc_err_need_password'), true); return; }
        busy(btn, true);
        try {
          await verifyPassword(pass);
          var res = await window.sb.auth.updateUser({ email: email });
          if (res.error) throw res.error;
          root.querySelector('#accEmailPass').value = '';
          say(root, tt('acc_email_sent'));
        } catch (err) { say(root, err.message || tt('err_op'), true); }
        busy(btn, false);
      });
    }
  });

  /* ---------------- Security (password) ---------------- */
  reg({
    id: 'security', order: 30, label: 'acc_security', icon: '🔒',
    html: function () {
      return '<form class="acc-form" novalidate>' +
        '<div class="input-group"><label for="secOld">' + E(tt('acc_current_password')) + '</label><input id="secOld" type="password" dir="ltr" autocomplete="current-password" maxlength="72"></div>' +
        '<div class="input-group"><label for="secNew">' + E(tt('new_password')) + '</label><input id="secNew" type="password" dir="ltr" autocomplete="new-password" minlength="8" maxlength="72"></div>' +
        '<div class="input-group"><label for="secNew2">' + E(tt('confirm_password')) + '</label><input id="secNew2" type="password" dir="ltr" autocomplete="new-password" minlength="8" maxlength="72"></div>' +
        '<p class="hint">' + E(tt('acc_password_note')) + '</p>' +
        '<div data-acc-msg class="auth-message" role="status"></div>' +
        '<div class="form-actions"><button type="submit" class="main-button">' + E(tt('acc_change_password')) + '</button></div></form>';
    },
    init: function (root) {
      root.querySelector('form').addEventListener('submit', async function (e) {
        e.preventDefault();
        var btn = e.target.querySelector('[type="submit"]');
        var oldP = root.querySelector('#secOld').value, n1 = root.querySelector('#secNew').value, n2 = root.querySelector('#secNew2').value;
        if (!oldP) { say(root, tt('acc_err_need_password'), true); return; }
        if (n1.length < 8 || n1.length > 72) { say(root, tt('err_pass_min'), true); return; }
        if (n1 !== n2) { say(root, tt('err_pass_match'), true); return; }
        if (n1 === oldP) { say(root, tt('acc_err_same'), true); return; }
        busy(btn, true);
        try {
          await verifyPassword(oldP);
          var res = await window.sb.auth.updateUser({ password: n1 });
          if (res.error) throw res.error;
          ['#secOld', '#secNew', '#secNew2'].forEach(function (id) { root.querySelector(id).value = ''; });
          say(root, tt('acc_password_changed'));
        } catch (err) { say(root, err.message || tt('err_op'), true); }
        busy(btn, false);
      });
    }
  });

  /* ---------------- Social media ---------------- */
  reg({
    id: 'social', order: 40, label: 'social_title', icon: '🌐',
    html: function () {
      return '<form class="acc-form" novalidate><p class="hint">' + E(tt('acc_social_hint')) + '</p>' + window.Social.fieldsHTML(prof().social, 'ps') +
        '<div data-acc-msg class="auth-message" role="status"></div>' +
        '<div class="form-actions"><button type="submit" class="main-button">' + E(tt('save')) + '</button></div></form>';
    },
    init: function (root) {
      root.querySelector('form').addEventListener('submit', async function (e) {
        e.preventDefault();
        var btn = e.target.querySelector('[type="submit"]');
        var social;
        try { social = window.Social.collect(root); } catch (err) { say(root, err.message, true); return; }
        busy(btn, true);
        try { await saveProfile({ social: social || {} }); say(root, tt('acc_saved')); }
        catch (err) { say(root, err.message || tt('err_op'), true); }
        busy(btn, false);
      });
    }
  });

  /* ---------------- Logout ---------------- */
  reg({
    id: 'logout', order: 90, label: 'logout', icon: '⎋', danger: true,
    html: function () {
      return '<p>' + E(tt('acc_logout_text')) + '</p><div class="form-actions"><button type="button" class="danger-button" data-acc-logout>' + E(tt('logout')) + '</button></div>';
    },
    init: function (root) {
      root.querySelector('[data-acc-logout]').addEventListener('click', function (e) {
        e.target.disabled = true;
        if (window.appSettings) window.appSettings.close();
        window.auth.signOut();     // supabase auth.signOut(), then back to login.html
      });
    }
  });

  var MSG = {
    ar: {
      acc_profile: 'الملف الشخصي', acc_account: 'الحساب', acc_security: 'الأمان', acc_name: 'الاسم', acc_role: 'الدور', acc_saved: 'تم الحفظ ✅',
      acc_current_email: 'البريد الحالي', acc_new_email: 'البريد الجديد', acc_current_password: 'كلمة المرور الحالية', acc_change_email: 'تغيير البريد',
      acc_email_note: 'سيصلك رابط تأكيد من Supabase، ولا يتغير البريد إلا بعد التأكيد. قد يُطلب تأكيد البريد القديم أيضًا حسب إعدادات المشروع.',
      acc_email_sent: 'تم إرسال رابط التأكيد. افتح بريدك لإتمام التغيير.', acc_err_email: 'اكتب بريدًا إلكترونيًا صحيحًا.',
      acc_err_need_password: 'أدخل كلمة المرور الحالية.', acc_wrong_password: 'كلمة المرور الحالية غير صحيحة.',
      acc_change_password: 'تغيير كلمة المرور', acc_password_changed: 'تم تغيير كلمة المرور ✅', acc_err_same: 'كلمة المرور الجديدة يجب أن تختلف عن الحالية.',
      acc_password_note: 'لا تُحفظ كلمة المرور في أي جدول ولا يمكن عرضها لأحد. 8 أحرف على الأقل.',
      acc_social_hint: 'اختياري — اتركها فارغة إن لم تحتج إليها.', acc_logout_text: 'سيتم إنهاء جلستك على هذا الجهاز.'
    },
    en: {
      acc_profile: 'Profile', acc_account: 'Account', acc_security: 'Security', acc_name: 'Name', acc_role: 'Role', acc_saved: 'Saved ✅',
      acc_current_email: 'Current email', acc_new_email: 'New email', acc_current_password: 'Current password', acc_change_email: 'Change email',
      acc_email_note: 'Supabase will send a confirmation link; the email changes only after you confirm. The old address may also need to confirm, depending on the project settings.',
      acc_email_sent: 'Confirmation link sent. Open your mailbox to finish the change.', acc_err_email: 'Enter a valid email address.',
      acc_err_need_password: 'Enter your current password.', acc_wrong_password: 'The current password is incorrect.',
      acc_change_password: 'Change password', acc_password_changed: 'Password changed ✅', acc_err_same: 'The new password must be different from the current one.',
      acc_password_note: 'Passwords are never stored in a table and can never be displayed to anyone. At least 8 characters.',
      acc_social_hint: 'Optional — leave empty if you do not need it.', acc_logout_text: 'Your session on this device will end.'
    }
  };
  if (window.appSettings && window.appSettings.extend) {
    window.appSettings.extend(MSG);
    // the admin dialogs (admin.js) and Settings share these keys
    window.appSettings.extend({
      ar: { save: 'حفظ', err_name_req: 'الاسم مطلوب.', phone_optional: 'الهاتف (اختياري)', new_password: 'كلمة المرور الجديدة', confirm_password: 'تأكيد كلمة المرور', err_pass_match: 'كلمتا المرور غير متطابقتين.' },
      en: { save: 'Save', err_name_req: 'Name is required.', phone_optional: 'Phone (optional)', new_password: 'New password', confirm_password: 'Confirm password', err_pass_match: 'The passwords do not match.' }
    });
  }
})();
