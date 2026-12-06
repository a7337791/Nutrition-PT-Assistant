let users = [];
let usersLoaded = false;

const esc = (value) =>
  String(value ?? '').replace(
    /[&<>'"]/g,
    (char) => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      "'": '&#39;',
      '"': '&quot;',
    })[char],
  );

function msg(text, error = false) {
  const element = document.getElementById('adminMessage');

  if (!element) return;

  element.textContent = text;
  element.className = 'auth-message ' + (error ? 'error' : 'success');
}

async function callAdmin(action, payload = {}) {
  if (!window.sb) {
    throw new Error(t('err_supabase'));
  }

  const {
    data: { session },
    error: sessionError,
  } = await window.sb.auth.getSession();

  if (sessionError) {
    throw sessionError;
  }

  if (!session) {
    throw new Error(t('err_session_expired'));
  }

  const response = await fetch(
    `${window.SUPABASE_URL}/functions/v1/admin-users`,
    {
      method: 'POST',

      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${session.access_token}`,
        'apikey': window.SUPABASE_ANON_KEY,
      },

      body: JSON.stringify({
        action,
        ...payload,
      }),
    },
  );

  let body = {};

  try {
    body = await response.json();
  } catch {
    body = {};
  }

  if (!response.ok) {
    throw new Error(
      body.error ||
      body.message ||
      t('err_op_failed', { status: response.status }),
    );
  }

  return body;
}

// Draws the trainers table from the already-loaded `users` array
// (also called again when the interface language changes).
function renderUsers() {
  const table = document.getElementById('usersTable');

  if (!table || !usersLoaded) return;

  if (users.length === 0) {
    table.innerHTML = `
      <tr>
        <td colspan="6" class="empty">
          ${esc(t('no_trainers'))}
        </td>
      </tr>
    `;
    return;
  }

  const locale = window.appSettings?.getLang?.() === 'en' ? 'en-US' : 'ar-EG';

  table.innerHTML = users
    .map((user) => {
      const role = user.role === 'admin' ? t('role_admin') : t('role_trainer');
      const status = user.active ? t('status_on') : t('status_off');

      const action =
        user.role === 'admin'
          ? `<span class="hint">${esc(t('admin_account'))}</span>`
          : `
            <div class="row-actions">
              <button class="secondary-button" type="button" data-action="view" data-id="${esc(user.id)}">${esc(t('view_trainer_data'))}</button>
              <button class="secondary-button" type="button" data-action="edit" data-id="${esc(user.id)}">${esc(t('edit'))}</button>
              <button class="secondary-button" type="button" data-action="password" data-id="${esc(user.id)}">${esc(t('set_password_short'))}</button>
              <button class="secondary-button" type="button" data-action="toggle" data-id="${esc(user.id)}">${user.active ? esc(t('deactivate')) : esc(t('activate'))}</button>
              <button class="danger-button" type="button" data-action="delete" data-id="${esc(user.id)}">${esc(t('delete'))}</button>
            </div>
          `;

      return `
        <tr>
          <td>
            ${esc(user.full_name || t('no_name'))}
            ${user.phone ? `<small class="cell-sub" dir="ltr">${esc(user.phone)}</small>` : ''}
            ${window.Social ? window.Social.linksHTML(user.social) : ''}
          </td>

          <td dir="ltr">${esc(user.email)}</td>

          <td>${role}</td>

          <td>
            <span class="status-pill ${user.active ? 'active' : 'inactive'}">
              ${status}
            </span>
          </td>

          <td>
            ${
              user.created_at
                ? new Date(user.created_at).toLocaleDateString(locale)
                : '—'
            }
          </td>

          <td>${action}</td>
        </tr>
      `;
    })
    .join('');
}

async function loadUsers() {
  const loading = document.getElementById('usersLoading');
  const table = document.getElementById('usersTable');

  if (!loading || !table) return;

  loading.textContent = t('loading');

  try {
    const result = await callAdmin('list');

    users = Array.isArray(result.users) ? result.users : [];
    usersLoaded = true;

    renderUsers();

    loading.textContent = '';
  } catch (error) {
    loading.textContent = error.message || t('err_load_trainers');

    table.innerHTML = '';
  }
}

async function createTrainer(event) {
  event.preventDefault();

  const button = document.getElementById('createUserBtn');

  if (!button) return;

  const fullName = document.getElementById('newName')?.value.trim();
  const email = document.getElementById('newEmail')?.value.trim();
  const password = document.getElementById('newPassword')?.value || '';

  if (!fullName || !email) {
    msg(t('err_name_email_req'), true);
    return;
  }

  if (password.length < 8) {
    msg(t('err_pass_min'), true);
    return;
  }

  button.disabled = true;
  button.textContent = t('creating');

  try {
    await callAdmin('create', {
      full_name: fullName,
      email,
      password,
      phone: document.getElementById('newPhone')?.value.trim() || '',
    });

    document.getElementById('createUserForm')?.reset();

    msg(t('trainer_created'));

    await loadUsers();
  } catch (error) {
    msg(error.message || t('err_create'), true);
  } finally {
    button.disabled = false;
    button.textContent = t('create_account');
  }
}

async function handleUserAction(event) {
  const button = event.target.closest('[data-action]');

  if (!button) return;

  const userId = button.dataset.id;
  const action = button.dataset.action;

  const user = users.find((item) => item.id === userId);

  if (!user) {
    msg(t('err_user_missing'), true);
    return;
  }

  if (action === 'view') {
    location.href = `index.html?trainer=${encodeURIComponent(user.id)}`;
    return;
  }

  if (action === 'edit') {
    openEditDialog(user);
    return;
  }

  if (action === 'password') {
    openPasswordDialog(user);
    return;
  }

  const originalText = button.textContent;
  button.disabled = true;

  try {
    button.textContent =
      action === 'toggle' ? t('updating') : t('deleting');

    if (action === 'toggle') {
      await callAdmin('set_active', {
        user_id: user.id,
        active: !user.active,
      });

      msg(user.active ? t('trainer_disabled') : t('trainer_enabled'));

      await loadUsers();

      return;
    }

    if (action === 'delete') {
      const confirmed = window.confirm(t('confirm_delete_trainer'));

      if (!confirmed) {
        return;
      }

      await callAdmin('delete', {
        user_id: user.id,
      });

      msg(t('trainer_deleted'));

      await loadUsers();
    }
  } catch (error) {
    msg(error.message || t('err_op'), true);
  } finally {
    button.disabled = false;
    button.textContent = originalText;
  }
}

/* ---------- edit trainer / set password dialogs ---------- */

const $id = (id) => document.getElementById(id);

function dialogMsg(id, text, error = false) {
  const el = $id(id);
  if (!el) return;
  el.textContent = text || '';
  el.className = 'auth-message ' + (text ? (error ? 'error' : 'success') : '');
}

function openEditDialog(user) {
  $id('editTrainerId').value = user.id;
  $id('editTrainerName').value = user.full_name || '';
  $id('editTrainerPhone').value = user.phone || '';
  $id('editTrainerActive').checked = !!user.active;
  $id('editTrainerSocial').innerHTML = window.Social.fieldsHTML(user.social, 'et');
  dialogMsg('editTrainerMsg', '');
  $id('trainerEditDialog').showModal();
}

function openPasswordDialog(user) {
  $id('pwTrainerId').value = user.id;
  $id('pwTrainerName').textContent = `${user.full_name || ''} — ${user.email || ''}`;
  $id('pwNew').value = '';
  $id('pwConfirm').value = '';
  dialogMsg('pwMsg', '');
  $id('trainerPasswordDialog').showModal();
}

async function saveTrainerEdit(event) {
  event.preventDefault();

  const button = $id('editTrainerSave');
  const name = $id('editTrainerName').value.trim();

  if (!name) {
    dialogMsg('editTrainerMsg', t('err_name_req'), true);
    return;
  }

  let social;
  try {
    social = window.Social.collect($id('editTrainerSocial'));
  } catch (error) {
    dialogMsg('editTrainerMsg', error.message, true);
    return;
  }

  button.disabled = true;

  try {
    await callAdmin('update_profile', {
      user_id: $id('editTrainerId').value,
      full_name: name,
      phone: $id('editTrainerPhone').value.trim(),
      social: social || {},
      active: $id('editTrainerActive').checked,
    });

    $id('trainerEditDialog').close();
    msg(t('trainer_updated'));
    await loadUsers();
  } catch (error) {
    dialogMsg('editTrainerMsg', error.message || t('err_op'), true);
  } finally {
    button.disabled = false;
  }
}

async function saveTrainerPassword(event) {
  event.preventDefault();

  const button = $id('pwSave');
  const first = $id('pwNew').value;
  const second = $id('pwConfirm').value;

  if (first.length < 8) {
    dialogMsg('pwMsg', t('err_pass_min'), true);
    return;
  }

  if (first !== second) {
    dialogMsg('pwMsg', t('err_pass_match'), true);
    return;
  }

  button.disabled = true;

  try {
    await callAdmin('set_password', {
      user_id: $id('pwTrainerId').value,
      password: first,
    });

    $id('pwNew').value = '';
    $id('pwConfirm').value = '';
    $id('trainerPasswordDialog').close();
    msg(t('password_set_ok'));
  } catch (error) {
    dialogMsg('pwMsg', error.message || t('err_op'), true);
  } finally {
    button.disabled = false;
  }
}

document.addEventListener('DOMContentLoaded', () => {
  const form = document.getElementById('createUserForm');
  const refresh = document.getElementById('refreshUsers');
  const table = document.getElementById('usersTable');

  if (form) {
    form.addEventListener('submit', createTrainer);
  }

  if (refresh) {
    refresh.addEventListener('click', async () => {
      refresh.disabled = true;
      refresh.textContent = t('updating');

      try {
        await loadUsers();
      } finally {
        refresh.disabled = false;
        refresh.textContent = t('refresh');
      }
    });
  }

  if (table) {
    table.addEventListener('click', handleUserAction);
  }

  $id('trainerEditForm')?.addEventListener('submit', saveTrainerEdit);
  $id('trainerPasswordForm')?.addEventListener('submit', saveTrainerPassword);

  document.addEventListener('click', (event) => {
    const closer = event.target.closest?.('[data-close-dialog]');
    if (closer) closer.closest('dialog')?.close();

    // click on the dimmed backdrop closes the dialog
    if (event.target.tagName === 'DIALOG') event.target.close();
  });
});

window.addEventListener('auth:ready', () => {
  loadUsers();
});

// Language switch: the table is built in JS, so redraw it.
window.addEventListener('lang:changed', () => {
  renderUsers();
});

if (window.appSettings && window.appSettings.extend) {
  window.appSettings.extend({
    ar: {
      phone_optional: 'الهاتف (اختياري)', edit_trainer: 'تعديل المدرب', trainer_active_label: 'الحساب مفعّل',
      set_password_title: 'تعيين كلمة مرور جديدة', set_password_short: 'كلمة المرور', set_password_btn: 'تعيين كلمة المرور',
      set_password_note: 'لا يمكن عرض كلمة المرور الحالية لأي مستخدم. اكتب كلمة مرور جديدة وسلّمها للمدرب.',
      new_password: 'كلمة المرور الجديدة', confirm_password: 'تأكيد كلمة المرور', view_trainer_data: 'عرض العملاء',
      trainer_updated: 'تم تحديث بيانات المدرب ✅', password_set_ok: 'تم تعيين كلمة المرور الجديدة ✅',
      err_pass_match: 'كلمتا المرور غير متطابقتين.', viewing_trainer: 'أنت تشاهد بيانات مدرب (عرض المسؤول).', back_to_trainers: '← العودة إلى المدربين'
    },
    en: {
      phone_optional: 'Phone (optional)', edit_trainer: 'Edit trainer', trainer_active_label: 'Account active',
      set_password_title: 'Set a new password', set_password_short: 'Password', set_password_btn: 'Set password',
      set_password_note: 'No user’s current password can be displayed. Type a new password and hand it to the trainer.',
      new_password: 'New password', confirm_password: 'Confirm password', view_trainer_data: 'View clients',
      trainer_updated: 'Trainer updated ✅', password_set_ok: 'New password set ✅',
      err_pass_match: 'The passwords do not match.', viewing_trainer: 'You are viewing a trainer’s data (admin view).', back_to_trainers: '← Back to trainers'
    }
  });
}
