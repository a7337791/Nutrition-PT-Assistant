document.addEventListener('DOMContentLoaded', () => {
  const form = document.getElementById('loginForm');
  const button = document.getElementById('loginBtn');
  const message = document.getElementById('loginMessage');

  if (!form || !message) return;

  function show(text, type = 'error') {
    message.textContent = text;
    message.className = 'auth-message ' + type;
  }

  function friendlyError(error) {
    const text = String(error?.message || '').toLowerCase();

    if (text.includes('invalid login credentials')) {
      return t('err_login_invalid');
    }
    if (text.includes('email not confirmed')) {
      return t('err_email_unconfirmed');
    }
    if (text.includes('failed to fetch') || text.includes('network')) {
      return t('err_network');
    }
    if (text.includes('rate limit') || text.includes('too many')) {
      return t('err_rate');
    }

    return error?.message || t('err_login_generic');
  }

  // Notice left by auth.js (inactive account, missing profile...).
  try {
    const notice = sessionStorage.getItem('authNotice');
    if (notice) {
      // auth.js stores a translation key; unknown text is shown as-is.
      show(t(notice));
      sessionStorage.removeItem('authNotice');
    }
  } catch { /* ignore */ }

  form.addEventListener('submit', async (event) => {
    event.preventDefault();

    if (!window.sb) {
      show(t('err_no_service'));
      return;
    }

    const email = document.getElementById('email')?.value.trim();
    const password = document.getElementById('password')?.value || '';

    if (!email || !password) {
      show(t('err_enter_creds'));
      return;
    }

    button.disabled = true;
    button.textContent = t('logging_in');
    message.textContent = '';

    try {
      const { data, error } = await window.sb.auth.signInWithPassword({ email, password });

      if (error) throw error;
      if (!data?.user) throw new Error(t('err_no_session'));

      // auth.js verifies profile / active / role on the next page.
      location.replace('index.html');
    } catch (error) {
      console.error('Login error:', error);
      show(friendlyError(error));
      button.disabled = false;
      button.textContent = t('login_btn');
    }
  });
});
