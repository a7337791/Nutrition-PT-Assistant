(function () {
  'use strict';

  const NOTICE_KEY = 'authNotice';
  const flag = (name) => document.body?.dataset?.[name] === 'true';
  const isPlaceholder = (v) => !v || String(v).includes('YOUR_');

  // settings.js is loaded first and provides window.t; fall back to the key if it is missing.
  const t = (key, vars) => (window.t ? window.t(key, vars) : key);

  // Stores a translation key (login.js translates it in whatever language is active there).
  function setNotice(key) {
    try { sessionStorage.setItem(NOTICE_KEY, key); } catch { /* ignore */ }
  }

  function escapeHtml(value) {
    return String(value ?? '').replace(
      /[&<>'"]/g,
      (char) => ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        "'": '&#39;',
        '"': '&quot;',
      })[char],
    );
  }

  const configured =
    !isPlaceholder(window.SUPABASE_URL) &&
    !isPlaceholder(window.SUPABASE_ANON_KEY) &&
    Boolean(window.supabase?.createClient);

  if (!configured) {
    window.sb = null;

    window.addEventListener('DOMContentLoaded', () => {
      if (flag('guestAllowed')) {
        window.dispatchEvent(new CustomEvent('guest:ready'));
      } else if (!flag('loginPage')) {
        location.replace('login.html');
      }
    });

    return;
  }

  // The only Supabase client in the app. Every other file uses window.sb.
  const client = window.supabase.createClient(
    window.SUPABASE_URL,
    window.SUPABASE_ANON_KEY,
    {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    },
  );

  window.sb = client;

  async function getSession() {
    const { data, error } = await client.auth.getSession();
    if (error) throw error;
    return data.session;
  }

  async function getProfile(id) {
    const { data, error } = await client
      .from('profiles')
      .select('id,full_name,role,active,created_at')
      .eq('id', id)
      .maybeSingle();

    if (error) throw error;

    if (!data) {
      const missing = new Error(t('err_profile_missing'));
      missing.code = 'PROFILE_MISSING';
      throw missing;
    }

    return data;
  }

  function goLogin() {
    if (!location.pathname.endsWith('login.html')) {
      location.replace('login.html');
    }
  }

  async function signOut() {
    try {
      await client.auth.signOut();
    } finally {
      goLogin();
    }
  }

  function showFatal(text) {
    const banner = document.createElement('div');
    banner.className = 'fatal-banner';
    banner.setAttribute('role', 'alert');
    banner.innerHTML =
      `<span>${escapeHtml(text)}</span>` +
      `<button type="button" id="fatalRetry">${escapeHtml(t('retry'))}</button>`;
    document.body.prepend(banner);
    document.getElementById('fatalRetry')?.addEventListener('click', () => location.reload());
  }

  function createBar(profile) {
    if (document.getElementById('appUserBar')) return;

    const onAdminPage = location.pathname.endsWith('admin.html');

    const bar = document.createElement('div');
    bar.id = 'appUserBar';
    bar.className = 'app-user-bar';

    bar.innerHTML = `
      <a class="app-brand" href="index.html">
        <img src="logo.jpg" alt="">
        <span>Nutrition PT Assistant</span>
      </a>

      <div class="app-bar-end">
        <div class="app-user">
          <strong>${escapeHtml(profile.full_name || t('role_trainer'))}</strong>
          <small>${profile.role === 'admin' ? t('role_admin_sys') : t('role_trainer_bar')}</small>
        </div>

        <nav>
          <a href="index.html"${!onAdminPage ? ' class="is-current" aria-current="page"' : ''}>${escapeHtml(t('clients'))}</a>
          ${
            profile.role === 'admin'
              ? `<a href="admin.html"${onAdminPage ? ' class="is-current" aria-current="page"' : ''}>${escapeHtml(t('admin_panel'))}</a>`
              : ''
          }
          <button id="settingsBtn" type="button" class="bar-settings" aria-label="${escapeHtml(t('settings'))}" title="${escapeHtml(t('settings'))}">
            ${window.appSettings?.gearIcon || ''}<span class="settings-label">${escapeHtml(t('settings'))}</span>
          </button>
        </nav>
      </div>
    `;

    document.body.prepend(bar);
    document.getElementById('settingsBtn')?.addEventListener('click', () => window.appSettings?.open('profile'));
  }

  async function boot() {
    const loginPage = flag('loginPage');
    const required = flag('authRequired');
    const adminPage = flag('adminPage');

    if (loginPage) {
      try {
        const session = await getSession();
        if (session) location.replace('index.html');
      } catch (error) {
        console.error('Session check failed:', error);
      }
      return;
    }

    if (!required && !adminPage) return;

    let session;

    try {
      session = await getSession();
    } catch (error) {
      console.error('Auth boot error:', error);
      showFatal(t('err_session_check'));
      return;
    }

    if (!session) {
      if (flag('guestAllowed')) {
        window.dispatchEvent(new CustomEvent('guest:ready'));
      } else {
        goLogin();
      }
      return;
    }

    try {
      const profile = await getProfile(session.user.id);

      if (!profile.active) {
        setNotice('err_inactive');
        await client.auth.signOut();
        goLogin();
        return;
      }

      if (adminPage && profile.role !== 'admin') {
        alert(t('err_admin_only'));
        location.replace('index.html');
        return;
      }

      window.currentSession = session;
      window.currentProfile = profile;

      createBar(profile);

      window.dispatchEvent(
        new CustomEvent('auth:ready', { detail: { session, profile } }),
      );
    } catch (error) {
      console.error('Auth boot error:', error);

      if (error?.code === 'PROFILE_MISSING') {
        setNotice('err_profile_missing');
        await client.auth.signOut();
        goLogin();
        return;
      }

      showFatal(t('err_profile_load'));
    }
  }

  // Leaving one tab signed-out should sign out the others too.
  client.auth.onAuthStateChange((event) => {
    if (event === 'SIGNED_OUT' && !flag('loginPage')) {
      if (flag('guestAllowed')) {
        window.currentSession = null;
        window.currentProfile = null;
        document.getElementById('appUserBar')?.remove();
        window.dispatchEvent(new CustomEvent('guest:ready'));
      } else {
        goLogin();
      }
    }
  });

  // Language switch: rebuild the top bar in the new language.
  window.addEventListener('lang:changed', () => {
    if (!window.currentProfile) return;
    document.getElementById('appUserBar')?.remove();
    createBar(window.currentProfile);
  });

  // Rebuilds the top bar (after the profile name changed).
  function refreshBar() {
    if (!window.currentProfile) return;
    document.getElementById('appUserBar')?.remove();
    createBar(window.currentProfile);
  }

  window.auth = { client, getSession, getProfile, signOut, refreshBar };

  window.addEventListener('DOMContentLoaded', boot);
})();
