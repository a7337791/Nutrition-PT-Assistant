/*
  auth.js — NO LOGIN MODE.
  The login page was removed on request: the app opens directly and talks to Supabase as the anonymous role.
  All rows belong to one fixed owner profile (window.APP_OWNER_ID in config.js).
  Database access is governed by the policies in supabase/migrations/v5_no_login_open_access.sql.
*/
(function () {
  'use strict';

  const t = (key, vars) => (window.t ? window.t(key, vars) : key);

  const escapeHtml = (value) =>
    String(value ?? '').replace(/[&<>'"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' })[c]);

  const isPlaceholder = (v) => !v || String(v).includes('YOUR_');

  const configured =
    !isPlaceholder(window.SUPABASE_URL) &&
    !isPlaceholder(window.SUPABASE_ANON_KEY) &&
    !isPlaceholder(window.APP_OWNER_ID) &&
    Boolean(window.supabase?.createClient);

  if (!configured) {
    window.sb = null;
    window.addEventListener('DOMContentLoaded', () => {
      const banner = document.createElement('div');
      banner.className = 'fatal-banner';
      banner.setAttribute('role', 'alert');
      banner.textContent = t('err_session_check');
      document.body.prepend(banner);
    });
    return;
  }

  // The only Supabase client in the app. Every other file uses window.sb.
  const client = window.supabase.createClient(window.SUPABASE_URL, window.SUPABASE_ANON_KEY, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });

  window.sb = client;

  // Fixed owner: every client / plan row is stored under this profile id.
  const profile = { id: window.APP_OWNER_ID, full_name: '', role: 'admin', active: true };

  function createBar() {
    if (document.getElementById('appUserBar')) return;

    const bar = document.createElement('div');
    bar.id = 'appUserBar';
    bar.className = 'app-user-bar';
    bar.innerHTML = `
      <a class="app-brand" href="index.html">
        <img src="assets/brand/logo-mark.png" alt="" width="44" height="44" onerror="this.remove()">
        <span><b>PT</b> Assistant</span>
      </a>
      <div class="app-bar-end">
        <nav>
          <a href="index.html" class="is-current" aria-current="page">${escapeHtml(t('clients'))}</a>
          <button id="settingsBtn" type="button" class="bar-settings" aria-label="${escapeHtml(t('settings'))}" title="${escapeHtml(t('settings'))}">
            ${window.appSettings?.gearIcon || ''}<span class="settings-label">${escapeHtml(t('settings'))}</span>
          </button>
        </nav>
      </div>`;
    document.body.prepend(bar);
    document.getElementById('settingsBtn')?.addEventListener('click', () => window.appSettings?.open());
  }

  function refreshBar() {
    document.getElementById('appUserBar')?.remove();
    createBar();
  }

  window.addEventListener('lang:changed', refreshBar);

  window.auth = { client, getSession: async () => null, getProfile: async () => profile, signOut: async () => {}, refreshBar };

  window.addEventListener('DOMContentLoaded', () => {
    window.currentSession = null;
    window.currentProfile = profile;
    createBar();
    window.dispatchEvent(new CustomEvent('auth:ready', { detail: { session: null, profile } }));
  });
})();
